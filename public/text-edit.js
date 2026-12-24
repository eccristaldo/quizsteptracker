// ---------- Builder: editar los textos de la lander directo en la vista previa ----------
// Cómo funciona:
// - El HTML de la lander se lee con DOMParser (no corre nada) y se marca cada elemento que tiene texto
//   con data-qte="N". Esa copia marcada es la "fuente" mientras editas.
// - La vista previa en modo edición es otra copia SIN los scripts de la lander (no avanza de paso, no
//   cuenta visitas, no cambia textos sola), con los textos editables y un script chico que avisa cada cambio.
// - Cada cambio se aplica al elemento N de la fuente y se vuelve a armar el HTML. Solo cambia el
//   contenido de ese elemento: los atributos (data-qt-step, data-qt-label, href tel:, clases) no se tocan.
// - Si cambias el texto de un botón de respuesta, se guarda el nombre nuevo en landers.labels (ver lib/labels.js).

let te = { on: false, doc: null, step: '', hidden: false };
const TE_SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TITLE', 'TEXTAREA', 'SELECT', 'OPTION', 'SVG', 'TEMPLATE', 'IFRAME', 'HEAD']);

// Marca los elementos con texto propio (el más externo; lo de adentro se edita junto)
function teParse(html) {
  const doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
  let n = 0;
  const walk = (el, inside) => {
    for (const c of el.children) {
      if (TE_SKIP.has(c.tagName.toUpperCase())) continue;
      let mark = inside;
      if (!inside && [...c.childNodes].some((x) => x.nodeType === 3 && x.nodeValue.trim())) {
        c.setAttribute('data-qte', String(++n)); mark = true;
      }
      walk(c, mark);
    }
  };
  walk(doc.body, false);
  return doc;
}

function teClean(root) {
  root.querySelectorAll('*').forEach((el) => {
    [...el.attributes].forEach((a) => { if (a.name.startsWith('data-qte')) el.removeAttribute(a.name); });
  });
}

function teSerialize(doc, hadDoctype) {
  const root = doc.documentElement.cloneNode(true);
  teClean(root);
  return (hadDoctype ? '<!DOCTYPE html>\n' : '') + root.outerHTML;
}

// Script que corre dentro de la vista previa en modo edición
const TE_FRAME_SCRIPT = `(function(){
  var steps = [].slice.call(document.querySelectorAll('[data-qt-step]'));
  function clear(){ [].slice.call(document.querySelectorAll('[data-qte-show],[data-qte-hide],[data-qte-rev]')).forEach(function(e){ e.removeAttribute('data-qte-show'); e.removeAttribute('data-qte-hide'); e.removeAttribute('data-qte-rev'); }); }
  function show(name, hidden){
    clear();
    var cur = null;
    if (steps.length && name) steps.forEach(function(s){
      if (name === '*' || s.getAttribute('data-qt-step') === name) { if (!cur) cur = s; if (getComputedStyle(s).display === 'none') s.setAttribute('data-qte-show', ''); }
      else s.setAttribute('data-qte-hide', '');
    });
    if (hidden) {
      var scope = (name && name !== '*' && cur) ? cur : document.body;
      [].slice.call(scope.querySelectorAll('*')).forEach(function(el){
        if (/^(SCRIPT|STYLE|TEMPLATE|svg)$/i.test(el.tagName) || el.closest('[data-qte-hide]')) return;
        if (getComputedStyle(el).display === 'none') el.setAttribute('data-qte-rev', '');
      });
    }
    window.scrollTo(0, 0);
  }
  function clean(el){ var c = el.cloneNode(true); [].slice.call(c.querySelectorAll('*')).forEach(function(x){ [].slice.call(x.attributes).forEach(function(a){ if (a.name.indexOf('data-qte') === 0) x.removeAttribute(a.name); }); }); return c.innerHTML; }
  var timers = {};
  function send(el){ clearTimeout(timers[el.getAttribute('data-qte')]); parent.postMessage({ qte: 'edit', id: el.getAttribute('data-qte'), html: clean(el) }, '*'); }
  document.addEventListener('input', function(e){ var el = e.target.closest && e.target.closest('[data-qte]'); if (!el) return; var id = el.getAttribute('data-qte'); clearTimeout(timers[id]); timers[id] = setTimeout(function(){ send(el); }, 300); });
  document.addEventListener('focusout', function(e){ var el = e.target.closest && e.target.closest('[data-qte]'); if (el) send(el); });
  // Botones y links no hacen nada mientras editas
  document.addEventListener('click', function(e){ if (e.target.closest && e.target.closest('a,button,input,label,form')) e.preventDefault(); }, true);
  document.addEventListener('submit', function(e){ e.preventDefault(); }, true);
  // Enter no crea bloques nuevos (Shift+Enter = salto de línea)
  document.addEventListener('keydown', function(e){
    if (e.key === 'Enter' && e.target.closest && e.target.closest('[data-qte]')) { e.preventDefault(); if (e.shiftKey) document.execCommand('insertLineBreak'); }
    if (e.key === ' ' && e.target.closest && e.target.closest('button[data-qte]')) { e.preventDefault(); document.execCommand('insertText', false, ' '); }
  });
  // Pegar solo texto (sin formato de Word, etc.)
  document.addEventListener('paste', function(e){ e.preventDefault(); var t = (e.clipboardData || window.clipboardData).getData('text/plain'); document.execCommand('insertText', false, t.replace(/\\s*\\n\\s*/g, ' ')); });
  window.addEventListener('message', function(e){ var d = e.data || {}; if (d.qte === 'show') show(d.step, d.hidden); });
  parent.postMessage({ qte: 'ready' }, '*');
})();`;

const TE_FRAME_CSS = `[data-qte]{outline:1px dashed rgba(99,102,241,.55)!important;outline-offset:2px;cursor:text!important;-webkit-user-select:text!important;user-select:text!important}
[data-qte]:hover{outline:2px solid #6366f1!important}
[data-qte]:focus{outline:2px solid #6366f1!important;background-color:rgba(99,102,241,.08)}
[data-qte-hide]{display:none!important}
[data-qte-show],[data-qte-rev]{display:revert!important}
*{animation:none!important;transition:none!important}`;

// HTML de la vista previa en modo edición
function teFrameHtml() {
  te.doc = teParse(ed.html);
  te.base = {};
  te.doctype = /^\s*<!doctype/i.test(String(ed.html || ''));
  const copy = te.doc.cloneNode(true);
  // Sin los scripts de la lander ni sus eventos en línea (onclick, onload…)
  copy.querySelectorAll('script, meta[http-equiv], base').forEach((s) => s.remove());
  copy.querySelectorAll('*').forEach((el) => {
    [...el.attributes].forEach((a) => { if (/^on/i.test(a.name)) el.removeAttribute(a.name); });
    if (el.hasAttribute('data-qte')) { el.setAttribute('contenteditable', 'true'); el.setAttribute('spellcheck', 'false'); }
  });
  const st = copy.createElement('style'); st.textContent = TE_FRAME_CSS; copy.head.appendChild(st);
  const sc = copy.createElement('script'); sc.textContent = TE_FRAME_SCRIPT; copy.body.appendChild(sc);
  return '<!DOCTYPE html>\n' + copy.documentElement.outerHTML;
}

function teShow() {
  const f = $('edFrame');
  if (f && f.contentWindow) f.contentWindow.postMessage({ qte: 'show', step: te.step, hidden: te.hidden }, '*');
}

// Barra de pasos arriba de la vista previa
function teBarHTML() {
  const { steps } = detect(ed.html);
  if (!te.step) te.step = steps[0] || '';
  if (te.step && te.step !== '*' && !steps.includes(te.step)) te.step = steps[0] || '';
  const chips = steps.map((s, i) => `<button class="chip ${te.step === s ? 'on' : ''}" data-step="${esc(s)}">${i + 1}. ${esc(s)}</button>`).join('');
  return `<p class="te-help">Haz clic en cualquier texto para cambiarlo. Mientras editas, los botones no avanzan y no se cuentan visitas. Si cambias una respuesta, el reporte muestra el texto nuevo y le suma los clics de antes.</p>
    ${steps.length ? `<div class="te-steps"><span>Pantalla:</span>${chips}<button class="chip ${te.step === '*' ? 'on' : ''}" data-step="*">Todas</button></div>` : ''}
    <label class="te-hidden"><input type="checkbox" id="teHidden" ${te.hidden ? 'checked' : ''}> Mostrar también lo oculto (ej. botón de llamada que aparece con retraso)</label>`;
}

function teBindBar() {
  const bar = $('teBar'); if (!bar) return;
  bar.innerHTML = te.on ? teBarHTML() : '';
  bar.classList.toggle('hidden', !te.on);
  if (!te.on) return;
  bar.querySelectorAll('[data-step]').forEach((b) => b.onclick = () => { te.step = b.dataset.step; teBindBar(); teShow(); });
  $('teHidden').onchange = (e) => { te.hidden = e.target.checked; teShow(); };
}

function teSetMode(on) {
  te.on = on;
  $('pvMode').querySelectorAll('button').forEach((x) => x.classList.toggle('on', (x.dataset.m === 'edit') === on));
  $('pvWrap').classList.toggle('editing', on);
  teBindBar();
  paintPreview();
}

// ---- Nombres de respuesta en el reporte ----
// t.js manda cada clic con el data-qt-label del botón (o su texto si no tiene). Si cambias el texto,
// guardamos en ed.labels qué nombre mostrar: el reporte usa el texto nuevo y suma los clics de antes.
const TE_BTN = 'a,button,[role=button],input[type=submit],input[type=button],[data-qt-label]';
const teNorm = (v) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, 60);
// Nombre para mostrar: sin íconos al inicio (✓, ✕, 📞…)
const teShown = (v) => teNorm(String(v || '').replace(/^[^\p{L}\p{N}¿¡]+/u, ''));

// Igual que stepOf() de t.js
function teStepOf(el) {
  let x = el.closest('[data-qt-step]');
  if (x) return x.getAttribute('data-qt-step');
  x = el.closest('section[id],[id^="panel"],[id^="step"]');
  return x ? x.id : 'pagina';
}

// Botones que cambian al editar el elemento: el botón que lo contiene o los que tiene adentro
function teButtons(el) {
  const up = el.closest(TE_BTN);
  return (up ? [up] : [...el.querySelectorAll(TE_BTN)]).map((b) => ({
    step: teStepOf(b),
    sent: teNorm(b.getAttribute('data-qt-label')) || teNorm(b.textContent), // lo que manda t.js
    text: teShown(b.textContent),
    tel: /^tel:/i.test(b.getAttribute('href') || ''),
  }));
}

// Lo que t.js mandaba al abrir el editor, por botón (así no se juntan nombres a medio escribir)
te.base = {};
function teRenameButtons(id, before, after) {
  if (before.length !== after.length) return;
  before.forEach((b, i) => {
    const a = after[i];
    if (a.tel || !a.text || a.step !== b.step || a.text === b.text) return;
    const key = id + ':' + i;
    if (!te.base[key]) te.base[key] = b;
    const base = te.base[key];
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

// Cambios que llegan desde la vista previa
window.addEventListener('message', (e) => {
  const f = $('edFrame');
  if (!te.on || !f || e.source !== f.contentWindow) return;
  const d = e.data || {};
  if (d.qte === 'ready') { teShow(); return; }
  if (d.qte !== 'edit' || !te.doc) return;
  const el = te.doc.querySelector(`[data-qte="${String(d.id).replace(/[^0-9]/g, '')}"]`);
  if (!el || el.innerHTML === d.html) return;
  const before = teButtons(el);
  el.innerHTML = String(d.html);
  teClean(el);
  teRenameButtons(d.id, before, teButtons(el));
  ed.html = teSerialize(te.doc, te.doctype);
  markDirty();
});
