// Recibe los eventos que manda t.js desde las landers
import { all, batch } from '../../lib/db.js';
import { json, readBody } from '../../lib/http.js';

const TYPES = new Set(['view', 'seen', 'click', 'call']);
const BOTS = /bot|crawl|spider|facebookexternalhit|slurp|preview|headless|lighthouse|pagespeed|gtmetrix|pingdom|uptime|monitor|scan|python|curl|wget|axios|node-fetch|go-http|java\/|okhttp|phantom|selenium|puppeteer|playwright/i;
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};
// Landers que existen en el dashboard. Se recuerdan 1 minuto para no consultar D1 en cada evento.
// Así un script mal pegado (p. ej. data-lander="PEGA-AQUI-EL-ID") no gasta filas.
const known = new Map();
const KNOWN_MS = 60 * 1000;
async function exists(env, slug) {
  const c = known.get(slug);
  if (c && Date.now() - c.at < KNOWN_MS) return c.ok;
  const ok = (await all(env, `SELECT 1 FROM landers WHERE slug = ?1`, [slug])).length > 0;
  if (known.size > 500) known.clear();
  known.set(slug, { ok, at: Date.now() });
  return ok;
}

const cut = (v, n) => (v === null || v === undefined || v === '') ? null : String(v).slice(0, n);

export async function onRequest({ request, env }) {
  if (request.method === 'OPTIONS') return json(null, 204, CORS);
  if (request.method !== 'POST') return json({ error: 'Solo POST' }, 405, CORS);
  if (BOTS.test(request.headers.get('user-agent') || '')) return json(null, 204, CORS);

  const body = await readBody(request);
  let list = (Array.isArray(body?.events) ? body.events : [body])
    .filter((e) => e && e.lander && e.vid && TYPES.has(e.type))
    // Repetidos dentro del mismo envío no aportan nada (los reportes cuentan personas únicas)
    .filter((e, i, a) => e.type === 'view' || a.findIndex((x) => x.vid === e.vid && x.type === e.type && x.step === e.step && x.label === e.label) === i)
    .slice(0, 20);
  if (!list.length) return json({ error: 'Evento inválido' }, 400, CORS);

  try {
    // Ignorar eventos de landers que no existen (se responde 204 igual, sin guardar nada)
    const ok = new Set();
    for (const s of new Set(list.map((e) => cut(e.lander, 80)))) if (await exists(env, s)) ok.add(s);
    list = list.filter((e) => ok.has(cut(e.lander, 80)));
    if (!list.length) return json(null, 204, CORS);

    await batch(env, list.map((e) => {
      const t = Number.isFinite(+e.t) ? Math.max(0, Math.min(+e.t, 2147483647)) | 0 : null;
      return [
        `INSERT INTO events (lander, vid, pv, type, step, label, t, campaign, qs) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)`,
        [cut(e.lander, 80), cut(e.vid, 40), cut(e.pv, 40), e.type, cut(e.step, 80), cut(e.label, 120), t, cut(e.campaign, 200), cut(e.qs, 500)],
      ];
    }));
    return json(null, 204, CORS);
  } catch (err) {
    console.error(err);
    return json({ error: 'No se pudo guardar' }, 500, CORS);
  }
}
