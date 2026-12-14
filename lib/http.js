export function json(data, status = 200, headers = {}) {
  if (data === null || data === undefined) return new Response(null, { status, headers });
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers },
  });
}

export async function readBody(request) {
  try { return JSON.parse(await request.text()); } catch { return null; }
}

function sameText(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// Devuelve una respuesta de error si la contraseña no es válida; si es válida, null
export function checkAuth(request, env) {
  const pass = env.DASHBOARD_PASSWORD;
  if (!pass) return json({ error: 'Falta configurar DASHBOARD_PASSWORD (Pages → Settings → Variables and Secrets) y volver a desplegar.' }, 500);
  if (!sameText(request.headers.get('x-pass') || '', pass)) return json({ error: 'Contraseña incorrecta' }, 401);
  return null;
}
