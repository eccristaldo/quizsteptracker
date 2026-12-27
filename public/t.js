/* Lander Tracker — pega en la lander:
   <script src="https://TU-DOMINIO/t.js" data-lander="SLUG"></script>
   Opcional en el HTML:
     data-qt-step="Pregunta 1"  → marca un paso (panel/sección). Se cuenta cuando se ve en pantalla.
     data-qt-label="Sí"          → nombre limpio para un botón.
     data-qt-cta                 → el botón final (lead gen, no tel:) cuenta como conversión, igual que un tel:.
   Para no contarte a ti mismo: abre la lander una vez con ?qt_ignore=1 (y ?qt_ignore=0 para volver). */
(function () {
  var s = document.currentScript;
  if (!s) return;
  var L = s.getAttribute('data-lander');
  if (!L) return;
  var EP = new URL(s.src, location.href).origin + '/api/collect';
  var qs = location.search || '';
  var p = new URLSearchParams(qs);

  try {
    if (p.get('qt_ignore') === '1') localStorage.setItem('qt_ignore', '1');
    if (p.get('qt_ignore') === '0') localStorage.removeItem('qt_ignore');
    if (localStorage.getItem('qt_ignore') === '1') return;
  } catch (e) {}

  function rid() { return Math.random().toString(36).slice(2, 10) + Date.now().toString(36); }
  var vid;
  try {
    vid = localStorage.getItem('qt_vid');
    if (!vid) { vid = rid(); localStorage.setItem('qt_vid', vid); }
  } catch (e) { vid = rid(); }
  var pv = rid(), t0 = Date.now();
  var campaign = p.get('utm_campaign') || p.get('campaign') || null;

  // Para escribir menos filas: cada paso visto, cada respuesta y cada clic en llamar se manda
  // una sola vez por visita (sesión del navegador), aunque toquen el botón varias veces o
  // recarguen la página. Los reportes cuentan personas únicas, así que los repetidos no suman nada.
  var SK = 'qt_sent:' + L + ':' + (campaign || '');
  var sent = {};
  try { sent = JSON.parse(sessionStorage.getItem(SK) || '{}') || {}; } catch (e) {}
  function once(type, step, label) {
    var k = type + '|' + (step || '') + '|' + (label || '');
    if (sent[k]) return false;
    sent[k] = 1;
    try { sessionStorage.setItem(SK, JSON.stringify(sent)); } catch (e) {}
    return true;
  }

  function send(type, step, label) {
    if (type !== 'view' && !once(type, step, label)) return;
    var d = JSON.stringify({ lander: L, vid: vid, pv: pv, type: type, step: step || null, label: label || null,
      t: Date.now() - t0, campaign: campaign, qs: qs.slice(0, 500) });
    try {
      if (navigator.sendBeacon && navigator.sendBeacon(EP, new Blob([d], { type: 'text/plain' }))) return;
    } catch (e) {}
    try { fetch(EP, { method: 'POST', body: d, keepalive: true, headers: { 'Content-Type': 'text/plain' } }); } catch (e) {}
  }

  function stepOf(el) {
    var x = el.closest('[data-qt-step]');
    if (x) return x.getAttribute('data-qt-step');
    x = el.closest('section[id],[id^="panel"],[id^="step"]');
    return x ? x.id : 'pagina';
  }
  function labelOf(el) {
    var l = el.getAttribute('data-qt-label') || el.innerText || el.value || el.getAttribute('aria-label') || '';
    l = String(l).replace(/\s+/g, ' ').trim().slice(0, 60);
    return l || el.tagName.toLowerCase();
  }

  // Visita
  send('view');

  // Clics en botones y links (los tel: cuentan como llamada)
  document.addEventListener('click', function (e) {
    var el = e.target && e.target.closest && e.target.closest('a,button,[role=button],input[type=submit],input[type=button],[data-qt-label]');
    if (!el) return;
    var href = el.getAttribute('href') || '';
    var conv = /^tel:/i.test(href) || el.hasAttribute('data-qt-cta');
    send(conv ? 'call' : 'click', stepOf(el), labelOf(el));
  }, true);

  // Pasos vistos en pantalla
  function watch() {
    var els = document.querySelectorAll('[data-qt-step]');
    if (!els.length || !('IntersectionObserver' in window)) return;
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        io.unobserve(en.target); // ya se vio: dejar de vigilarlo
        send('seen', en.target.getAttribute('data-qt-step'));
      });
    });
    els.forEach(function (el) { io.observe(el); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch);
  else watch();
})();
