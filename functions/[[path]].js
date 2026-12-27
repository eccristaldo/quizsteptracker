// Sirve las landers del builder.
// - En los dominios propios: busca la lander por dominio + extensión (ej. segurofinal.com/gf-v2).
// - En el dominio del dashboard: /l/SLUG muestra una lander publicada (para probarla sin dominio).
// Todo lo demás (dashboard, t.js, /api/*) sigue igual que antes.
import { all } from '../lib/db.js';
import { isDashboardHost, pathFromUrl, renderLander, notFoundPage } from '../lib/pages.js';
import { IMG_TYPES } from '../lib/images.js';

const COLS = `slug, html, head_code, body_start, body_end`;

function page(html, status = 200, extra = {}) {
  return new Response(html, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...extra,
    },
  });
}

export async function onRequest(context) {
  const { request, env, next } = context;
  if (request.method !== 'GET' && request.method !== 'HEAD') return next();
  const url = new URL(request.url);

  // El script del tracker se sirve en todos los dominios (así cada lander lo carga desde su propio dominio)
  if (url.pathname === '/t.js') return next();

  // Imágenes subidas desde el editor visual: también en todos los dominios
  const img = url.pathname.match(/^\/img\/([a-z0-9]{8,32})\.(webp|jpg|png|gif)$/);
  if (img) return serveImage(context, img[1]);

  try {
    if (isDashboardHost(url.hostname, env)) {
      const m = url.pathname.match(/^\/l\/([^/]+)\/?$/);
      if (!m) return next();
      const [l] = await all(env, `SELECT ${COLS} FROM landers WHERE slug = ?1 AND built = 1 AND status = 'published'`, [decodeURIComponent(m[1])]);
      if (!l) return page(notFoundPage(), 404);
      // Aislada del dashboard: el código de la lander no puede leer la sesión del dashboard
      return page(renderLander(l), 200, {
        'Content-Security-Policy': 'sandbox allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-top-navigation-by-user-activation allow-modals',
        'X-Robots-Tag': 'noindex',
      });
    }

    const host = url.hostname.toLowerCase();
    const path = pathFromUrl(url.pathname);
    const [l] = await all(env, `SELECT ${COLS}, status FROM landers WHERE domain = ?1 AND path = ?2 AND built = 1`, [host, path]);
    if (l && l.status === 'published') return page(renderLander(l));
    // Si el dominio no es del builder (p. ej. un dominio propio que apunta al dashboard), todo sigue igual
    if (!l) {
      const known = await all(env, `SELECT 1 FROM domains WHERE name = ?1 UNION ALL SELECT 1 FROM landers WHERE domain = ?1 LIMIT 1`, [host]);
      if (!known.length) return next();
    }
    return page(notFoundPage(), 404);
  } catch (err) {
    console.error(err);
    return page(notFoundPage(), 500);
  }
}

async function serveImage({ request, env, waitUntil }, id) {
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  if (cache) { const hit = await cache.match(request).catch(() => null); if (hit) return hit; }
  try {
    const [row] = await all(env, `SELECT mime, data FROM assets WHERE id = ?1`, [id]);
    if (!row || !IMG_TYPES[row.mime]) return new Response('No existe esa imagen', { status: 404, headers: { 'Cache-Control': 'no-store' } });
    const d = row.data;
    const bytes = d instanceof ArrayBuffer ? new Uint8Array(d) : ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength) : Uint8Array.from(d || []);
    const res = new Response(bytes, {
      headers: {
        'Content-Type': row.mime,
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'",
        'Access-Control-Allow-Origin': '*',
      },
    });
    if (cache && request.method === 'GET') waitUntil(cache.put(request, res.clone()).catch(() => {}));
    return res;
  } catch (err) {
    console.error(err);
    return new Response('Error', { status: 500 });
  }
}
