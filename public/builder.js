// ---------- Builder de landers: crear (con IA o pegando HTML), editar, publicar y dominios ----------
// Usa las funciones del dashboard (api, esc, toast, $, view, landers, etc.) definidas en index.html.

const BICON = {
  spark: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/></svg>',
  code: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 6l-6 6 6 6M16 6l6 6-6 6"/></svg>',
  ext: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3h7v7M21 3l-9 9M19 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h5"/></svg>',
  plus: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  globe: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>',
  layers: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/></svg>',
  back: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>',
};

let bLanders = [], bDomains = { auto: false, target: '', domains: [] }, ed = null, edTab = 'config', edDirty = false;

const landerUrl = (l) => l.domain ? `https://${l.domain}/${l.path || ''}` : `${location.origin}/l/${l.slug}`;
const urlLabel = (l) => l.domain ? `${esc(l.domain)}<b>/${esc(l.path || '')}</b>` : `<span class="muted">sin dominio</span>`;
const ago = (iso) => {
  if (!iso) return '—';
  const s = (Date.now() - new Date(iso)) / 1000;
  if (s < 60) return 'hace un momento';
  if (s < 3600) return `hace ${Math.round(s / 60)} min`;
  if (s < 86400) return `hace ${Math.round(s / 3600)} h`;
  const d = Math.round(s / 86400);
  return d === 1 ? 'hace 1 día' : `hace ${d} días`;
};
const statusBadge = (l) => l.status === 'published'
  ? (l.domain && !domainReady(l.domain) ? '<span class="badge wait"><i></i>Dominio pendiente</span>' : '<span class="badge on"><i></i>Publicada</span>')
  : '<span class="badge off"><i></i>Borrador</span>';
function domainReady(name) {
  const d = bDomains.domains.find((x) => x.name === name);
  return !d || d.status === 'active' || !bDomains.auto;
}

function setView(v) {
  view = v; localStorage.setItem('qt_view', v === 'editor' ? 'builder' : v);
  current = null; $('main').classList.add('wide'); renderList();
}
function leaveEditorOk() {
  return !edDirty || confirm('Tienes cambios sin guardar en la lander. ¿Salir sin guardar?');
}
window.addEventListener('beforeunload', (e) => { if (view === 'editor' && edDirty) { e.preventDefault(); e.returnValue = ''; } });

async function loadDomains() {
  try { bDomains = await api('/domains'); } catch (e) { if (e.message !== '401') throw e; }
  return bDomains;
}

// ===================== Lista de landers del builder =====================
async function showBuilder() {
  if (view === 'editor' && !leaveEditorOk()) return;
  edDirty = false;
  setView('builder');
  $('main').innerHTML = `<div class="skeleton" style="height:60px;margin-bottom:22px;max-width:420px"></div><div class="skeleton" style="height:320px"></div>`;
  await loadBuilder();
}

async function loadBuilder() {
  const main = $('main');
  try {
    await Promise.resolve(nameSaving).catch(() => {});
    [bLanders] = await Promise.all([api('/builder'), loadDomains()]);
    if (view !== 'builder') return;
    const nDom = bDomains.domains.length;
    const rows = bLanders.map((l) => `<tr data-slug="${esc(l.slug)}">
        <td><div class="lname"><div class="avatar" style="background:${colorFor(l.slug)}">${esc(initials(l.name))}</div><span>${esc(l.name)}</span>${l.ai ? `<span class="badge ai">${BICON.spark}IA</span>` : ''}</div>${l.tag ? `<span class="camp">${esc(l.tag)}</span>` : ''}</td>
        <td class="l"><span class="url">${urlLabel(l)}</span></td>
        <td class="l">${statusBadge(l)}</td>
        <td><span class="n">${fmt(l.visits)}</span></td>
        <td><span class="n">${l.visits ? pctTxt(pct(l.calls, l.visits)) : '<span class="dash">—</span>'}</span></td>
        <td style="color:var(--muted)">${ago(l.updated_at || l.created_at)}</td>
        <td><div class="row-actions">
          ${l.status === 'published' ? `<a class="btn ghost icon sm" href="${esc(landerUrl(l))}" target="_blank" rel="noopener" title="Abrir la lander">${BICON.ext}</a>` : ''}
          <button class="btn ghost icon sm" data-ren="${esc(l.slug)}" title="Cambiar nombre y etiqueta">${ICON.pencil}</button>
          <button class="btn ghost icon sm" data-dup="${esc(l.slug)}" title="Duplicar (variante A/B)">${ICON.copy}</button>
          <button class="btn ghost sm-txt" data-edit="${esc(l.slug)}">Editar</button>
        </div></td></tr>`).join('');
    main.innerHTML = `
      <div class="title-row">
        <div><h2>Builder de landers</h2><div class="id-pill"><span class="live"></span>${fmt(bLanders.length)} landers · ${fmt(nDom)} dominio${nDom === 1 ? '' : 's'}</div></div>
        <div class="filters"><button class="btn ghost" id="bPaste">${BICON.code}Pegar HTML</button><button class="btn" id="bAI">${BICON.spark}Crear con IA</button></div>
      </div>
      ${bLanders.length ? `<div class="rep-wrap"><table class="rep blist"><thead><tr><th>Lander</th><th class="l">URL</th><th class="l">Estado</th><th>Visitas 7d</th><th>Clic llamar / CTA</th><th>Editada</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
      <p class="rep-help" style="margin-top:12px">Las landers publicadas aquí ya traen el tracker puesto: sus visitas y su embudo aparecen en el reporte como cualquier otra.</p>`
      : `<div class="card"><div class="empty"><div class="ico">${BICON.spark}</div><b>Todavía no hay landers en el builder</b>Crea una con IA describiendo la oferta, o pega el HTML de una que ya tengas.<div style="display:flex;gap:8px;justify-content:center;margin-top:16px"><button class="btn ghost" id="bPaste2">${BICON.code}Pegar HTML</button><button class="btn" id="bAI2">${BICON.spark}Crear con IA</button></div></div></div>`}
      ${nDom ? '' : `<p class="rep-help" style="margin-top:12px">Para publicar en tus dominios, primero agrégalos en <a href="#" id="goDom">Dominios</a>. Mientras tanto puedes probar cada lander en su link de prueba.</p>`}`;
    const ai = () => aiCreateModal(), paste = () => newLanderModal();
    ['bAI', 'bAI2'].forEach((id) => { if ($(id)) $(id).onclick = ai; });
    ['bPaste', 'bPaste2'].forEach((id) => { if ($(id)) $(id).onclick = paste; });
    if ($('goDom')) $('goDom').onclick = (e) => { e.preventDefault(); showDomains(); };
    main.querySelectorAll('[data-edit]').forEach((b) => b.onclick = () => openEditor(b.dataset.edit));
    main.querySelectorAll('tr[data-slug] .lname').forEach((b) => b.onclick = () => openEditor(b.closest('tr').dataset.slug));
    main.querySelectorAll('[data-ren]').forEach((b) => b.onclick = async () => {
      if (await editModal(bLanders.find((l) => l.slug === b.dataset.ren))) loadBuilder();
    });
    main.querySelectorAll('[data-dup]').forEach((b) => b.onclick = () => duplicateLander(b.dataset.dup));
  } catch (e) { if (e.message !== '401') main.innerHTML = `<div class="card"><p class="err" style="margin:0">${esc(e.message)}</p></div>`; }
}

async function duplicateLander(slug) {
  try {
    await Promise.resolve(nameSaving).catch(() => {});
    const l = await api('/builder?duplicate=' + encodeURIComponent(slug), { method: 'POST', body: '{}' });
    landers = await api('/landers'); renderList();
    toast('Copia creada como borrador');
    openEditor(l.slug, 'config', true);
  } catch (e) { if (e.message !== '401') toast(e.message, true); }
}

// Campos de dominio + extensión (se usan en los modales y en el editor)
function domainOptions(selected) {
  const names = bDomains.domains.map((d) => d.name);
  if (selected && !names.includes(selected)) names.unshift(selected);
  return `<option value="">Sin dominio (solo link de prueba)</option>${names.map((n) => `<option ${n === selected ? 'selected' : ''}>${esc(n)}</option>`).join('')}`;
}
function urlFields(domain, path, idp = '') {
  return `<div class="row2">
    <div><label>Dominio</label><select class="input full" id="${idp}dom">${domainOptions(domain)}</select></div>
    <div><label>Extensión</label><div class="urlin"><span>/</span><input id="${idp}path" value="${esc(path || '')}" placeholder="ej. gastos-finales (vacío = raíz)" autocomplete="off"></div></div>
  </div>`;
}

function modalShell(html, wide) {
  const ov = document.createElement('div');
  ov.className = 'overlay';
  ov.innerHTML = `<div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true">${html}</div>`;
  document.body.appendChild(ov);
  return ov;
}

// ----- Nueva lander pegando HTML -----
async function newLanderModal() {
  await loadDomains();
  const ov = modalShell(`
    <div class="m-ico" style="background:var(--brand-soft);color:var(--brand-ink)">${BICON.code}</div>
    <h3>Nueva lander con tu HTML</h3>
    <p style="color:var(--muted)">Pega el código completo de la página. El tracker y tu código extra se agregan solos al publicar.</p>
    <div class="row2"><div><label>Nombre</label><input class="input" id="nName" maxlength="80" placeholder="Ej: Gastos Finales v3"></div>
      <div><label>Etiqueta (opcional)</label><input class="input" id="nTag" maxlength="40" placeholder="Ej: Final expense"></div></div>
    ${urlFields('', '', 'n')}
    <label>HTML de la página</label><textarea class="input code-in" id="nHtml" placeholder="<!DOCTYPE html>…"></textarea>
    <div class="actions"><button class="btn ghost" data-a="no">Cancelar</button><button class="btn" data-a="ok">Crear borrador</button></div>`, true);
  const close = () => ov.remove();
  ov.querySelector('[data-a=no]').onclick = close;
  ov.querySelector('#nName').focus();
  ov.querySelector('[data-a=ok]').onclick = async (e) => {
    const btn = e.currentTarget; btn.disabled = true;
    try {
      const l = await api('/builder', { method: 'POST', body: JSON.stringify({
        name: ov.querySelector('#nName').value, tag: ov.querySelector('#nTag').value,
        domain: ov.querySelector('#ndom').value, path: ov.querySelector('#npath').value, html: ov.querySelector('#nHtml').value,
      }) });
      close(); landers = await api('/landers'); renderList();
      toast('Lander creada como borrador');
      openEditor(l.slug);
    } catch (err) { btn.disabled = false; if (err.message !== '401') toast(err.message, true); }
  };
}

// ----- IA: lee el stream de /api/ai y devuelve el HTML -----
async function streamAI(body, onProgress, signal) {
  const r = await fetch(API + '/ai', { method: 'POST', signal, headers: { 'Content-Type': 'application/json', 'x-pass': PASS }, body: JSON.stringify(body) });
  if (r.status === 401) { showLogin('Contraseña incorrecta'); throw new Error('401'); }
  if (!r.ok || !(r.headers.get('content-type') || '').includes('event-stream')) {
    const d = await r.json().catch(() => ({}));
    throw new Error(d.error || 'Error ' + r.status);
  }
  const reader = r.body.getReader(), dec = new TextDecoder();
  let buf = '', text = '', stop = null, phase = 'thinking';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line.startsWith('data:')) continue;
      let ev; try { ev = JSON.parse(line.slice(5)); } catch (e) { continue; }
      // Eventos de la Responses API de OpenAI
      if (ev.type === 'response.output_text.delta') { text += ev.delta || ''; phase = 'writing'; }
      else if (ev.type === 'response.refusal.delta') stop = 'refusal';
      else if (ev.type === 'response.incomplete') stop = ev.response?.incomplete_details?.reason === 'content_filter' ? 'refusal' : 'max_tokens';
      else if (ev.type === 'response.failed') throw new Error(ev.response?.error?.message || 'La IA falló. Intenta de nuevo.');
      else if (ev.type === 'error') throw new Error(ev.message || ev.error?.message || 'Error de la IA');
    }
    onProgress && onProgress({ phase, chars: text.length });
  }
  if (stop === 'refusal') throw new Error('La IA no quiso hacer ese pedido. Prueba describiéndolo de otra forma.');
  const html = extractHtml(text);
  if (!html) throw new Error('La IA no devolvió una página. Intenta de nuevo.');
  return { html, truncated: stop === 'max_tokens' };
}
function extractHtml(t) {
  t = t.replace(/^\s*```(?:html)?\s*/i, '').replace(/```\s*$/, '');
  const a = t.search(/<!DOCTYPE html|<html[\s>]/i);
  if (a < 0) return t.includes('<') ? t.trim() : '';
  const end = t.toLowerCase().lastIndexOf('</html>');
  return t.slice(a, end >= 0 ? end + 7 : undefined).trim();
}
function progressText(p) {
  return p.phase === 'thinking' ? 'Pensando la estructura del quiz…' : `Escribiendo la página… ${(p.chars / 1024).toFixed(1)} KB`;
}

// ----- Crear con IA -----
async function aiCreateModal() {
  await loadDomains();
  if (!bLanders.length) { try { bLanders = await api('/builder'); } catch (e) {} }
  const bases = bLanders;
  const best = [...bases].filter((l) => l.visits >= 30).sort((a, b) => pct(b.calls, b.visits) - pct(a.calls, a.visits))[0];
  const ov = modalShell(`
    <div class="m-ico" style="background:var(--brand-soft);color:var(--brand-ink)">${BICON.spark}</div>
    <h3>Crear lander con IA</h3>
    <p style="color:var(--muted)">Describe la oferta. La IA arma el quiz con los pasos y el tracking listos; después lo puedes editar.</p>
    <label>¿Qué quieres vender?</label>
    <textarea class="input" id="aPrompt" rows="4" placeholder="Ej: Quiz de Medicare en español para mayores de 64 en Florida. 3 preguntas: edad, si ya tiene Medicare A/B y código postal. Al final botón grande para llamar al +1 888 555 0142. Estilo confiable, azul y blanco."></textarea>
    <p class="rep-help" style="margin:6px 0 0">¿Es lead gen y no llamada? Pon la URL de la oferta en vez del teléfono y la IA arma el botón final como CTA (<code>data-qt-cta</code>), que cuenta como conversión.</p>
    <div class="row2"><div><label>Nombre</label><input class="input" id="aName" maxlength="80" placeholder="Ej: Medicare Florida"></div>
      <div><label>Etiqueta (opcional)</label><input class="input" id="aTag" maxlength="40"></div></div>
    <div class="row2"><div><label>Basada en</label><select class="input full" id="aBase"><option value="">Ninguna (desde cero)</option>${bases.map((l) => `<option value="${esc(l.slug)}" ${best && best.slug === l.slug ? 'selected' : ''}>${esc(l.name)}${best && best.slug === l.slug ? ' (tu mejor CTR)' : ''}</option>`).join('')}</select></div>
      <div><label>Idioma</label><select class="input full" id="aLang"><option value="es">Español</option><option value="en">Inglés</option><option value="es y en (botón para cambiar)">Español e inglés</option></select></div></div>
    ${urlFields('', '', 'a')}
    <p class="ai-progress hidden" id="aProg"><span class="spinner"></span><span id="aProgTxt"></span></p>
    <div class="actions"><button class="btn ghost" data-a="no">Cancelar</button><button class="btn" data-a="ok">${BICON.spark}Generar lander</button></div>`, true);
  let ctrl = null;
  const close = () => { if (ctrl) ctrl.abort(); ov.remove(); };
  ov.querySelector('[data-a=no]').onclick = close;
  ov.querySelector('#aPrompt').focus();
  ov.querySelector('[data-a=ok]').onclick = async (e) => {
    const btn = e.currentTarget;
    const prompt = ov.querySelector('#aPrompt').value.trim();
    const name = ov.querySelector('#aName').value.trim() || prompt.split(/[.,\n]/)[0].slice(0, 60);
    if (!prompt) { toast('Describe qué quieres vender', true); return; }
    btn.disabled = true; ctrl = new AbortController();
    const prog = ov.querySelector('#aProg'); prog.classList.remove('hidden');
    ov.querySelector('#aProgTxt').textContent = 'Conectando con la IA…';
    try {
      const { html, truncated } = await streamAI({ mode: 'create', prompt, name, base_slug: ov.querySelector('#aBase').value, language: ov.querySelector('#aLang').value },
        (p) => { ov.querySelector('#aProgTxt').textContent = progressText(p); }, ctrl.signal);
      ov.querySelector('#aProgTxt').textContent = 'Guardando…';
      const l = await api('/builder', { method: 'POST', body: JSON.stringify({
        name, tag: ov.querySelector('#aTag').value, domain: ov.querySelector('#adom').value, path: ov.querySelector('#apath').value, html, ai: true,
      }) });
      ov.remove(); landers = await api('/landers'); renderList();
      toast(truncated ? 'La página quedó cortada (muy larga). Revísala en Código.' : 'Lander creada. Revísala y publícala.', truncated);
      openEditor(l.slug);
    } catch (err) {
      btn.disabled = false; prog.classList.add('hidden');
      if (err.name !== 'AbortError' && err.message !== '401') toast(err.message, true);
    }
  };
}

// ===================== Editor de una lander =====================
async function openEditor(slug, tab, fresh) {
  if (view === 'editor' && ed && ed.slug !== slug && !leaveEditorOk()) return;
  setView('editor');
  edTab = tab || 'config'; edDirty = false; ve.step = ''; ve.undo = []; ve.redo = [];
  $('main').innerHTML = `<div class="skeleton" style="height:60px;margin-bottom:22px;max-width:420px"></div><div class="skeleton" style="height:420px"></div>`;
  try {
    const [l] = await Promise.all([api('/builder?slug=' + encodeURIComponent(slug)), bDomains.domains.length && !fresh ? null : loadDomains()]);
    ed = l;
    renderEditor();
  } catch (e) { if (e.message !== '401') $('main').innerHTML = `<div class="card"><p class="err" style="margin:0">${esc(e.message)}</p></div>`; }
}

function markDirty() {
  edDirty = true;
  const s = $('edState'); if (s) s.textContent = 'cambios sin guardar';
  const b = $('edSave'); if (b) b.disabled = false;
}

// Lee los campos del editor a `ed`
function collect() {
  const v = (id) => $(id) ? $(id).value : undefined;
  if ($('eName')) {
    Object.assign(ed, { name: v('eName'), tag: v('eTag'), domain: v('edom'), path: v('epath'), head_code: v('eHead'), body_start: v('eBodyStart'), body_end: v('eBodyEnd') });
  }
  if ($('eHtml')) ed.html = v('eHtml');
}

function detect(html) {
  const steps = [...String(html || '').matchAll(/data-qt-step\s*=\s*["']([^"']+)["']/gi)].map((m) => m[1]);
  const calls = (String(html || '').match(/href\s*=\s*["']tel:/gi) || []).length;
  const ctas = (String(html || '').match(/\sdata-qt-cta[\s=>]/gi) || []).length; // CTA final de landers lead gen
  return { steps, calls, ctas };
}
// Texto del botón final: llamada (tel:) y/o CTA (data-qt-cta)
function finalText({ calls, ctas }) {
  const parts = [];
  if (calls) parts.push(`${calls} botón${calls === 1 ? '' : 'es'} de llamada <code>tel:</code>`);
  if (ctas) parts.push(`${ctas} botón${ctas === 1 ? '' : 'es'} CTA <code>data-qt-cta</code>`);
  return parts.join(' · ');
}
// Ringba: en landers de llamada avisa si falta, o si está en "Código extra" (ahí carga al abrir la página)
function ringbaNote(html, calls) {
  if (!calls) return '';
  if (/ringba\.com/i.test(html || '')) return '';
  const extra = [ed.head_code, ed.body_start, ed.body_end].some((c) => /ringba\.com/i.test(c || ''));
  if (extra) return `<p class="step-warn" style="margin:10px 0 0">⚠ Ringba está en <b>Código extra</b>: así carga al abrir la página y no al mostrar la pantalla de llamada. Mejor pídele a la IA: <i>"Agrega Ringba con el pool //b-js.ringba.com/TU-ID, cargado solo al mostrar la pantalla de llamada"</i> y borra el de Código extra.</p>`;
  return `<p class="step-warn" style="margin:10px 0 0">⚠ No hay código de Ringba: el número del botón <code>tel:</code> no se va a cambiar por el del pool. Si usas Ringba, pídele a la IA: <i>"Agrega Ringba con el pool //b-js.ringba.com/TU-ID, cargado solo al mostrar la pantalla de llamada"</i>.</p>`;
}
function stepsHTML(html) {
  const d = detect(html), { steps } = d;
  if (!steps.length) return `<p class="step-warn">No se encontraron pasos con <code class="k">data-qt-step</code>. El embudo solo mostrará visitas y clic final (llamar / CTA).</p>`;
  return `<div class="steps-mini">${steps.map((s, i) => `<div>${i + 1}. ${esc(s)} <code>data-qt-step</code></div>`).join('')}
    <div class="call">${finalText(d) || '⚠ No hay botón final para contar la conversión: un link <code>tel:</code> (llamada) o un botón con <code>data-qt-cta</code> (lead gen)'}</div></div>${ringbaNote(html, d.calls)}`;
}

// Vista previa aislada (sandbox): el código de la lander no puede tocar el dashboard y no cuenta visitas
function previewDoc(html) {
  return String(html || '').replace(/<script\b[^>]*\bsrc=["'][^"']*\/t\.js["'][^>]*>\s*<\/script>/gi, '') || '<p style="font-family:sans-serif;color:#94a3b8;text-align:center;margin-top:40%">Sin HTML todavía</p>';
}
function paintPreview() {
  const f = $('edFrame');
  if (f) f.srcdoc = previewDoc(ed.html);
  const s = $('edSteps'); if (s) s.innerHTML = stepsHTML(ed.html);
  const c = $('edDetect'); if (c) { const d = detect(ed.html); c.textContent = d.steps.length ? `✔ ${d.steps.length} pasos y ${d.calls + d.ctas} botón${d.calls + d.ctas === 1 ? '' : 'es'} final${d.calls + d.ctas === 1 ? '' : 'es'} (llamar / CTA)` : 'Sin pasos data-qt-step'; c.className = 'detect ' + (d.steps.length && (d.calls || d.ctas) ? 'ok' : 'warn'); }
}

function renderEditor() {
  const l = ed, pub = l.status === 'published';
  const main = $('main');
  const pill = `${l.domain ? esc(l.domain) + '/' + esc(l.path || '') : 'sin dominio'} · <span id="edState">${pub ? 'publicada' : 'borrador'}</span>`;
  main.innerHTML = `
    <div class="title-row">
      <div><button class="btn ghost" id="edBack">${BICON.back}Builder</button><div class="ed-name" id="edName"></div><div class="id-pill"><span class="live" style="${pub ? '' : 'background:var(--faint);box-shadow:none'}"></span>${pill}</div></div>
      <div class="filters">
        <button class="btn ghost" id="edDup">${ICON.copy}Duplicar (A/B)</button>
        <a class="btn ghost" id="edLive" href="${esc(landerUrl(l))}" target="_blank" rel="noopener" ${pub ? '' : 'hidden'}>${BICON.ext}Ver en vivo</a>
        <button class="btn ghost" id="edSave" disabled>Guardar</button>
        <button class="btn ${pub ? 'warn' : ''}" id="edPub">${pub ? 'Despublicar' : 'Publicar'}</button>
      </div>
    </div>
    <div class="tabs"><a data-t="config" class="${edTab === 'config' ? 'on' : ''}">Configuración</a><a data-t="visual" class="${edTab === 'visual' ? 'on' : ''}">${ICON.pencil}Editor visual</a><a data-t="code" class="${edTab === 'code' ? 'on' : ''}">${BICON.code}Código</a><a data-t="funnel">Embudo</a></div>
    <div id="edBody"></div>`;
  paintName();
  $('edBack').onclick = showBuilder;
  $('edDup').onclick = async () => { if (edDirty && !(await saveEditor())) return; duplicateLander(l.slug); };
  $('edSave').onclick = () => saveEditor();
  $('edPub').onclick = () => saveEditor(pub ? 'draft' : 'published');
  main.querySelectorAll('.tabs a').forEach((a) => a.onclick = async () => {
    await veFlush();
    collect();
    if (a.dataset.t === 'funnel') { if (leaveEditorOk()) { edDirty = false; select(l.slug); } return; }
    edTab = a.dataset.t; renderEditor(); if (edDirty) markDirty();
  });
  if (edTab === 'code') renderCodeTab(); else if (edTab === 'visual') renderVisualTab(); else renderConfigTab();
}

// Nombre de la lander arriba del editor: clic (o lápiz) para cambiarlo ahí mismo.
// Se guarda solo el nombre, al momento; no guarda ni publica los demás cambios pendientes.
function paintName() {
  const box = $('edName');
  if (!box) return;
  box.innerHTML = `<h2 title="Cambiar nombre">${esc(ed.name)}</h2><button class="btn ghost icon sm" title="Cambiar nombre" aria-label="Cambiar nombre">${ICON.pencil}</button>`;
  box.querySelector('h2').onclick = box.querySelector('button').onclick = editName;
}
let nameSaving = null; // la lista y "Duplicar" esperan a que termine de guardarse el nombre
function editName() {
  const box = $('edName'), l = ed;
  box.innerHTML = `<input class="input" id="edNameIn" maxlength="80" aria-label="Nombre de la lander" autocomplete="off" value="${esc(l.name)}">`;
  const inp = $('edNameIn');
  let done = false;
  const finish = async (save) => {
    if (done) return;
    done = true;
    const name = inp.value.trim();
    if (save && !name) toast('El nombre no puede quedar vacío', true);
    if (!save || !name || name === l.name) { if (inp.isConnected) paintName(); return; }
    inp.disabled = true;
    // Se cambia antes de guardar: si justo haces clic en "Guardar", manda el nombre nuevo y no el viejo
    const old = l.name, field = $('eName'), oldField = field && field.value;
    l.name = name; if (field) field.value = name;
    try {
      nameSaving = api('/landers?slug=' + encodeURIComponent(l.slug), { method: 'PATCH', body: JSON.stringify({ name }) });
      await nameSaving;
      toast('Nombre cambiado');
      api('/landers').then((r) => { landers = r; renderList(); }).catch(() => {});
    } catch (e) {
      if (l.name === name) l.name = old;
      if (field && field.value === name) field.value = oldField;
      if (e.message !== '401') toast(e.message, true);
    }
    if (inp.isConnected) paintName();
  };
  inp.onkeydown = (e) => {
    if (e.key === 'Enter') { e.preventDefault(); finish(true); }
    if (e.key === 'Escape') finish(false);
  };
  inp.onblur = () => finish(true);
  inp.focus(); inp.select();
}

function renderConfigTab() {
  const l = ed;
  const testUrl = `${location.origin}/l/${l.slug}`;
  $('edBody').innerHTML = `<div class="grid2"><div>
    <div class="ai-box"><h3>${BICON.spark}Editar con IA</h3><p>Pide cambios en palabras normales. La IA mantiene los pasos y el tracking.</p>
      <textarea id="eAI" rows="3" placeholder='Ej: Agrega una pregunta de edad (50-64, 65-74, 75+) antes de la de estado civil y cambia el botón final a "Llamar ahora gratis".'></textarea>
      <div class="ai-row"><button class="btn" id="eAIgo">${BICON.spark}Aplicar cambios</button>
        <button class="chip" data-p="Haz los textos más urgentes y persuasivos, sin exagerar ni prometer cosas falsas.">Más urgencia</button>
        <button class="chip" data-p="Traduce toda la página al inglés.">Versión en inglés</button>
        <button class="chip" data-p="Cambia la paleta de colores a otra que se vea confiable y moderna.">Otros colores</button>
        <span class="ai-progress hidden" id="eAIprog"><span class="spinner"></span><span id="eAItxt"></span></span></div>
      ${l.html ? '' : '<p class="step-warn" style="margin:10px 0 0">Esta lander no tiene HTML todavía: pega el código en la pestaña Código o créala con IA desde el builder.</p>'}
    </div>
    <div class="card"><div class="card-head"><h3>Datos de la lander</h3></div>
      <div class="row2"><div class="field"><label>Nombre</label><input class="input" id="eName" maxlength="80" value="${esc(l.name)}"></div>
        <div class="field"><label>Etiqueta</label><input class="input" id="eTag" maxlength="40" value="${esc(l.tag || '')}" placeholder="Ej: Final expense"></div></div>
      <div class="field">${urlFields(l.domain, l.path, 'e')}</div>
      <div class="field help" id="eUrlHelp"></div>
    </div>
    <div class="card"><div class="card-head"><h3>Código extra</h3><span class="sub">Pixeles, Google Tag, etc.</span></div>
      <div class="field"><label>Dentro del &lt;head&gt;</label><textarea class="code" id="eHead" spellcheck="false" placeholder="<!-- Meta Pixel, Google Tag, etc. -->">${esc(l.head_code || '')}</textarea></div>
      <div class="field"><label>Al inicio del &lt;body&gt;</label><textarea class="code" id="eBodyStart" spellcheck="false" placeholder="<noscript>…</noscript>">${esc(l.body_start || '')}</textarea></div>
      <div class="field" style="margin:0"><label>Al final del &lt;body&gt;</label><textarea class="code" id="eBodyEnd" spellcheck="false" placeholder="<!-- Pixeles que van al final del body -->">${esc(l.body_end || '')}</textarea></div>
      <p class="rep-help" style="margin:10px 0 0">Este código se agrega al publicar y corre al abrir la página. No corre en la vista previa, así no ensucia tus pixeles. Ringba no va aquí: pídele a la IA que lo cargue solo en la pantalla de llamada.</p>
    </div>
    <div class="card danger-card"><div class="card-head"><h3>Borrar</h3></div>
      <div class="danger-row"><div><b>Eliminar lander</b><p>Borra la lander, su página y todos sus datos. Su URL deja de funcionar.</p></div><button class="btn danger" id="eDel">${ICON.trash}Eliminar</button></div>
    </div>
  </div><div>
    <div class="card sticky"><div class="pv-bar"><button class="btn sm" id="eVisual">${ICON.pencil}Editar en el editor visual</button><div class="seg" id="pvSeg"><button class="on" data-w="mobile">Móvil</button><button data-w="desktop">Escritorio</button></div></div>
      <div class="phone" id="pvWrap"><iframe id="edFrame" sandbox="allow-scripts allow-forms" title="Vista previa"></iframe></div>
      <div class="field" style="margin:18px 0 0"><label>Pasos que mide el tracker</label><div id="edSteps"></div></div>
      <p class="rep-help" style="margin:12px 0 0">Link de prueba${l.status === 'published' ? '' : ' (funciona al publicar)'}: <a href="${esc(testUrl)}" target="_blank" rel="noopener">${esc(testUrl.replace(/^https?:\/\//, ''))}</a></p>
    </div>
  </div></div>`;
  paintPreview();
  const urlHelp = () => {
    const d = $('edom').value, p = $('epath').value.trim().replace(/^\/+/, '');
    const dom = bDomains.domains.find((x) => x.name === d);
    $('eUrlHelp').innerHTML = d ? `Se publica en <b>https://${esc(d)}/${esc(p)}</b>${dom && dom.status !== 'active' && bDomains.auto ? ' · <span style="color:var(--mid-ink)">el dominio todavía no está activo</span>' : ''}`
      : 'Sin dominio: solo se puede ver en el link de prueba.';
  };
  urlHelp();
  ['eName', 'eTag', 'epath', 'eHead', 'eBodyStart', 'eBodyEnd'].forEach((id) => $(id).addEventListener('input', () => {
    markDirty(); if (id === 'epath') urlHelp();
    if (id === 'eHead' || id === 'eBodyStart' || id === 'eBodyEnd') { ed[{ eHead: 'head_code', eBodyStart: 'body_start', eBodyEnd: 'body_end' }[id]] = $(id).value; const st = $('edSteps'); if (st) st.innerHTML = stepsHTML(ed.html); }
  }));
  $('edom').onchange = () => { markDirty(); urlHelp(); };
  $('eVisual').onclick = () => { collect(); edTab = 'visual'; renderEditor(); if (edDirty) markDirty(); };
  $('pvSeg').querySelectorAll('button').forEach((b) => b.onclick = () => {
    $('pvSeg').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    $('pvWrap').classList.toggle('desktop', b.dataset.w === 'desktop');
  });
  $('edBody').querySelectorAll('.chip').forEach((c) => c.onclick = () => { $('eAI').value = c.dataset.p; $('eAI').focus(); });
  $('eAIgo').onclick = aiEdit;
  $('eDel').onclick = async () => {
    const before = landers.length;
    await deleteLander({ slug: ed.slug, name: ed.name });
    landers = await api('/landers');
    if (landers.length < before) { edDirty = false; showBuilder(); }
  };
}

function renderCodeTab() {
  $('edBody').innerHTML = `<div class="editor">
    <div class="ed-bar"><span class="sub">HTML completo de la página (CSS y JS incluidos). El tracker y el código extra se agregan solos.</span><span class="detect" id="edDetect"></span></div>
    <textarea id="eHtml" spellcheck="false" wrap="off">${esc(ed.html || '')}</textarea>
    <div class="ed-pv"><div class="phone"><iframe id="edFrame" sandbox="allow-scripts allow-forms" title="Vista previa"></iframe></div></div>
  </div>`;
  paintPreview();
  const ta = $('eHtml');
  let t;
  ta.addEventListener('input', () => { markDirty(); ed.html = ta.value; clearTimeout(t); t = setTimeout(paintPreview, 600); });
  // Tab inserta 2 espacios en vez de salir del campo
  ta.addEventListener('keydown', (e) => {
    if (e.key === 'Tab' && !e.shiftKey && !e.metaKey && !e.ctrlKey) {
      e.preventDefault();
      const s = ta.selectionStart; ta.setRangeText('  ', s, ta.selectionEnd, 'end'); ta.dispatchEvent(new Event('input'));
    }
    if ((e.metaKey || e.ctrlKey) && e.key === 's') { e.preventDefault(); saveEditor(); }
  });
}

async function aiEdit() {
  collect();
  const prompt = $('eAI').value.trim();
  if (!prompt) { toast('Escribe qué quieres cambiar', true); return; }
  if (!String(ed.html || '').trim()) { toast('La lander no tiene HTML todavía', true); return; }
  const btn = $('eAIgo'), prog = $('eAIprog');
  btn.disabled = true; prog.classList.remove('hidden'); $('eAItxt').textContent = 'Conectando con la IA…';
  try {
    const { html, truncated } = await streamAI({ mode: 'edit', prompt, html: ed.html }, (p) => { if ($('eAItxt')) $('eAItxt').textContent = progressText(p); });
    ed.html = html; ed.ai = 1; markDirty();
    if ($('eAI')) $('eAI').value = '';
    paintPreview();
    toast(truncated ? 'La página quedó cortada. Revísala antes de guardar.' : 'Cambios aplicados. Revisa la vista previa y guarda.', truncated);
  } catch (e) { if (e.message !== '401') toast(e.message, true); }
  finally { if ($('eAIgo')) { $('eAIgo').disabled = false; $('eAIprog').classList.add('hidden'); } }
}

async function saveEditor(status) {
  await veFlush();
  collect();
  const body = { name: ed.name, tag: ed.tag, domain: ed.domain || '', path: ed.path || '', html: ed.html || '',
    head_code: ed.head_code || '', body_start: ed.body_start || '', body_end: ed.body_end || '', ai: !!ed.ai, labels: ed.labels || {} };
  if (status) body.status = status;
  try {
    const l = await api('/builder?slug=' + encodeURIComponent(ed.slug), { method: 'PUT', body: JSON.stringify(body) });
    ed = l; edDirty = false;
    landers = await api('/landers'); renderList();
    // En el editor visual no se recarga la vista previa al guardar (no pierdes lo que tenías seleccionado)
    if (edTab === 'visual' && !status) { $('edState').textContent = l.status === 'published' ? 'publicada' : 'borrador'; $('edSave').disabled = true; }
    else renderEditor();
    if (status === 'published') {
      const dom = bDomains.domains.find((x) => x.name === l.domain);
      toast(!l.domain ? 'Publicada en el link de prueba. Ponle un dominio para usarla en campañas.' :
        dom && dom.status !== 'active' && bDomains.auto ? 'Publicada. Va a abrir cuando el dominio quede activo.' : 'Lander publicada');
    } else toast(status === 'draft' ? 'Lander despublicada: su URL ya no abre' : 'Cambios guardados' + (l.status === 'published' ? ' y publicados' : ''));
    return true;
  } catch (e) { if (e.message !== '401') toast(e.message, true); return false; }
}

// ===================== Dominios =====================
async function showDomains() {
  if (view === 'editor' && !leaveEditorOk()) return;
  edDirty = false;
  setView('domains');
  $('main').innerHTML = `<div class="skeleton" style="height:60px;margin-bottom:22px;max-width:420px"></div><div class="skeleton" style="height:320px"></div>`;
  await loadDomainsView();
}

const DNS_NOTE = {
  creado: 'Registro CNAME creado solo en Cloudflare.',
  existe: 'Este nombre ya tiene un registro DNS (quizás una web que ya usas). No lo tocamos para no tumbarla.',
  sin_permiso: 'No se pudo crear el registro DNS: al token le falta el permiso "DNS: Edit". Créalo a mano.',
  sin_zona: 'El dominio no está en esta cuenta de Cloudflare: crea el registro a mano.',
};

function domStatus(d) {
  if (d.status === 'active') return '<span class="badge on"><i></i>Activo</span>';
  if (d.status === 'error') return '<span class="badge bad"><i></i>Error</span>';
  return bDomains.auto ? '<span class="badge wait"><i></i>Conectando</span>' : '<span class="badge off"><i></i>Sin revisar</span>';
}
function sslText(d) {
  const v = d.detail?.validation;
  if (d.status === 'active' || v === 'active') return 'SSL activo';
  if (!bDomains.auto) return '—';
  return v === 'error' ? 'SSL con error' : 'SSL pendiente';
}

function instructionsHTML(d) {
  const det = d.detail || {}, target = bDomains.target;
  const host = d.name.split('.').length > 2 ? d.name.split('.')[0] : '@ (raíz)';
  const rows = [`<span>CNAME</span><span>${esc(host)}</span><span>${esc(target)}</span><span>Proxy activado (nube naranja)</span>`];
  if (det.txt_name && det.txt_value) rows.push(`<span>TXT</span><span>${esc(det.txt_name)}</span><span class="wrap">${esc(det.txt_value)}</span><span>Para el certificado SSL</span>`);
  const note = det.dns && DNS_NOTE[det.dns] ? `<p class="${det.dns === 'creado' ? 'ok-note' : 'warn-note'}">${esc(DNS_NOTE[det.dns])}</p>` : '';
  const existe = det.dns === 'existe' ? `<p class="rep-help" style="margin:8px 0 0">Si ese dominio ya tiene una web o landers activas, lo más seguro es usar un <b>subdominio</b> (ej. <code class="k">go.${esc(d.name)}</code>) para las landers del builder. Si quieres que el builder sirva el dominio entero, cambia ese registro por el de abajo en Cloudflare → DNS.</p>` : '';
  const err = det.error || det.verification_error || det.validation_error;
  return `<div class="card dom-help" id="help-${esc(d.name)}">
    <div class="card-head"><h3>Conectar ${esc(d.name)}</h3>${domStatus(d)}</div>
    ${note}${existe}
    ${err ? `<p class="err" style="margin:0 0 10px">${esc(err)}</p>` : ''}
    <p style="margin:0 0 10px;color:var(--ink2);font-size:13px">En Cloudflare → tu dominio → <b>DNS</b>, el registro debe quedar así:</p>
    <div class="dns"><b>Tipo</b><b>Nombre</b><b>Valor</b><b></b>${rows.join('')}</div>
    ${bDomains.auto ? `<p class="rep-help" style="margin:12px 0 0">Cuando esté, toca <b>Revisar</b>. El SSL puede tardar unos minutos.</p>` :
      `<p class="rep-help" style="margin:12px 0 0">Y en Cloudflare → Workers & Pages → <b>${esc(target.replace('.pages.dev', ''))}</b> → Custom domains → agrega <b>${esc(d.name)}</b>.</p>`}
  </div>`;
}

async function loadDomainsView() {
  const main = $('main');
  try {
    await loadDomains();
    if (view !== 'domains') return;
    const ds = bDomains.domains;
    const pending = ds.filter((d) => d.status !== 'active');
    const rows = ds.map((d) => `<tr>
      <td><div class="lname"><div class="avatar" style="background:#0ea5e9">${BICON.globe.replace(/16/g, '13')}</div><span class="url strong">${esc(d.name)}</span></div></td>
      <td class="l">${domStatus(d)}</td><td class="l" style="color:var(--muted)">${sslText(d)}</td>
      <td><span class="n">${fmt(d.landers)}</span></td>
      <td><div class="row-actions">
        ${bDomains.auto ? `<button class="btn ghost sm-txt" data-check="${esc(d.name)}">Revisar</button>` : ''}
        <button class="btn ghost sm-txt" data-help="${esc(d.name)}">Instrucciones</button>
        <button class="btn ghost icon sm" data-del="${esc(d.name)}" title="Quitar dominio">${ICON.trash}</button>
      </div></td></tr>`).join('');
    main.innerHTML = `
      <div class="title-row">
        <div><h2>Dominios</h2><div class="id-pill"><span class="live"></span>${bDomains.auto ? `${fmt(ds.length - pending.length)} activos${pending.length ? ` · ${fmt(pending.length)} pendiente${pending.length === 1 ? '' : 's'}` : ''}` : `${fmt(ds.length)} dominio${ds.length === 1 ? '' : 's'}`}</div></div>
        <form class="filters" id="domForm"><input class="input" id="domIn" placeholder="ej. segurofinal.com o go.segurofinal.com" style="width:300px" autocomplete="off"><button class="btn" type="submit">${BICON.plus}Agregar dominio</button></form>
      </div>
      ${bDomains.auto ? '' : `<div class="card setup-card"><div class="card-head"><h3>Conexión automática apagada</h3></div>
        <p>Puedes agregar dominios y asignarlos a landers, pero hay que conectarlos a mano en Cloudflare. Para que el dashboard los conecte solo (y cree el registro DNS), agrega en Cloudflare → Workers & Pages → <b>${esc(bDomains.target.replace('.pages.dev', ''))}</b> → Settings → Variables and Secrets:</p>
        <ul><li><code class="k">CF_ACCOUNT_ID</code>: el ID de tu cuenta (sale en la página principal de Cloudflare, a la derecha).</li>
          <li><code class="k">CF_API_TOKEN</code> (tipo Secret): un token de My Profile → API Tokens con permisos <b>Cloudflare Pages: Edit</b> y <b>Zone → DNS: Edit</b>.</li></ul>
        <p style="margin:0">Después vuelve a desplegar el proyecto.</p></div>`}
      ${ds.length ? `<div class="rep-wrap" style="margin-bottom:18px"><table class="rep"><thead><tr><th>Dominio</th><th class="l">Estado</th><th class="l">SSL</th><th>Landers</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`
        : `<div class="card"><div class="empty"><div class="ico">${BICON.globe.replace('#fff', 'currentColor')}</div><b>Todavía no agregaste dominios</b>Agrega un dominio o subdominio tuyo para publicar landers en él.</div></div>`}
      <div id="domHelp">${pending.slice(0, 3).map(instructionsHTML).join('')}</div>
      <p class="rep-help">Consejo: si un dominio ya tiene una web o landers activas en otro lado, usa un subdominio (ej. <code class="k">go.tudominio.com</code>) para no tocar lo que ya funciona.</p>`;
    $('domForm').onsubmit = async (e) => {
      e.preventDefault();
      const b = e.target.querySelector('button'); b.disabled = true;
      try {
        const r = await api('/domains', { method: 'POST', body: JSON.stringify({ name: $('domIn').value }) });
        toast(r.warning || (r.status === 'active' ? 'Dominio agregado y activo' : 'Dominio agregado. Sigue los pasos para conectarlo.'), !!r.warning);
        await loadDomainsView();
      } catch (err) { b.disabled = false; if (err.message !== '401') toast(err.message, true); }
    };
    main.querySelectorAll('[data-check]').forEach((b) => b.onclick = async () => {
      b.disabled = true; b.textContent = 'Revisando…';
      try { await api('/domains?check=' + encodeURIComponent(b.dataset.check)); await loadDomainsView(); const d = bDomains.domains.find((x) => x.name === b.dataset.check); toast(d && d.status === 'active' ? 'Dominio activo' : 'Todavía pendiente. Puede tardar unos minutos.', !(d && d.status === 'active')); }
      catch (e) { b.disabled = false; b.textContent = 'Revisar'; if (e.message !== '401') toast(e.message, true); }
    });
    main.querySelectorAll('[data-help]').forEach((b) => b.onclick = () => {
      const d = bDomains.domains.find((x) => x.name === b.dataset.help);
      $('domHelp').innerHTML = instructionsHTML(d);
      $('domHelp').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    main.querySelectorAll('[data-del]').forEach((b) => b.onclick = async () => {
      const name = b.dataset.del;
      const ok = await confirmModal({ tone: 'danger', icon: ICON.trash, ok: 'Quitar dominio', title: `¿Quitar ${esc(name)}?`,
        body: `<p>Se quita del builder${bDomains.auto ? ' y del proyecto de Cloudflare' : ''}. No se borra ningún registro DNS ni el dominio en sí.</p>` });
      if (!ok) return;
      try { await api('/domains?name=' + encodeURIComponent(name), { method: 'DELETE' }); toast('Dominio quitado'); loadDomainsView(); }
      catch (e) { if (e.message !== '401') toast(e.message, true); }
    });
  } catch (e) { if (e.message !== '401') main.innerHTML = `<div class="card"><p class="err" style="margin:0">${esc(e.message)}</p></div>`; }
}

$('navBuilder').onclick = showBuilder;
$('navDomains').onclick = showDomains;
