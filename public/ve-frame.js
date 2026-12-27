// ---------- Editor visual: script que corre DENTRO de la vista previa ----------
// La vista previa es una copia de la lander sin sus scripts (ver visual-edit.js). Cada elemento tiene
// data-ve="N", el mismo número que en la copia "fuente" que guarda el dashboard. Aquí solo se maneja
// el mouse y se avisa cada cambio al dashboard con postMessage ({ve:1, op:...}); el dashboard aplica
// el mismo cambio a la fuente y arma el HTML que se guarda.
(function () {
  'use strict';
  var A = 'data-ve';
  var cfg = { next: 1, device: 'm' };
  var sel = null, editing = null, drag = null, lastRange = null, textTimer = null, tempProps = [];
  var TEXT_TAGS = /^(P|H[1-6]|SPAN|A|BUTTON|LABEL|LI|STRONG|EM|B|I|U|SMALL|TD|TH|BLOCKQUOTE|FIGCAPTION|DIV|SECTION)$/;

  function post(m) { m.ve = 1; parent.postMessage(m, '*'); }
  function id(el) { return el ? el.getAttribute(A) : null; }
  function own(el) { for (var n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 3 && n.nodeValue.trim()) return true; return false; }
  function isStep(el) { return el.hasAttribute('data-qt-step') || !!el.querySelector('[data-qt-step]') || isScreen(el) || screens.some(function (x) { return el.contains(x); }); }
  // Botón final que cuenta la conversión: llamada (tel:) o CTA de lead gen (data-qt-cta)
  var FINAL = 'a[href^="tel:" i], [data-qt-cta]';
  function hasTel(el) { return (el.matches(FINAL) || !!el.querySelector(FINAL)); }

  // Mismo numerado que veNumber() en visual-edit.js (los dos lados tienen que dar los mismos números)
  function number(el, n) {
    var t = el.tagName.toUpperCase();
    if (t === 'SCRIPT' || t === 'NOSCRIPT' || t === 'TEMPLATE') return n;
    el.setAttribute(A, String(n++));
    if (t !== 'SVG') for (var i = 0; i < el.children.length; i++) n = number(el.children[i], n);
    return n;
  }

  // Qué se selecciona al hacer clic: el bloque de texto completo (no una palabra suelta) o la imagen
  function pick(node) {
    var el = node && (node.nodeType === 1 ? node : node.parentElement);
    el = el && el.closest && el.closest('[' + A + ']');
    if (!el) return null;
    if (el.tagName === 'IMG' || el.closest('svg')) return el.closest('svg') ? el.closest('svg').closest('[' + A + ']') || el : el;
    var r = null;
    for (var x = el; x && x !== document.body; x = x.parentElement) if (x.hasAttribute(A) && own(x)) r = x;
    return r || el;
  }
  function textRoot(el) { return el && el.tagName !== 'IMG' && own(el) && TEXT_TAGS.test(el.tagName) ? el : null; }

  // ---------- Capa del editor (marcos, manijas, línea de soltar) ----------
  var ui = document.createElement('div');
  ui.id = 've-ui';
  ui.innerHTML = '<div class="ve-hov"></div><div class="ve-box"><div class="ve-tag"><span class="ve-move" title="Arrastra para mover">⠿ Mover</span><b></b></div>' +
    '<div class="ve-h ve-mt" data-h="mt" title="Arrastra para dar espacio arriba"></div><div class="ve-h ve-mb" data-h="mb" title="Arrastra para dar espacio abajo"></div>' +
    '<div class="ve-h ve-w" data-h="w" title="Arrastra para cambiar el ancho"></div></div><div class="ve-drop"></div><div class="ve-tip"></div>';
  document.documentElement.appendChild(ui);
  var hovBox = ui.querySelector('.ve-hov'), selBox = ui.querySelector('.ve-box'), tag = ui.querySelector('.ve-tag b'),
    dropLine = ui.querySelector('.ve-drop'), tip = ui.querySelector('.ve-tip');
  var hover = null;

  function place(box, el) {
    if (!el || !el.isConnected) { box.style.display = 'none'; return; }
    var r = el.getBoundingClientRect();
    if (!r.width && !r.height) { box.style.display = 'none'; return; }
    box.style.display = 'block';
    box.style.left = r.left + 'px'; box.style.top = r.top + 'px';
    box.style.width = r.width + 'px'; box.style.height = r.height + 'px';
    if (box === selBox) selBox.classList.toggle('ve-low', r.top < 24);
  }
  (function loop() { place(selBox, sel); place(hovBox, hover && hover !== sel && !drag ? hover : null); requestAnimationFrame(loop); })();

  function label(el) {
    var t = el.tagName.toLowerCase();
    var names = { img: 'Imagen', p: 'Texto', h1: 'Título', h2: 'Título', h3: 'Título', h4: 'Título', button: 'Botón', a: 'Link', span: 'Texto', li: 'Texto', section: 'Sección', form: 'Formulario', input: 'Campo', label: 'Texto' };
    if (el.hasAttribute('data-qt-step')) return 'Pantalla: ' + el.getAttribute('data-qt-step');
    if (isScreen(el)) return 'Pantalla: ' + screenName(el);
    if (el.matches('a[href^="tel:" i]')) return 'Botón de llamada';
    if (el.hasAttribute('data-qt-cta')) return 'Botón final (CTA)';
    return names[t] || (t === 'div' ? 'Bloque' : t);
  }

  // ---------- Selección ----------
  function info(el) {
    if (!el) return null;
    var cs = getComputedStyle(el), pr = el.parentElement ? el.parentElement.getBoundingClientRect().width : 0;
    var crumbs = [], x = el;
    while (x && x !== document.body && crumbs.length < 6) { if (x.hasAttribute(A)) crumbs.unshift({ id: id(x), name: label(x) }); x = x.parentElement; }
    return {
      id: id(el), qs: el.getAttribute('data-qs') || '', name: label(el), crumbs: crumbs,
      text: !!textRoot(el), img: el.tagName === 'IMG', src: el.tagName === 'IMG' ? el.getAttribute('src') : '', alt: el.getAttribute('alt') || '',
      step: isStep(el), tel: hasTel(el),
      final: el.matches(FINAL) ? { kind: el.hasAttribute('data-qt-cta') ? 'cta' : 'call', href: el.getAttribute('href') || '' } : null,
      css: {
        'font-size': cs.fontSize, color: cs.color, 'background-color': cs.backgroundColor, 'text-align': cs.textAlign,
        'font-weight': cs.fontWeight, 'font-style': cs.fontStyle, 'text-decoration-line': cs.textDecorationLine,
        'margin-top': cs.marginTop, 'margin-bottom': cs.marginBottom, 'padding-top': cs.paddingTop, 'padding-bottom': cs.paddingBottom,
        'padding-left': cs.paddingLeft, 'padding-right': cs.paddingRight, width: cs.width, 'border-radius': cs.borderTopLeftRadius, 'line-height': cs.lineHeight,
      },
      parentWidth: pr,
    };
  }
  function select(el) {
    if (editing && editing !== el) stopEdit();
    sel = el;
    if (el) tag.textContent = label(el);
    post({ sel: info(el) });
  }
  function refreshSel() { if (sel) post({ sel: info(sel) }); }

  // ---------- Textos ----------
  function clean(el) {
    var c = el.cloneNode(true);
    c.querySelectorAll('[contenteditable]').forEach(function (x) { x.removeAttribute('contenteditable'); });
    return c.innerHTML;
  }
  function sendText() {
    clearTimeout(textTimer); textTimer = null;
    if (editing) post({ op: 'text', id: id(editing), html: clean(editing) });
  }
  function startEdit(el) {
    if (editing === el) return;
    stopEdit();
    editing = el;
    el.setAttribute('contenteditable', 'true');
    el.setAttribute('spellcheck', 'false');
  }
  function stopEdit() {
    if (!editing) return;
    if (textTimer) sendText();
    editing.removeAttribute('contenteditable'); editing.removeAttribute('spellcheck');
    editing = null;
  }
  document.addEventListener('input', function (e) {
    if (!editing || !editing.contains(e.target)) return;
    clearTimeout(textTimer); textTimer = setTimeout(sendText, 350);
  });
  document.addEventListener('selectionchange', function () {
    var s = getSelection();
    if (editing && s.rangeCount && editing.contains(s.anchorNode)) lastRange = s.getRangeAt(0).cloneRange();
  });
  function hasRange() {
    if (!editing || !lastRange || lastRange.collapsed) return false;
    if (!editing.contains(lastRange.commonAncestorContainer)) return false;
    editing.focus({ preventScroll: true });
    var s = getSelection(); s.removeAllRanges(); s.addRange(lastRange);
    return true;
  }

  // ---------- Estilos (se guardan como reglas por dispositivo en el dashboard) ----------
  function qsOf(el) {
    var q = el.getAttribute('data-qs');
    if (!q) { q = 'q' + Math.random().toString(36).slice(2, 8); el.setAttribute('data-qs', q); }
    return q;
  }
  function setStyle(el, props, dev) {
    post({ op: 'style', id: id(el), qs: qsOf(el), dev: dev || cfg.device, props: props });
  }
  function temp(el, prop, val) { el.style.setProperty(prop, val, 'important'); tempProps.push([el, prop]); }
  function clearTemp() { tempProps.forEach(function (t) { t[0].style.removeProperty(t[1]); if (!t[0].getAttribute('style')) t[0].removeAttribute('style'); }); tempProps = []; }

  // ---------- Mouse ----------
  document.addEventListener('mousemove', function (e) {
    if (drag) return dragMove(e);
    hover = pick(e.target);
  }, true);
  document.addEventListener('mouseleave', function () { hover = null; });

  document.addEventListener('mousedown', function (e) {
    var h = e.target.closest && e.target.closest('#ve-ui [data-h], #ve-ui .ve-move');
    if (h) { e.preventDefault(); startDrag(e, h.classList.contains('ve-move') ? 'move' : h.getAttribute('data-h')); return; }
    var t = pick(e.target);
    if (!t) { select(null); return; }
    if (t !== sel) select(t);
    var tr = textRoot(t);
    if (tr) startEdit(tr); // el navegador pone el cursor donde hiciste clic
    else { stopEdit(); e.preventDefault(); }
  }, true);
  // Los botones y links no navegan ni avanzan mientras editas
  document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('a,button,input,label,form,summary,select')) e.preventDefault(); }, true);
  document.addEventListener('submit', function (e) { e.preventDefault(); }, true);

  function startDrag(e, kind) {
    if (!sel) return;
    stopEdit();
    var cs = getComputedStyle(sel);
    drag = { kind: kind, x: e.clientX, y: e.clientY, el: sel,
      start: kind === 'mt' ? parseFloat(cs.marginTop) : kind === 'mb' ? parseFloat(cs.marginBottom) : kind === 'w' ? sel.getBoundingClientRect().width : 0 };
    document.documentElement.classList.add('ve-dragging', kind === 'move' ? 've-moving' : 've-sizing');
  }
  function showTip(e, text) { tip.textContent = text; tip.style.display = 'block'; tip.style.left = (e.clientX + 14) + 'px'; tip.style.top = (e.clientY + 14) + 'px'; }

  function dropTarget(x, y) {
    var el = document.elementFromPoint(x, y);
    el = el && el.closest && el.closest('[' + A + ']');
    if (!el || el === document.body) return null;
    // No soltar dentro de un texto: se usa el bloque de texto completo
    var r = null;
    for (var p = el; p && p !== document.body; p = p.parentElement) if (p.hasAttribute(A) && own(p)) r = p;
    el = r || el;
    if (el === drag.el || drag.el.contains(el) || el.contains(drag.el)) return null;
    var rect = el.getBoundingClientRect(), pcs = el.parentElement ? getComputedStyle(el.parentElement) : null;
    var row = pcs && ((pcs.display.indexOf('flex') >= 0 && pcs.flexDirection.indexOf('row') === 0) || pcs.display.indexOf('grid') >= 0) &&
      el.parentElement.getBoundingClientRect().width > rect.width * 1.6;
    var before = row ? x < rect.left + rect.width / 2 : y < rect.top + rect.height / 2;
    return { el: el, where: before ? 'before' : 'after', row: row, rect: rect };
  }

  function dragMove(e) {
    var d = drag, dx = e.clientX - d.x, dy = e.clientY - d.y, v;
    if (d.kind === 'mt' || d.kind === 'mb') {
      v = Math.max(0, Math.round(d.start + dy));
      temp(d.el, d.kind === 'mt' ? 'margin-top' : 'margin-bottom', v + 'px');
      d.val = v; showTip(e, (d.kind === 'mt' ? 'Espacio arriba: ' : 'Espacio abajo: ') + v + 'px');
    } else if (d.kind === 'w') {
      var pw = d.el.parentElement ? d.el.parentElement.getBoundingClientRect().width : 9999;
      v = Math.max(20, Math.min(Math.round(d.start + dx), Math.round(pw)));
      temp(d.el, 'width', v + 'px'); temp(d.el, 'max-width', '100%');
      if (d.el.tagName === 'IMG') temp(d.el, 'height', 'auto');
      d.val = v; showTip(e, 'Ancho: ' + v + 'px');
    } else if (d.kind === 'move') {
      var t = dropTarget(e.clientX, e.clientY);
      d.target = t;
      if (!t) { dropLine.style.display = 'none'; showTip(e, 'Suelta sobre otro elemento'); return; }
      var r = t.rect;
      dropLine.style.display = 'block';
      if (t.row) { dropLine.style.left = (t.where === 'before' ? r.left - 2 : r.right - 1) + 'px'; dropLine.style.top = r.top + 'px'; dropLine.style.width = '3px'; dropLine.style.height = r.height + 'px'; }
      else { dropLine.style.left = r.left + 'px'; dropLine.style.top = (t.where === 'before' ? r.top - 2 : r.bottom - 1) + 'px'; dropLine.style.width = r.width + 'px'; dropLine.style.height = '3px'; }
      showTip(e, (t.where === 'before' ? 'Antes de: ' : 'Después de: ') + label(t.el));
    }
  }
  document.addEventListener('mouseup', function () {
    if (!drag) return;
    var d = drag; drag = null;
    document.documentElement.classList.remove('ve-dragging', 've-moving', 've-sizing');
    tip.style.display = 'none'; dropLine.style.display = 'none';
    if ((d.kind === 'mt' || d.kind === 'mb') && d.val !== undefined) {
      var p = {}; p[d.kind === 'mt' ? 'margin-top' : 'margin-bottom'] = d.val + 'px'; setStyle(d.el, p);
    } else if (d.kind === 'w' && d.val !== undefined) {
      var pw = d.el.parentElement ? d.el.parentElement.getBoundingClientRect().width : 0;
      var w = pw && d.val >= pw - 2 ? '100%' : d.val + 'px';
      var q = { width: w, 'max-width': '100%' }; if (d.el.tagName === 'IMG') q.height = 'auto';
      setStyle(d.el, q);
    } else if (d.kind === 'move' && d.target) {
      moveTo(d.el, d.target.el, d.target.where);
    }
  }, true);

  function moveTo(el, ref, where) {
    if (where === 'before') ref.before(el); else ref.after(el);
    post({ op: 'move', id: id(el), ref: id(ref), where: where });
    refreshSel();
  }

  // ---------- Teclado ----------
  document.addEventListener('keydown', function (e) {
    var mod = e.metaKey || e.ctrlKey, k = e.key.toLowerCase();
    if (mod && (k === 'z' || k === 'y')) { e.preventDefault(); sendText(); post({ op: (k === 'y' || e.shiftKey) ? 'redo' : 'undo' }); return; }
    if (mod && k === 's') { e.preventDefault(); sendText(); post({ op: 'save' }); return; }
    if (mod && editing && (k === 'b' || k === 'i' || k === 'u')) { e.preventDefault(); fmt({ name: { b: 'bold', i: 'italic', u: 'underline' }[k] }); return; }
    if (e.key === 'Escape') { if (editing) stopEdit(); else if (sel) select(null); return; }
    if (!editing && sel && (e.key === 'Delete' || e.key === 'Backspace')) { e.preventDefault(); del(); return; }
    if (editing && e.key === 'Enter') { e.preventDefault(); document.execCommand('insertLineBreak'); }
    if (editing && e.key === ' ' && editing.closest('button')) { e.preventDefault(); document.execCommand('insertText', false, ' '); }
  }, true);
  // Pegar solo texto (sin formato de Word, etc.)
  document.addEventListener('paste', function (e) {
    if (!editing) return;
    e.preventDefault();
    var t = (e.clipboardData || window.clipboardData).getData('text/plain');
    document.execCommand('insertText', false, t.replace(/\s*\n\s*/g, ' '));
  });

  // ---------- Acciones que pide el panel del dashboard ----------
  function fmt(m) {
    var el = sel;
    if (!el) return;
    var range = hasRange();
    var cs = getComputedStyle(el);
    if (m.name === 'bold' || m.name === 'italic' || m.name === 'underline' || m.name === 'strikeThrough') {
      if (range) { document.execCommand('styleWithCSS', false, false); document.execCommand(m.name); sendText(); return; }
      if (m.name === 'bold') setStyle(el, { 'font-weight': parseInt(cs.fontWeight, 10) >= 600 ? '400' : '700' }, 'a');
      if (m.name === 'italic') setStyle(el, { 'font-style': cs.fontStyle === 'italic' ? 'normal' : 'italic' }, 'a');
      if (m.name === 'underline') setStyle(el, { 'text-decoration': cs.textDecorationLine.indexOf('underline') >= 0 ? 'none' : 'underline' }, 'a');
      if (m.name === 'strikeThrough') setStyle(el, { 'text-decoration': cs.textDecorationLine.indexOf('line-through') >= 0 ? 'none' : 'line-through' }, 'a');
      return;
    }
    if (m.name === 'color' || m.name === 'bg') {
      if (range) {
        document.execCommand('styleWithCSS', false, true);
        document.execCommand(m.name === 'color' ? 'foreColor' : 'hiliteColor', false, m.value);
        sendText(); return;
      }
      var p = {}; p[m.name === 'color' ? 'color' : 'background-color'] = m.value; setStyle(el, p, 'a');
      return;
    }
    if (m.name === 'clear') {
      if (range) { document.execCommand('removeFormat'); sendText(); return; }
      post({ op: 'unstyle', id: id(el), qs: el.getAttribute('data-qs') || '', props: ['font-weight', 'font-style', 'text-decoration', 'color', 'background-color'], dev: 'a' });
    }
  }

  // Botón final nuevo: llamada (tel:) o CTA de lead gen (data-qt-cta). Lo mismo arma visual-edit.js en la fuente.
  var FINAL_STYLE = 'display:block;box-sizing:border-box;width:100%;max-width:420px;margin:16px auto;padding:16px 20px;background:#16a34a;color:#fff;text-align:center;font-weight:700;font-size:18px;border-radius:10px;text-decoration:none';
  function setFinal(node, kind, href, label) {
    node.setAttribute('href', href);
    if (kind === 'cta') node.setAttribute('data-qt-cta', ''); else node.removeAttribute('data-qt-cta');
    if (label != null) node.setAttribute('data-qt-label', label);
  }
  function insert(m) {
    var html = m.kind === 'img' ? '<img alt="" style="display:block;max-width:100%;height:auto;margin:12px auto">'
      : m.kind === 'final' ? '<a style="' + FINAL_STYLE + '"></a>' : '<p style="margin:12px 0">Escribe tu texto aquí</p>';
    var t = document.createElement('template'); t.innerHTML = html;
    var node = t.content.firstElementChild;
    if (m.kind === 'img') { node.setAttribute('src', m.src); node.setAttribute('alt', m.alt || ''); }
    if (m.kind === 'final') { setFinal(node, m.final, m.href, m.text); node.textContent = m.text; }
    var ref = sel, where = 'after';
    if (ref && (ref.hasAttribute('data-qt-step') || ref.tagName === 'BODY')) where = 'append';
    if (!ref) {
      ref = [].slice.call(document.querySelectorAll('[data-qt-step]')).filter(function (s) { return s.getClientRects().length; })[0] || document.body;
      where = 'append';
    }
    if (where === 'append') ref.appendChild(node); else ref.after(node);
    node.setAttribute(A, String(cfg.next++));
    post({ op: 'insert', kind: m.kind, src: m.src || '', alt: m.alt || '', final: m.final || '', href: m.href || '', text: m.text || '', id: id(node), ref: ref === document.body ? 'body' : id(ref), where: where });
    select(node);
    if (m.kind === 'text') {
      startEdit(node); node.focus();
      var r = document.createRange(); r.selectNodeContents(node); var s = getSelection(); s.removeAllRanges(); s.addRange(r);
    }
  }

  function dup() {
    if (!sel) return;
    if (isStep(sel)) return post({ toast: 'No se puede duplicar una pantalla completa del quiz. Duplica los elementos de adentro.' });
    stopEdit();
    var c = sel.cloneNode(true), start = cfg.next, map = {};
    cfg.next = number(c, start);
    [c].concat([].slice.call(c.querySelectorAll('[data-qs]'))).forEach(function (x) {
      var o = x.getAttribute('data-qs'); if (!o) return;
      if (!map[o]) map[o] = 'q' + Math.random().toString(36).slice(2, 8);
      x.setAttribute('data-qs', map[o]);
    });
    [c].concat([].slice.call(c.querySelectorAll('[data-qt-label]'))).forEach(function (x) {
      if (x.hasAttribute('data-qt-label')) x.setAttribute('data-qt-label', x.getAttribute('data-qt-label') + ' 2');
    });
    sel.after(c);
    post({ op: 'dup', id: id(sel), start: start, qsMap: map });
    select(c);
  }

  function del() {
    if (!sel) return;
    if (isStep(sel)) return post({ toast: 'No se puede borrar una pantalla del quiz desde aquí (rompería los pasos). Usa la pestaña Código.' });
    stopEdit();
    var i = id(sel), el = sel;
    select(null);
    el.remove();
    post({ op: 'del', id: i });
  }

  function move(dir) {
    if (!sel) return;
    var x = sel;
    do { x = dir < 0 ? x.previousElementSibling : x.nextElementSibling; } while (x && !x.hasAttribute(A));
    if (!x) return post({ toast: dir < 0 ? 'Ya está arriba de todo en su bloque' : 'Ya está abajo de todo en su bloque' });
    stopEdit();
    moveTo(sel, x, dir < 0 ? 'before' : 'after');
  }

  // ---------- Pantallas del quiz ----------
  // Pantallas = las que tienen data-qt-step y sus hermanas del mismo tipo (ej. la de "Calculando…",
  // que a propósito no lleva data-qt-step para no contar como paso del embudo).
  var steps = [].slice.call(document.querySelectorAll('[data-qt-step]'));
  var screens = (function () {
    var out = steps.slice();
    steps.forEach(function (s) {
      var cls = [].slice.call(s.classList);
      [].slice.call(s.parentElement ? s.parentElement.children : []).forEach(function (x) {
        if (out.indexOf(x) >= 0 || !x.hasAttribute(A) || x.tagName !== s.tagName) return;
        if (cls.some(function (k) { return x.classList.contains(k); }) || getComputedStyle(x).display === 'none') out.push(x);
      });
    });
    return out.sort(function (a, b) { return a.compareDocumentPosition(b) & 4 ? -1 : 1; });
  })();
  function screenKey(s) { return s.hasAttribute('data-qt-step') ? s.getAttribute('data-qt-step') : '#ve' + id(s); }
  function screenName(s) {
    if (s.hasAttribute('data-qt-step')) return s.getAttribute('data-qt-step');
    var h = s.querySelector('h1,h2,h3,h4,p');
    var t = (h ? h.textContent : s.id || 'Pantalla').replace(/\s+/g, ' ').trim();
    return t.length > 32 ? t.slice(0, 30) + '…' : t;
  }
  function isScreen(el) { return screens.indexOf(el) >= 0; }
  // La clase que la lander usa para mostrar la pantalla actual (ej. "active"): la tiene la visible y no las ocultas
  var shownClass = (function () {
    var vis = screens.filter(function (s) { return getComputedStyle(s).display !== 'none'; });
    var hid = screens.filter(function (s) { return vis.indexOf(s) < 0; });
    if (vis.length !== 1 || !hid.length) return '';
    var c = [].slice.call(vis[0].classList).filter(function (k) { return hid.every(function (h) { return !h.classList.contains(k); }); });
    return c[0] || '';
  })();
  var originalShown = screens.filter(function (s) { return shownClass && s.classList.contains(shownClass); });
  function clearShow() {
    [].slice.call(document.querySelectorAll('[data-ve-show],[data-ve-hide],[data-ve-rev]')).forEach(function (e) {
      e.removeAttribute('data-ve-show'); e.removeAttribute('data-ve-hide'); e.removeAttribute('data-ve-rev');
    });
  }
  function show(name, hidden) {
    clearShow();
    var cur = null;
    if (screens.length && name) screens.forEach(function (s) {
      var on = name === '*' || screenKey(s) === name;
      if (on && !cur) cur = s;
      if (shownClass) s.classList.toggle(shownClass, on);
      if (!on) s.setAttribute('data-ve-hide', '');
      else if (getComputedStyle(s).display === 'none') s.setAttribute('data-ve-show', '');
    });
    if (!name && shownClass) screens.forEach(function (s) { s.classList.toggle(shownClass, originalShown.indexOf(s) >= 0); });
    if (hidden) {
      var scope = (name && name !== '*' && cur) ? cur : document.body;
      [].slice.call(scope.querySelectorAll('[' + A + ']')).forEach(function (el) {
        if (el.closest('[data-ve-hide]')) return;
        if (getComputedStyle(el).display === 'none') el.setAttribute('data-ve-rev', '');
      });
    }
    if (sel && !sel.getClientRects().length) select(null);
    window.scrollTo(0, 0);
  }

  // Las clases que se agregan aquí para mostrar pantallas no deben viajar a la fuente
  // (los textos se mandan con innerHTML del bloque de texto, que nunca es una pantalla)

  var styleTag = document.createElement('style'); styleTag.id = 've-live'; document.head.appendChild(styleTag);

  window.addEventListener('message', function (e) {
    if (e.source !== parent) return;
    var m = e.data || {};
    if (!m.ve) return;
    if (m.cmd === 'init') {
      cfg.next = m.next; cfg.device = m.device; styleTag.textContent = m.css || '';
      var keys = screens.map(screenKey), step = m.step === '*' || keys.indexOf(m.step) >= 0 ? m.step : (keys[0] || '');
      post({ screens: screens.map(function (x) { return { key: screenKey(x), name: screenName(x), step: x.hasAttribute('data-qt-step') }; }), step: step });
      show(step, m.hidden);
    }
    else if (m.cmd === 'show') show(m.step, m.hidden);
    else if (m.cmd === 'css') { styleTag.textContent = m.css || ''; clearTemp(); refreshSel(); }
    else if (m.cmd === 'fmt') fmt(m);
    else if (m.cmd === 'style') { if (sel) setStyle(sel, m.props, m.dev); }
    else if (m.cmd === 'attr') { if (sel && sel.tagName === 'IMG') { sel.setAttribute(m.name, m.value); post({ op: 'attr', id: id(sel), name: m.name, value: m.value }); refreshSel(); } }
    else if (m.cmd === 'final') { if (sel && sel.matches(FINAL)) { setFinal(sel, m.kind, m.href); post({ op: 'final', id: id(sel), kind: m.kind, href: m.href }); tag.textContent = label(sel); refreshSel(); } }
    else if (m.cmd === 'insert') insert(m);
    else if (m.cmd === 'dup') dup();
    else if (m.cmd === 'del') del();
    else if (m.cmd === 'up') move(-1);
    else if (m.cmd === 'down') move(1);
    else if (m.cmd === 'select') { var el = document.querySelector('[' + A + '="' + m.id + '"]'); if (el) select(el); }
    else if (m.cmd === 'flush') { sendText(); post({ flushed: m.n }); }
  });
  post({ ready: true });
})();
