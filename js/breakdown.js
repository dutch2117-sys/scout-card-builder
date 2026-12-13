/* Scout Card Builder - opponent breakdown panel (right side of the Practice script page).
   Filter their snaps by down, distance, hash, field zone, formation; see what they run most; add those plays to a period. */
(function (SB) {
  'use strict';
  var h = SB.h;
  var ORD = ['', '1st', '2nd', '3rd', '4th'];
  // filters survive redraws
  var F = { type: 'run', down: '', dist: '', hash: '', zone: '', form: '' };
  var target = '';          // period id to add to ('' = first period, '__new' = new period)
  var bulkReps = 6;

  var DIST = { short: [1, 3, 'short (1-3)'], med: [4, 6, 'medium (4-6)'], long: [7, 99, 'long (7+)'] };
  var PRESETS = [
    ['3rd & short', { down: '3', dist: 'short' }],
    ['3rd & medium', { down: '3', dist: 'med' }],
    ['3rd & long', { down: '3', dist: 'long' }],
    ['1st down', { down: '1', dist: '' }],
    ['2nd & long', { down: '2', dist: 'long' }],
    ['Red zone', { zone: 'rz' }],
    ['Backed up', { zone: 'own' }]
  ];

  /* Hudl yard line: negative = their own side of the field, positive = the other side (opponent's 20 = 20) */
  function yard(s) { var y = parseFloat(s.yard); return isNaN(y) ? null : y; }
  function inZone(s, z) {
    var y = yard(s);
    if (y == null) return false;
    if (z === 'rz') return y > 0 && y <= 20;
    if (z === 'own') return y < 0 && y >= -15;
    if (z === 'mid') return Math.abs(y) > 15 || y === 50 ? !(y > 0 && y <= 20) : false;
    return true;
  }
  function pass(s) {
    if (F.type !== 'all' && s.type !== F.type) return false;
    if (F.down && String(s.down) !== F.down) return false;
    if (F.dist) { var d = DIST[F.dist]; if (!s.dist || s.dist < d[0] || s.dist > d[1]) return false; }
    if (F.hash && s.hash !== F.hash) return false;
    if (F.zone && !inZone(s, F.zone)) return false;
    if (F.form && s.form !== F.form) return false;
    return true;
  }
  function filterName() {
    var parts = [];
    if (F.down) parts.push(ORD[+F.down]);
    if (F.dist) parts.push((F.down ? '& ' : '') + DIST[F.dist][2].split(' ')[0]);
    if (F.zone) parts.push(F.zone === 'rz' ? 'red zone' : F.zone === 'own' ? 'backed up' : 'midfield');
    if (F.hash) parts.push((F.hash === 'M' ? 'middle' : F.hash === 'L' ? 'left hash' : 'right hash'));
    if (F.form) parts.push(title(F.form));
    var n = parts.join(' ');
    return n ? n.charAt(0).toUpperCase() + n.slice(1) : '';
  }
  function count(list, fn) { var m = {}; list.forEach(function (x) { var k = fn(x); if (k) m[k] = (m[k] || 0) + 1; }); return m; }
  function top(m) { return Object.keys(m).sort(function (a, b) { return m[b] - m[a]; }); }
  function avg(list) { var g = list.filter(function (s) { return s.gain != null; }); return g.length ? g.reduce(function (a, s) { return a + s.gain; }, 0) / g.length : null; }
  function pct(n, d) { return d ? Math.round(100 * n / d) : 0; }
  function title(s) { return String(s || '').toLowerCase().replace(/\b[a-z]/g, function (c) { return c.toUpperCase(); }).replace(/\bQb\b/g, 'QB').replace(/\bBd\b/g, 'BD'); }

  /* the card for this play + formation: an existing one, or build it (runs only) */
  function cardFor(oppId, pn, fn, type) {
    var key = oppId + '|' + pn + '|' + fn;
    var ex = SB.store.plays().filter(function (p) { return p.stats && p.stats.key === key; })[0];
    if (ex) return ex;
    if (type !== 'run') {   // pass plays: a starting card (formation + their numbers); the coach draws the routes
      if (!SB.formationAlias(fn).f) return null;
      var rp = SB.buildPassCard(oppId, pn, fn);
      return rp && SB.store.getPlay(rp.id);
    }
    var c = SB.playAlias(pn).c, f = SB.formationAlias(fn).f;
    if (!c || !SB.conceptById(c) || !f) return null;
    var r = SB.buildScoutCard(oppId, pn, fn);
    return SB.store.getPlay(r.id);
  }
  function canCard(oppId, pn, fn, type) {
    var key = oppId + '|' + pn + '|' + fn;
    if (SB.store.plays().some(function (p) { return p.stats && p.stats.key === key; })) return 'have';
    if (type !== 'run') return SB.formationAlias(fn).f ? 'buildpass' : 'nomatchform';
    var c = SB.playAlias(pn).c;
    if (!c || !SB.conceptById(c)) return 'nomatch';
    return SB.formationAlias(fn).f ? 'build' : 'nomatchform';
  }

  SB.cardFor = cardFor;
  SB.canCard = canCard;
  SB.hudlTitle = title;

  /* api: { script, add(periodId, playId, reps), newPeriod(name) -> period, done() } */
  SB.renderBreakdown = function (box, api) {
    var s = api.script, oppId = s.opponentId;
    box.innerHTML = '';
    var sc = oppId && SB.store.data.scout && SB.store.data.scout[oppId];
    box.appendChild(h('h3', {}, (oppId ? SB.store.opponentName(oppId) : 'Opponent') + ' breakdown'));
    if (!sc || !sc.snaps || !sc.snaps.length) {
      box.appendChild(h('div', { 'class': 'small muted' }, oppId ? 'No Hudl data for this opponent yet. Load their breakdown on the Import scout data tab.' : 'Pick the opponent for this script to see their tendencies.'));
      return;
    }
    var all = SB.validSnaps(sc.snaps);
    if (F.form && !all.some(function (x) { return x.form === F.form; })) F.form = '';
    var list = all.filter(pass);
    function set(o) { Object.keys(o).forEach(function (k) { F[k] = o[k]; }); SB.renderBreakdown(box, api); }
    function seg(key, opts) {
      return h('span', { 'class': 'seg' }, opts.map(function (o) {
        return h('button', { 'class': 'btn small' + (F[key] === o[0] ? ' on' : ''), onclick: function () { var x = {}; x[key] = o[0]; set(x); } }, o[1]);
      }));
    }

    // ---- quick situations
    box.appendChild(h('div', { 'class': 'bd-presets' }, PRESETS.map(function (p) {
      var on = Object.keys(p[1]).every(function (k) { return F[k] === p[1][k]; }) && (p[1].zone ? !F.down : !F.zone);
      return h('button', { 'class': 'chip' + (on ? ' on' : ''), onclick: function () { set(Object.assign({ down: '', dist: '', zone: '' }, p[1])); } }, p[0]);
    }), h('button', { 'class': 'chip clear', onclick: function () { set({ down: '', dist: '', hash: '', zone: '', form: '' }); } }, 'Clear')));

    // ---- filters
    var forms = top(count(all, function (x) { return x.form; }));
    box.appendChild(h('div', { 'class': 'bd-filters' },
      row('Show', seg('type', [['run', 'Runs'], ['pass', 'Passes'], ['all', 'All']])),
      row('Down', seg('down', [['', 'Any'], ['1', '1st'], ['2', '2nd'], ['3', '3rd'], ['4', '4th']])),
      row('Distance', seg('dist', [['', 'Any'], ['short', '1-3'], ['med', '4-6'], ['long', '7+']])),
      row('Hash', seg('hash', [['', 'Any'], ['L', 'Left'], ['M', 'Middle'], ['R', 'Right']])),
      row('Field', seg('zone', [['', 'Any'], ['own', 'Backed up'], ['rz', 'Red zone']])),
      row('Formation', h('select', { onchange: function () { set({ form: this.value }); } },
        h('option', { value: '' }, 'Any formation'), forms.map(function (f) { return h('option', { value: f, selected: f === F.form }, title(f)); })))));

    // ---- numbers
    var sit = all.filter(function (x) { var t = F.type; F.type = 'all'; var ok = pass(x); F.type = t; return ok; });
    var runN = sit.filter(function (x) { return x.type === 'run'; }).length;
    box.appendChild(h('div', { 'class': 'bd-kpis' },
      kpi(list.length, F.type === 'run' ? 'runs' : F.type === 'pass' ? 'passes' : 'snaps'),
      kpi(pct(runN, sit.length) + '%', 'run'),
      kpi(avg(list) == null ? '-' : SB.fmt1(avg(list)), 'avg gain'),
      kpi(pct(list.filter(SB.snapSuccess).length, list.length) + '%', 'success')));
    if (!list.length) { box.appendChild(h('div', { 'class': 'small muted' }, 'No snaps match. Loosen a filter.')); return; }

    // ---- where to add
    // plays go into a period the coach made (add one on the left first)
    var noPer = !s.periods.length;
    if (target && !s.periods.some(function (p) { return p.id === target; })) target = '';
    if (!target && !noPer) target = s.periods[s.periods.length - 1].id;   // newest period
    function dest() { return target; }
    if (noPer) box.appendChild(h('div', { 'class': 'bd-dest none' }, 'Add a period on the left first, then add these plays to it.'));
    else {
      var tsel = h('select', { onchange: function () { target = this.value; } },
        s.periods.map(function (p) { return h('option', { value: p.id, selected: p.id === target }, p.name); }));
      tsel.value = target;
      box.appendChild(h('div', { 'class': 'bd-dest' }, h('span', { 'class': 'small' }, 'Add to'), tsel));
    }

    // ---- plays they run
    var byPlay = count(list, function (x) { return x.play; });
    var plays = top(byPlay);
    var rows = plays.slice(0, 14).map(function (pn) {
      var ps = list.filter(function (x) { return x.play === pn; });
      var type = ps[0].type;
      var fc = count(ps, function (x) { return x.form; }), ftop = top(fc);
      var g = avg(ps);
      return h('div', { 'class': 'bd-play' },
        h('div', { 'class': 'l1' },
          h('b', {}, title(pn)), F.type === 'all' ? h('span', { 'class': 'tag ' + type }, type) : null,
          h('span', { 'class': 'n' }, ps.length + 'x · ' + pct(ps.length, list.length) + '%'),
          h('span', { 'class': 'small muted' }, (g == null ? '' : SB.fmt1(g) + ' avg · ') + pct(ps.filter(SB.snapSuccess).length, ps.length) + '% succ')),
        h('div', { 'class': 'l2' }, ftop.slice(0, 4).map(function (fn) {
          var st = canCard(oppId, pn, fn, type);
          var tip = st === 'have' ? 'Add this card to the period' : st === 'build' ? 'Build the card and add it' : st === 'buildpass' ? 'Make a starting card (formation only - draw the routes in the Builder) and add it' : st === 'nomatchform' ? 'Match this formation on the Import tab first' : 'Match this play to a run concept on the Import tab first';
          if (noPer) tip = 'Add a period first';
          return h('button', { 'class': 'chip add ' + (st === 'buildpass' ? 'build' : st), title: tip, disabled: noPer || st === 'nomatchform' || st === 'nomatch', onclick: function () {
            var p = cardFor(oppId, pn, fn, type);
            if (!p) return SB.toast('No card for that play yet');
            api.add(dest(), p.id, 1);
            api.done();
            SB.toast('Added ' + (p.name || SB.autoName(p)));
          } }, '+ ' + title(fn) + ' ' + fc[fn]);
        })));
    });
    box.appendChild(h('div', { 'class': 'bd-plays' }, rows));
    if (plays.length > 14) box.appendChild(h('div', { 'class': 'small muted' }, '+ ' + (plays.length - 14) + ' more plays run once or twice'));

    // ---- add the whole situation at once
    var addable = plays.map(function (pn) {
      var ps = list.filter(function (x) { return x.play === pn; });
      var fn = top(count(ps, function (x) { return x.form; }))[0];
      return { pn: pn, fn: fn, n: ps.length, type: ps[0].type };
    }).filter(function (x) { var st = canCard(oppId, x.pn, x.fn, x.type); return st === 'have' || st === 'build' || st === 'buildpass'; }).slice(0, 6);
    if (addable.length) {
      var repsIn = h('input', { type: 'number', min: 1, max: 60, value: bulkReps, style: { width: '64px' }, onchange: function () { bulkReps = Math.max(1, +this.value || 1); } });
      box.appendChild(h('div', { 'class': 'bd-bulk' },
        h('button', { 'class': 'btn primary small', disabled: noPer, title: noPer ? 'Add a period first' : '', onclick: function () {
          var reps = SB.apportion(addable.map(function (x) { return x.n; }), bulkReps, 0);
          var per = dest(), n = 0;
          addable.forEach(function (x, i) {
            if (!reps[i]) return;
            var p = cardFor(oppId, x.pn, x.fn, x.type);
            if (p) { api.add(per, p.id, reps[i]); n++; }
          });
          api.done();
          SB.toast('Added ' + n + ' play' + (n === 1 ? '' : 's') + ', ' + bulkReps + ' reps');
        } }, 'Add their top ' + addable.length + (F.type === 'run' ? ' runs' : ' plays')),
        repsIn, h('span', { 'class': 'small' }, 'reps, split by how often they run each')));
    }
    function row(label, el) { return h('div', { 'class': 'bd-row' }, h('span', {}, label), el); }
    function kpi(v, l) { return h('div', { 'class': 'k' }, h('b', {}, v), h('span', {}, l)); }
  };
})(window.SB = window.SB || {});
