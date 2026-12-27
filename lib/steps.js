// Pasos renombrados: unir en el reporte el nombre viejo y el nuevo de una misma pantalla.
// Se guarda en landers.step_names como JSON { "nombre viejo": "nombre que se muestra" }.
// Los eventos no se tocan: la unión se hace al leer, así que se puede deshacer cuando quieras.

const MAX_JOINS = 100;
const norm = (v) => String(v ?? '').trim().slice(0, 80); // collect.js guarda el paso con máx. 80

export function parseStepNames(v) {
  if (!v) return {};
  try { const o = JSON.parse(v); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch (e) { return {}; }
}

// Une "from" con "to". Los pasos que ya estaban unidos a "from" pasan también a "to".
// Devuelve el mapa nuevo, o null si no se puede (mismo paso, vacío o demasiados).
export function joinStep(map, from, to) {
  from = norm(from); to = norm(to);
  to = own(map, to) || to;
  if (!from || !to || from === to || own(map, from)) return null;
  const out = Object.fromEntries(Object.entries(map).map(([a, b]) => [a, b === from ? to : b]));
  out[from] = to;
  return Object.keys(out).length > MAX_JOINS ? null : out;
}

// Vuelve a mostrar "from" como un paso aparte
export function splitStep(map, from) {
  return Object.fromEntries(Object.entries(map).filter(([a]) => a !== norm(from)));
}

const own = (o, k) => (Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);

// SQL con el nombre del paso ya unido. Se une dentro de la consulta (y no después) para que una
// persona que pasó por los dos nombres cuente una sola vez.
// maps: { lander: mapa }; params: parámetros de la consulta. Devuelve { step, params }.
export function stepSql(maps, params) {
  const flat = {};
  for (const [lander, map] of Object.entries(maps)) {
    for (const [from, to] of Object.entries(map)) flat[`${lander}|${from}`] = to;
  }
  if (!Object.keys(flat).length) return { step: 'step', params };
  const all = [...params, JSON.stringify(flat)];
  return { step: `COALESCE((SELECT j.value FROM json_each(?${all.length}) j WHERE j.key = lander || '|' || step), step)`, params: all };
}

// Los nombres de respuesta (lib/labels.js) guardados con el paso viejo sirven también para el unido
export function joinLabels(labels, map) {
  const out = { ...labels };
  for (const [from, to] of Object.entries(map)) if (labels[from]) out[to] = { ...labels[from], ...out[to] };
  return out;
}
