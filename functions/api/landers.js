// Lista, crea, edita (PATCH ?slug=X {tag}) y borra landers (DELETE ?only=data borra solo los eventos)
import { all, batch } from '../../lib/db.js';
import { json, readBody, checkAuth } from '../../lib/http.js';

function slugify(name) {
  const base = String(name).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'lander';
  return `${base}-${Math.random().toString(36).slice(2, 6)}`;
}

export async function onRequest({ request, env }) {
  const denied = checkAuth(request, env);
  if (denied) return denied;
  try {
    if (request.method === 'GET') {
      const rows = await all(env, `
        SELECT l.slug, l.name, l.created_at, l.tag,
          COUNT(DISTINCT CASE WHEN e.type = 'view' THEN e.vid END) AS visits,
          COUNT(DISTINCT CASE WHEN e.type = 'call' THEN e.vid END) AS calls
        FROM landers l
        LEFT JOIN events e ON e.lander = l.slug
          AND e.ts > strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-7 days')
        GROUP BY l.slug, l.name, l.created_at, l.tag
        ORDER BY l.created_at DESC`);
      return json(rows.map((r) => ({ ...r, visits: +r.visits, calls: +r.calls })));
    }
    if (request.method === 'POST') {
      const b = await readBody(request);
      const name = String(b?.name || '').trim().slice(0, 80);
      if (!name) return json({ error: 'Ponle un nombre a la lander' }, 400);
      const slug = slugify(name);
      await batch(env, [[`INSERT INTO landers (slug, name) VALUES (?1, ?2)`, [slug, name]]]);
      return json({ slug, name }, 201);
    }
    if (request.method === 'PATCH') {
      const slug = new URL(request.url).searchParams.get('slug');
      if (!slug) return json({ error: 'Falta slug' }, 400);
      const b = await readBody(request);
      const tag = String(b?.tag ?? '').trim().slice(0, 40) || null;
      await batch(env, [[`UPDATE landers SET tag = ?1 WHERE slug = ?2`, [tag, slug]]]);
      return json({ slug, tag });
    }
    if (request.method === 'DELETE') {
      const sp = new URL(request.url).searchParams;
      const slug = sp.get('slug');
      if (!slug) return json({ error: 'Falta slug' }, 400);
      // only=data → borra solo los datos trackeados; la lander y su script siguen funcionando
      if (sp.get('only') === 'data') {
        const [r] = await batch(env, [[`DELETE FROM events WHERE lander = ?1`, [slug]]]);
        return json({ deleted: r?.meta?.changes ?? 0 });
      }
      await batch(env, [
        [`DELETE FROM events WHERE lander = ?1`, [slug]],
        [`DELETE FROM landers WHERE slug = ?1`, [slug]],
      ]);
      return json(null, 204);
    }
    return json({ error: 'Método no permitido' }, 405);
  } catch (err) {
    console.error(err);
    return json({ error: err.message }, 500);
  }
}
