// Reporte de todas las landers (tipo "reporting" de Meta): una fila por lander
// (o por lander + campaña) con visitas, cada paso y clics en llamar.
import { all } from '../../lib/db.js';
import { json, checkAuth } from '../../lib/http.js';
import { parseStepNames, stepSql } from '../../lib/steps.js';
import { stepPairs, sortSteps, dropAuto } from '../../lib/order.js';

export async function onRequest({ request, env }) {
  const denied = checkAuth(request, env);
  if (denied) return denied;

  const sp = new URL(request.url).searchParams;
  const byCampaign = sp.get('by') === 'campaign';
  const start = sp.get('from') ? new Date(sp.get('from')) : new Date('2000-01-01');
  const end = sp.get('to') ? new Date(sp.get('to')) : new Date(Date.now() + 86400000);
  if (isNaN(start) || isNaN(end)) return json({ error: 'Fechas inválidas' }, 400);

  const params = [start.toISOString(), end.toISOString()];
  const where = `ts >= ?1 AND ts < ?2`;
  const camp = byCampaign ? `COALESCE(campaign, '(sin campaña)')` : `''`;

  try {
    const landers = await all(env, `SELECT slug, name, created_at, tag, step_names FROM landers ORDER BY created_at DESC`);
    const q = stepSql(Object.fromEntries(landers.map((l) => [l.slug, parseStepNames(l.step_names)])), params);
    const [totals, steps, pairs] = await Promise.all([
      all(env, `SELECT lander, ${camp} AS campaign,
          COUNT(DISTINCT CASE WHEN type = 'view' THEN vid END) AS visitors,
          COUNT(DISTINCT CASE WHEN type = 'call' THEN vid END) AS calls
        FROM events WHERE ${where} GROUP BY lander, ${camp}`, params),
      // Cada paso: visitors = personas que lo vieron o hicieron clic dentro de él (igual que /api/stats);
      // clicked = personas que hicieron clic en algo de ese paso (una respuesta o el teléfono)
      all(env, `SELECT lander, ${camp} AS campaign, ${q.step} AS step,
          COUNT(DISTINCT CASE WHEN type IN ('seen', 'click') THEN vid END) AS visitors,
          COUNT(DISTINCT CASE WHEN type IN ('click', 'call') THEN vid END) AS clicked,
          SUM(CASE WHEN type IN ('seen', 'click') THEN t END) AS sum_t,
          COUNT(CASE WHEN type IN ('seen', 'click') THEN t END) AS n_t
        FROM events WHERE ${where} AND type IN ('seen', 'click', 'call') AND step IS NOT NULL
        GROUP BY lander, ${camp}, ${q.step}`, q.params),
      stepPairs(env, where, q.params, q.step),
    ]);

    // Orden de los pasos por lander (toda la lander junta, así todas sus campañas muestran los
    // pasos en el mismo orden). Ver lib/order.js.
    const agg = {};
    for (const s of steps) {
      if (!+s.visitors) continue;
      const o = ((agg[s.lander] ||= {})[s.step] ||= { name: s.step, visitors: 0, clicked: 0, sum: 0, n: 0 });
      o.visitors += +s.visitors; o.clicked += +s.clicked || 0; o.sum += +s.sum_t || 0; o.n += +s.n_t || 0;
    }
    const stepNames = {};
    for (const [lander, m] of Object.entries(agg)) {
      const list = Object.values(m).map((o) => ({ name: o.name, visitors: o.visitors, clicked: o.clicked, avgT: o.n ? o.sum / o.n : 0 }));
      stepNames[lander] = dropAuto(sortSteps(list, pairs[lander])).map((o) => o.name);
    }

    const names = Object.fromEntries(landers.map((l) => [l.slug, l.name]));
    const tags = Object.fromEntries(landers.map((l) => [l.slug, l.tag || null]));
    const rows = totals
      .filter((t) => names[t.lander] !== undefined)
      .map((t) => {
        const mine = steps.filter((s) => s.lander === t.lander && s.campaign === t.campaign);
        return {
          slug: t.lander,
          name: names[t.lander],
          tag: tags[t.lander],
          campaign: byCampaign ? t.campaign : null,
          visitors: +t.visitors || 0,
          calls: +t.calls || 0,
          steps: (stepNames[t.lander] || []).map((name) => {
            const m = mine.find((s) => s.step === name);
            return { name, visitors: +m?.visitors || 0, clicked: +m?.clicked || 0 };
          }),
        };
      });

    // Landers sin datos en el periodo también aparecen (en cero), salvo en el desglose por campaña
    if (!byCampaign) {
      for (const l of landers) {
        if (!rows.some((r) => r.slug === l.slug)) rows.push({ slug: l.slug, name: l.name, tag: l.tag || null, campaign: null, visitors: 0, calls: 0, steps: [] });
      }
    }

    return json({ rows });
  } catch (err) {
    console.error(err);
    return json({ error: err.message }, 500);
  }
}
