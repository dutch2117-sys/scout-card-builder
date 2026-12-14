/* Scout Card Builder - card library (all saved cards, filter, open, duplicate, delete, PNG) */
(function (SB) {
  'use strict';
  var h = SB.h;
  var F = { opp: '', concept: '', formation: '', q: '', need: '' };
  var SEASON = null;   // Library home shows this season (null = current)
  var FOLDER = null;   // null = Library home, an opponent id, '_none' (cards with no opponent), '_all'
  var G = { group: 'type', sort: 'most' };
  var SEL = {};   // selected card ids

  function matches(p) {
    if (F.opp === '_none' ? !!p.opponentId : (F.opp && p.opponentId !== F.opp)) return false;
    if (F.need === 'routes' && !needsRoutes(p)) return false;
    if (F.concept && (!p.concept || p.concept.id !== F.concept)) return false;
    if (F.formation && p.formation !== F.formation) return false;
    if (F.q) {
      var f = SB.formationById(p.formation);
      var hay = [p.name, SB.autoName(p), f && f.name, SB.store.opponentName(p.opponentId), (p.tags || []).join(' '), p.notes].join(' ').toLowerCase();
      if (F.q.toLowerCase().split(/\s+/).some(function (w) { return w && hay.indexOf(w) < 0; })) return false;
    }
    return true;
  }

  /* card pictures are rebuilt only when a card changes (other coaches' edits redraw the page often) */
  var THUMBS = {}, nThumbs = 0;
  function thumbSvg(p) {
    var S = SB.settings, k = p.id + '|' + (p.updated || 0) + '|' + S.view + '|' + (S.colorRun || '') + '|' + (S.colorMotion || '');
    var c = THUMBS[k];
    if (!c) {
      if (++nThumbs > 3000) { THUMBS = {}; nThumbs = 1; }
      c = THUMBS[k] = SB.renderPlaySvg(p, { theme: 'light', thumb: true, view: S.view });
    }
    return c.cloneNode(true);
  }

  SB.libraryFilter = function (f) {
    Object.assign(F, { opp: '', concept: '', formation: '', q: '', need: '' }, f || {});
    FOLDER = F.opp || null; VIEW = 'cards';
  };

  /* ---------------- shelves, badges, coverage ---------------- */
  var SHELVES = ['Inside run', 'Outside run', 'Gap / Power', 'QB runs & option', 'Pass', 'Other'];
  function isPass(p) {
    return (p.stats && p.stats.type === 'pass') || (p.tags || []).indexOf('pass') >= 0 ||
      (!p.concept && (p.assignments || []).some(function (a) { return a.kind === 'route'; }));
  }
  function needsRoutes(p) { return isPass(p) && !(p.assignments || []).some(function (a) { return a.kind === 'route'; }); }
  function shelfOf(p) {
    if (isPass(p)) return 'Pass';
    var c = p.concept && SB.conceptById(p.concept.id);
    if (!c) return 'Other';
    if (c.qbRun || /option|read/i.test(c.id + ' ' + c.name)) return 'QB runs & option';
    return { Inside: 'Inside run', Outside: 'Outside run', Gap: 'Gap / Power' }[c.family] || 'Other';
  }
  function scriptReps() {
    var m = {};
    (SB.store.data.scripts || []).forEach(function (s) { (s.periods || []).forEach(function (pd) { (pd.items || []).forEach(function (it) { m[it.playId] = (m[it.playId] || 0) + (+it.reps || 0); }); }); });
    return m;
  }
  function ago(t) {
    if (!t) return '';
    var d = (Date.now() - t) / 864e5;
    return d < 1 ? 'today' : d < 2 ? 'yesterday' : d < 14 ? Math.floor(d) + ' days ago' : new Date(t).toLocaleDateString();
  }
  function snapsOf(oid) { var sc = (SB.store.data.scout || {})[oid]; return sc && sc.snaps ? sc.snaps.filter(function (s) { return !s.penalty; }) : []; }
  /* how well our cards cover an opponent's scout data */
  function coverage(oid) {
    var snaps = snapsOf(oid), rows = {};
    snaps.forEach(function (s) {
      if ((s.type !== 'run' && s.type !== 'pass') || !s.play || !s.form) return;
      var k = s.type + '|' + s.play + '|' + s.form;
      (rows[k] = rows[k] || { type: s.type, pn: s.play, fn: s.form, n: 0 }).n++;
    });
    var out = { total: 0, covered: 0, combos: 0, have: 0, build: 0, nomatch: 0, want: 0, open: 0 };
    Object.keys(rows).forEach(function (k) {
      var r = rows[k], st = SB.canCard(oid, r.pn, r.fn, r.type), mk = SB.store.mark(oid, k), v = mk && mk.v;
      out.combos++; out.total += r.n;
      if (st === 'have') { out.have++; out.covered += r.n; return; }
      if (v === 'want') out.want++;
      if (!v) out.open++;
      if (v === 'skip') return;
      if (st === 'build' || st === 'buildpass') out.build++;
      else if (r.type === 'run' && st === 'nomatch') out.nomatch++;
    });
    out.forms = SB.formationsToDraw ? SB.formationsToDraw(snaps).length : 0;
    return out;
  }
  /* this week's opponent: picked by a coach (top bar / Library), shared with the staff; '' = none */
  function thisWeek() { return SB.thisWeek(); }
  SB.thisWeek = function () {
    var w = (SB.store.data.week || {}).opp || '';
    return w && SB.store.opponents().some(function (o) { return o.id === w; }) ? w : '';
  };
  SB.setThisWeek = function (opp) {
    SB.store.data.week = { opp: opp || '', by: SB.cloud && SB.cloud.user ? (SB.cloud.user.name || SB.cloud.user.email) : '', at: Date.now() };
    SB.store.save();
    if (SB.app && SB.app.weekPicker) SB.app.weekPicker();
  };
  function lastActivity(oid) {
    var t = 0, sc = (SB.store.data.scout || {})[oid];
    if (sc && sc.imported) t = sc.imported;
    SB.store.plays().forEach(function (p) { if (p.opponentId === oid && (p.updated || 0) > t) t = p.updated; });
    return t;
  }

  /* "this week" banner: where an opponent stands and what is left to do */
  function weekBanner(oid, root, big) {
    var opp = SB.store.opponents().filter(function (o) { return o.id === oid; })[0];
    if (!opp) return null;
    var cards = SB.store.plays().filter(function (p) { return p.opponentId === oid; });
    var cov = snapsOf(oid).length ? coverage(oid) : null;
    var routes = cards.filter(needsRoutes).length;
    var scripts = (SB.store.data.scripts || []).filter(function (s) { return s.opponentId === oid; });
    function go(fn) { return function () { fn(); SB.renderLibrary(root); window.scrollTo(0, 0); }; }
    var steps = [];
    if (cov && cov.want) steps.push(h('button', { 'class': 'btn small want-step', onclick: go(function () { SB.libraryCheck(oid, 'want'); }) }, '★ ' + cov.want + ' wanted play' + (cov.want === 1 ? '' : 's') + ' still need' + (cov.want === 1 ? 's' : '') + ' a card'));
    if (cov && cov.open) steps.push(h('button', { 'class': 'btn small', onclick: go(function () { SB.libraryCheck(oid, 'open'); }) }, cov.open + ' play' + (cov.open === 1 ? '' : 's') + ' to decide: card or skip'));
    if (cov && cov.build && !cov.want) steps.push(h('button', { 'class': 'btn small', onclick: go(function () { FOLDER = oid; VIEW = 'check'; }) }, cov.build + ' of their plays still need a card'));
    if (routes) steps.push(h('button', { 'class': 'btn small', onclick: go(function () { FOLDER = oid; VIEW = 'cards'; F.need = 'routes'; }) }, routes + (routes === 1 ? ' pass card still needs routes' : ' pass cards still need routes')));
    if (cov && cov.forms) steps.push(h('button', { 'class': 'btn small', onclick: function () { SB.app.showTab('formations'); } }, cov.forms + ' formation' + (cov.forms === 1 ? '' : 's') + ' to draw'));
    if (cov && cov.nomatch) steps.push(h('button', { 'class': 'btn small', onclick: function () { SB.app.showTab('import'); } }, cov.nomatch + ' run' + (cov.nomatch === 1 ? '' : 's') + ' not matched to a concept'));
    if (!scripts.length) steps.push(h('button', { 'class': 'btn small', onclick: function () { SB.app.showTab('script'); } }, 'No practice script yet'));
    if (!cov) steps.push(h('button', { 'class': 'btn small', onclick: function () { SB.app.showTab('import'); } }, 'Load their Hudl export'));
    return h('div', { 'class': 'week-banner' + (big ? ' big' : '') },
      h('div', { 'class': 'wb-head' },
        oid === thisWeek() ? h('span', { 'class': 'badge-week' }, 'This week') : null,
        h('b', { 'class': 'wb-name' }, big ? opp.name : 'Where this opponent stands'),
        big ? h('button', { 'class': 'btn small primary', onclick: go(function () { FOLDER = oid; VIEW = 'cards'; }) }, 'Open their cards') : null),
      h('div', { 'class': 'wb-kpis' },
        kpi(cards.length, 'cards'),
        cov ? kpi(SB.pct(cov.covered, cov.total) + '%', 'of their plays covered') : null,
        cov ? kpi(cov.have + ' / ' + cov.combos, 'play + formation combos') : null,
        kpi(scripts.length, 'practice script' + (scripts.length === 1 ? '' : 's'))),
      steps.length ? h('div', { 'class': 'wb-steps' }, h('span', { 'class': 'small muted' }, 'Still to do:'), steps)
        : h('div', { 'class': 'wb-steps small' }, '✓ Every play they ran has a card.'));
  }
  function kpi(v, l) { return h('div', { 'class': 'k' }, h('b', {}, v), h('span', {}, l)); }

  /* ---------------- Library home: one folder per opponent ---------------- */
  function renderHome(root) {
    var plays = SB.store.plays(), opps = SB.store.opponents(), wk = thisWeek();
    root.appendChild(h('div', { 'class': 'lib-filters' },
      h('h2', { style: { margin: '0 12px 0 0' } }, 'Library'),
      h('input', { type: 'search', placeholder: 'Search every card...', oninput: function () {
        F.q = this.value; FOLDER = '_all'; F.opp = '';
        SB.renderLibrary(root);
        var s = root.querySelector('input[type=search]'); if (s) { s.focus(); s.setSelectionRange(s.value.length, s.value.length); }
      } }),
      h('button', { 'class': 'btn primary', onclick: function () { SB.app.newPlay(); } }, '+ New card')));
    if (wk) root.appendChild(weekBanner(wk, root, true));
    else root.appendChild(h('div', { 'class': 'week-banner' },
      h('div', { 'class': 'wb-head' }, h('b', { 'class': 'wb-name' }, 'No opponent this week'),
        opps.length ? h('label', { 'class': 'small' }, 'Pick one: ', h('select', { onchange: function () { SB.setThisWeek(this.value); SB.renderLibrary(root); } },
          h('option', { value: '' }, '- none: building our library -'), opps.map(function (o) { return h('option', { value: o.id }, o.name); }))) : null),
      h('div', { 'class': 'small muted', style: { marginTop: '4px' } }, 'When you have a game, pick the opponent here or in the top bar (This week). The whole staff sees the same pick.')));
    var tiles = h('div', { 'class': 'folders' });
    var cur = SB.currentSeason(), show = SEASON || cur, allOpps = opps;
    opps = opps.filter(function (o) { return SB.seasonOf(o) === show; });
    var order = opps.slice().sort(function (a, b) { return (b.id === wk) - (a.id === wk) || lastActivity(b.id) - lastActivity(a.id); });
    order.forEach(function (o) {
      var cards = plays.filter(function (p) { return p.opponentId === o.id; });
      var hasScout = snapsOf(o.id).length;
      var cov = hasScout ? coverage(o.id) : null;
      tiles.appendChild(folderTile(o.name, cards, [
        cards.length + ' card' + (cards.length === 1 ? '' : 's'),
        cov ? SB.pct(cov.covered, cov.total) + '% of their plays covered' : 'no scout data',
        lastActivity(o.id) ? 'updated ' + ago(lastActivity(o.id)) : ''
      ], o.id === wk, function () { FOLDER = o.id; VIEW = 'cards'; SB.renderLibrary(root); window.scrollTo(0, 0); },
      o.id === wk ? function () { SB.setThisWeek(''); SB.renderLibrary(root); } : function () { SB.setThisWeek(o.id); SB.renderLibrary(root); }, o.id === wk));
      // move an opponent to another season
      var seasons = SB.seasons(); if (seasons.indexOf(String(+cur - 1)) < 0) seasons.push(String(+cur - 1));
      tiles.lastChild.querySelector('.f-meta').appendChild(h('label', { 'class': 'small muted f-season' }, 'Season ',
        h('select', { onchange: function () { SB.store.setOpponentSeason(o.id, this.value); SB.toast(o.name + ' moved to the ' + this.value + ' season'); SB.renderLibrary(root); } },
          seasons.map(function (y) { return h('option', { value: y, selected: y === SB.seasonOf(o) }, y); }))));
    });
    var mine = plays.filter(function (p) { return !p.opponentId; });
    if (show === cur && mine.length) tiles.appendChild(folderTile('Our cards (no opponent)', mine, [mine.length + ' card' + (mine.length === 1 ? '' : 's')], false,
      function () { FOLDER = '_none'; VIEW = 'cards'; SB.renderLibrary(root); }));
    if (show === cur) tiles.appendChild(folderTile('All cards', plays, [plays.length + ' card' + (plays.length === 1 ? '' : 's') + ' · every opponent'], false,
      function () { FOLDER = '_all'; VIEW = 'cards'; SB.renderLibrary(root); }));
    root.appendChild(h('h3', {}, 'Opponents · ' + show + ' season' + (show === cur ? '' : ' (past)'),
      show !== cur ? h('button', { 'class': 'btn small', style: { marginLeft: '10px' }, onclick: function () { SEASON = null; SB.renderLibrary(root); } }, '◀ Back to ' + cur) : null));
    if (!plays.length && !allOpps.length) root.appendChild(h('p', { 'class': 'muted' }, 'No cards yet. Load an opponent\'s Hudl export on the Import tab, or build a card on the Builder tab.'));
    else if (!opps.length) root.appendChild(h('p', { 'class': 'muted' }, 'No opponents in the ' + show + ' season yet.'));
    root.appendChild(tiles);
    // other seasons
    var others = SB.seasons().filter(function (y) { return y !== show && allOpps.some(function (o) { return SB.seasonOf(o) === y; }); });
    if (others.length) {
      root.appendChild(h('h3', {}, show === cur ? 'Past seasons' : 'Other seasons'));
      root.appendChild(h('div', { 'class': 'folders seasons' }, others.map(function (y) {
        var os = allOpps.filter(function (o) { return SB.seasonOf(o) === y; });
        var cs = plays.filter(function (p) { return os.some(function (o) { return o.id === p.opponentId; }); });
        return h('div', { 'class': 'folder season-tile', onclick: function () { SEASON = y === cur ? null : y; SB.renderLibrary(root); window.scrollTo(0, 0); } },
          h('div', { 'class': 'nm' }, '📁 ' + y + ' season' + (y === cur ? ' (current)' : '')),
          h('div', { 'class': 'small muted' }, os.length + ' opponent' + (os.length === 1 ? '' : 's') + ' · ' + cs.length + ' card' + (cs.length === 1 ? '' : 's')),
          h('div', { 'class': 'small muted' }, os.slice(0, 4).map(function (o) { return o.name; }).join(', ') + (os.length > 4 ? '...' : '')));
      })));
    }
  }
  function folderTile(name, cards, lines, isWeek, open, makeWeek, clearWeek) {
    var top = cards.slice().sort(function (a, b) { return ((b.stats && b.stats.playSnaps) || 0) - ((a.stats && a.stats.playSnaps) || 0) || (b.updated || 0) - (a.updated || 0); }).slice(0, 3);
    return h('div', { 'class': 'folder' + (isWeek ? ' week' : '') },
      h('div', { 'class': 'f-thumbs', onclick: open, title: 'Open' }, top.length ? top.map(function (p) {
        return h('div', { 'class': 'f-th' }, thumbSvg(p));
      }) : h('div', { 'class': 'f-empty small muted' }, 'No cards yet')),
      h('div', { 'class': 'f-meta' },
        h('div', { 'class': 'nm' }, name, isWeek ? h('span', { 'class': 'badge-week' }, 'This week') : null),
        lines.filter(Boolean).map(function (l) { return h('div', { 'class': 'sub' }, l); })),
      h('div', { 'class': 'acts' },
        h('button', { 'class': 'btn small primary', onclick: open }, 'Open'),
        makeWeek ? h('button', { 'class': 'btn small', title: clearWeek ? 'No opponent this week' : 'Pin this opponent at the top of the Library (the whole staff sees it)', onclick: makeWeek }, clearWeek ? 'Not this week' : 'Make this week') : null));
  }

  var VIEW = 'cards';            // 'cards' | 'check' (their plays vs. our cards)
  SB.libraryView = function (v) { VIEW = v; };
  function viewTabs(root) {
    return h('div', { 'class': 'seg lib-view' },
      h('button', { 'class': 'btn' + (VIEW === 'cards' ? ' on' : ''), onclick: function () { VIEW = 'cards'; SB.renderLibrary(root); } }, 'Cards'),
      h('button', { 'class': 'btn' + (VIEW === 'check' ? ' on' : ''), onclick: function () { VIEW = 'check'; SB.renderLibrary(root); } }, 'Their plays - do we have a card?'));
  }

  SB.renderLibrary = function (root) {
    root.innerHTML = '';
    if (FOLDER === null) { VIEW = 'cards'; return renderHome(root); }
    var isOpp = FOLDER !== '_all' && FOLDER !== '_none';
    var hasScout = isOpp && snapsOf(FOLDER).length;
    F.opp = FOLDER === '_all' ? F.opp : FOLDER;
    var title = FOLDER === '_all' ? 'All cards' : FOLDER === '_none' ? 'Our cards (no opponent)' : SB.store.opponentName(FOLDER);
    root.appendChild(h('div', { 'class': 'lib-crumbs' },
      h('button', { 'class': 'btn small', onclick: function () { FOLDER = null; F.q = ''; F.need = ''; F.concept = ''; F.formation = ''; SB.renderLibrary(root); window.scrollTo(0, 0); } }, '◀ Library'),
      h('h2', {}, title),
      hasScout ? viewTabs(root) : null));
    if (VIEW === 'check' && hasScout) { C.opp = FOLDER; return renderCheck(root); }
    VIEW = 'cards';
    if (isOpp) { var wb = weekBanner(FOLDER, root, false); if (wb) root.appendChild(wb); }
    var all = SB.store.plays();
    var used = { f: {}, c: {} };
    all.forEach(function (p) { used.f[p.formation] = 1; if (p.concept) used.c[p.concept.id] = 1; });

    function sel(key, first, opts) {
      return h('select', { onchange: function () { F[key] = this.value; draw(); } },
        h('option', { value: '' }, first),
        opts.map(function (o) { return h('option', { value: o[0], selected: F[key] === o[0] }, o[1]); }));
    }
    root.appendChild(h('div', { 'class': 'lib-filters' },
      h('input', { type: 'search', placeholder: 'Search name, tag, notes...', value: F.q, oninput: function () { F.q = this.value; draw(); } }),
      FOLDER === '_all' ? sel('opp', 'All opponents', SB.store.opponents().map(function (o) { return [o.id, o.name]; })) : null,
      sel('concept', 'All concepts', SB.CONCEPTS.filter(function (c) { return used.c[c.id]; }).map(function (c) { return [c.id, c.name]; })),
      sel('formation', 'All formations', SB.FORMATIONS.filter(function (f) { return used.f[f.id]; }).map(function (f) { return [f.id, SB.formationName(f)]; })),
      h('button', { 'class': 'btn primary', onclick: function () { SB.app.newPlay(); } }, '+ New card')));
    function gseg(key, opts) {
      return h('span', { 'class': 'seg' }, opts.map(function (o) {
        return h('button', { 'class': 'btn small' + (G[key] === o[0] ? ' on' : ''), onclick: function () { G[key] = o[0]; SB.renderLibrary(root); } }, o[1]);
      }));
    }
    root.appendChild(h('div', { 'class': 'lib-filters small' },
      h('span', {}, 'Group by'), gseg('group', [['type', 'Run type'], ['formation', 'Formation'], ['none', 'No groups']]),
      h('span', { style: { marginLeft: '10px' } }, 'Sort'), gseg('sort', [['most', 'Their most-run first'], ['recent', 'Recently changed'], ['name', 'Name']]),
      F.need === 'routes' ? h('button', { 'class': 'btn small on', title: 'Show every card again', onclick: function () { F.need = ''; SB.renderLibrary(root); } }, 'Only pass cards that need routes ✕') : null));
    var grid = h('div', { 'class': 'shelves' });
    var REPS = scriptReps();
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
      if (n) acts.appendChild(batchBox(shown.filter(function (p) { return SEL[p.id]; })));
    }
    /* change several cards at once */
    function batchBox(list) {
      var sr = SB.settings.view === 'offense' ? -1 : 1, hl = sr > 0 ? 'L' : 'R', hr = sr > 0 ? 'R' : 'L';
      var def = h('select', {}, h('option', { value: '-' }, 'Defense: keep'), h('option', { value: '' }, 'Defense: none'), h('option', { value: 'base' }, 'Defense: Base'), h('option', { value: 'tiger' }, 'Defense: Tiger'));
      var hs = h('select', {}, h('option', { value: '-' }, 'Ball: keep'), h('option', { value: hl }, 'Ball: left hash'), h('option', { value: 'M' }, 'Ball: middle'), h('option', { value: hr }, 'Ball: right hash'));
      var op = h('select', {}, h('option', { value: '-' }, 'Opponent: keep'), h('option', { value: '' }, 'Opponent: none (our cards)'),
        SB.store.opponents().map(function (o) { return h('option', { value: o.id }, 'Opponent: ' + o.name); }));
      var tg = h('input', { type: 'text', placeholder: 'Add a tag, e.g. red zone', style: { width: '160px' } });
      var clip = SB.routeClip();
      var pr = clip && clip.items.length ? h('label', { 'class': 'chk small', title: 'Routes copied from ' + clip.from },
        h('input', { type: 'checkbox' }), 'Paste routes (' + clip.items.length + ' from ' + clip.from + ')') : null;
      return h('div', { 'class': 'batch' },
        h('b', {}, 'Change the ' + list.length + ' selected:'), def, hs, op, tg, pr,
        h('button', { 'class': 'btn primary small', onclick: function () {
          var paste = pr && pr.querySelector('input').checked, tag = tg.value.trim(), n = 0, now = Date.now();
          if (def.value === '-' && hs.value === '-' && op.value === '-' && !tag && !paste) return SB.toast('Pick something to change first');
          list.forEach(function (lp) {
            var p = SB.store.data.plays.filter(function (x) { return x.id === lp.id; })[0];
            if (!p) return;
            if (hs.value !== '-') p.hash = hs.value;
            if (def.value !== '-') SB.placeDefense(p, def.value);
            if (op.value !== '-') p.opponentId = op.value;
            if (tag) { p.tags = p.tags || []; if (p.tags.indexOf(tag) < 0) p.tags.push(tag); }
            if (paste) SB.pasteRoutes(p, clip);
            p.updated = now; n++;
          });
          SB.store.save();
          SB.toast('Changed ' + n + ' card' + (n === 1 ? '' : 's'));
          draw();
        } }, 'Apply'));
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
      if (!list.length) grid.appendChild(h('div', { 'class': 'empty' }, 'No cards match.'));
      var freq = function (p) { return (p.stats && (p.stats.playSnaps || p.stats.snaps)) || 0; };
      list.sort(G.sort === 'recent' ? function (a, b) { return (b.updated || 0) - (a.updated || 0); }
        : G.sort === 'name' ? function (a, b) { return (a.name || SB.autoName(a)).localeCompare(b.name || SB.autoName(b)); }
        : function (a, b) { return freq(b) - freq(a) || ((b.stats && b.stats.snaps) || 0) - ((a.stats && a.stats.snaps) || 0) || (b.updated || 0) - (a.updated || 0); });
      var groups = {}, keys = [];
      list.forEach(function (p) {
        var k = G.group === 'type' ? shelfOf(p) : G.group === 'formation' ? (SB.formationById(p.formation) ? SB.formationName(SB.formationById(p.formation)) : 'No formation') : '';
        if (!groups[k]) { groups[k] = []; keys.push(k); }
        groups[k].push(p);
      });
      if (G.group === 'type') keys.sort(function (a, b) { return SHELVES.indexOf(a) - SHELVES.indexOf(b); });
      if (G.group === 'formation') keys.sort(function (a, b) { return groups[b].length - groups[a].length || a.localeCompare(b); });
      keys.forEach(function (k) {
        var shelf = h('div', { 'class': 'cards' });
        if (k) grid.appendChild(h('h3', { 'class': 'shelf-head' }, k, h('span', { 'class': 'muted small' }, ' ' + groups[k].length)));
        grid.appendChild(shelf);
        groups[k].forEach(function (p) { cardTile(p, shelf); });
      });
    }
    function cardTile(p, grid) {
        var f = SB.formationById(p.formation);
        var badges = [];
        if (needsRoutes(p)) badges.push(h('span', { 'class': 'bdg warn' }, 'Needs routes'));
        if (REPS[p.id]) badges.push(h('span', { 'class': 'bdg ok' }, 'In a script · ' + REPS[p.id] + ' rep' + (REPS[p.id] === 1 ? '' : 's')));
        if (p.stats && p.edited) badges.push(h('span', { 'class': 'bdg' }, 'Edited'));
        var eds = SB.cloud && SB.cloud.editors ? SB.cloud.editors({ play: p.id }) : [];
        if (eds.length) badges.push(h('span', { 'class': 'bdg busy' }, '✎ ' + eds.map(function (o) { return o.name; }).join(', ') + ' has it open'));
        var svg = thumbSvg(p);
        grid.appendChild(h('div', { 'class': 'card' },
          h('div', { 'class': 'thumb', title: 'Open in the builder', onclick: function () { SB.app.openPlay(p.id); } }, svg,
            h('input', { type: 'checkbox', 'class': 'pick', title: 'Select for printing / presenting', checked: !!SEL[p.id],
              onclick: function (e) { e.stopPropagation(); if (this.checked) SEL[p.id] = 1; else delete SEL[p.id]; drawActs(); } })),
          h('div', { 'class': 'meta' },
            h('div', { 'class': 'nm' }, p.name || SB.autoName(p)),
            badges.length ? h('div', { 'class': 'bdgs' }, badges) : null,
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
  var C = { opp: '', type: 'all', all: false, mark: 'all' };
  SB.libraryCheck = function (opp, mark) { FOLDER = opp; VIEW = 'check'; C.opp = opp; C.mark = mark || 'all'; };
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
      h('select', { onchange: function () { C.opp = this.value; if (FOLDER && FOLDER !== '_all' && FOLDER !== '_none') FOLDER = this.value; redraw(); } }, opps.map(function (o) { return h('option', { value: o.id, selected: o.id === C.opp }, o.name); })),
      seg('type', [['all', 'Runs & passes'], ['run', 'Runs'], ['pass', 'Passes']]),
      h('span', { 'class': 'small', style: { marginLeft: '8px' } }, 'Show'),
      seg('mark', [['all', 'All'], ['want', '★ Wanted'], ['open', 'Not decided'], ['skip', 'Skipped']])));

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
    arr.forEach(function (r) {
      r.st = SB.canCard(C.opp, r.pn, r.fn, r.type);
      r.key = r.type + '|' + r.pn + '|' + r.fn;
      r.mk = SB.store.mark(C.opp, r.key);
    });
    var have = arr.filter(function (r) { return r.st === 'have'; });
    var wantNeed = arr.filter(function (r) { return r.mk && r.mk.v === 'want' && r.st !== 'have'; });
    var undecided = arr.filter(function (r) { return !r.mk && r.st !== 'have'; });
    var covered = have.reduce(function (a, r) { return a + r.n; }, 0);

    box.appendChild(h('div', { 'class': 'bd-kpis check-kpis' },
      kpi(have.length + ' / ' + arr.length, 'play + formation combos have a card'),
      kpi(SB.pct(covered, list.length) + '%', 'of their ' + (C.type === 'run' ? 'runs' : C.type === 'pass' ? 'passes' : 'snaps') + ' are covered'),
      kpi(wantNeed.length, '★ wanted, no card yet'),
      kpi(undecided.length, 'not decided yet')));

    var need = arr.filter(function (r) { return (r.st === 'build' || r.st === 'buildpass') && !(r.mk && r.mk.v === 'skip'); });
    var wantBuild = need.filter(function (r) { return r.mk && r.mk.v === 'want'; });
    if (need.length) {
      var top10 = wantBuild.length ? wantBuild : need.slice(0, 10);
      box.appendChild(h('div', { 'class': 'row', style: { display: 'flex', gap: '8px', alignItems: 'center', margin: '6px 0 10px', flexWrap: 'wrap' } },
        h('button', { 'class': 'btn primary', onclick: function () {
          var n = 0;
          top10.forEach(function (r) { if (SB.cardFor(C.opp, r.pn, r.fn, r.type)) n++; });
          SB.toast('Built ' + n + ' card' + (n === 1 ? '' : 's') + '. Pass cards have the formation only - draw the routes in the Builder.', 5000);
          redraw();
        } }, wantBuild.length ? 'Build the ' + top10.length + ' wanted card' + (top10.length === 1 ? '' : 's') : 'Build the top ' + top10.length + ' missing cards'),
        h('span', { 'class': 'small muted' }, 'Runs are drawn from your Run Book / run templates. Pass cards start with the formation, strength, hash and their numbers - you draw the routes.')));
    }

    var filtered = arr.filter(function (r) {
      var v = r.mk && r.mk.v;
      return C.mark === 'all' || (C.mark === 'open' ? !v && r.st !== 'have' : v === C.mark);
    });
    var shown = C.all ? filtered : filtered.slice(0, 30);
    if (!filtered.length) box.appendChild(h('p', { 'class': 'muted' }, C.mark === 'want' ? 'No plays marked ★ Want yet.' : C.mark === 'skip' ? 'Nothing skipped.' : 'Every play here is decided.'));
    var tb = h('table', { 'class': 'check-table' },
      h('thead', {}, h('tr', {}, h('th', {}, '#'), h('th', {}, 'Their play'), h('th', {}, 'Formation'), h('th', {}, 'Times'), h('th', {}, 'Avg gain'), h('th', {}, 'Want a card?'), h('th', {}, 'Card'))),
      h('tbody', {}, shown.map(function (r, i) {
        return h('tr', { 'class': (r.st === 'have' ? 'ok' : '') + (r.mk && r.mk.v === 'skip' ? ' skipped' : '') + (r.mk && r.mk.v === 'want' && r.st !== 'have' ? ' wanted' : '') },
          h('td', {}, i + 1),
          h('td', {}, h('b', {}, T(r.pn)), ' ', h('span', { 'class': 'tag ' + r.type }, r.type)),
          h('td', {}, T(r.fn)),
          h('td', {}, r.n + 'x', h('span', { 'class': 'muted small' }, ' ' + SB.pct(r.n, nType[r.type]) + '% of ' + r.type + 'es'.slice(r.type === 'run' ? 1 : 0))),
          h('td', {}, r.g ? SB.fmt1(r.gain / r.g) : '-'),
          h('td', {}, markCell(r)),
          h('td', {}, r.mk && r.mk.v === 'skip' && r.st !== 'have' ? h('span', { 'class': 'small muted' }, 'Skipped') : cell(r)));
      })));
    if (filtered.length) box.appendChild(tb);
    function markCell(r) {
      var v = r.mk && r.mk.v;
      function set(nv) { return function () { SB.store.setMark(C.opp, r.key, v === nv ? '' : nv); redraw(); }; }
      return h('div', { 'class': 'mark-cell' },
        h('span', { 'class': 'seg' },
          h('button', { 'class': 'btn small want' + (v === 'want' ? ' on' : ''), title: 'We want a card for this play', onclick: set('want') }, '★ Want'),
          h('button', { 'class': 'btn small' + (v === 'skip' ? ' on' : ''), title: 'Not worth a card', onclick: set('skip') }, 'Skip')),
        r.mk ? h('div', { 'class': 'small muted' }, (r.mk.by ? r.mk.by + ', ' : '') + ago(r.mk.at)) : null);
    }
    if (filtered.length > 30) box.appendChild(h('button', { 'class': 'btn small', style: { marginTop: '8px' }, onclick: function () { C.all = !C.all; redraw(); } },
      C.all ? 'Show the top 30 only' : 'Show all ' + filtered.length + (C.mark === 'all' ? ' (the rest ran once or twice)' : '')));

    function cell(r) {
      if (r.st === 'have') {
        var p = SB.cardFor(C.opp, r.pn, r.fn, r.type);
        return h('span', {}, h('span', { 'class': 'okmark' }, '✓ Card built '), p ? h('button', { 'class': 'btn small', onclick: function () { SB.app.openPlay(p.id); } }, 'Open') : null);
      }
      if (r.st === 'build' || r.st === 'buildpass') {
        var pv = r.st === 'buildpass' ? SB.passAlias(r.pn).v : '';
        return h('button', { 'class': 'btn small ' + (r.st === 'build' || pv ? 'primary' : ''), title: r.st === 'buildpass' ? (pv ? 'Makes a card in their formation with ' + SB.passAliasLabel(pv) + ' drawn' : 'Makes a card in their formation with their numbers - you draw the routes (or match the play to routes on the Import page)') : 'Draws the run in their formation, strength and hash',
          onclick: function () {
            var p = SB.cardFor(C.opp, r.pn, r.fn, r.type);
            if (!p) return SB.toast('Could not build that card');
            if (r.type === 'pass' && !pv) { SB.app.openPlay(p.id); SB.toast('Card made in their formation - draw the routes', 4000); }
            else if (r.type === 'pass') { SB.toast('Built ' + (p.name || SB.autoName(p)) + ' with ' + SB.passAliasLabel(pv)); redraw(); }
            else { SB.toast('Built ' + (p.name || SB.autoName(p))); redraw(); }
          } }, r.st === 'build' || pv ? 'Build card' : 'Make card + draw routes');
      }
      if (r.st === 'nomatchform') return h('span', {}, h('span', { 'class': 'small warn-text' }, 'No formation yet '),
        h('button', { 'class': 'btn small', title: 'Draw their ' + r.fn + ' on the Formations tab', onclick: function () { SB.drawFormationFor(r.fn, '', 'library'); } }, 'Draw formation'));
      return h('span', { 'class': 'small warn-text' }, 'Not matched to a run - fix on Import tab');
    }
    function kpi(v, l) { return h('div', { 'class': 'k' }, h('b', {}, v), h('span', {}, l)); }
  }
})(window.SB = window.SB || {});
