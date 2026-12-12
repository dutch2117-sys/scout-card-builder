/* Scout Card Builder - printed cards: one play per page, header, big diagram, scouting line, coaching notes.
   SB.printCards(items)  items = [play, ...] or [{play, rep, label}, ...] (practice scripts pass rep numbers) */
(function (SB) {
  'use strict';
  var h = SB.h;

  /* shared card text, also used by present mode */
  SB.cardMeta = function (play) {
    var f = SB.formationById(play.formation), bf = SB.backfieldById(play.backfield), pers = SB.personnel(play);
    var hashSide = play.hash === 'M' ? 'middle' : (SB.offSide(play.hash === 'L' ? -1 : 1) === 'R' ? 'right hash' : 'left hash');
    return {
      name: play.name || SB.autoName(play),
      opponent: SB.store.opponentName(play.opponentId),
      formation: f ? SB.formationName(f) : '',
      backfield: bf ? SB.backfieldLabel(bf) : '',
      concept: play.concept ? SB.conceptLabel(play) + (play.concept.abbr ? ' · ' + play.concept.abbr : '') : '',
      hash: 'Ball: ' + hashSide,
      personnel: pers.code + ' personnel',
      stats: play.stats && play.stats.line ? play.stats.line : '',
      notes: play.notes || ''
    };
  };

  function norm(items) {
    return items.map(function (it, i) {
      return it && it.players ? { play: it, label: 'Card ' + (i + 1) + ' of ' + items.length } : it;
    });
  }

  SB.printCards = function (items, opts) {
    items = norm(items || []).filter(function (x) { return x && x.play; });
    if (!items.length) return SB.toast('No cards to print');
    opts = opts || {};
    var S = SB.settings, bw = (opts.color || S.printColor) !== 'color';
    var pages = [];

    items.forEach(function (it) {
      var p = it.play, m = SB.cardMeta(p);
      var svg = SB.renderPlaySvg(p, { theme: bw ? 'bw' : 'light', view: S.view });
      pages.push(h('section', { 'class': 'pcard' },
        h('header', {},
          h('div', { 'class': 'l' },
            h('div', { 'class': 'opp' }, [m.opponent, S.teamName ? 'Scout team - ' + S.teamName : 'Scout team'].filter(Boolean).join('  ·  ')),
            h('div', { 'class': 'nm' }, m.name)),
          h('div', { 'class': 'r' },
            it.rep != null ? h('div', { 'class': 'rep' }, 'Rep ' + it.rep) : null,
            it.label ? h('div', { 'class': 'lbl' }, it.label) : null)),
        h('div', { 'class': 'facts' },
          fact('Formation', m.formation), fact('Backfield', m.backfield), fact('Concept', m.concept || '-'),
          fact('Ball', m.hash.replace('Ball: ', '')), fact('Personnel', m.personnel)),
        h('div', { 'class': 'diag' }, svg),
        m.stats ? h('div', { 'class': 'stats' }, h('b', {}, 'Tendency: '), m.stats) : null,
        h('div', { 'class': 'notes' }, h('b', {}, 'Coaching points: '), m.notes || h('span', { 'class': 'lines' }))));
    });
    return SB.printNodes(pages, { orientation: S.orientation, bw: bw, preview: opts.preview });
  };

  /* put page elements in #printArea and open the print dialog. opts: {orientation, bw, preview} */
  SB.printNodes = function (pages, opts) {
    opts = opts || {};
    var orient = opts.orientation === 'portrait' ? 'portrait' : 'landscape';
    var area = SB.$('#printArea');
    if (!area) { area = h('div', { id: 'printArea' }); document.body.appendChild(area); }
    area.innerHTML = '';
    area.className = orient + (opts.bw !== false ? ' bw' : '');
    pages.forEach(function (p) { area.appendChild(p); });
    var style = SB.$('#pageStyle');
    if (!style) { style = h('style', { id: 'pageStyle' }); document.head.appendChild(style); }
    style.textContent = '@page { size: letter ' + orient + '; margin: 0.35in; }';
    document.body.classList.add('printing');
    function done() { document.body.classList.remove('printing'); window.removeEventListener('afterprint', done); }
    window.addEventListener('afterprint', done);
    if (opts.preview) return area;      // used by tests / on-screen preview
    setTimeout(function () { window.print(); }, 60);
    return area;
  };
  function fact(k, v) { return h('div', { 'class': 'fact' }, h('span', {}, k), h('b', {}, v || '-')); }

})(window.SB = window.SB || {});
