// Imágenes del editor visual. POST con el archivo en el body (Content-Type: image/...).
// Se guardan en D1 (tabla assets) para no tener que activar nada más en Cloudflare,
// y se sirven en /img/ID.ext desde cualquier dominio (ver functions/[[path]].js).
import { batch } from '../../lib/db.js';
import { json, checkAuth } from '../../lib/http.js';
import { IMG_TYPES, MAX_IMG, looksLike } from '../../lib/images.js';


function newId() {
  const a = 'abcdefghijkmnpqrstuvwxyz23456789', r = crypto.getRandomValues(new Uint8Array(14));
  return [...r].map((x) => a[x % a.length]).join('');
}

export async function onRequest({ request, env }) {
  const denied = checkAuth(request, env);
  if (denied) return denied;
  if (request.method !== 'POST') return json({ error: 'Método no permitido' }, 405);
  try {
    const type = (request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!IMG_TYPES[type]) return json({ error: 'Formato no permitido. Usa JPG, PNG, WebP o GIF.' }, 400);
    const buf = new Uint8Array(await request.arrayBuffer());
    if (!buf.length) return json({ error: 'La imagen está vacía' }, 400);
    if (buf.length > MAX_IMG) return json({ error: 'La imagen es demasiado pesada (máx. 1.8 MB). Usa una más chica.' }, 400);
    if (!looksLike(type, buf)) return json({ error: 'El archivo no parece una imagen válida' }, 400);
    const id = newId();
    await batch(env, [[`INSERT INTO assets (id, mime, data, bytes) VALUES (?1, ?2, ?3, ?4)`, [id, type, buf, buf.length]]]);
    return json({ url: `/img/${id}.${IMG_TYPES[type]}`, bytes: buf.length }, 201);
  } catch (err) {
    console.error(err);
    return json({ error: err.message }, 500);
  }
}
