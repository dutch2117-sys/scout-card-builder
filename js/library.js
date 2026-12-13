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

  var VIEW = 'cards';            // 'cards' | 'check' (their plays vs. our cards)
  SB.libraryView = function (v) { VIEW = v; };
  function viewTabs(root) {
    return h('div', { 'class': 'seg lib-view' },
      h('button', { 'class': 'btn' + (VIEW === 'cards' ? ' on' : ''), onclick: function () { VIEW = 'cards'; SB.renderLibrary(root); } }, 'Our cards'),
      h('button', { 'class': 'btn' + (VIEW === 'check' ? ' on' : ''), onclick: function () { VIEW = 'check'; SB.renderLibrary(root); } }, 'Their plays - do we have a card?'));
  }

  SB.renderLibrary = function (root) {
    root.innerHTML = '';
    root.appendChild(viewTabs(root));
    if (VIEW === 'check') return renderCheck(root);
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
            p.stats && p.stats.line ? h('div', { 'class': 'sub stat' }, p.stats.playSnaps + (p.stats.type === 'pass' ? ' passes (' : ' runs (') + p.stats.share + '%)' + (p.stats.ypc != null ? ' \u00b7 ' + SB.fmt1(p.stats.ypc) + ' YPC' : '') + ' \u00b7 ' + p.stats.snaps + 'x from ' + p.stats.hudlForm) : null,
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


  /* ---------------- their plays vs. our cards ---------------- */
  var C = { opp: '', type: 'all', all: false };
  function renderCheck(root) {
    var box = h('div', { 'class': 'check' });
    root.appendChild(box);
    var scout = SB.store.data.scout || {};
    var opps = SB.store.opponents().filter(function (o) { return scout[o.id] && scout[o.id].snaps && scout[o.id].snaps.length; });
    if (!opps.length) {
      box.appendChild(h('p', { 'class': 'muted' }, 'No scouting data yet. Load an opponent\'s Hudl export on the Import scout data tab, then come back here to see which of their plays still need a card.'));
      return;
    }
    if (!opps.some(function (o) { return o.id === C.opp; })) C.opp = (opps.filter(function (o) { return o.id === F.opp; })[0] || opps[0]).id;
    var T = SB.hudlTitle;
    function redraw() { SB.renderLibrary(root); }
    function seg(key, opts) {
      return h('span', { 'class': 'seg' }, opts.map(function (o) {
        return h('button', { 'class': 'btn small' + (C[key] === o[0] ? ' on' : ''), onclick: function () { C[key] = o[0]; redraw(); } }, o[1]);
      }));
    }
    box.appendChild(h('div', { 'class': 'lib-filters' },
      h('select', { onchange: function () { C.opp = this.value; redraw(); } }, opps.map(function (o) { return h('option', { value: o.id, selected: o.id === C.opp }, o.name); })),
      seg('type', [['all', 'Runs & passes'], ['run', 'Runs'], ['pass', 'Passes']])));

    var snaps = SB.validSnaps(scout[C.opp].snaps).filter(function (s) { return (s.type === 'run' || s.type === 'pass') && s.play && s.form; });
    var list = snaps.filter(function (s) { return C.type === 'all' || s.type === C.type; });
    // one row per play + formation they ran it from
    var rows = {}, nType = { run: 0, pass: 0 };
    list.forEach(function (s) {
      nType[s.type]++;
      var k = s.type + '|' + s.play + '|' + s.form;
      var r = rows[k] || (rows[k] = { type: s.type, pn: s.play, fn: s.form, n: 0, gain: 0, g: 0 });
      r.n++; if (s.gain != null) { r.gain += s.gain; r.g++; }
    });
    var arr = Object.keys(rows).map(function (k) { return rows[k]; }).sort(function (a, b) { return b.n - a.n; });
    arr.forEach(function (r) { r.st = SB.canCard(C.opp, r.pn, r.fn, r.type); });
    var have = arr.filter(function (r) { return r.st === 'have'; });
    var covered = have.reduce(function (a, r) { return a + r.n; }, 0);

    box.appendChild(h('div', { 'class': 'bd-kpis check-kpis' },
      kpi(have.length + ' / ' + arr.length, 'play + formation combos have a card'),
      kpi(SB.pct(covered, list.length) + '%', 'of their ' + (C.type === 'run' ? 'runs' : C.type === 'pass' ? 'passes' : 'snaps') + ' are covered'),
      kpi(arr.length - have.length, 'still need a card')));

    var need = arr.filter(function (r) { return r.st === 'build' || r.st === 'buildpass'; });
    if (need.length) {
      var top10 = need.slice(0, 10);
      box.appendChild(h('div', { 'class': 'row', style: { display: 'flex', gap: '8px', alignItems: 'center', margin: '6px 0 10px', flexWrap: 'wrap' } },
        h('button', { 'class': 'btn primary', onclick: function () {
          var n = 0;
          top10.forEach(function (r) { if (SB.cardFor(C.opp, r.pn, r.fn, r.type)) n++; });
          SB.toast('Built ' + n + ' card' + (n === 1 ? '' : 's') + '. Pass cards have the formation only - draw the routes in the Builder.', 5000);
          redraw();
        } }, 'Build the top ' + top10.length + ' missing cards'),
        h('span', { 'class': 'small muted' }, 'Runs are drawn from your Run Book / run templates. Pass cards start with the formation, strength, hash and their numbers - you draw the routes.')));
    }

    var shown = C.all ? arr : arr.slice(0, 30);
    var tb = h('table', { 'class': 'check-table' },
      h('thead', {}, h('tr', {}, h('th', {}, '#'), h('th', {}, 'Their play'), h('th', {}, 'Formation'), h('th', {}, 'Times'), h('th', {}, 'Avg gain'), h('th', {}, 'Card'))),
      h('tbody', {}, shown.map(function (r, i) {
        return h('tr', { 'class': r.st === 'have' ? 'ok' : '' },
          h('td', {}, i + 1),
          h('td', {}, h('b', {}, T(r.pn)), ' ', h('span', { 'class': 'tag ' + r.type }, r.type)),
          h('td', {}, T(r.fn)),
          h('td', {}, r.n + 'x', h('span', { 'class': 'muted small' }, ' ' + SB.pct(r.n, nType[r.type]) + '% of ' + r.type + 'es'.slice(r.type === 'run' ? 1 : 0))),
          h('td', {}, r.g ? SB.fmt1(r.gain / r.g) : '-'),
          h('td', {}, cell(r)));
      })));
    box.appendChild(tb);
    if (arr.length > 30) box.appendChild(h('button', { 'class': 'btn small', style: { marginTop: '8px' }, onclick: function () { C.all = !C.all; redraw(); } },
      C.all ? 'Show the top 30 only' : 'Show all ' + arr.length + ' (the rest ran once or twice)'));

    function cell(r) {
      if (r.st === 'have') {
        var p = SB.cardFor(C.opp, r.pn, r.fn, r.type);
        return h('span', {}, h('span', { 'class': 'okmark' }, '✓ Card built '), p ? h('button', { 'class': 'btn small', onclick: function () { SB.app.openPlay(p.id); } }, 'Open') : null);
      }
      if (r.st === 'build' || r.st === 'buildpass') {
        return h('button', { 'class': 'btn small ' + (r.st === 'build' ? 'primary' : ''), title: r.st === 'buildpass' ? 'Makes a card in their formation with their numbers - you draw the routes' : 'Draws the run in their formation, strength and hash',
          onclick: function () {
            var p = SB.cardFor(C.opp, r.pn, r.fn, r.type);
            if (!p) return SB.toast('Could not build that card');
            if (r.type === 'pass') { SB.app.openPlay(p.id); SB.toast('Card made in their formation - draw the routes', 4000); }
            else { SB.toast('Built ' + (p.name || SB.autoName(p))); redraw(); }
          } }, r.st === 'build' ? 'Build card' : 'Make card + draw routes');
      }
      if (r.st === 'nomatchform') return h('span', {}, h('span', { 'class': 'small warn-text' }, 'No formation yet '),
        h('button', { 'class': 'btn small', title: 'Draw their ' + r.fn + ' on the Formations tab', onclick: function () { SB.drawFormationFor(r.fn, '', 'library'); } }, 'Draw formation'));
      return h('span', { 'class': 'small warn-text' }, 'Not matched to a run - fix on Import tab');
    }
    function kpi(v, l) { return h('div', { 'class': 'k' }, h('b', {}, v), h('span', {}, l)); }
  }
})(window.SB = window.SB || {});
