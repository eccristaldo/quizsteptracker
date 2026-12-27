// Builder: arma la página final de una lander (HTML + tracker + código extra)

// Hosts donde vive el dashboard (ahí no se sirven landers por dominio)
export function isDashboardHost(host, env) {
  host = String(host || '').toLowerCase();
  if (env.DASHBOARD_HOST && host === String(env.DASHBOARD_HOST).toLowerCase()) return true;
  return host === 'localhost' || host === '127.0.0.1' || host.endsWith('.pages.dev') || host.endsWith('.workers.dev');
}

// Dominio limpio: sin https://, sin "/" final, en minúsculas
export function cleanDomain(v) {
  const d = String(v || '').trim().toLowerCase().replace(/^[a-z]+:\/\//, '').replace(/[/?#].*$/, '').replace(/\.$/, '');
  return d;
}
export function validDomain(d) {
  return /^(?=.{3,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(d);
}

// Extensión: "/Gastos-Finales/" → "gastos-finales". '' es la raíz del dominio.
export function cleanPath(v) {
  return String(v || '').trim().toLowerCase()
    .replace(/^[a-z]+:\/\/[^/]+/, '')     // si pegan la URL completa
    .replace(/[?#].*$/, '')
    .split('/').map((p) => p.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, ''))
    .filter(Boolean).join('/').slice(0, 120);
}

// Del pathname de la visita a la extensión guardada
export function pathFromUrl(pathname) {
  let p = pathname;
  try { p = decodeURIComponent(pathname); } catch (e) {}
  return p.toLowerCase().replace(/^\/+|\/+$/g, '').replace(/\/index\.html?$/, '').replace(/^index\.html?$/, '');
}

// Quita scripts de t.js que ya vengan en el HTML (el tracker se agrega solo)
function stripTracker(html) {
  return html.replace(/<script\b[^>]*\bsrc=["'][^"']*\/t\.js["'][^>]*>\s*<\/script>\s*/gi, '');
}

function attr(v) { return String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;'); }

// opts.tracker = false para la vista previa del dashboard (no cuenta visitas)
export function renderLander(l, opts = {}) {
  let html = stripTracker(String(l.html || ''));
  if (!/<html[\s>]/i.test(html)) html = `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body>${html}</body></html>`;
  if (!/<head[\s>]/i.test(html)) html = html.replace(/<html(\s[^>]*)?>/i, (m) => `${m}<head></head>`);
  if (!/<body[\s>]/i.test(html)) html = html.replace(/<\/head>/i, '</head><body>').replace(/<\/html>/i, '</body></html>');
  if (!/<\/body>/i.test(html)) html += '</body>';

  // Al principio del <head> va el tracker (para contar la visita lo antes posible) y al final el código extra
  if (opts.tracker !== false) {
    const tracker = `<script src="/t.js" data-lander="${attr(l.slug)}"></script>`;
    html = html.replace(/<head(\s[^>]*)?>/i, (m) => `${m}\n${tracker}`);
  }
  if (l.head_code) html = replaceLast(html, /<\/head>/i, `${l.head_code}\n</head>`);
  if (l.body_start) html = html.replace(/<body(\s[^>]*)?>/i, (m) => `${m}\n${l.body_start}\n`);
  if (l.body_end) html = replaceLast(html, /<\/body>/i, `${l.body_end}\n</body>`);
  return html;
}

function replaceLast(s, re, rep) {
  const flags = re.flags.includes('g') ? re.flags : re.flags + 'g';
  let last = null;
  for (const m of s.matchAll(new RegExp(re.source, flags))) last = m;
  if (!last) return s + rep;
  return s.slice(0, last.index) + rep + s.slice(last.index + last[0].length);
}

// Pasos que va a medir el tracker en un HTML (para mostrarlos en el editor)
export function detectSteps(html) {
  const steps = [...String(html || '').matchAll(/data-qt-step\s*=\s*["']([^"']+)["']/gi)].map((m) => m[1]);
  const calls = (String(html || '').match(/href\s*=\s*["']tel:/gi) || []).length;
  const ctas = (String(html || '').match(/\sdata-qt-cta[\s=>]/gi) || []).length; // CTA final de landers lead gen
  return { steps, calls, ctas };
}

export function notFoundPage() {
  return `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Página no encontrada</title>
<style>body{font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;background:#f5f6fa;color:#334155}div{text-align:center}h1{font-size:22px;margin:0 0 6px;color:#0f172a}</style></head>
<body><div><h1>Página no encontrada</h1><p>Esta dirección no tiene ninguna página publicada.</p></div></body></html>`;
}
