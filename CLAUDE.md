# Quiz Step Tracker

Tracker propio de embudos para landers tipo quiz (ConvertPRO Digital).
Mide visitas → cada paso del quiz → clic en llamar, por lander y por campaña.
Las llamadas reales NO se miden aquí (eso va por Ringba → ClickFlare).

## Infraestructura
- Cloudflare Pages, proyecto `quizsteptracker` → https://quizsteptracker.pages.dev
- Repo de GitHub conectado: cada push a `main` se publica solo en 1–2 min.
- Base de datos: Cloudflare D1 `lander-tracker`, conectada con el binding `DB`.
- Secreto `DASHBOARD_PASSWORD` (contraseña del dashboard, header `x-pass`).
- Builder (opcionales): `OPENAI_API_KEY` (crear/editar con IA, modelo `gpt-6.2-sol`; cambiar con `AI_MODEL`), `CF_API_TOKEN` (Pages: Edit + DNS: Edit) y `CF_ACCOUNT_ID` (conectar dominios solos). `CF_PAGES_PROJECT` (por defecto `quizsteptracker`), `AI_MODEL`, `DASHBOARD_HOST` y `OPENAI_BASE_URL` (solo pruebas) también se pueden definir.
- Sin build: la carpeta de salida es `public/`. Sin dependencias npm.

## Estructura
- `public/index.html`: dashboard (HTML + JS vanilla, en español).
- `public/builder.js`: vistas del builder (lista, crear con IA, editor, código, dominios). Usa las funciones globales de index.html. El nombre se cambia con clic en el título del editor (guarda solo el nombre, con `PATCH /api/landers`) o con el lápiz de la lista.
- `public/visual-edit.js`: pestaña "Editor visual" del builder (parte del dashboard). Lee la lander con DOMParser (la "fuente"), numera cada elemento con `data-ve` (solo mientras edita) y muestra una copia sin scripts en un iframe sandbox. Repite en la fuente cada cambio que avisa la vista previa (texto, mover, insertar imagen/texto, duplicar, borrar, estilo). Tamaños y espacios se guardan por dispositivo y colores/formato para los dos, en `<style id="ve-css" data-rules="{…}">` con selectores `[data-qs="…"]` (`a` = los dos, `m` = hasta 767px, `d` = 768px o más). El selector de pantallas incluye las hermanas de los pasos aunque no tengan `data-qt-step` (ej. la de carga, que a propósito no cuenta como paso). No deja borrar ni duplicar pantallas. El botón final (`tel:` o `data-qt-cta`) se puede agregar ("Botón final"), cambiar de tipo/link/teléfono, ocultar y borrar; si la lander queda sin ninguno, avisa. Al duplicar, el `data-qt-label` de la copia termina en " 2". Si cambias el texto de un botón, no cambia su `data-qt-label`: se guarda el nombre nuevo en `landers.labels` y `stats.js` lo muestra, sumando los clics del nombre viejo (`lib/labels.js`).
- `public/ve-frame.js`: script que corre dentro de la vista previa del editor visual (selección, manijas para arrastrar, formato con execCommand). Su numerado `number()` tiene que ser igual a `veNumber()` de visual-edit.js.
- `functions/api/assets.js`: subir imágenes del editor (POST, body = archivo; JPG/PNG/WebP/GIF, máx. 1.8 MB, sin SVG). Se guardan en D1 (tabla `assets`) y se sirven en `/img/ID.ext` en todos los dominios desde `functions/[[path]].js`.
- `functions/[[path]].js`: sirve las landers del builder. En dominios propios busca por dominio + extensión; en `*.pages.dev`/localhost solo atiende `/l/SLUG` (aislada con CSP sandbox) y lo demás pasa al dashboard con `next()`. Un host que no es del builder (no está en `domains` ni en `landers.domain`) también pasa con `next()`. `/t.js` y `/img/*` se sirven en todos los dominios y el tracker se inyecta como `<script src="/t.js">` (mismo dominio).
- `functions/api/builder.js`: landers del builder (GET lista / ?slug, POST, POST ?duplicate=, PUT). Borrar = `DELETE /api/landers`.
- `functions/api/domains.js`: dominios (GET, GET ?check=, POST, DELETE). Con `CF_API_TOKEN` los agrega al proyecto de Pages y crea el CNAME si el nombre no tiene registro (nunca pisa uno existente).
- `functions/api/ai.js`: proxy de streaming a la Responses API de OpenAI (raw fetch, sin SDK por la regla de cero dependencias).
  - Ringba: la IA lo agrega dentro del HTML solo si le dan el pool, cargado una vez y solo al mostrar la pantalla de llamada, y lo conserva al editar. El editor avisa si una lander con `tel:` no tiene Ringba o si está en "Código extra" (ahí carga al abrir la página).
- `lib/labels.js`: nombres de respuesta que se muestran en el embudo (`landers.labels` = JSON `{paso: {nombre_enviado: nombre_a_mostrar}}`).
- `lib/pages.js`: armar la página final (tracker + código extra), limpiar dominio/extensión.
- `public/t.js`: script que se pega en cada lander. Manda eventos con sendBeacon (text/plain, sin preflight). Para ahorrar filas en D1, `seen`/`click`/`call` se mandan una sola vez por sesión del navegador (sessionStorage `qt_sent:*`) por tipo+paso+respuesta; `view` siempre se manda.
- `public/_headers`: cache y CORS de t.js.
- `functions/api/collect.js`: POST público que recibe eventos (filtra bots y descarta eventos de landers que no existen en la tabla `landers`).
- `functions/api/landers.js`: GET/POST/PATCH/DELETE de landers (requiere contraseña). `PATCH ?slug=X {name, tag}` cambia el nombre y/o la etiqueta (el slug no cambia). `DELETE ?slug=X&only=data` borra solo los eventos y deja la lander; sin `only` borra la lander completa.
- `functions/api/stats.js`: embudo de una lander (requiere contraseña).
- `functions/api/report.js`: reporte de todas las landers, una fila por lander o por lander+campaña (`?by=campaign`).
- `lib/db.js`: acceso a D1; crea las tablas solo si no existen.
- `lib/http.js`: helpers de respuesta y auth.

## Modelo de datos (SQLite / D1)
- `landers(slug PK, name, created_at, tag, built, domain, path, html, head_code, body_start, body_end, status, ai, updated_at, labels)`
  - columnas después de `tag` = builder (agregadas con ALTER TABLE; `built=1` = creada en el builder; `status` draft|published; `path` sin "/" inicial, '' = raíz). Índice único `(domain, path)`.
- `domains(name PK, status, detail JSON, created_at, checked_at)` (dominios del builder)
- `assets(id PK, mime, data BLOB, bytes, created_at)` (imágenes del editor visual)
- `events(id, lander, vid, pv, type, step, label, t, campaign, qs, ts)`
  - type: `view` | `seen` (paso visto en pantalla) | `click` | `call` (clic en link tel:)
  - vid = visitante (localStorage), pv = pageview, t = ms desde que cargó la página
  - ts en ISO UTC (texto), se compara con strings ISO
- Embudo: cada `step` = visitantes únicos con seen o click en ese paso; pasos ordenados por AVG(t).

## Atributos que lee t.js en las landers
- `data-lander="SLUG"` en el script tag.
- `data-qt-step="Pregunta 1"` en cada panel/paso (nombre único). Los pasos ocultos deben usar display:none.
- `data-qt-label="Sí"` en botones de respuesta.
- Links `tel:` cuentan como `call` aunque Ringba cambie el número.
- `data-qt-cta` en el botón final de landers lead gen (sin `tel:`) también lo cuenta como `call` (conversión).
- `?qt_ignore=1` en la URL excluye ese navegador del tracking; `?qt_ignore=0` lo reactiva.
- `utm_campaign` (o `campaign`) de la URL se guarda como campaña.

## Reglas al hacer cambios
- No romper el formato de eventos ni los atributos data-qt-* (ya hay landers en producción que los usan).
- Cambios de esquema: solo aditivos (ALTER TABLE ADD COLUMN / CREATE IF NOT EXISTS), nunca borrar datos.
- D1: máx. 100 parámetros por statement → para varias filas usar batch.
- UI y mensajes de error en español.
- Probar local antes de hacer push:
  `npx wrangler pages dev public --d1 DB --binding DASHBOARD_PASSWORD=test123`
  y abrir http://localhost:8788
- Commits chicos y descriptivos; avisar qué cambió antes de hacer push a `main`.
