// Dominios propios para las landers del builder (requiere contraseña)
//   GET               → lista de dominios con su estado
//   GET ?check=NAME   → vuelve a revisar en Cloudflare el estado de ese dominio
//   POST {name}       → agrega el dominio (y lo conecta al proyecto de Cloudflare Pages si hay token)
//   DELETE ?name=X    → lo quita (solo si ninguna lander lo usa)
//
// Para conectarlos solos hacen falta los secretos CF_API_TOKEN (permiso "Cloudflare Pages: Edit",
// y opcional "DNS: Edit" para crear el registro CNAME) y CF_ACCOUNT_ID. Sin ellos, el dominio se
// guarda igual y el dashboard muestra los pasos para conectarlo a mano.
import { all, batch } from '../../lib/db.js';
import { json, readBody, checkAuth } from '../../lib/http.js';
import { cleanDomain, validDomain } from '../../lib/pages.js';

const CF = 'https://api.cloudflare.com/client/v4';

function cfConfig(env) {
  if (!env.CF_API_TOKEN || !env.CF_ACCOUNT_ID) return null;
  return {
    token: env.CF_API_TOKEN,
    account: env.CF_ACCOUNT_ID,
    project: env.CF_PAGES_PROJECT || 'quizsteptracker',
  };
}
function pagesHost(env) {
  return `${(env.CF_PAGES_PROJECT || 'quizsteptracker')}.pages.dev`;
}

async function cf(cfg, method, path, body) {
  const r = await fetch(CF + path, {
    method,
    headers: { Authorization: `Bearer ${cfg.token}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok || data.success === false) {
    const msg = (data.errors || []).map((e) => e.message).join('; ') || `Cloudflare respondió ${r.status}`;
    const err = new Error(msg); err.status = r.status; err.code = (data.errors || [])[0]?.code;
    throw err;
  }
  return data.result;
}

// Lo que se guarda del estado de Cloudflare
function summarize(res) {
  return {
    cf_status: res.status,                                   // initializing | pending | active | ...
    validation: res.validation_data?.status || null,         // SSL
    validation_error: res.validation_data?.error_message || null,
    txt_name: res.validation_data?.txt_name || null,
    txt_value: res.validation_data?.txt_value || null,
    verification: res.verification_data?.status || null,    // DNS apuntando al proyecto
    verification_error: res.verification_data?.error_message || null,
    zone: res.zone_tag || null,
  };
}
const statusOf = (d) => d.cf_status === 'active' ? 'active' : (d.cf_status === 'error' || d.cf_status === 'blocked') ? 'error' : 'pending';

async function save(env, name, status, detail) {
  await batch(env, [[`UPDATE domains SET status = ?1, detail = ?2, checked_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE name = ?3`,
    [status, JSON.stringify(detail), name]]]);
}

// Si el dominio está en esta misma cuenta de Cloudflare, intenta crear el CNAME solo
async function tryCreateDns(env, cfg, name, zone) {
  if (!zone) return 'sin_zona';
  try {
    await cf(cfg, 'POST', `/zones/${zone}/dns_records`, { type: 'CNAME', name, content: pagesHost(env), proxied: true, comment: 'Quiz Step Tracker' });
    return 'creado';
  } catch (e) {
    // 81053/81057: ya existe un registro con ese nombre
    if (/already exists|81053|81057/i.test(e.message + e.code)) return 'existe';
    return 'sin_permiso';
  }
}

async function check(env, name) {
  const cfg = cfConfig(env);
  if (!cfg) return null;
  const [row] = await all(env, `SELECT detail FROM domains WHERE name = ?1`, [name]);
  const prev = row?.detail ? JSON.parse(row.detail) : {};
  let res;
  try {
    res = await cf(cfg, 'GET', `/accounts/${cfg.account}/pages/projects/${cfg.project}/domains/${name}`);
  } catch (e) {
    if (e.status === 404) res = await cf(cfg, 'POST', `/accounts/${cfg.account}/pages/projects/${cfg.project}/domains`, { name });
    else throw e;
  }
  // Si sigue pendiente, pide a Cloudflare que vuelva a validar
  if (res.status !== 'active') {
    try { res = await cf(cfg, 'PATCH', `/accounts/${cfg.account}/pages/projects/${cfg.project}/domains/${name}`); } catch (e) {}
  }
  const d = { ...prev, ...summarize(res) };
  if (d.zone && !['creado', 'existe'].includes(d.dns)) d.dns = await tryCreateDns(env, cfg, name, d.zone);
  await save(env, name, statusOf(d), d);
  return d;
}

function rowOut(r, env) {
  const detail = r.detail ? JSON.parse(r.detail) : {};
  return { name: r.name, status: r.status, landers: +r.landers || 0, created_at: r.created_at, checked_at: r.checked_at, detail, target: pagesHost(env) };
}

export async function onRequest({ request, env }) {
  const denied = checkAuth(request, env);
  if (denied) return denied;
  const sp = new URL(request.url).searchParams;
  try {
    if (request.method === 'GET') {
      const name = sp.get('check');
      if (name) {
        if (!cfConfig(env)) return json({ error: 'Falta configurar CF_API_TOKEN y CF_ACCOUNT_ID para revisar dominios solos.' }, 400);
        await check(env, cleanDomain(name));
      }
      const rows = await all(env, `SELECT d.name, d.status, d.detail, d.created_at, d.checked_at,
          (SELECT COUNT(*) FROM landers l WHERE l.domain = d.name AND l.built = 1) AS landers
        FROM domains d ORDER BY d.created_at DESC`);
      return json({ auto: !!cfConfig(env), target: pagesHost(env), domains: rows.map((r) => rowOut(r, env)) });
    }

    if (request.method === 'POST') {
      const b = (await readBody(request)) || {};
      const name = cleanDomain(b.name);
      if (!validDomain(name)) return json({ error: 'Escribe un dominio válido, por ejemplo segurofinal.com o go.segurofinal.com' }, 400);
      const exists = await all(env, `SELECT 1 FROM domains WHERE name = ?1`, [name]);
      if (exists.length) return json({ error: 'Ese dominio ya está agregado' }, 409);
      await batch(env, [[`INSERT INTO domains (name, status, detail) VALUES (?1, 'pending', '{}')`, [name]]]);
      let warning = null;
      if (cfConfig(env)) {
        try { await check(env, name); } catch (e) { warning = `Se guardó, pero Cloudflare respondió: ${e.message}`; await save(env, name, 'error', { error: e.message }); }
      }
      const [r] = await all(env, `SELECT name, status, detail, created_at, checked_at, 0 AS landers FROM domains WHERE name = ?1`, [name]);
      return json({ ...rowOut(r, env), warning }, 201);
    }

    if (request.method === 'DELETE') {
      const name = cleanDomain(sp.get('name'));
      const [u] = await all(env, `SELECT COUNT(*) AS n FROM landers WHERE domain = ?1 AND built = 1`, [name]);
      if (+u.n) return json({ error: `Hay ${u.n} lander(s) usando este dominio. Cámbiales el dominio antes de quitarlo.` }, 409);
      const cfg = cfConfig(env);
      if (cfg) {
        try { await cf(cfg, 'DELETE', `/accounts/${cfg.account}/pages/projects/${cfg.project}/domains/${name}`); } catch (e) { if (e.status !== 404) throw e; }
      }
      await batch(env, [[`DELETE FROM domains WHERE name = ?1`, [name]]]);
      return json(null, 204);
    }

    return json({ error: 'Método no permitido' }, 405);
  } catch (err) {
    console.error(err);
    return json({ error: err.message }, 500);
  }
}
