/* Scout Card Builder - card library (all saved cards, filter, open, duplicate, delete, PNG) */
(function (SB) {
  'use strict';
  var h = SB.h;
  var F = { opp: '', concept: '', formation: '', q: '' };
  var SEL = {};   // selected card ids

  function matches(p) {
    if (F.opp && p.opponentId !== F.opp) return false;
    if (F.concept && (!p.concept || p.concept.id !== F.concept)) return false;
    if (F.formation && p.formation !== F.formation) return false;
    if (F.q) {
      var f = SB.formationById(p.formation);
      var hay = [p.name, SB.autoName(p), f && f.name, SB.store.opponentName(p.opponentId), (p.tags || []).join(' '), p.notes].join(' ').toLowerCase();
      if (F.q.toLowerCase().split(/\s+/).some(function (w) { return w && hay.indexOf(w) < 0; })) return false;
    }
    return true;
  }

  SB.libraryFilter = function (f) { Object.assign(F, { opp: '', concept: '', formation: '', q: '' }, f || {}); };

  SB.renderLibrary = function (root) {
    root.innerHTML = '';
    var all = SB.store.plays();
    var used = { f: {}, c: {} };
    all.forEach(function (p) { used.f[p.formation] = 1; if (p.concept) used.c[p.concept.id] = 1; });

    function sel(key, first, opts) {
      return h('select', { onchange: function () { F[key] = this.value; draw(); } },
        h('option', { value: '' }, first),
        opts.map(function (o) { return h('option', { value: o[0], selected: F[key] === o[0] }, o[1]); }));
    }
    root.appendChild(h('div', { 'class': 'lib-filters' },
      h('h2', { style: { margin: '0 12px 0 0' } }, 'Library'),
      h('input', { type: 'search', placeholder: 'Search name, tag, notes...', value: F.q, oninput: function () { F.q = this.value; draw(); } }),
      sel('opp', 'All opponents', SB.store.opponents().map(function (o) { return [o.id, o.name]; })),
      sel('concept', 'All concepts', SB.CONCEPTS.filter(function (c) { return used.c[c.id]; }).map(function (c) { return [c.id, c.name]; })),
      sel('formation', 'All formations', SB.FORMATIONS.filter(function (f) { return used.f[f.id]; }).map(function (f) { return [f.id, SB.formationName(f)]; })),
      h('button', { 'class': 'btn primary', onclick: function () { SB.app.newPlay(); } }, '+ New card')));
    var grid = h('div', { 'class': 'cards' });
    var count = h('div', { 'class': 'small muted', style: { marginBottom: '8px' } });
    var acts = h('div', { 'class': 'lib-actions' });
    root.appendChild(acts);
    root.appendChild(count);
    root.appendChild(grid);
    function chosen() {
      var shown = SB.store.plays().filter(matches);
      var sel = shown.filter(function (p) { return SEL[p.id]; });
      return sel.length ? sel : shown;
    }
    function drawActs() {
      var shown = SB.store.plays().filter(matches);
      var n = shown.filter(function (p) { return SEL[p.id]; }).length;
      var what = n ? n + ' selected' : 'all ' + shown.length + ' shown';
      acts.innerHTML = '';
      acts.appendChild(h('button', { 'class': 'btn primary', disabled: !shown.length, onclick: function () { SB.printCards(chosen()); } }, 'Print ' + what));
      acts.appendChild(h('button', { 'class': 'btn', disabled: !shown.length, onclick: function () { SB.present(chosen()); } }, 'Present ' + what));
      acts.appendChild(h('span', { 'class': 'sep', style: { width: '10px' } }));
      acts.appendChild(h('button', { 'class': 'btn small', disabled: !shown.length, onclick: function () { shown.forEach(function (p) { SEL[p.id] = 1; }); draw(); } }, 'Select all'));
      if (n) acts.appendChild(h('button', { 'class': 'btn small', onclick: function () { SEL = {}; draw(); } }, 'Clear selection'));
      acts.appendChild(h('span', { 'class': 'small muted' }, 'Tick the box on a card to pick it. Print uses ' + (SB.settings.printColor === 'color' ? 'color' : 'black & white') + ' (change in Settings).'));
    }

    function draw() {
      grid.innerHTML = '';
      drawActs();
      var list = SB.store.plays().filter(matches);
      count.textContent = list.length + ' of ' + SB.store.plays().length + ' cards';
      if (!SB.store.plays().length) {
        grid.appendChild(h('div', { 'class': 'empty', style: { gridColumn: '1 / -1' } },
          'No cards yet. Build one on the Builder tab - it saves itself as soon as you draw something.'));
        return;
      }
      list.forEach(function (p) {
        var f = SB.formationById(p.formation);
        var svg = SB.renderPlaySvg(p, { theme: 'light', thumb: true, view: SB.settings.view });
        grid.appendChild(h('div', { 'class': 'card' },
          h('div', { 'class': 'thumb', title: 'Open in the builder', onclick: function () { SB.app.openPlay(p.id); } }, svg,
            h('input', { type: 'checkbox', 'class': 'pick', title: 'Select for printing / presenting', checked: !!SEL[p.id],
              onclick: function (e) { e.stopPropagation(); if (this.checked) SEL[p.id] = 1; else delete SEL[p.id]; drawActs(); } })),
          h('div', { 'class': 'meta' },
            h('div', { 'class': 'nm' }, p.name || SB.autoName(p)),
            h('div', { 'class': 'sub' }, [SB.store.opponentName(p.opponentId), f && SB.formationName(f), SB.personnel(p).code + ' pers'].filter(Boolean).join(' · ')),
            p.stats && p.stats.line ? h('div', { 'class': 'sub stat' }, p.stats.playSnaps + ' runs (' + p.stats.share + '%)' + (p.stats.ypc != null ? ' \u00b7 ' + SB.fmt1(p.stats.ypc) + ' YPC' : '') + ' \u00b7 ' + p.stats.snaps + 'x from ' + p.stats.hudlForm) : null,
            (p.tags || []).length ? h('div', { 'class': 'sub' }, '#' + p.tags.join(' #')) : null,
            p.updatedBy ? h('div', { 'class': 'sub by' }, (p.createdBy && p.createdBy !== p.updatedBy ? 'by ' + p.createdBy + ', changed by ' : 'by ') + p.updatedBy) : null),
          h('div', { 'class': 'acts' },
            h('button', { 'class': 'btn small primary', onclick: function () { SB.app.openPlay(p.id); } }, 'Open'),
            h('button', { 'class': 'btn small', onclick: function () { SB.store.duplicatePlay(p.id); draw(); SB.toast('Copied'); } }, 'Duplicate'),
            h('button', { 'class': 'btn small', onclick: function () { SB.exportPng(p); } }, 'PNG'),
            h('span', { style: { flex: 1 } }),
            h('button', { 'class': 'btn small warn', onclick: function () {
              if (!confirm('Delete "' + (p.name || SB.autoName(p)) + '"? This cannot be undone.')) return;
              SB.store.deletePlay(p.id); delete SEL[p.id]; SB.app.onDeleted(p.id); draw();
            } }, 'Delete'))));
      });
    }
    draw();
  };

  SB.exportPng = function (p) {
    var svg = SB.renderPlaySvg(p, { theme: 'light', view: SB.settings.view });
    SB.svgToPng(svg, 3, function (blob) {
      if (!blob) return SB.toast('Could not make the picture');
      SB.download(SB.safeName(p.name || SB.autoName(p)) + '.png', blob);
    });
  };

})(window.SB = window.SB || {});
