/* Scout Card Builder - present mode: one big card at a time for the iPad / projector.
   SB.present(items, start)  items = [play, ...] or [{play, rep, label}, ...]
   Arrow keys / space / swipe / buttons to step, N toggles notes, Esc closes. */
(function (SB) {
  'use strict';
  var h = SB.h;
  var P = null;

  SB.present = function (items, start) {
    items = (items || []).map(function (it, i, a) { return it && it.players ? { play: it, label: (i + 1) + ' / ' + a.length } : it; })
      .filter(function (x) { return x && x.play; });
    if (!items.length) return SB.toast('No cards to show');
    close();
    P = { items: items, i: SB.clamp(start || 0, 0, items.length - 1), notes: true };
    var el = P.el = h('div', { id: 'present', tabindex: '-1' });
    document.body.appendChild(el);
    document.addEventListener('keydown', onKey, true);
    var x0 = null;
    el.addEventListener('pointerdown', function (e) { x0 = e.clientX; });
    el.addEventListener('pointerup', function (e) {
      if (x0 == null) return;
      var dx = e.clientX - x0; x0 = null;
      if (Math.abs(dx) > 60) step(dx < 0 ? 1 : -1);
    });
    try { if (el.requestFullscreen) el.requestFullscreen().catch(function () {}); } catch (e) { /* not allowed - overlay still fills the window */ }
    document.addEventListener('fullscreenchange', onFs);
    draw();
    el.focus();
  };

  function onFs() { if (P && !document.fullscreenElement && P.wasFs) close(); if (P && document.fullscreenElement) P.wasFs = true; }

  function close() {
    if (!P) return;
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('fullscreenchange', onFs);
    if (document.fullscreenElement) { try { document.exitFullscreen(); } catch (e) { /* ignore */ } }
    P.el.remove();
    P = null;
  }
  SB.closePresent = close;

  function step(d) {
    if (!P) return;
    var n = SB.clamp(P.i + d, 0, P.items.length - 1);
    if (n !== P.i) { P.i = n; draw(); }
  }

  function onKey(e) {
    if (!P) return;
    var k = e.key;
    if (k === 'ArrowRight' || k === 'ArrowDown' || k === ' ' || k === 'PageDown') { e.preventDefault(); step(1); }
    else if (k === 'ArrowLeft' || k === 'ArrowUp' || k === 'PageUp') { e.preventDefault(); step(-1); }
    else if (k === 'Home') { P.i = 0; draw(); }
    else if (k === 'End') { P.i = P.items.length - 1; draw(); }
    else if (k === 'n' || k === 'N') { P.notes = !P.notes; draw(); }
    else if (k === 'Escape') { e.preventDefault(); close(); }
    else return;
    e.stopPropagation();
  }

  function draw() {
    var it = P.items[P.i], p = it.play, m = SB.cardMeta(p), el = P.el;
    el.innerHTML = '';
    var svg = SB.renderPlaySvg(p, { theme: 'field', view: SB.settings.view, full: Math.max(1, window.innerWidth / Math.max(300, window.innerHeight - 140)) });
    function btn(label, title, fn, dis) {
      return h('button', { 'class': 'pbtn', title: title, disabled: dis, onclick: function (e) { e.stopPropagation(); fn(); }, onpointerup: function (e) { e.stopPropagation(); } }, label);
    }
    el.appendChild(h('div', { 'class': 'ptop' },
      h('div', { 'class': 'pt' },
        h('div', { 'class': 'pn' }, it.rep != null ? h('span', { 'class': 'prep' }, 'Rep ' + it.rep) : null, m.name),
        h('div', { 'class': 'pm' }, [m.opponent, m.formation, m.concept, m.hash, m.personnel].filter(Boolean).join('  ·  '))),
      h('div', { 'class': 'pctl' },
        btn('◀', 'Previous (left arrow)', function () { step(-1); }, P.i === 0),
        h('span', { 'class': 'pc' }, it.label || ((P.i + 1) + ' / ' + P.items.length)),
        btn('▶', 'Next (right arrow / space)', function () { step(1); }, P.i === P.items.length - 1),
        btn(P.notes ? 'Hide notes' : 'Show notes', 'Notes (N)', function () { P.notes = !P.notes; draw(); }),
        btn('Close', 'Close (Esc)', close))));
    el.appendChild(h('div', { 'class': 'pfield' }, svg));
    if (P.notes && (m.stats || m.notes)) {
      el.appendChild(h('div', { 'class': 'pnotes' },
        m.stats ? h('div', {}, h('b', {}, 'Tendency: '), m.stats) : null,
        m.notes ? h('div', {}, h('b', {}, 'Coaching points: '), m.notes) : null));
    }
  }

})(window.SB = window.SB || {});
