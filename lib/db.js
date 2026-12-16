// Base de datos D1 (conectada al proyecto con el nombre DB)
let ready = false;

const ISO_NOW = `(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`;

async function getDB(env) {
  if (!env.DB) throw new Error('Falta conectar la base D1 con el nombre DB (Pages → Settings → Bindings) y volver a desplegar.');
  if (!ready) {
    // Crea las tablas la primera vez (no hace falta correr SQL a mano)
    await env.DB.batch([
      env.DB.prepare(`CREATE TABLE IF NOT EXISTS landers (
        slug TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT ${ISO_NOW}
      )`),
      env.DB.prepare(`CREATE TABLE IF NOT EXISTS events (
        id INTEGER PRIMARY KEY,
        lander TEXT NOT NULL,
        vid TEXT NOT NULL,
        pv TEXT,
        type TEXT NOT NULL,
        step TEXT,
        label TEXT,
        t INTEGER,
        campaign TEXT,
        qs TEXT,
        ts TEXT NOT NULL DEFAULT ${ISO_NOW}
      )`),
      env.DB.prepare(`CREATE INDEX IF NOT EXISTS events_lander_ts ON events (lander, ts)`),
    ]);
    // Columnas agregadas después (solo aditivo). Si ya existe, SQLite da error y se ignora.
    try { await env.DB.prepare(`ALTER TABLE landers ADD COLUMN tag TEXT`).run(); } catch (e) {}
    ready = true;
  }
  return env.DB;
}

// Consulta que devuelve filas
export async function all(env, sql, params = []) {
  const db = await getDB(env);
  const r = await db.prepare(sql).bind(...params).all();
  return r.results || [];
}

// Varias escrituras juntas: [[sql, params], ...]
export async function batch(env, statements) {
  const db = await getDB(env);
  return db.batch(statements.map(([sql, params]) => db.prepare(sql).bind(...(params || []))));
}
