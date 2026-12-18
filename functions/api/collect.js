// Recibe los eventos que manda t.js desde las landers
import { batch } from '../../lib/db.js';
import { json, readBody } from '../../lib/http.js';

const TYPES = new Set(['view', 'seen', 'click', 'call']);
const BOTS = /bot|crawl|spider|facebookexternalhit|slurp|preview|headless|lighthouse|pagespeed|gtmetrix|pingdom|uptime|monitor|scan|python|curl|wget|axios|node-fetch|go-http|java\/|okhttp|phantom|selenium|puppeteer|playwright/i;
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};
const cut = (v, n) => (v === null || v === undefined || v === '') ? null : String(v).slice(0, n);

export async function onRequest({ request, env }) {
  if (request.method === 'OPTIONS') return json(null, 204, CORS);
  if (request.method !== 'POST') return json({ error: 'Solo POST' }, 405, CORS);
  if (BOTS.test(request.headers.get('user-agent') || '')) return json(null, 204, CORS);

  const body = await readBody(request);
  const list = (Array.isArray(body?.events) ? body.events : [body])
    .filter((e) => e && e.lander && e.vid && TYPES.has(e.type))
    // Repetidos dentro del mismo envío no aportan nada (los reportes cuentan personas únicas)
    .filter((e, i, a) => e.type === 'view' || a.findIndex((x) => x.vid === e.vid && x.type === e.type && x.step === e.step && x.label === e.label) === i)
    .slice(0, 20);
  if (!list.length) return json({ error: 'Evento inválido' }, 400, CORS);

  try {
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
