// Embudo de una lander: visitas → cada paso → clic en llamar
import { all } from '../../lib/db.js';
import { json, checkAuth } from '../../lib/http.js';
import { renameAnswers, parseLabels } from '../../lib/labels.js';
import { parseStepNames, stepSql, joinLabels } from '../../lib/steps.js';
import { stepPairs, sortSteps, dropAuto } from '../../lib/order.js';

export async function onRequest({ request, env }) {
  const denied = checkAuth(request, env);
  if (denied) return denied;

  const sp = new URL(request.url).searchParams;
  const lander = sp.get('lander');
  const campaign = sp.get('campaign');
  if (!lander) return json({ error: 'Falta lander' }, 400);

  const start = sp.get('from') ? new Date(sp.get('from')) : new Date('2000-01-01');
  const end = sp.get('to') ? new Date(sp.get('to')) : new Date(Date.now() + 86400000);
  if (isNaN(start) || isNaN(end)) return json({ error: 'Fechas inválidas' }, 400);

  const params = [lander, start.toISOString(), end.toISOString()];
  let where = `lander = ?1 AND ts >= ?2 AND ts < ?3`;
  if (campaign) {
    if (campaign === '(sin campaña)') where += ` AND campaign IS NULL`;
    else { params.push(campaign); where += ` AND campaign = ?4`; }
  }

  try {
    const [meta] = await all(env, `SELECT labels, step_names FROM landers WHERE slug = ?1`, [lander]);
    const joined = parseStepNames(meta && meta.step_names); // pasos renombrados que se muestran juntos
    const q = stepSql({ [lander]: joined }, params);
    const [totals, steps, labels, campaigns, pairs] = await Promise.all([
      all(env, `SELECT
          COUNT(DISTINCT CASE WHEN type = 'view' THEN vid END) AS visitors,
          SUM(CASE WHEN type = 'view' THEN 1 ELSE 0 END) AS pageviews,
          COUNT(DISTINCT CASE WHEN type = 'call' THEN vid END) AS calls
        FROM events WHERE ${where}`, params),
      // Cada paso = personas que lo vieron o hicieron clic dentro de él
      all(env, `SELECT ${q.step} AS step, COUNT(DISTINCT CASE WHEN type IN ('seen', 'click') THEN vid END) AS visitors,
          AVG(CASE WHEN type IN ('seen', 'click') THEN t END) AS avg_t,
          COUNT(DISTINCT CASE WHEN type = 'click' THEN vid END) AS answered,
          COUNT(DISTINCT CASE WHEN type IN ('click', 'call') THEN vid END) AS clicked
        FROM events WHERE ${where} AND type IN ('seen', 'click', 'call') AND step IS NOT NULL
        GROUP BY ${q.step}`, q.params),
      all(env, `SELECT ${q.step} AS step, label, COUNT(DISTINCT vid) AS visitors
        FROM events WHERE ${where} AND type = 'click' AND step IS NOT NULL
        GROUP BY ${q.step}, label ORDER BY visitors DESC`, q.params),
      all(env, `SELECT DISTINCT COALESCE(campaign, '(sin campaña)') AS c
        FROM events WHERE lander = ?1 ORDER BY c LIMIT 100`, [lander]),
      stepPairs(env, where, q.params, q.step),
    ]);
    const names = joinLabels(parseLabels(meta && meta.labels), joined); // nombres nuevos de respuestas (Editar textos)

    const t = totals[0] || {};
    const stages = dropAuto(sortSteps(steps.filter((s) => +s.visitors)
      .map((s) => ({
        name: s.step,
        visitors: +s.visitors,
        answered: +s.answered || 0, // personas que hicieron clic en alguna respuesta de este paso
        clicked: +s.clicked || 0, // respuesta o teléfono
        avgT: +s.avg_t || 0,
        answers: renameAnswers(s.step, labels.filter((l) => l.step === s.step).map((l) => ({ label: l.label, visitors: +l.visitors })), names),
      })), pairs[lander])); // orden y pantallas automáticas: ver lib/order.js

    return json({
      visitors: +t.visitors || 0,
      pageviews: +t.pageviews || 0,
      calls: +t.calls || 0,
      stages,
      joined,
      campaigns: campaigns.map((c) => c.c),
    });
  } catch (err) {
    console.error(err);
    return json({ error: err.message }, 500);
  }
}
