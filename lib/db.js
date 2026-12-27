// Base de datos D1 (conectada al proyecto con el nombre DB)
let ready = false;

const ISO_NOW = `(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`;

// Columnas de landers agregadas después de crear la tabla
const LANDER_COLUMNS = [
  ['tag', 'TEXT'],          // etiqueta para agrupar
  // Builder de landers (páginas que sirve el propio tracker)
  ['built', 'INTEGER'],     // 1 = creada en el builder
  ['domain', 'TEXT'],       // ej. segurofinal.com
  ['path', 'TEXT'],         // extensión sin "/" inicial; '' = raíz del dominio
  ['html', 'TEXT'],         // la página completa
  ['head_code', 'TEXT'],    // código extra dentro del <head>
  ['body_start', 'TEXT'],   // código extra al inicio del <body>
  ['body_end', 'TEXT'],     // código extra al final del <body>
  ['status', 'TEXT'],       // 'draft' | 'published'
  ['ai', 'INTEGER'],        // 1 = generada con IA
  ['updated_at', 'TEXT'],
  ['labels', 'TEXT'],       // JSON {paso: {respuesta: "nombre que se muestra"}} (ver lib/labels.js)
  ['step_names', 'TEXT'],   // JSON {paso viejo: paso que se muestra} (ver lib/steps.js)
];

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
    // Columnas agregadas después (solo aditivo). Se revisa cuáles faltan con una sola consulta
    // para no hacer un ALTER que falla por cada columna en cada arranque.
    const have = new Set(((await env.DB.prepare(`PRAGMA table_info(landers)`).all()).results || []).map((c) => c.name));
    const missing = LANDER_COLUMNS.filter(([name]) => !have.has(name));
    for (const [name, type] of missing) {
      try { await env.DB.prepare(`ALTER TABLE landers ADD COLUMN ${name} ${type}`).run(); } catch (e) {}
    }
    await env.DB.batch([
      // Builder: una misma URL (dominio + extensión) solo puede tener una lander
      env.DB.prepare(`CREATE UNIQUE INDEX IF NOT EXISTS landers_url ON landers (domain, path)`),
      env.DB.prepare(`CREATE TABLE IF NOT EXISTS domains (
        name TEXT PRIMARY KEY,
        status TEXT,
        detail TEXT,
        created_at TEXT NOT NULL DEFAULT ${ISO_NOW},
        checked_at TEXT
      )`),
      // Imágenes que subes desde el editor visual (se sirven en /img/ID.ext en todos los dominios)
      env.DB.prepare(`CREATE TABLE IF NOT EXISTS assets (
        id TEXT PRIMARY KEY,
        mime TEXT NOT NULL,
        data BLOB NOT NULL,
        bytes INTEGER,
        created_at TEXT NOT NULL DEFAULT ${ISO_NOW}
      )`),
    ]);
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
