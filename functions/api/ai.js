// Crear o editar una lander con IA (Claude). Requiere contraseña y el secreto ANTHROPIC_API_KEY.
//   POST {mode:'create', prompt, name?, base_slug?, language?} → genera una lander nueva
//   POST {mode:'edit', prompt, html}                          → aplica cambios a un HTML
// La respuesta es el stream de la API de Claude (Server-Sent Events) tal cual: el dashboard va
// juntando el texto y muestra el progreso. El HTML final NO se guarda aquí; el dashboard lo guarda.
import { all } from '../../lib/db.js';
import { json, readBody, checkAuth } from '../../lib/http.js';

const MODEL = 'claude-opus-5-6';
const MAX_PROMPT = 4000;
const MAX_HTML = 300 * 1024;

const SYSTEM = `Eres un experto en landing pages tipo quiz para campañas pay-per-call (seguros de gastos finales, Medicare, ACA, auto, etc.) dirigidas a público hispano en EE. UU.
Escribes páginas que convierten: titulares claros, pocas preguntas de un clic, urgencia honesta, botón de llamada grande. Diseño mobile-first, limpio y confiable.

Responde SOLO con el documento HTML completo, empezando con <!DOCTYPE html> y terminando con </html>. Nada de explicaciones, nada de bloques de código markdown.

Reglas obligatorias para que el tracker mida el embudo (no las rompas nunca):
1. Cada paso del quiz (incluida la pantalla final de llamada) es un contenedor con data-qt-step="Nombre" único y claro, en orden: "Pregunta 1", "Pregunta 2"…, "Pantalla de llamada". No pongas data-qt-step en pantallas de carga o transición.
2. Todos los pasos existen en el HTML desde el inicio. Los que no se ven se ocultan SOLO con display:none (por ejemplo .step{display:none} .step.active{display:block}). Nunca ocultar con opacity, visibility, transform, height:0 ni fuera de pantalla. Nunca crear pasos con JavaScript (nada de innerHTML para montar pasos).
3. Cada respuesta es un <button> o <a> real con data-qt-label="Respuesta corta" (sin emojis), dentro del contenedor de su paso. Nada de <div onclick>.
4. El botón de llamada es un <a href="tel:+1..."> real dentro del paso final. Si no te dan número usa +18005550100 y no lo inventes "real".
5. No uses stopPropagation() en los clics, no uses localStorage.clear(), no recargues ni cambies de página entre pasos.
6. NO agregues el script del tracker (t.js) ni pixeles ni scripts de Ringba: se agregan solos al publicar.
7. Todo en un solo archivo: CSS y JS dentro del HTML. Puedes usar Google Fonts. No uses imágenes externas inventadas; usa emojis, SVG en línea o CSS.
8. Textos en el idioma que se pida (por defecto español neutro). Incluye un pie de página corto con aviso legal genérico ("Este sitio no está afiliado al gobierno…") cuando aplique a seguros.`;

function userMessage(b, base) {
  const lang = b.language && b.language !== 'es' ? `\nIdioma de la página: ${b.language}.` : '';
  if (b.mode === 'edit') {
    return `Este es el HTML actual de la lander:\n\n<html_actual>\n${b.html}\n</html_actual>\n\nAplica estos cambios y devuelve el HTML completo actualizado, sin cambiar nada más de lo necesario:\n${b.prompt}${lang}`;
  }
  const ref = base ? `\n\nUsa esta lander que ya funciona como referencia de estructura, estilo y tono (no la copies textual si la oferta es otra):\n\n<lander_referencia>\n${base}\n</lander_referencia>` : '';
  return `Crea una lander tipo quiz${b.name ? ` llamada "${b.name}"` : ''}.\n\nLo que quiero:\n${b.prompt}${lang}${ref}`;
}

export async function onRequest({ request, env }) {
  const denied = checkAuth(request, env);
  if (denied) return denied;
  if (request.method !== 'POST') return json({ error: 'Solo POST' }, 405);
  if (!env.ANTHROPIC_API_KEY) {
    return json({ error: 'Falta configurar la clave de la API de Claude: en Cloudflare → Pages → Settings → Variables and Secrets agrega el secreto ANTHROPIC_API_KEY y vuelve a desplegar.' }, 400);
  }
  const b = (await readBody(request)) || {};
  b.prompt = String(b.prompt || '').trim().slice(0, MAX_PROMPT);
  if (!b.prompt) return json({ error: 'Describe qué quieres que haga la IA' }, 400);
  if (b.mode === 'edit') {
    b.html = String(b.html || '');
    if (!b.html.trim()) return json({ error: 'La lander no tiene HTML para editar todavía' }, 400);
    if (b.html.length > MAX_HTML) return json({ error: 'El HTML es demasiado grande para editarlo con IA (máx. 300 KB)' }, 400);
  } else b.mode = 'create';

  let base = null;
  if (b.mode === 'create' && b.base_slug) {
    const [r] = await all(env, `SELECT html FROM landers WHERE slug = ?1`, [String(b.base_slug)]);
    if (r?.html) base = String(r.html).slice(0, MAX_HTML);
  }

  const upstream = await fetch(`${env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com'}/v1/messages`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': env.ANTHROPIC_API_KEY,
      'anthropic-version': '2026-10-21',
      // Si la IA rechaza el pedido por seguridad, la API lo reintenta sola con otro modelo
      'anthropic-beta': 'server-side-fallback-2026-07-01',
    },
    body: JSON.stringify({
      model: env.AI_MODEL || MODEL,
      max_tokens: 64000,
      stream: true,
      thinking: { type: 'adaptive' },
      output_config: { effort: 'medium' },
      fallbacks: 'default',
      system: SYSTEM,
      messages: [{ role: 'user', content: userMessage(b, base) }],
    }),
  });

  if (!upstream.ok) {
    const data = await upstream.json().catch(() => ({}));
    const msg = data?.error?.message || `La API de Claude respondió ${upstream.status}`;
    const human = upstream.status === 401 ? 'La clave ANTHROPIC_API_KEY no es válida' :
      upstream.status === 429 ? 'La API de Claude está ocupada o llegaste al límite. Intenta en un minuto.' :
      upstream.status === 529 ? 'La API de Claude está saturada. Intenta en un minuto.' : msg;
    return json({ error: human }, 502);
  }

  // Se pasa el stream tal cual al navegador
  return new Response(upstream.body, {
    headers: { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}
