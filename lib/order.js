// Orden de los pasos de cada lander, comparando dentro de la misma persona.
//
// Antes se ordenaba por el promedio de t (ms desde que cargó la página) de cada paso, pero eso
// mezcla gente distinta: los que abandonan en la pregunta 2 suelen ser más lentos (pestaña en
// segundo plano, se distraen) y suben el promedio de ese paso por encima del de la pantalla
// siguiente, que solo ven los rápidos. Así la "Pantalla de llamada" podía salir antes que la
// "Pregunta 2".
//
// Ahora, en cada pageview se mira qué paso vio primero esa persona. Para cada par de pasos (A, B)
// gana el que va antes en la mayoría de las visitas que vieron los dos. Se ordena por cantidad de
// pares ganados; los empates (pasos que nunca se vieron juntos) se ordenan por visitantes
// (el embudo se achica) y después por t mediano aproximado (promedio).
import { all } from './db.js';

// where/params: filtro sobre events (sin el filtro de tipo); step: SQL del nombre del paso (lib/steps.js). Devuelve { lander: { step: score } }
export async function stepPairs(env, where, params, step = 'step') {
  const rows = await all(env, `WITH f AS (
      SELECT lander, pv, ${step} AS step, MIN(t) AS t FROM events
      WHERE ${where} AND type IN ('seen', 'click') AND step IS NOT NULL AND pv IS NOT NULL AND t IS NOT NULL
      GROUP BY lander, pv, ${step})
    SELECT a.lander AS lander, a.step AS a, b.step AS b, COUNT(*) AS n
    FROM f a JOIN f b ON a.lander = b.lander AND a.pv = b.pv AND a.t < b.t
    GROUP BY a.lander, a.step, b.step`, params);
  const before = {}; // before[lander][a][b] = visitas en que a se vio antes que b
  for (const r of rows) (((before[r.lander] ||= {})[r.a] ||= {})[r.b] = +r.n || 0);
  return before;
}

// steps: [{ name, visitors, avgT }] de una lander; before: stepPairs(...)[lander]
export function sortSteps(steps, before = {}) {
  const w = (a, b) => (before[a] && before[a][b]) || 0;
  const score = {};
  for (const s of steps) {
    score[s.name] = 0;
    for (const o of steps) if (o !== s) score[s.name] += Math.sign(w(s.name, o.name) - w(o.name, s.name));
  }
  return steps.slice().sort((x, y) => (score[y.name] - score[x.name]) || (y.visitors - x.visitors) || (x.avgT - y.avgT));
}

// Quita las pantallas automáticas (ej. "Cargando"): las que no son la última, nadie hizo clic
// en ellas (ni respuesta ni teléfono) y aun así la gente pasó a la siguiente. No son un paso
// del quiz, así que no cuentan como Paso N. steps ya ordenados, con { visitors, clicked }.
export function dropAuto(steps) {
  return steps.filter((s, i) => i === steps.length - 1 || +s.clicked > 0 || !(+steps[i + 1].visitors > 0));
}
