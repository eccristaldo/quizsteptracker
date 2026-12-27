// Builder de landers (requiere contraseña)
//   GET                 → lista de landers del builder con su URL, estado y visitas de 7 días
//   GET ?slug=X         → una lander completa (HTML y código extra)
//   POST {name, ...}    → crea una lander del builder
//   POST ?duplicate=X   → duplica la lander X como borrador (para variantes A/B)
//   PUT ?slug=X {...}   → guarda cambios (nombre, etiqueta, dominio, extensión, HTML, código, estado)
// Para borrar se usa DELETE /api/landers?slug=X (igual que las demás landers).
import { all, batch } from '../../lib/db.js';
import { json, readBody, checkAuth } from '../../lib/http.js';
import { cleanDomain, cleanPath, validDomain, detectSteps } from '../../lib/pages.js';
import { slugify } from '../../lib/slug.js';
import { cleanLabels, parseLabels } from '../../lib/labels.js';

const NOW = `strftime('%Y-%m-%dT%H:%M:%fZ','now')`;
const MAX_HTML = 900 * 1024; // D1 guarda filas de hasta ~2 MB; dejamos margen
const MAX_CODE = 100 * 1024;

// Error de datos del usuario (responde 400 con el mensaje)
class Bad extends Error {}

const text = (v, n) => (v === null || v === undefined) ? '' : String(v).slice(0, n);

// Valida y normaliza los campos que se pueden guardar
function fields(b) {
  const out = {};
  if ('name' in b) {
    out.name = String(b.name ?? '').trim().slice(0, 80);
    if (!out.name) throw new Bad('Ponle un nombre a la lander');
  }
  if ('tag' in b) out.tag = String(b.tag ?? '').trim().slice(0, 40) || null;
  if ('domain' in b) {
    const d = cleanDomain(b.domain);
    if (d && !validDomain(d)) throw new Bad(`"${d}" no parece un dominio válido`);
    out.domain = d || null;
  }
  if ('path' in b) out.path = cleanPath(b.path);
  if ('html' in b) {
    if (String(b.html ?? '').length > MAX_HTML) throw new Bad('El HTML es demasiado grande (máx. 900 KB). Sube las imágenes aparte y usa su URL.');
    out.html = text(b.html, MAX_HTML);
  }
  for (const k of ['head_code', 'body_start', 'body_end']) {
    if (k in b) {
      if (String(b[k] ?? '').length > MAX_CODE) throw new Bad('El código extra es demasiado grande (máx. 100 KB por campo)');
      out[k] = text(b[k], MAX_CODE) || null;
    }
  }
  if ('labels' in b) out.labels = cleanLabels(b.labels);
  if ('status' in b) {
    if (!['draft', 'published'].includes(b.status)) throw new Bad('Estado no válido');
    out.status = b.status;
  }
  if ('ai' in b) out.ai = b.ai ? 1 : 0;
  return out;
}

// Una URL (dominio + extensión) solo puede tener una lander
async function urlTaken(env, domain, path, slug) {
  if (!domain) return null;
  const [r] = await all(env, `SELECT slug, name FROM landers WHERE domain = ?1 AND path = ?2 AND slug != ?3`, [domain, path ?? '', slug || '']);
  return r || null;
}

async function checkPublish(env, l) {
  if (l.status !== 'published') return;
  if (!String(l.html || '').trim()) throw new Bad('La lander no tiene HTML todavía. Créala con IA o pega el código antes de publicar.');
}

async function getOne(env, slug) {
  const [l] = await all(env, `SELECT slug, name, tag, domain, path, html, head_code, body_start, body_end, status, ai, labels, created_at, updated_at
    FROM landers WHERE slug = ?1`, [slug]);
  if (l) l.labels = parseLabels(l.labels);
  return l || null;
}

export async function onRequest({ request, env }) {
  const denied = checkAuth(request, env);
  if (denied) return denied;
  const sp = new URL(request.url).searchParams;
  try {
    if (request.method === 'GET') {
      const slug = sp.get('slug');
      if (slug) {
        const l = await getOne(env, slug);
        if (!l) return json({ error: 'No existe esa lander' }, 404);
        return json({ ...l, ...detectSteps(l.html) });
      }
      const rows = await all(env, `
        SELECT l.slug, l.name, l.tag, l.domain, l.path, l.status, l.ai, l.created_at, l.updated_at,
          COUNT(DISTINCT CASE WHEN e.type = 'view' THEN e.vid END) AS visits,
          COUNT(DISTINCT CASE WHEN e.type = 'call' THEN e.vid END) AS calls
        FROM landers l
        LEFT JOIN events e ON e.lander = l.slug
          AND e.ts > strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-7 days')
        WHERE l.built = 1
        GROUP BY l.slug
        ORDER BY COALESCE(l.updated_at, l.created_at) DESC`);
      return json(rows.map((r) => ({ ...r, visits: +r.visits, calls: +r.calls, ai: !!r.ai })));
    }

    if (request.method === 'POST') {
      const dup = sp.get('duplicate');
      let f;
      if (dup) {
        const src = await getOne(env, dup);
        if (!src) return json({ error: 'No existe esa lander' }, 404);
        // La copia queda en borrador, en el mismo dominio y con otra extensión
        let path = cleanPath(`${src.path || 'lander'}-copia`);
        for (let i = 2; src.domain && await urlTaken(env, src.domain, path); i++) path = cleanPath(`${src.path || 'lander'}-copia-${i}`);
        f = { name: `${src.name} (copia)`.slice(0, 80), tag: src.tag, domain: src.domain, path, html: src.html,
          head_code: src.head_code, body_start: src.body_start, body_end: src.body_end, ai: src.ai ? 1 : 0,
          labels: cleanLabels(src.labels) };
      } else {
        f = fields((await readBody(request)) || {});
        if (!f.name) return json({ error: 'Ponle un nombre a la lander' }, 400);
      }
      f.status = 'draft';
      f.path = f.path ?? '';
      const taken = await urlTaken(env, f.domain, f.path);
      if (taken) return json({ error: `Esa URL ya la usa "${taken.name}". Elige otra extensión.` }, 409);
      const slug = slugify(f.name);
      const cols = ['slug', 'built', ...Object.keys(f)];
      const vals = [slug, 1, ...Object.values(f)];
      await batch(env, [[`INSERT INTO landers (${cols.join(', ')}, updated_at) VALUES (${cols.map((_, i) => `?${i + 1}`).join(', ')}, ${NOW})`, vals]]);
      return json(await getOne(env, slug), 201);
    }

    if (request.method === 'PUT') {
      const slug = sp.get('slug');
      if (!slug) return json({ error: 'Falta slug' }, 400);
      const cur = await getOne(env, slug);
      if (!cur) return json({ error: 'No existe esa lander' }, 404);
      const f = fields((await readBody(request)) || {});
      const next = { ...cur, ...f };
      if (!next.domain) next.domain = null;
      next.path = next.path ?? '';
      await checkPublish(env, next);
      const taken = await urlTaken(env, next.domain, next.path, slug);
      if (taken) return json({ error: `Esa URL ya la usa "${taken.name}". Elige otra extensión.` }, 409);
      const keys = Object.keys(f);
      if (!keys.length) return json({ error: 'Nada para cambiar' }, 400);
      if ('path' in f || 'domain' in f) { f.path = next.path; if (!keys.includes('path')) keys.push('path'); }
      const sets = keys.map((k, i) => `${k} = ?${i + 1}`);
      await batch(env, [[`UPDATE landers SET ${sets.join(', ')}, built = 1, updated_at = ${NOW} WHERE slug = ?${keys.length + 1}`,
        [...keys.map((k) => f[k]), slug]]]);
      const l = await getOne(env, slug);
      return json({ ...l, ...detectSteps(l.html) });
    }

    return json({ error: 'Método no permitido' }, 405);
  } catch (err) {
    if (/UNIQUE/i.test(err.message)) return json({ error: 'Esa URL ya la usa otra lander. Elige otra extensión.' }, 409);
    if (err instanceof Bad) return json({ error: err.message }, 400);
    console.error(err);
    return json({ error: err.message }, 500);
  }
}
