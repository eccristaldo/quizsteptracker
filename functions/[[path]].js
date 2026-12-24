// Sirve las landers del builder.
// - En los dominios propios: busca la lander por dominio + extensión (ej. segurofinal.com/gf-v2).
// - En el dominio del dashboard: /l/SLUG muestra una lander publicada (para probarla sin dominio).
// Todo lo demás (dashboard, t.js, /api/*) sigue igual que antes.
import { all } from '../lib/db.js';
import { isDashboardHost, pathFromUrl, renderLander, notFoundPage } from '../lib/pages.js';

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
