// ---------- Builder: editor visual de la lander (pestaña "Editor visual") ----------
// Cómo funciona:
// - El HTML de la lander se lee con DOMParser (no corre nada): es la "fuente". Cada elemento del body
//   recibe data-ve="N" (solo mientras editas; no se guarda).
// - La vista previa es una copia SIN los scripts de la lander (no avanza de paso, no cuenta visitas)
//   con el mismo numerado y el script /ve-frame.js, que maneja el mouse y avisa cada cambio.
// - Cada cambio (texto, mover, insertar, duplicar, borrar, estilo) se repite en la fuente y se vuelve
//   a armar el HTML. Los atributos del tracker (data-qt-step, data-qt-label) no se tocan; el botón final (tel: o data-qt-cta) se puede agregar, cambiar y borrar.
// - Tamaños y espacios se guardan por dispositivo; colores y formato, para los dos. Van en un
//   <style id="ve-css" data-rules="{…}"> dentro del <head>, con selectores [data-qs="…"] y !important:
//     a = los dos · m = móvil (hasta 767px) · d = escritorio (768px o más)
// - Si cambias el texto de un botón de respuesta, se guarda el nombre nuevo en ed.labels (ver lib/labels.js).

let ve = { doc: null, doctype: false, rules: {}, device: 'm', step: '', hidden: false, info: null, undo: [], redo: [], next: 1, lastSnap: null, flushN: 0, flushWait: {} };

const VE_MQ = { m: '@media (max-width: 767px)', d: '@media (min-width: 768px)' };
const VE_PROPS = new Set(['font-size', 'color', 'background-color', 'text-align', 'font-weight', 'font-style', 'text-decoration', 'margin-top', 'margin-bottom',
  'padding-top', 'padding-bottom', 'padding-left', 'padding-right', 'width', 'max-width', 'height', 'border-radius', 'display', 'line-height']);
const VE_VALUE = /^[#a-zA-Z0-9 .,%()-]{1,60}$/;

// Mismo numerado que number() en ve-frame.js
function veNumber(el, n) {
  const t = el.tagName.toUpperCase();
  if (t === 'SCRIPT' || t === 'NOSCRIPT' || t === 'TEMPLATE') return n;
  el.setAttribute('data-ve', String(n++));
  if (t !== 'SVG') for (const c of el.children) n = veNumber(c, n);
  return n;
}
const VE_FINAL = 'a[href^="tel:" i], [data-qt-cta]'; // botón final que cuenta la conversión
const veById = (id) => (id === 'body' ? ve.doc.body : ve.doc.querySelector(`[data-ve="${String(id).replace(/[^0-9]/g, '')}"]`));

function veLoad() {
  const html = String(ed.html || '');
  ve.doc = new DOMParser().parseFromString(html, 'text/html');
  ve.doctype = /^\s*<!doctype/i.test(html);
  let n = 1;
  for (const c of ve.doc.body.children) n = veNumber(c, n);
  ve.next = n;
  const st = ve.doc.getElementById('ve-css');
  try { ve.rules = st ? JSON.parse(st.getAttribute('data-rules') || '{}') : {}; } catch (e) { ve.rules = {}; }
  ve.info = null;
  veBase = {};
}

function veCss(editor) {
  const block = (dev) => Object.entries(ve.rules).map(([qs, r]) => {
    const p = r && r[dev];
    if (!p || !Object.keys(p).length) return '';
    const decl = Object.entries(p).map(([k, v]) => (editor && k === 'display' && v === 'none')
      ? 'opacity:.35!important;outline:2px dashed #f59e0b!important;outline-offset:-2px' : `${k}:${v}!important`).join(';');
    return `html body [data-qs="${qs}"]{${decl}}`;
  }).filter(Boolean).join('\n');
  let out = block('a');
  for (const d of ['m', 'd']) { const b = block(d); if (b) out += `\n${VE_MQ[d]}{\n${b}\n}`; }
  return out.trim();
}

// Vuelve a armar el HTML de la lander desde la fuente
function veSave() {
  const doc = ve.doc;
  // Reglas de elementos que ya no existen
  for (const qs of Object.keys(ve.rules)) if (!doc.querySelector(`[data-qs="${qs}"]`)) delete ve.rules[qs];
  let st = doc.getElementById('ve-css');
  const css = veCss(false);
  if (!css) { if (st) st.remove(); }
  else {
    if (!st) { st = doc.createElement('style'); st.id = 've-css'; }
    doc.head.appendChild(st); // siempre al final del head, después del CSS de la lander
    st.setAttribute('data-rules', JSON.stringify(ve.rules));
    st.textContent = '\n' + css + '\n';
  }
  const root = doc.documentElement.cloneNode(true);
  root.querySelectorAll('[data-ve]').forEach((el) => el.removeAttribute('data-ve'));
  ed.html = (ve.doctype ? '<!DOCTYPE html>\n' : '') + root.outerHTML;
  veWarnFinal();
  markDirty();
}

// ---------- Deshacer / rehacer ----------
function veSnap(kind, id) {
  const now = Date.now(), last = ve.lastSnap;
  ve.lastSnap = { kind, id, t: now };
  // Mientras escribes en el mismo texto no se guarda una copia por cada letra
  if (kind === 'text' && last && last.kind === 'text' && last.id === id && now - last.t < 2500) return;
  ve.undo.push({ html: ed.html, labels: JSON.stringify(ed.labels || {}) });
  if (ve.undo.length > 60) ve.undo.shift();
  ve.redo = [];
}
function veRestore(from, to) {
  if (!from.length) return toast(from === ve.undo ? 'No hay nada para deshacer' : 'No hay nada para rehacer', true);
  to.push({ html: ed.html, labels: JSON.stringify(ed.labels || {}) });
  const s = from.pop();
  ed.html = s.html; ed.labels = JSON.parse(s.labels);
  ve.lastSnap = null;
  markDirty();
  veLoad(); vePaint(); veRenderPanel(); veWarnFinal();
}
const veUndo = () => veRestore(ve.undo, ve.redo);
const veRedo = () => veRestore(ve.redo, ve.undo);

// ---------- Vista previa ----------
const VE_FRAME_CSS = `#ve-ui{position:fixed;inset:0;pointer-events:none;z-index:2147483647;font:600 11px/1 -apple-system,Segoe UI,Roboto,sans-serif}
#ve-ui *{box-sizing:border-box}
.ve-hov{position:fixed;display:none;outline:1px dashed #6366f1;outline-offset:1px}
.ve-box{position:fixed;display:none;outline:2px solid #6366f1;outline-offset:1px}
.ve-tag{position:absolute;left:-3px;top:-23px;display:flex;align-items:center;gap:0;white-space:nowrap;border-radius:6px 6px 0 0;overflow:hidden;box-shadow:0 2px 6px rgba(0,0,0,.15)}
.ve-low .ve-tag{top:2px;left:2px;border-radius:6px}
.ve-tag b{background:#6366f1;color:#fff;padding:5px 7px;font-weight:600}
.ve-move{pointer-events:auto;cursor:grab;background:#4338ca;color:#fff;padding:5px 7px}
.ve-h{pointer-events:auto;position:absolute;background:#6366f1;border:2px solid #fff;border-radius:6px;box-shadow:0 1px 4px rgba(0,0,0,.3)}
.ve-mt,.ve-mb{left:50%;width:34px;height:12px;margin-left:-17px;cursor:ns-resize}
.ve-mt{top:-7px}.ve-mb{bottom:-7px}
.ve-w{right:-7px;top:50%;width:12px;height:34px;margin-top:-17px;cursor:ew-resize}
.ve-low .ve-mt{display:none}
.ve-drop{position:fixed;display:none;background:#22c55e;border-radius:3px;box-shadow:0 0 0 2px rgba(34,197,94,.3)}
.ve-tip{position:fixed;display:none;background:#111827;color:#fff;padding:5px 8px;border-radius:6px}
.ve-dragging,.ve-dragging *{user-select:none!important;-webkit-user-select:none!important}
.ve-moving,.ve-moving *{cursor:grabbing!important}
.ve-sizing,.ve-sizing *{cursor:ns-resize!important}
[data-ve]{cursor:default}
[contenteditable]{outline:none!important;cursor:text!important;-webkit-user-select:text!important;user-select:text!important}
[data-ve-hide]{display:none!important}
[data-ve-show],[data-ve-rev]{display:revert!important}
html body *{animation:none!important;transition:none!important}`;

function veFrameHtml() {
  const copy = ve.doc.cloneNode(true);
  copy.querySelectorAll('script, meta[http-equiv], base, #ve-css').forEach((s) => s.remove());
  copy.querySelectorAll('*').forEach((el) => { [...el.attributes].forEach((a) => { if (/^on/i.test(a.name)) el.removeAttribute(a.name); }); });
  const st = copy.createElement('style'); st.textContent = VE_FRAME_CSS; copy.head.appendChild(st);
  const sc = copy.createElement('script'); sc.src = '/ve-frame.js?v=1'; copy.body.appendChild(sc);
  return '<!DOCTYPE html>\n' + copy.documentElement.outerHTML;
}

function vePaint() {
  const f = $('veFrame');
  if (!f) return;
  if (!String(ed.html || '').trim()) { f.srcdoc = previewDoc(''); return; }
  f.srcdoc = veFrameHtml();
  veFit();
}
function veSend(m) { const f = $('veFrame'); if (f && f.contentWindow) f.contentWindow.postMessage({ ve: 1, ...m }, '*'); }

// Escritorio: la página se arma a 1280px y se achica para que quepa
function veFit() {
  const wrap = $('veCanvas'), f = $('veFrame');
  if (!wrap || !f) return;
  if (ve.device === 'd') {
    const w = Math.max(320, wrap.clientWidth - 40), s = Math.min(1, w / 1280), h = 760;
    f.style.width = '1280px'; f.style.height = Math.round(h / s) + 'px'; f.style.transform = `scale(${s})`;
    f.parentElement.style.width = Math.round(1280 * s) + 'px'; f.parentElement.style.height = h + 'px';
  } else {
    f.style.width = '390px'; f.style.height = '760px'; f.style.transform = '';
    f.parentElement.style.width = ''; f.parentElement.style.height = '';
  }
}
window.addEventListener('resize', () => { if (ve.device === 'd') veFit(); });

// Espera a que la vista previa mande el texto que se está escribiendo (antes de guardar o cambiar de pestaña)
function veFlush() {
  const f = $('veFrame');
  if (!f || !f.contentWindow || edTab !== 'visual') return Promise.resolve();
  const n = ++ve.flushN;
  return new Promise((resolve) => {
    ve.flushWait[n] = resolve;
    veSend({ cmd: 'flush', n });
    setTimeout(() => { if (ve.flushWait[n]) { delete ve.flushWait[n]; resolve(); } }, 400);
  });
}

// ---------- Cambios que llegan desde la vista previa ----------
function veCleanProps(props) {
  const out = {};
  for (const [k, v] of Object.entries(props || {})) {
    if (!VE_PROPS.has(k)) continue;
    const val = String(v ?? '').trim();
    if (val === '' || VE_VALUE.test(val)) out[k] = val;
  }
  return out;
}
function veSetRules(qs, dev, props) {
  if (!/^q[a-z0-9]{3,12}$/.test(qs || '') || !['a', 'm', 'd'].includes(dev)) return;
  const r = ve.rules[qs] = ve.rules[qs] || {};
  const d = r[dev] = r[dev] || {};
  for (const [k, v] of Object.entries(props)) { if (v === '') delete d[k]; else d[k] = v; }
  if (!Object.keys(d).length) delete r[dev];
  if (!Object.keys(r).length) delete ve.rules[qs];
}
// Link del botón final: tel: con un número, https://… o #ancla (nada de javascript:)
function veSafeHref(kind, href) {
  const h = String(href || '').trim();
  if (kind === 'call') return /^tel:\+?[0-9][0-9\s().-]{2,24}$/i.test(h) ? h.replace(/\s+/g, '') : '';
  return /^(https?:\/\/[^\s"'<>]+|#[\w-]*)$/i.test(h) ? h : '';
}
const VE_FINAL_STYLE = 'display:block;box-sizing:border-box;width:100%;max-width:420px;margin:16px auto;padding:16px 20px;background:#16a34a;color:#fff;text-align:center;font-weight:700;font-size:18px;border-radius:10px;text-decoration:none';
function veSetFinal(el, kind, href) {
  el.setAttribute('href', href);
  if (kind === 'cta') el.setAttribute('data-qt-cta', ''); else el.removeAttribute('data-qt-cta');
}
function veSafeSrc(src) { return /^(https:\/\/|\/img\/)[^\s"'<>]+$/i.test(String(src || '')) ? String(src) : ''; }

function veApply(m) {
  const doc = ve.doc;
  if (m.op === 'text') {
    const el = veById(m.id);
    if (!el || el.innerHTML === m.html) return;
    veSnap('text', m.id);
    const before = veButtons(el);
    // Lo que la vista previa no tiene (scripts y onclick) se conserva
    const keep = {};
    el.querySelectorAll('[data-ve]').forEach((x) => { const on = [...x.attributes].filter((a) => /^on/i.test(a.name)); if (on.length) keep[x.getAttribute('data-ve')] = on; });
    const scripts = [...el.querySelectorAll('script')];
    el.innerHTML = String(m.html);
    el.querySelectorAll('[data-ve-show],[data-ve-hide],[data-ve-rev],[contenteditable]').forEach((x) => {
      ['data-ve-show', 'data-ve-hide', 'data-ve-rev', 'contenteditable', 'spellcheck'].forEach((a) => x.removeAttribute(a));
    });
    el.querySelectorAll('[data-ve]').forEach((x) => { (keep[x.getAttribute('data-ve')] || []).forEach((a) => x.setAttribute(a.name, a.value)); });
    scripts.forEach((s) => el.appendChild(s));
    veRenameButtons(m.id, before, veButtons(el));
  } else if (m.op === 'style' || m.op === 'unstyle') {
    const el = veById(m.id);
    if (!el) return;
    veSnap('style', m.id);
    if (m.qs && !el.getAttribute('data-qs')) el.setAttribute('data-qs', m.qs);
    const qs = el.getAttribute('data-qs');
    const props = m.op === 'style' ? veCleanProps(m.props) : Object.fromEntries((m.props || []).filter((k) => VE_PROPS.has(k)).map((k) => [k, '']));
    veSetRules(qs, m.dev, props);
    veSend({ cmd: 'css', css: veCss(true) });
  } else if (m.op === 'move') {
    const el = veById(m.id), ref = veById(m.ref);
    if (!el || !ref || el.contains(ref)) return;
    veSnap('move', m.id);
    if (m.where === 'before') ref.before(el); else ref.after(el);
  } else if (m.op === 'insert') {
    const ref = veById(m.ref);
    if (!ref) return;
    veSnap('insert', m.id);
    let node;
    if (m.kind === 'img') {
      const src = veSafeSrc(m.src);
      if (!src) return;
      node = doc.createElement('img');
      node.setAttribute('src', src); node.setAttribute('alt', String(m.alt || '').slice(0, 200));
      node.setAttribute('style', 'display:block;max-width:100%;height:auto;margin:12px auto');
    } else if (m.kind === 'final') {
      const kind = m.final === 'cta' ? 'cta' : 'call', href = veSafeHref(kind, m.href), text = String(m.text || '').trim().slice(0, 120);
      if (!href || !text) return;
      node = doc.createElement('a');
      node.setAttribute('style', VE_FINAL_STYLE);
      veSetFinal(node, kind, href);
      node.setAttribute('data-qt-label', text);
      node.textContent = text;
    } else {
      node = doc.createElement('p'); node.setAttribute('style', 'margin:12px 0'); node.textContent = 'Escribe tu texto aquí';
    }
    node.setAttribute('data-ve', String(m.id).replace(/[^0-9]/g, ''));
    if (m.where === 'append') ref.appendChild(node); else ref.after(node);
    ve.next = Math.max(ve.next, +m.id + 1);
  } else if (m.op === 'dup') {
    const el = veById(m.id);
    if (!el) return;
    veSnap('dup', m.id);
    const c = el.cloneNode(true);
    ve.next = Math.max(ve.next, veNumber(c, +m.start));
    const map = m.qsMap || {};
    [c, ...c.querySelectorAll('[data-qs]')].forEach((x) => {
      const o = x.getAttribute('data-qs');
      if (!o || !map[o] || !/^q[a-z0-9]{3,12}$/.test(map[o])) return;
      x.setAttribute('data-qs', map[o]);
      if (ve.rules[o]) ve.rules[map[o]] = JSON.parse(JSON.stringify(ve.rules[o]));
    });
    [c, ...c.querySelectorAll('[data-qt-label]')].forEach((x) => { if (x.hasAttribute('data-qt-label')) x.setAttribute('data-qt-label', x.getAttribute('data-qt-label') + ' 2'); });
    el.after(c);
    veSend({ cmd: 'css', css: veCss(true) });
  } else if (m.op === 'del') {
    const el = veById(m.id);
    if (!el || el.hasAttribute('data-qt-step') || el.querySelector('[data-qt-step]')) return;
    // Pantallas sin data-qt-step (ej. la de carga): hermanas de un paso con la misma clase
    const sib = el.parentElement ? [...el.parentElement.children].find((x) => x.hasAttribute('data-qt-step')) : null;
    if (sib && sib.tagName === el.tagName && [...sib.classList].some((k) => el.classList.contains(k))) return;
    veSnap('del', m.id);
    const hadFinal = el.matches(VE_FINAL) || !!el.querySelector(VE_FINAL);
    el.remove();
    if (hadFinal && !doc.querySelector(VE_FINAL)) toast('Ojo: la lander quedó sin botón final, así que no se contarán conversiones. Agrega uno con "Botón final" o deshaz (Ctrl+Z).', true);
  } else if (m.op === 'final') {
    const el = veById(m.id), kind = m.kind === 'cta' ? 'cta' : 'call', href = veSafeHref(kind, m.href);
    if (!el || !el.matches(VE_FINAL) || !href) return;
    veSnap('final', m.id);
    veSetFinal(el, kind, href);
  } else if (m.op === 'attr') {
    const el = veById(m.id);
    if (!el || el.tagName !== 'IMG' || !['src', 'alt'].includes(m.name)) return;
    const v = m.name === 'src' ? veSafeSrc(m.value) : String(m.value || '').slice(0, 200);
    if (m.name === 'src' && !v) return;
    veSnap('attr', m.id);
    el.setAttribute(m.name, v);
  } else return;
  veSave();
}

window.addEventListener('message', (e) => {
  const f = $('veFrame');
  if (!f || e.source !== f.contentWindow || edTab !== 'visual') return;
  const m = e.data || {};
  if (!m.ve) return;
  if (m.ready) { veSend({ cmd: 'init', next: ve.next, device: ve.device, step: ve.step, hidden: ve.hidden, css: veCss(true) }); return; }
  if (m.screens) { ve.step = m.step; veRenderScreens(m.screens); return; }
  if ('sel' in m) { ve.info = m.sel; veRenderPanel(); return; }
  if (m.toast) { toast(m.toast, true); return; }
  if (m.flushed) { const r = ve.flushWait[m.flushed]; if (r) { delete ve.flushWait[m.flushed]; r(); } return; }
  if (m.op === 'undo') return veUndo();
  if (m.op === 'redo') return veRedo();
  if (m.op === 'save') return saveEditor();
  veApply(m);
});

// ---------- Pestaña ----------
function renderVisualTab() {
  veLoad();
  const { steps } = detect(ed.html);
  $('edBody').innerHTML = `<div class="ve">
    <div class="ve-top">
      <div class="seg" id="veDev"><button class="${ve.device === 'm' ? 'on' : ''}" data-d="m">${VICON.mobile}Móvil</button><button class="${ve.device === 'd' ? 'on' : ''}" data-d="d">${VICON.desktop}Escritorio</button></div>
      <div class="ve-tools">
        <button class="btn ghost sm" id="veAddImg">${VICON.image}Imagen</button>
        <button class="btn ghost sm" id="veAddText">${VICON.text}Texto</button>
        <button class="btn ghost sm" id="veAddFinal" title="Botón de llamada o CTA que cuenta la conversión">${VICON.target}Botón final</button>
        <span class="ve-sep"></span>
        <button class="icon-btn" id="veUndo" title="Deshacer (Ctrl+Z)">${VICON.undo}</button>
        <button class="icon-btn" id="veRedo" title="Rehacer (Ctrl+Shift+Z)">${VICON.redo}</button>
      </div>
    </div>
    <div class="warn-note ve-warn hidden" id="veWarn">⚠ Esta lander no tiene botón final, así que no se cuentan conversiones. Agrega uno con <b>Botón final</b>.</div>
    <div class="te-steps ve-steps ${steps.length ? '' : 'hidden'}"><span>Pantalla:</span><span id="veScreens"></span>
      <label class="te-hidden"><input type="checkbox" id="veHidden" ${ve.hidden ? 'checked' : ''}> Mostrar lo oculto</label></div>
    <div class="ve-main">
      <div class="ve-canvas" id="veCanvas"><div class="ve-stage ${ve.device === 'd' ? 'desk' : ''}"><iframe id="veFrame" sandbox="allow-scripts allow-forms" title="Editor visual"></iframe></div></div>
      <div class="ve-panel" id="vePanel"></div>
    </div>
  </div>`;
  vePaint(); veRenderPanel();
  $('veDev').querySelectorAll('button').forEach((b) => b.onclick = async () => {
    if (ve.device === b.dataset.d) return;
    await veFlush();
    ve.device = b.dataset.d;
    $('veDev').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    document.querySelector('.ve-stage').classList.toggle('desk', ve.device === 'd');
    ve.info = null; vePaint(); veRenderPanel();
  });
  if ($('veHidden')) $('veHidden').onchange = (e) => { ve.hidden = e.target.checked; veSend({ cmd: 'show', step: ve.step, hidden: ve.hidden }); };
  $('veUndo').onclick = veUndo;
  $('veRedo').onclick = veRedo;
  $('veAddImg').onclick = () => veImageModal((src, alt) => veSend({ cmd: 'insert', kind: 'img', src, alt }));
  $('veAddText').onclick = () => veSend({ cmd: 'insert', kind: 'text' });
  $('veAddFinal').onclick = () => veFinalModal(null, (f) => veSend({ cmd: 'insert', kind: 'final', final: f.kind, href: f.href, text: f.text }));
  veWarnFinal();
}
function veWarnFinal() {
  const w = $('veWarn');
  if (w) w.classList.toggle('hidden', !!(ve.doc && ve.doc.querySelector(VE_FINAL)));
}

// Selector de pantallas: lo arma la vista previa (incluye pantallas sin data-qt-step, como la de carga)
function veRenderScreens(list) {
  const box = $('veScreens');
  if (!box) return;
  box.parentElement.classList.toggle('hidden', !list.length);
  let n = 0;
  box.innerHTML = list.map((s) => `<button class="chip ${ve.step === s.key ? 'on' : ''} ${s.step ? '' : 'extra'}" data-step="${esc(s.key)}" title="${s.step ? 'Paso del embudo' : 'Pantalla que no cuenta como paso del embudo'}">${s.step ? (++n) + '. ' : ''}${esc(s.name)}${s.step ? '' : ' <small>(no cuenta)</small>'}</button>`).join('')
    + `<button class="chip ${ve.step === '*' ? 'on' : ''}" data-step="*">Todas</button>`;
  box.querySelectorAll('[data-step]').forEach((b) => b.onclick = () => {
    ve.step = b.dataset.step;
    box.querySelectorAll('[data-step]').forEach((x) => x.classList.toggle('on', x === b));
    veSend({ cmd: 'show', step: ve.step, hidden: ve.hidden });
  });
}

// Atajos de teclado cuando el foco está en el dashboard (no en un campo)
document.addEventListener('keydown', (e) => {
  if (view !== 'editor' || edTab !== 'visual' || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement && document.activeElement.tagName)) return;
  const mod = e.metaKey || e.ctrlKey, k = e.key.toLowerCase();
  if (mod && k === 'z') { e.preventDefault(); if (e.shiftKey) veRedo(); else veUndo(); }
  else if (mod && k === 'y') { e.preventDefault(); veRedo(); }
  else if (mod && k === 's') { e.preventDefault(); saveEditor(); }
});

// ---------- Panel de la derecha ----------
const vePx = (v) => Math.round(parseFloat(v) || 0);
function veHex(c) {
  const m = String(c || '').match(/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+))?/);
  if (!m) return /^#[0-9a-f]{6}$/i.test(c) ? c : '#000000';
  return '#' + [m[1], m[2], m[3]].map((x) => (+x).toString(16).padStart(2, '0')).join('');
}
const veDevName = () => (ve.device === 'm' ? 'móvil' : 'escritorio');

function veRenderPanel() {
  const p = $('vePanel');
  if (!p) return;
  const i = ve.info;
  if (!i) {
    p.innerHTML = `<div class="ve-empty">${VICON.cursor}<b>Haz clic en cualquier parte de la página</b>
      <p>para seleccionarla y cambiarla.</p>
      <ul><li><b>Textos:</b> haz clic y escribe.</li><li><b>Mover:</b> arrastra la pestaña <b>⠿ Mover</b>.</li><li><b>Espacio:</b> arrastra las barritas azules de arriba y abajo.</li><li><b>Ancho:</b> arrastra la barrita de la derecha.</li></ul>
      <p class="ve-note">Lo que cambies de tamaño y espacio se aplica solo en <b>${veDevName()}</b>. Los textos, imágenes, colores y el orden son los mismos en móvil y escritorio.</p></div>`;
    return;
  }
  const c = i.css, dev = ve.device;
  const rule = (ve.rules[i.qs] || {})[dev] || {};
  const hiddenHere = rule.display === 'none';
  const num = (prop, labelTxt, min = 0) => `<label class="ve-num"><span>${labelTxt}</span><input type="number" min="${min}" max="400" data-prop="${prop}" value="${vePx(c[prop])}"></label>`;
  const crumbs = i.crumbs.map((x, k) => `<button class="ve-crumb ${k === i.crumbs.length - 1 ? 'on' : ''}" data-sel="${esc(x.id)}">${esc(x.name)}</button>`).join('<span>›</span>');
  const bold = parseInt(c['font-weight'], 10) >= 600, ital = c['font-style'] === 'italic', und = String(c['text-decoration-line']).includes('underline');
  const align = c['text-align'];
  p.innerHTML = `
    <div class="ve-crumbs">${crumbs}</div>
    <div class="ve-acts">
      <button class="icon-btn" data-cmd="up" title="Subir">${VICON.up}</button>
      <button class="icon-btn" data-cmd="down" title="Bajar">${VICON.down}</button>
      <button class="icon-btn" data-cmd="dup" title="Duplicar" ${i.step ? 'disabled' : ''}>${ICON.copy}</button>
      <button class="icon-btn danger" data-cmd="del" title="Eliminar" ${i.step ? 'disabled' : ''}>${ICON.trash}</button>
    </div>
    ${i.img ? `<div class="ve-sec"><h4>Imagen</h4>
      <div class="ve-thumb"><img src="${esc(i.src)}" alt=""></div>
      <button class="btn ghost sm" id="veImgChange">${VICON.image}Cambiar imagen</button>
      <label class="ve-field"><span>Texto alternativo</span><input class="input" id="veAlt" maxlength="200" value="${esc(i.alt)}" placeholder="Describe la imagen"></label></div>` : ''}
    ${i.final ? `<div class="ve-sec"><h4>Botón final <small>cuenta la conversión</small></h4>
      <div class="seg ve-fkind"><button class="${i.final.kind === 'call' ? 'on' : ''}" data-fk="call">Llamada</button><button class="${i.final.kind === 'cta' ? 'on' : ''}" data-fk="cta">Link (CTA)</button></div>
      <label class="ve-field"><span>${i.final.kind === 'call' ? 'Teléfono' : 'Link de la oferta'}</span><input class="input" id="veHref" value="${esc(i.final.kind === 'call' ? i.final.href.replace(/^tel:/i, '') : i.final.href)}" placeholder="${i.final.kind === 'call' ? '+18005550100' : 'https://…'}"></label>
      <p class="ve-hint">${i.final.kind === 'call' ? 'Si Ringba cambia el número en la página, igual se cuenta la llamada.' : 'Si un script de la lander arma el link, puedes dejar #oferta.'}</p></div>` : ''}
    ${i.img ? '' : `<div class="ve-sec"><h4>Texto ${i.text ? '' : '<small>del bloque</small>'}</h4>
      <div class="ve-row">
        <button class="ve-fb ${bold ? 'on' : ''}" data-fmt="bold" title="Negrita (Ctrl+B)"><b>B</b></button>
        <button class="ve-fb ${ital ? 'on' : ''}" data-fmt="italic" title="Cursiva (Ctrl+I)"><i>I</i></button>
        <button class="ve-fb ${und ? 'on' : ''}" data-fmt="underline" title="Subrayado (Ctrl+U)"><u>U</u></button>
        <button class="ve-fb" data-fmt="strikeThrough" title="Tachado"><s>S</s></button>
        <label class="ve-color" title="Color del texto"><span style="border-bottom-color:${esc(veHex(c.color))}">A</span><input type="color" data-color="color" value="${veHex(c.color)}"></label>
        <label class="ve-color bg" title="Fondo (si seleccionas una parte del texto, solo esa parte)"><span>${VICON.marker}</span><input type="color" data-color="bg" value="${veHex(c['background-color'])}"></label>
        <button class="ve-fb" data-fmt="clear" title="Quitar formato">${VICON.clear}</button>
      </div>
      <p class="ve-hint">Selecciona una parte del texto para darle formato solo a esa parte.</p>
      <div class="ve-row">
        <div class="ve-size"><button data-size="-1" title="Más chico">A−</button><input type="number" min="8" max="120" id="veFont" value="${vePx(c['font-size'])}"><button data-size="1" title="Más grande">A+</button></div>
        <div class="seg ve-align">${['left', 'center', 'right'].map((a) => `<button class="${align === a || (a === 'left' && align === 'start') ? 'on' : ''}" data-align="${a}" title="${{ left: 'Izquierda', center: 'Centro', right: 'Derecha' }[a]}">${VICON['al_' + a]}</button>`).join('')}</div>
      </div>
    </div>`}
    <div class="ve-sec"><h4>Espacio y tamaño <small>en ${veDevName()}</small></h4>
      <div class="ve-grid">${num('margin-top', 'Espacio arriba')}${num('margin-bottom', 'Espacio abajo')}${num('padding-top', 'Relleno arriba')}${num('padding-bottom', 'Relleno abajo')}${num('padding-left', 'Relleno lados')}${num('border-radius', 'Esquinas')}</div>
      <div class="ve-row ve-width"><label class="ve-num"><span>Ancho (px)</span><input type="number" min="20" max="2000" id="veWidth" value="${vePx(c.width)}"></label>
        <button class="chip" id="veWFull">Todo el ancho</button><button class="chip" id="veWAuto">Automático</button></div>
      <label class="te-hidden ve-hide"><input type="checkbox" id="veHide" ${hiddenHere ? 'checked' : ''} ${i.step ? 'disabled' : ''}> Ocultar en ${veDevName()}</label>
      ${Object.keys(rule).length ? `<button class="ve-link" id="veReset">Quitar los cambios de tamaño y espacio en ${veDevName()}</button>` : ''}
    </div>`;
  p.querySelectorAll('[data-sel]').forEach((b) => b.onclick = () => veSend({ cmd: 'select', id: b.dataset.sel }));
  p.querySelectorAll('[data-cmd]').forEach((b) => b.onclick = () => veSend({ cmd: b.dataset.cmd }));
  // mousedown con preventDefault: así no se pierde la selección de texto dentro de la vista previa
  p.querySelectorAll('[data-fmt]').forEach((b) => { b.onmousedown = (e) => e.preventDefault(); b.onclick = () => veSend({ cmd: 'fmt', name: b.dataset.fmt }); });
  p.querySelectorAll('[data-color]').forEach((inp) => inp.onchange = () => veSend({ cmd: 'fmt', name: inp.dataset.color, value: inp.value }));
  const style = (props, d) => veSend({ cmd: 'style', props, dev: d || dev });
  p.querySelectorAll('[data-size]').forEach((b) => b.onclick = () => { const v = Math.max(8, vePx(c['font-size']) + 2 * b.dataset.size); style({ 'font-size': v + 'px' }); });
  if ($('veFont')) $('veFont').onchange = (e) => { const v = Math.min(120, Math.max(8, +e.target.value || 16)); style({ 'font-size': v + 'px' }); };
  p.querySelectorAll('[data-align]').forEach((b) => b.onclick = () => style({ 'text-align': b.dataset.align }));
  p.querySelectorAll('.ve-grid input').forEach((inp) => inp.onchange = () => style({ [inp.dataset.prop]: Math.max(0, Math.min(400, +inp.value || 0)) + 'px' }));
  $('veWidth').onchange = (e) => style({ width: Math.max(20, +e.target.value || 0) + 'px', 'max-width': '100%', ...(i.img ? { height: 'auto' } : {}) });
  $('veWFull').onclick = () => style({ width: '100%', 'max-width': '100%', ...(i.img ? { height: 'auto' } : {}) });
  $('veWAuto').onclick = () => style({ width: '', 'max-width': '', height: '' });
  $('veHide').onchange = (e) => style({ display: e.target.checked ? 'none' : '' });
  if ($('veReset')) $('veReset').onclick = () => style(Object.fromEntries(Object.keys(rule).map((k) => [k, ''])));
  if (i.final) {
    const setF = (kind, raw) => {
      const href = veSafeHref(kind, kind === 'call' ? 'tel:' + String(raw).trim().replace(/^tel:/i, '') : String(raw).trim());
      if (!href) return toast(kind === 'call' ? 'Escribe un teléfono válido, ej: +18005550100' : 'Escribe un link que empiece con https:// (o #oferta)', true);
      veSend({ cmd: 'final', kind, href });
    };
    $('veHref').onchange = (e) => setF(i.final.kind, e.target.value);
    p.querySelectorAll('[data-fk]').forEach((b) => b.onclick = () => {
      if (b.dataset.fk === i.final.kind) return;
      setF(b.dataset.fk, b.dataset.fk === 'call' ? '+18005550100' : '#oferta');
    });
  }
  if (i.img) {
    $('veImgChange').onclick = () => veImageModal((src) => veSend({ cmd: 'attr', name: 'src', value: src }));
    $('veAlt').onchange = (e) => veSend({ cmd: 'attr', name: 'alt', value: e.target.value });
  }
}

// ---------- Botón final ----------
function veFinalModal(_, onOk) {
  const ov = modalShell(`
    <div class="m-ico" style="background:var(--brand-soft);color:var(--brand-ink)">${VICON.target}</div>
    <h3>Agregar botón final</h3>
    <p style="color:var(--muted)">Es el botón que cuenta la conversión en el embudo. Se agrega debajo de lo que tengas seleccionado.</p>
    <div class="seg ve-fkind" id="veFk"><button class="on" data-fk="call">Llamada</button><button data-fk="cta">Link a la oferta (CTA)</button></div>
    <label id="veFHrefL">Teléfono</label><input class="input" id="veFHref" placeholder="+18005550100" value="+18005550100">
    <label>Texto del botón</label><input class="input" id="veFText" maxlength="120" value="Llamar ahora">
    <p class="err hidden" id="veFErr" style="margin:12px 0 0"></p>
    <div class="actions"><button class="btn ghost" data-a="no">Cancelar</button><button class="btn" data-a="ok">Agregar</button></div>`);
  let kind = 'call';
  const q = (s) => ov.querySelector(s);
  q('[data-a=no]').onclick = () => ov.remove();
  ov.querySelectorAll('[data-fk]').forEach((b) => b.onclick = () => {
    kind = b.dataset.fk;
    ov.querySelectorAll('[data-fk]').forEach((x) => x.classList.toggle('on', x === b));
    q('#veFHrefL').textContent = kind === 'call' ? 'Teléfono' : 'Link de la oferta';
    q('#veFHref').placeholder = kind === 'call' ? '+18005550100' : 'https://…';
    q('#veFHref').value = kind === 'call' ? '+18005550100' : '';
    q('#veFText').value = kind === 'call' ? 'Llamar ahora' : 'Ver si califico →';
  });
  q('[data-a=ok]').onclick = () => {
    const raw = q('#veFHref').value.trim(), text = q('#veFText').value.trim();
    const href = veSafeHref(kind, kind === 'call' ? 'tel:' + raw.replace(/^tel:/i, '') : (raw || '#oferta'));
    const e = q('#veFErr');
    const msg = !text ? 'Escribe el texto del botón.' : !href ? (kind === 'call' ? 'Escribe un teléfono válido, ej: +18005550100' : 'El link tiene que empezar con https:// (o déjalo vacío para usar #oferta).') : '';
    e.textContent = msg; e.classList.toggle('hidden', !msg);
    if (msg) return;
    ov.remove();
    onOk({ kind, href, text });
  };
}

// ---------- Imágenes ----------
// Achica la foto en el navegador (máx. 1600px de ancho, WebP) para que cargue rápido en el celular
async function veShrink(file) {
  if (file.type === 'image/gif') return file;
  const bmp = await createImageBitmap(file);
  const s = Math.min(1, 1600 / bmp.width);
  const cv = document.createElement('canvas');
  cv.width = Math.round(bmp.width * s); cv.height = Math.round(bmp.height * s);
  cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
  const blob = await new Promise((r) => cv.toBlob(r, 'image/webp', 0.85));
  if (blob && blob.type === 'image/webp') return blob;
  return new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.85));
}

function veImageModal(onPick) {
  const ov = modalShell(`
    <div class="m-ico" style="background:var(--brand-soft);color:var(--brand-ink)">${VICON.image}</div>
    <h3>Agregar imagen</h3>
    <p style="color:var(--muted)">Sube una foto de tu computadora o pega el link de una imagen.</p>
    <label class="ve-drop-zone" id="veDZ"><input type="file" id="veFile" accept="image/jpeg,image/png,image/webp,image/gif" hidden>
      <span>${VICON.upload}</span><b>Elegir archivo</b><small>JPG, PNG, WebP o GIF. Se achica sola para que cargue rápido.</small></label>
    <label>O pega el link (https://…)</label><input class="input" id="veUrl" placeholder="https://…/foto.jpg">
    <label>Texto alternativo (opcional)</label><input class="input" id="veAltNew" maxlength="200" placeholder="Ej: Pareja de adultos mayores sonriendo">
    <p class="err hidden" id="veImgErr" style="margin:12px 0 0"></p>
    <div class="actions"><button class="btn ghost" data-a="no">Cancelar</button><button class="btn" data-a="ok">Agregar</button></div>`);
  const close = () => ov.remove();
  const err = (m) => { const e = ov.querySelector('#veImgErr'); e.textContent = m; e.classList.toggle('hidden', !m); };
  let file = null;
  ov.querySelector('[data-a=no]').onclick = close;
  const dz = ov.querySelector('#veDZ');
  ov.querySelector('#veFile').onchange = (e) => { file = e.target.files[0] || null; if (file) dz.querySelector('b').textContent = file.name; };
  dz.ondragover = (e) => { e.preventDefault(); dz.classList.add('over'); };
  dz.ondragleave = () => dz.classList.remove('over');
  dz.ondrop = (e) => { e.preventDefault(); dz.classList.remove('over'); file = e.dataTransfer.files[0] || null; if (file) dz.querySelector('b').textContent = file.name; };
  ov.querySelector('[data-a=ok]').onclick = async (e) => {
    const btn = e.currentTarget, alt = ov.querySelector('#veAltNew').value.trim();
    err('');
    const url = ov.querySelector('#veUrl').value.trim();
    if (!file && !url) return err('Elige un archivo o pega un link.');
    if (!file) {
      if (!/^https:\/\/[^\s"'<>]+$/i.test(url)) return err('El link tiene que empezar con https://');
      close(); onPick(url, alt); return;
    }
    if (!/^image\/(jpeg|png|webp|gif)$/.test(file.type)) return err('Formato no permitido. Usa JPG, PNG, WebP o GIF.');
    btn.disabled = true; btn.textContent = 'Subiendo…';
    try {
      const blob = await veShrink(file);
      const r = await api('/assets', { method: 'POST', body: blob, headers: { 'Content-Type': blob.type } });
      close(); onPick(r.url, alt);
    } catch (ex) { btn.disabled = false; btn.textContent = 'Agregar'; if (ex.message !== '401') err(ex.message); }
  };
}

// ---------- Nombres de respuesta en el reporte ----------
// t.js manda cada clic con el data-qt-label del botón (o su texto si no tiene). Si cambias el texto,
// guardamos en ed.labels qué nombre mostrar: el reporte usa el texto nuevo y suma los clics de antes.
const VE_BTN = 'a,button,[role=button],input[type=submit],input[type=button],[data-qt-label]';
const veNorm = (v) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, 60);
// Nombre para mostrar: sin íconos al inicio (✓, ✕, 📞…)
const veShown = (v) => veNorm(String(v || '').replace(/^[^\p{L}\p{N}¿¡]+/u, ''));

// Igual que stepOf() de t.js
function veStepOf(el) {
  let x = el.closest('[data-qt-step]');
  if (x) return x.getAttribute('data-qt-step');
  x = el.closest('section[id],[id^="panel"],[id^="step"]');
  return x ? x.id : 'pagina';
}

// Botones que cambian al editar el elemento: el botón que lo contiene o los que tiene adentro
function veButtons(el) {
  const up = el.closest(VE_BTN);
  return (up ? [up] : [...el.querySelectorAll(VE_BTN)]).map((b) => ({
    step: veStepOf(b),
    sent: veNorm(b.getAttribute('data-qt-label')) || veNorm(b.textContent), // lo que manda t.js
    text: veShown(b.textContent),
    tel: /^tel:/i.test(b.getAttribute('href') || '') || b.hasAttribute('data-qt-cta'), // el botón final no es una respuesta
  }));
}

// Lo que t.js mandaba al empezar a editar ese botón (así no se juntan nombres a medio escribir)
let veBase = {};
function veRenameButtons(id, before, after) {
  if (before.length !== after.length) return;
  before.forEach((b, i) => {
    const a = after[i];
    if (a.tel || !a.text || a.step !== b.step || a.text === b.text) return;
    const key = ed.slug + ':' + id + ':' + i;
    if (!veBase[key]) veBase[key] = b;
    const base = veBase[key];
    const map = ed.labels = ed.labels || {};
    const m = map[a.step] = map[a.step] || {};
    const shown = m[base.sent] || base.sent; // nombre que mostraba el reporte
    // Todo lo que se mostraba con el nombre viejo pasa al nuevo
    Object.keys(m).forEach((k) => { if (m[k] === shown) m[k] = a.text; });
    m[base.sent] = a.text;
    Object.keys(m).forEach((k) => { if (k === m[k]) delete m[k]; });
    if (!Object.keys(m).length) delete map[a.step];
  });
}

const VICON = (() => {
  const s = (d, w = 16) => `<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  return {
    mobile: s('<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>', 14),
    desktop: s('<rect x="2" y="4" width="20" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>', 14),
    image: s('<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="M21 15l-5-5L5 21"/>', 15),
    text: s('<path d="M4 7V5h16v2M9 19h6M12 5v14"/>', 15),
    target: s('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>', 15),
    undo: s('<path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>'),
    redo: s('<path d="M15 14l5-5-5-5"/><path d="M20 9H9a5 5 0 0 0 0 10h3"/>'),
    up: s('<path d="M12 19V5M5 12l7-7 7 7"/>'),
    down: s('<path d="M12 5v14M19 12l-7 7-7-7"/>'),
    cursor: s('<path d="M4 4l7 17 2.5-7.5L21 11z"/>', 28),
    marker: s('<path d="M9 11l-6 6v3h9l3-3"/><path d="M22 12l-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4"/>', 14),
    clear: s('<path d="M4 7V5h11M9 19h4M11 5l-2 14M15 15l6 6M21 15l-6 6"/>', 15),
    upload: s('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>', 22),
    al_left: s('<path d="M3 6h18M3 12h12M3 18h16"/>', 15),
    al_center: s('<path d="M3 6h18M6 12h12M4 18h16"/>', 15),
    al_right: s('<path d="M3 6h18M9 12h12M5 18h16"/>', 15),
  };
})();
