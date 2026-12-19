# Quiz Step Tracker

Tracker propio de embudos para landers tipo quiz (ConvertPRO Digital).
Mide visitas → cada paso del quiz → clic en llamar, por lander y por campaña.
Las llamadas reales NO se miden aquí (eso va por Ringba → ClickFlare).

## Infraestructura
- Cloudflare Pages, proyecto `quizsteptracker` → https://quizsteptracker.pages.dev
- Repo de GitHub conectado: cada push a `main` se publica solo en 1–2 min.
- Base de datos: Cloudflare D1 `lander-tracker`, conectada con el binding `DB`.
- Secreto `DASHBOARD_PASSWORD` (contraseña del dashboard, header `x-pass`).
- Sin build: la carpeta de salida es `public/`. Sin dependencias npm.

## Estructura
- `public/index.html`: dashboard (HTML + JS vanilla, en español).
- `public/t.js`: script que se pega en cada lander. Manda eventos con sendBeacon (text/plain, sin preflight). Para ahorrar filas en D1, `seen`/`click`/`call` se mandan una sola vez por sesión del navegador (sessionStorage `qt_sent:*`) por tipo+paso+respuesta; `view` siempre se manda.
- `public/_headers`: cache y CORS de t.js.
- `functions/api/collect.js`: POST público que recibe eventos (filtra bots y descarta eventos de landers que no existen en la tabla `landers`).
- `functions/api/landers.js`: GET/POST/PATCH/DELETE de landers (requiere contraseña). `PATCH ?slug=X {name, tag}` cambia el nombre y/o la etiqueta (el slug no cambia). `DELETE ?slug=X&only=data` borra solo los eventos y deja la lander; sin `only` borra la lander completa.
- `functions/api/stats.js`: embudo de una lander (requiere contraseña).
- `functions/api/report.js`: reporte de todas las landers, una fila por lander o por lander+campaña (`?by=campaign`).
- `lib/db.js`: acceso a D1; crea las tablas solo si no existen.
- `lib/http.js`: helpers de respuesta y auth.

## Modelo de datos (SQLite / D1)
- `landers(slug PK, name, created_at, tag)` (tag = etiqueta para agrupar, agregada con ALTER TABLE)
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
