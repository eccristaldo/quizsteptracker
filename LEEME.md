# Lander Tracker (Cloudflare Pages + D1)

Embudo por lander: Visitas → cada paso del quiz → clic en llamar.

## Subirlo a Cloudflare (una sola vez)

1. **GitHub:** crea un repo privado (ej. `lander-tracker`) y sube el contenido de esta carpeta
   (Add file → Upload files). Las carpetas `functions`, `lib` y `public` tienen que quedar en la raíz del repo.
2. **Base de datos:** en Cloudflare → **Storage & Databases → D1 → Create**. Nombre: `lander-tracker`.
3. **Proyecto:** **Workers & Pages → Create → Pages → Connect to Git** → elige el repo.
   - Framework preset: **None**
   - Build command: vacío (si te obliga a poner algo: `exit 0`)
   - Build output directory: **`public`**
   - Deploy.
4. **Conectar la base:** en el proyecto → **Settings → Bindings → Add → D1 database**.
   Variable name: **`DB`** (exacto, en mayúsculas) → elige `lander-tracker` → Save.
5. **Contraseña:** **Settings → Variables and Secrets → Add** → tipo *Secret*,
   nombre **`DASHBOARD_PASSWORD`**, valor: la contraseña que quieras.
6. **Volver a desplegar** para que tome los pasos 4 y 5: **Deployments → … → Retry deployment**.
7. Abre `https://TU-PROYECTO.pages.dev`, entra con tu contraseña y crea tu primera lander.
   Las tablas se crean solas.

Opcional: **Custom domains** → usa un subdominio tuyo, ej. `t.tudominio.com`.

## Actualizaciones

Cada cambio que se sube al repo se publica solo en 1–2 minutos. Los datos no se tocan.
Si algo sale mal: **Deployments** → elige uno anterior → **Rollback**.

## Usarlo en cada lander

1. En el dashboard: escribe el nombre → **+ Crear** → **Copiar** el script.
2. Pégalo en el `<head>` de la lander.
3. En quizzes (las que hace Claude ya lo traen):
   - `data-qt-step="Pregunta 1"` en cada panel/paso. Sirve para cualquier cantidad de preguntas;
     cada paso necesita un nombre distinto.
   - `data-qt-label="Sí"` en cada botón de respuesta.
4. Para no contarte a ti mismo: abre la lander una vez con `?qt_ignore=1` (se recuerda en ese navegador). `?qt_ignore=0` lo desactiva.

Qué cuenta solo: visitas, clics en botones/links, clics en links `tel:` (aunque Ringba cambie el número) clics en el botón con `data-qt-cta` (CTA final de landers lead gen, cuenta igual que una llamada) y `utm_campaign` de la URL para filtrar por campaña.
Qué NO cuenta: llamadas reales conectadas (eso sigue en Ringba → ClickFlare).
