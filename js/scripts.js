/* Scout Card Builder - practice scripts: periods of cards with rep counts, auto-built from the opponent's tendencies,
   every rep numbered, optional mix, printed table, rep-by-rep present mode.
   script = {id, name, opponentId, date, mix, seed, periods:[{id, name, items:[{id, playId, reps}]}], created, updated} */
(function (SB) {
  'use strict';
  var h = SB.h;
  var cur = null;   // id of the script being edited
  var root;

  SB.DEFAULT_PERIODS = [
    { name: 'Inside run', fams: ['Inside'] },
    { name: 'Outside run', fams: ['Outside'] },
    { name: 'Gap / Power', fams: ['Gap'] },
    { name: '3rd down', third: true }
  ];

  function scripts() { return SB.store.data.scripts; }
  function getScript(id) { return scripts().filter(function (s) { return s.id === id; })[0] || null; }
  function save(s) { s.updated = Date.now(); SB.store.save(); }

  SB.newScript = function (oppId) {
    var s = { id: SB.uid('scr'), name: '', opponentId: oppId || '', date: new Date().toISOString().slice(0, 10), mix: false, seed: 1,
      periods: [], created: Date.now(), updated: Date.now() };
    scripts().unshift(s);
    SB.store.save();
    return s;
  };

  /* ---------------- auto-build ----------------
     Each period's reps are split across its cards by how often the opponent really ran them (SB.apportion). */
  /* a play's real frequency, shared among its cards by how often they ran it from each card's formation
     (Sweep 9x = Trey card 3 + Duo Wing card 2 ... not 9 + 9) */
  var formShare = {};
  function weightOf(p, third) {
    var st = p.stats;
    if (third) return st && st.downs ? (st.downs['3rd'] || 0) : 0;
    if (!st) return 1;
    var tot = formShare[p.opponentId + '|' + st.hudlPlay] || st.snaps || 1;
    return Math.max(0.5, (st.playSnaps || st.snaps || 1) * (st.snaps || 1) / tot);
  }
  function familyOf(p) { var c = p.concept && SB.conceptById(p.concept.id); return c ? c.family : 'Misc'; }

  SB.autoBuildScript = function (s, totalReps) {
    var cards = SB.store.plays().filter(function (p) { return !s.opponentId || p.opponentId === s.opponentId; });
    formShare = {};
    cards.forEach(function (p) { if (p.stats) { var k = p.opponentId + '|' + p.stats.hudlPlay; formShare[k] = (formShare[k] || 0) + (p.stats.snaps || 1); } });
    var defs = SB.DEFAULT_PERIODS.map(function (d) {
      var list = d.third ? cards.filter(function (p) { return weightOf(p, true) > 0; })
        : cards.filter(function (p) { var f = familyOf(p); return d.fams.indexOf(f) >= 0 || (d.fams[0] === 'Inside' && f === 'Misc'); });
      var w = list.map(function (p) { return weightOf(p, d.third); });
      return { d: d, list: list, w: w, sum: w.reduce(function (a, b) { return a + b; }, 0) };
    }).filter(function (x) { return x.list.length; });
    if (!defs.length) return 0;
    // 3rd down gets a fixed share (about 1/5 of the reps); the run periods split the rest by how much they run each family
    var third = defs.filter(function (x) { return x.d.third; })[0];
    var runDefs = defs.filter(function (x) { return !x.d.third; });
    var thirdReps = third ? Math.max(third.list.length > 1 ? 2 : 1, Math.round(totalReps * 0.2)) : 0;
    if (!runDefs.length) thirdReps = totalReps;
    var split = SB.apportion(runDefs.map(function (x) { return x.sum; }), totalReps - thirdReps, 1);
    s.periods = [];
    runDefs.forEach(function (x, i) { s.periods.push(period(x, split[i])); });
    if (third) s.periods.push(period(third, thirdReps));
    save(s);
    return s.periods.reduce(function (a, p) { return a + p.items.reduce(function (b, it) { return b + it.reps; }, 0); }, 0);
    function period(x, reps) {
      var r = SB.apportion(x.w, Math.max(reps, 1), reps >= x.list.length ? 1 : 0);
      return { id: SB.uid('per'), name: x.d.name, items: x.list.map(function (p, i) { return { id: SB.uid('it'), playId: p.id, reps: r[i] }; })
        .filter(function (it) { return it.reps > 0; }).sort(function (a, b) { return b.reps - a.reps; }) };
    }
  };

  /* ---------------- reps: numbered list (mixed inside each period if asked) ---------------- */
  function rng(seed) { // mulberry32 - same seed, same order
    return function () {
      seed |= 0; seed = seed + 0x6D2B79F5 | 0;
      var t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  SB.scriptReps = function (s) {
    var out = [], n = 0, rand = rng(s.seed || 1);
    s.periods.forEach(function (per) {
      var reps = [];
      per.items.forEach(function (it) {
        var p = SB.store.getPlay(it.playId);
        if (!p) return;
        for (var k = 0; k < it.reps; k++) reps.push({ play: p, period: per.name, periodId: per.id, itemId: it.id });
      });
      if (s.mix) {
        for (var i = reps.length - 1; i > 0; i--) { var j = Math.floor(rand() * (i + 1)), t = reps[i]; reps[i] = reps[j]; reps[j] = t; }
      }
      reps.forEach(function (r, i) { r.rep = ++n; r.label = per.name + ' · ' + (i + 1) + ' of ' + reps.length; out.push(r); });
    });
    return out;
  };

  /* ---------------- printing ---------------- */
  SB.printScriptTable = function (s) {
    var reps = SB.scriptReps(s);
    if (!reps.length) return SB.toast('The script has no reps yet');
    var title = scriptTitle(s);
    var rows = [], last = null;
    reps.forEach(function (r) {
      if (r.period !== last) { rows.push(h('tr', { 'class': 'per' }, h('td', { colspan: 7 }, r.period))); last = r.period; }
      var m = SB.cardMeta(r.play);
      rows.push(h('tr', {}, h('td', { 'class': 'n' }, r.rep), h('td', {}, h('b', {}, m.name)), h('td', {}, m.formation),
        h('td', {}, m.concept), h('td', {}, m.hash.replace('Ball: ', '')), h('td', {}, m.personnel.replace(' personnel', '')), h('td', { 'class': 'blank' }, '')));
    });
    var page = h('section', { 'class': 'ptable' },
      h('header', {}, h('div', { 'class': 'nm' }, title),
        h('div', { 'class': 'opp' }, [SB.store.opponentName(s.opponentId), s.date, reps.length + ' reps', SB.settings.teamName].filter(Boolean).join('  ·  '))),
      h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Rep'), h('th', {}, 'Play'), h('th', {}, 'Formation'), h('th', {}, 'Concept'),
        h('th', {}, 'Ball'), h('th', {}, 'Pers'), h('th', {}, 'Notes'))), h('tbody', {}, rows)));
    SB.printNodes([page], { orientation: 'portrait' });
  };
  function scriptTitle(s) { return s.name || ('Practice script' + (s.opponentId ? ' vs ' + SB.store.opponentName(s.opponentId) : '')); }

  /* ================================================================= UI */
  SB.renderScripts = function (r) { root = r || root; draw(); };
  SB.currentScriptId = function () { return cur; };

  var sideScroll = 0;
  function draw() {
    var oldSide = root.querySelector('.scr-side');
    if (oldSide) sideScroll = oldSide.scrollTop;
    root.innerHTML = '';
    var list = scripts();
    if (cur && !getScript(cur)) cur = null;
    if (!cur && list.length) cur = list[0].id;
    if (SB.app && SB.app.tab === 'script' && SB.app.tellEditing) SB.app.tellEditing();
    var layout = h('div', { 'class': 'scr-layout' });
    root.appendChild(layout);
    var wrap = h('div', { 'class': 'scr' });
    layout.appendChild(wrap);
    wrap.appendChild(h('div', { 'class': 'scr-top' },
      h('h2', {}, 'Practice script'),
      list.length ? h('select', { style: { width: 'auto', minWidth: '240px' }, onchange: function () { cur = this.value; draw(); } },
        list.map(function (s) { return h('option', { value: s.id, selected: s.id === cur }, scriptTitle(s) + (s.date ? '  (' + s.date + ')' : '')); })) : null,
      h('button', { 'class': 'btn primary', onclick: function () {
        var opp = (SB.thisWeek && SB.thisWeek()) || (cur && getScript(cur) ? getScript(cur).opponentId : (SB.store.opponents()[0] || {}).id);
        cur = SB.newScript(opp).id; draw();
      } }, '+ New script'),
      cur ? h('button', { 'class': 'btn', onclick: function () {
        var s = SB.clone(getScript(cur)); s.id = SB.uid('scr'); s.name = scriptTitle(s) + ' (copy)'; s.created = s.updated = Date.now();
        scripts().unshift(s); SB.store.save(); cur = s.id; draw();
      } }, 'Duplicate') : null,
      cur ? h('button', { 'class': 'btn warn', onclick: function () {
        if (!confirm('Delete this practice script? The cards stay in the Library.')) return;
        SB.store.data.scripts = scripts().filter(function (s) { return s.id !== cur; }); cur = null; SB.store.save(); draw();
      } }, 'Delete') : null));
    var others = cur && SB.cloud && SB.cloud.editors ? SB.cloud.editors({ script: cur }) : [];
    if (others.length) wrap.appendChild(h('div', { 'class': 'editing-warn' },
      h('b', {}, '✎ ' + others.map(function (o) { return o.name; }).join(', ') + (others.length === 1 ? ' has' : ' have') + ' this script open.'),
      ' If you both change it, the last save wins - talk before you both edit, or use Duplicate.'));
    if (!cur) {
      wrap.appendChild(h('div', { 'class': 'empty' }, 'No practice scripts yet. Click "+ New script", pick the opponent, then "Fill from their tendencies".'));
      return;
    }
    var s = getScript(cur);
    editor(wrap, s);
    // opponent breakdown on the right: filter their snaps, add what they run to a period
    var side = h('aside', { 'class': 'scr-side' });
    layout.appendChild(side);
    SB.renderBreakdown(side, {
      script: s,
      add: function (perId, playId, reps) {
        var per = s.periods.filter(function (p) { return p.id === perId; })[0];
        if (!per) return;
        var it = per.items.filter(function (x) { return x.playId === playId; })[0];
        if (it) it.reps += reps; else per.items.push({ id: SB.uid('it'), playId: playId, reps: reps });
      },
      newPeriod: function (name) { var per = { id: SB.uid('per'), name: name, items: [] }; s.periods.push(per); return per; },
      done: function () { save(s); draw(); }
    });
    side.scrollTop = sideScroll;
  }

  function editor(wrap, s) {
    function ch() { save(s); draw(); }
    var reps = SB.scriptReps(s);
    var oppCards = SB.store.plays().filter(function (p) { return !s.opponentId || p.opponentId === s.opponentId; });

    // ---- header
    wrap.appendChild(h('div', { 'class': 'form scr-head' },
      h('div', { 'class': 'grid3' },
        lab('Name', h('input', { type: 'text', value: s.name, placeholder: scriptTitle(s), onchange: function () { s.name = this.value.trim(); ch(); } })),
        lab('Opponent', h('select', { onchange: function () { s.opponentId = this.value; ch(); } },
          h('option', { value: '' }, '- any / all cards -'),
          SB.store.opponents().map(function (o) { return h('option', { value: o.id, selected: o.id === s.opponentId }, o.name); }))),
        lab('Practice date', h('input', { type: 'date', value: s.date || '', onchange: function () { s.date = this.value; ch(); } })))));

    // ---- toolbar
    var total = reps.length;
    wrap.appendChild(h('div', { 'class': 'scr-bar' },
      h('b', {}, total + ' reps'), h('span', { 'class': 'muted small' }, s.periods.length + ' period' + (s.periods.length === 1 ? '' : 's')),
      h('label', { 'class': 'chk' }, h('input', { type: 'checkbox', checked: !!s.mix, onchange: function () { s.mix = this.checked; ch(); } }), 'Mix the order inside each period'),
      s.mix ? h('button', { 'class': 'btn small', onclick: function () { s.seed = (s.seed || 1) + 1; ch(); } }, 'Reshuffle') : null,
      h('span', { style: { flex: 1 } }),
      h('button', { 'class': 'btn primary', disabled: !total, onclick: function () { SB.present(reps); } }, 'Present rep by rep'),
      h('button', { 'class': 'btn', disabled: !total, onclick: function () { SB.printScriptTable(s); } }, 'Print script'),
      h('button', { 'class': 'btn', disabled: !total, title: 'One page per play, with its rep numbers', onclick: function () { printCards(s, reps); } }, 'Print cards')));

    // ---- periods
    s.periods.forEach(function (per, pi) {
      var perReps = reps.filter(function (r) { return r.periodId === per.id; });
      var first = perReps.length ? perReps[0].rep : null, lastN = perReps.length ? perReps[perReps.length - 1].rep : null;
      var box = h('div', { 'class': 'period' });
      box.appendChild(h('div', { 'class': 'phead' },
        h('input', { type: 'text', 'class': 'pname', value: per.name, onchange: function () { per.name = this.value.trim() || 'Period'; ch(); } }),
        h('span', { 'class': 'muted small' }, perReps.length ? 'Reps ' + first + '-' + lastN + ' (' + perReps.length + ')' : 'no reps'),
        h('span', { style: { flex: 1 } }),
        iconBtn('▲', 'Move period up', pi === 0, function () { move(s.periods, pi, -1); ch(); }),
        iconBtn('▼', 'Move period down', pi === s.periods.length - 1, function () { move(s.periods, pi, 1); ch(); }),
        h('button', { 'class': 'btn small warn', onclick: function () {
          if (per.items.length && !confirm('Remove the "' + per.name + '" period?')) return;
          s.periods.splice(pi, 1); ch();
        } }, 'Remove period')));
      var tbl = h('table', { 'class': 'tbl' });
      per.items.forEach(function (it, ii) {
        var p = SB.store.getPlay(it.playId);
        var nums = reps.filter(function (r) { return r.itemId === it.id; }).map(function (r) { return r.rep; });
        tbl.appendChild(h('tr', {},
          h('td', { 'class': 'mini', style: { width: '110px' } }, p ? SB.renderPlaySvg(p, { theme: 'light', thumb: true, view: SB.settings.view }) : ''),
          h('td', {}, p ? h('a', { href: '#', onclick: function (e) { e.preventDefault(); SB.app.openPlay(p.id); } }, h('b', {}, p.name || SB.autoName(p))) : h('span', { 'class': 'muted' }, '(card was deleted)'),
            p && p.stats ? h('div', { 'class': 'small muted' }, p.stats.playSnaps + (p.stats.type === 'pass' ? ' passes (' : ' runs (') + p.stats.share + '%)' + (p.stats.downs && p.stats.downs['3rd'] ? ' · ' + p.stats.downs['3rd'] + 'x on 3rd down' : '')) : null),
          h('td', { 'class': 'small' }, nums.length ? 'Rep ' + nums.join(', ') : ''),
          h('td', { style: { whiteSpace: 'nowrap' } },
            h('span', { 'class': 'seg' },
              h('button', { 'class': 'btn small', title: 'One less rep', onclick: function () { it.reps = Math.max(0, it.reps - 1); ch(); } }, '−'),
              h('span', { 'class': 'btn small', style: { cursor: 'default', minWidth: '40px' } }, it.reps),
              h('button', { 'class': 'btn small', title: 'One more rep', onclick: function () { it.reps++; ch(); } }, '+')),
            ' reps'),
          h('td', { style: { whiteSpace: 'nowrap', textAlign: 'right' } },
            iconBtn('▲', 'Move up', ii === 0 && pi === 0, function () {
              if (ii > 0) move(per.items, ii, -1); else { per.items.splice(ii, 1); s.periods[pi - 1].items.push(it); }
              ch();
            }),
            iconBtn('▼', 'Move down', ii === per.items.length - 1 && pi === s.periods.length - 1, function () {
              if (ii < per.items.length - 1) move(per.items, ii, 1); else { per.items.splice(ii, 1); s.periods[pi + 1].items.unshift(it); }
              ch();
            }),
            h('button', { 'class': 'btn small warn', onclick: function () { per.items.splice(ii, 1); ch(); } }, 'Remove'))));
      });
      if (!per.items.length) tbl.appendChild(h('tr', {}, h('td', { 'class': 'muted small', colspan: 5 }, 'No cards in this period yet.')));
      box.appendChild(tbl);
      // add a card
      var others = SB.store.plays().filter(function (p) { return oppCards.indexOf(p) < 0; });
      box.appendChild(h('div', { 'class': 'padd' },
        h('select', { onchange: function () {
          if (!this.value) return;
          per.items.push({ id: SB.uid('it'), playId: this.value, reps: 1 }); ch();
        } },
          h('option', { value: '' }, '+ Add a card to this period...'),
          oppCards.length ? h('optgroup', { label: s.opponentId ? SB.store.opponentName(s.opponentId) : 'All cards' }, oppCards.map(opt)) : null,
          s.opponentId && others.length ? h('optgroup', { label: 'Other cards' }, others.map(opt)) : null)));
      wrap.appendChild(box);
    });
    // ---- add a period (a script starts with none: periods first, then plays)
    var nameIn = h('input', { type: 'text', placeholder: 'Period name, e.g. Inside run', style: { maxWidth: '280px' },
      onkeydown: function (e) { if (e.key === 'Enter') addPeriod(this.value); } });
    function addPeriod(n) {
      n = String(n || '').trim();
      if (!n) { nameIn.focus(); return SB.toast('Type a name for the period'); }
      s.periods.push({ id: SB.uid('per'), name: n, items: [] }); ch();
    }
    var empty = !s.periods.length;
    wrap.appendChild(h('div', { 'class': 'add-period' + (empty ? ' first' : '') },
      empty ? h('div', {}, h('b', {}, 'Start by adding a period.'), ' Then add plays to it from the breakdown on the right or the "+ Add a card" list.') : null,
      h('div', { 'class': 'row' }, nameIn, h('button', { 'class': 'btn primary', onclick: function () { addPeriod(nameIn.value); } }, '+ Add period')),
      h('div', { 'class': 'quick' }, h('span', { 'class': 'small muted' }, 'Quick names:'),
        ['Inside run', 'Outside run', 'Gap / Power', '1st & 10', '3rd & short', '3rd & long', 'Short yardage', 'Red zone', 'Team'].map(function (n) {
          return h('button', { 'class': 'chip', onclick: function () { addPeriod(n); } }, n);
        }))));
    if (empty) setTimeout(function () { nameIn.focus(); }, 0);
  }

  function printCards(s, reps) {
    // one page per play, labeled with every rep number it gets
    var seen = {}, items = [];
    reps.forEach(function (r) {
      if (!seen[r.play.id]) { seen[r.play.id] = { play: r.play, nums: [], period: r.period }; items.push(seen[r.play.id]); }
      seen[r.play.id].nums.push(r.rep);
    });
    SB.printCards(items.map(function (x) {
      return { play: x.play, rep: x.nums.length === 1 ? x.nums[0] : null, label: x.period + ' · ' + (x.nums.length > 1 ? 'Reps ' + x.nums.join(', ') : '1 rep') };
    }));
  }

  function opt(p) { return h('option', { value: p.id }, p.name || SB.autoName(p)); }
  function lab(t, el) { return h('label', { 'class': 'f' }, h('span', {}, t), el); }
  function iconBtn(t, title, dis, fn) { return h('button', { 'class': 'btn small', title: title, disabled: dis, onclick: fn }, t); }
  function move(arr, i, d) { var j = i + d; if (j < 0 || j >= arr.length) return; var t = arr[i]; arr[i] = arr[j]; arr[j] = t; }

})(window.SB = window.SB || {});
