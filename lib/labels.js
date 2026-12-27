// Nombres de respuesta que se muestran en el reporte.
// Cuando cambias el texto de un botón en "Editar textos", el evento sigue llegando con su nombre
// original (su data-qt-label, o su texto viejo si no tiene). Aquí se guarda qué nombre mostrar:
//   { "Pregunta 1": { "Sí": "Sí, quiero calificar" } }
// El embudo muestra el nombre nuevo y suma en una sola fila los clics de antes y de después.

const MAX_STEPS = 100, MAX_PER_STEP = 50, MAX_LEN = 60;
const norm = (v) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_LEN);

export function parseLabels(v) {
  if (!v) return {};
  if (typeof v === 'object') return v;
  try { const o = JSON.parse(v); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch (e) { return {}; }
}

// Valida lo que manda el builder; devuelve el JSON a guardar (o null si no hay nada)
export function cleanLabels(v) {
  const src = parseLabels(v), out = {};
  let n = 0;
  for (const [step, map] of Object.entries(src)) {
    if (n >= MAX_STEPS || !map || typeof map !== 'object') continue;
    const s = String(step).slice(0, 200), m = {};
    let k = 0;
    for (const [from, to] of Object.entries(map)) {
      const a = norm(from), b = norm(to);
      if (!a || !b || a === b || k >= MAX_PER_STEP) continue;
      m[a] = b; k++;
    }
    if (k) { out[s] = m; n++; }
  }
  return n ? JSON.stringify(out) : null;
}

// Cambia el nombre de las respuestas y junta las que quedan con el mismo nombre
export function renameAnswers(step, answers, labels) {
  const map = (labels && labels[step]) || {};
  const byName = new Map();
  for (const a of answers) {
    const label = map[a.label] || a.label;
    const cur = byName.get(label);
    if (cur) cur.visitors += a.visitors; else byName.set(label, { label, visitors: a.visitors });
  }
  return [...byName.values()].sort((x, y) => y.visitors - x.visitors);
}
