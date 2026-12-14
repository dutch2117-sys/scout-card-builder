/* Scout Card Builder - pass input: type routes ("X8 Z9 Y6 H1") and pass concept templates (Smash, Flood ...).
   Receivers are counted from the outside on each side: #1 = widest, #2 next inside, #3 ...
   Routes come from the route bank (SB.ROUTES 0-9, SB.ROUTES_MORE by id). */
(function (SB) {
  'use strict';

  /* a route from a number (0-9) or a name / id ("stick", "seam", "post corner") */
  SB.findRoute = function (ref) {
    if (ref == null || ref === '') return null;
    if (typeof ref === 'number' || /^\d$/.test(ref)) return SB.ROUTES[+ref] || null;
    var k = String(ref).toLowerCase().replace(/[^a-z]/g, '');
    if (!k) return null;
    var all = SB.ROUTES.concat(SB.ROUTES_MORE);
    var names = SB.settings && SB.settings.routeNames || {};
    return all.filter(function (r) { return (r.id || '') === k || r.name.toLowerCase().replace(/[^a-z]/g, '') === k || (r.n != null && names[r.n] && names[r.n].toLowerCase().replace(/[^a-z]/g, '') === k); })[0] ||
      all.filter(function (r) { return r.name.toLowerCase().replace(/[^a-z]/g, '').indexOf(k) === 0; })[0] || null;
  };

  /* give one player a route (replaces his route / block / run) - no undo here; callers wrap it */
  SB.setRoute = function (play, p, def, flip) {
    play.assignments = play.assignments.filter(function (a) { return !(a.pid === p.id && (a.kind === 'route' || a.kind === 'block' || a.kind === 'run')); });
    var pts = SB.routePoints(p, def, flip);
    var a = SB.newAssignment(p.id, def.block ? 'block' : 'route', pts, { smooth: !!def.curve });
    if (def.n != null) a.routeNum = def.n;
    a.routeName = def.name;
    play.assignments.push(a);
    if (pts.some(function (q) { return q.y > SB.DEPTHS.run - 1.2; })) play.depth = 'pass';
    return a;
  };

  function canRun(p) { return p.type !== 'OL' && p.type !== 'QB'; }

  /* "X8 Z9 Y6 H1", "x 8, z go, y stick", "R swing" -> applies them. Returns {done:[...], bad:[...]} */
  SB.applyRouteText = function (play, text) {
    var out = { done: [], bad: [] };
    var labels = {};
    play.players.forEach(function (p) { if (p.label && canRun(p)) labels[p.label.toUpperCase()] = p; });
    // "X8 Z9", "X 8", "Z go", "Y stick", "Xgo", "H-1", "R swing" ...
    var toks = String(text || '').trim().split(/[\s,;\/]+/).filter(Boolean), pairs = [], cur = null;
    toks.forEach(function (t) {
      var m = /^([A-Za-z]{1,2})[-:]?(\d)$/.exec(t);
      if (m && labels[m[1].toUpperCase()]) { cur = null; pairs.push([m[1], m[2]]); return; }
      if (labels[t.toUpperCase()]) { cur = [t, '']; pairs.push(cur); return; }
      m = /^([A-Za-z])[-:]?([A-Za-z].*)$/.exec(t);
      if (m && labels[m[1].toUpperCase()] && SB.findRoute(m[2])) { cur = null; pairs.push([m[1], m[2]]); return; }
      // a route name after a player letter ("Z go", "X post corner"); a stray letter ends the pair
      if (cur && !(/^[A-Za-z]{1,2}$/.test(t) && !SB.findRoute(t))) { cur[1] = (cur[1] + ' ' + t).trim(); return; }
      cur = null;
      out.bad.push(t);
    });
    pairs.forEach(function (pr) {
      var p = labels[pr[0].toUpperCase()], def = SB.findRoute(pr[1]);
      if (!p || !def) { out.bad.push((pr[0] + ' ' + pr[1]).trim()); return; }
      SB.setRoute(play, p, def, false);
      out.done.push(p.label + ' ' + def.name);
    });
    return out;
  };

  /* ---------------- pass concepts ----------------
     side: routes for #1, #2, #3, #4 on the side it is called to (outside in).
     both: true = the same on both sides (Four Verts, All Hitch). */
  SB.PASS_CONCEPTS = [
    { id: 'smash',    name: 'Smash',        side: [0, 7, 'drag'],      note: '#1 hitch, #2 corner' },
    { id: 'flood',    name: 'Flood (Sail)', side: [9, 5, 1],           note: '#1 clear, #2 deep out, #3 flat' },
    { id: 'stick',    name: 'Stick',        side: [9, 'stick', 1],     note: '#1 go, #2 stick, #3 flat' },
    { id: 'curlflat', name: 'Curl-Flat',    side: [4, 1, 'seam'],      note: '#1 curl, #2 flat' },
    { id: 'slantflat',name: 'Slant-Flat',   side: [2, 1, 2],           note: '#1 slant, #2 flat' },
    { id: 'levels',   name: 'Levels',       side: [6, 'drag', 1],      note: '#1 dig, #2 shallow' },
    { id: 'dagger',   name: 'Dagger',       side: [6, 'seam', 1],      note: '#1 dig, #2 seam clear' },
    { id: 'snag',     name: 'Snag',         side: [7, 'stick', 1],     note: '#1 corner, #2 snag, #3 flat' },
    { id: 'verts',    name: 'Four Verts',   side: [9, 'seam', 'seam'], both: true, note: 'everyone vertical' },
    { id: 'mesh',     name: 'Mesh',         side: [7, 'drag', 'seam'], both: true, note: '#2s cross underneath' },
    { id: 'hitch',    name: 'All Hitch',    side: [0, 0, 0, 0],        both: true, note: 'hitches across' },
    { id: 'slants',   name: 'All Slants',   side: [2, 2, 2, 2],        both: true, note: 'quick game slants' },
    { id: 'bubble',   name: 'Bubble Screen', side: ['block', 'bubble', 'block'], note: '#1 blocks, #2 bubble' }
  ];
  SB.passConceptById = function (id) { return SB.PASS_CONCEPTS.filter(function (c) { return c.id === id; })[0]; };

  /* receivers on a side (world x sign), #1 = widest; backs (deeper than 2.2 yd) are not counted */
  SB.receiversOn = function (play, sx) {
    return play.players.filter(function (p) { return canRun(p) && p.y >= -2.2 && p.x * sx > 0.5; })
      .sort(function (a, b) { return Math.abs(b.x) - Math.abs(a.x); });
  };

  /* sx: world side (-1 / 1) or 0 = both sides. Returns how many routes were drawn. */
  SB.applyPassConcept = function (play, id, sx) {
    var c = SB.passConceptById(id);
    if (!c) return 0;
    var n = 0;
    (sx ? [sx] : [-1, 1]).forEach(function (s) {
      SB.receiversOn(play, s).forEach(function (p, i) {
        var def = SB.findRoute(c.side[i]);
        if (!def) return;
        SB.setRoute(play, p, def, false); n++;
      });
    });
    play.pass = { id: c.id, name: c.name, side: sx };
    return n;
  };

  /* ---------------- copy / paste routes between cards ----------------
     Copied by player letter (X, Z, Y, H, R, F) as offsets from the player, so they fit any formation.
     A route from the route bank is redrawn from the bank (keeps in / out right for his new side). */
  var CLIP_KEY = 'scoutCardBuilder.routeClip';
  SB.copyRoutes = function (play) {
    var items = [];
    play.assignments.forEach(function (a) {
      if (a.kind !== 'route' && a.kind !== 'motion') return;
      var p = play.players.filter(function (q) { return q.id === a.pid; })[0];
      if (!p || !p.label || p.type === 'OL' || p.type === 'QB') return;
      items.push({ label: p.label, kind: a.kind, side: p.x < -0.5 ? -1 : p.x > 0.5 ? 1 : 0, routeName: a.routeName || '', routeNum: a.routeNum,
        rel: a.pts.map(function (q) { return [SB.round(q.x - p.x, 2), SB.round(q.y - p.y, 2)]; }),
        smooth: a.smooth, dash: a.dash, end: a.end, color: a.color || '' });
    });
    var clip = { from: play.name || SB.autoName(play), items: items, at: Date.now() };
    try { localStorage.setItem(CLIP_KEY, JSON.stringify(clip)); } catch (e) { /* ignore */ }
    return clip;
  };
  SB.routeClip = function () { try { return JSON.parse(localStorage.getItem(CLIP_KEY) || 'null'); } catch (e) { return null; } };
  /* returns {n, missing: [labels not on this card]} */
  SB.pasteRoutes = function (play, clip) {
    var out = { n: 0, missing: [] };
    if (!clip) return out;
    clip.items.forEach(function (it) {
      var p = play.players.filter(function (q) { return q.label === it.label && q.type !== 'OL' && q.type !== 'QB'; })[0];
      if (!p) { if (out.missing.indexOf(it.label) < 0) out.missing.push(it.label); return; }
      var side = p.x < -0.5 ? -1 : p.x > 0.5 ? 1 : 0;
      var flipX = it.side && side && it.side !== side ? -1 : 1;
      play.assignments = play.assignments.filter(function (a) {
        return !(a.pid === p.id && (it.kind === 'motion' ? a.kind === 'motion' : (a.kind === 'route' || a.kind === 'block' || a.kind === 'run')));
      });
      var a = SB.newAssignment(p.id, it.kind, it.rel.map(function (r) { return { x: SB.round(p.x + r[0] * flipX, 2), y: SB.round(p.y + r[1], 2) }; }),
        { smooth: it.smooth, dash: it.dash, end: it.end });
      if (it.routeName) a.routeName = it.routeName;
      if (it.routeNum != null) a.routeNum = it.routeNum;
      if (it.color) a.color = it.color;
      play.assignments.push(a);
      if (a.pts.some(function (q) { return q.y > SB.DEPTHS.run - 1.2; })) play.depth = 'pass';
      out.n++;
    });
    return out;
  };

  /* ---------------- Hudl pass plays -> routes ----------------
     data.aliases.pass[name] = 'smash' (to their strength), 'smash:w' (away from strength), 'r:X8 Z2 Y0' (typed routes), '' = no routes */
  var PASS_RULES = [
    [/VERT/, 'verts'], [/HITCH/, 'hitch'], [/SMASH/, 'smash'], [/FLOOD|SAIL/, 'flood'], [/MESH|MESS\b/, 'mesh'],
    [/STICK/, 'stick'], [/SNAG|SPACING/, 'snag'], [/DAGGER/, 'dagger'], [/LEVEL/, 'levels'], [/CURL/, 'curlflat'], [/SLANT/, 'slants'], [/SCREEN|BUBBLE/, 'bubble']
  ];
  SB.passAlias = function (name) {
    var A = (SB.store.data.aliases || {}).pass || {};
    if (A[name] != null) return { v: A[name] };
    var n = String(name || '').toUpperCase();
    for (var i = 0; i < PASS_RULES.length; i++) if (PASS_RULES[i][0].test(n)) return { v: PASS_RULES[i][1], guessed: true };
    return { v: '', guessed: true };
  };
  SB.passAliasLabel = function (v) {
    if (!v) return '';
    if (v.indexOf('r:') === 0) return v.slice(2);
    var m = v.split(':'), c = SB.passConceptById(m[0]);
    return c ? c.name + (c.both ? '' : m[1] === 'w' ? ' (away from strength)' : ' (to strength)') : '';
  };
  /* draw the routes a Hudl pass play is matched to; returns the number of routes drawn */
  SB.applyPassAlias = function (play, v) {
    if (!v) return 0;
    if (v.indexOf('r:') === 0) return SB.applyRouteText(play, v.slice(2)).done.length;
    var m = v.split(':'), c = SB.passConceptById(m[0]);
    if (!c) return 0;
    var str = SB.tightSide(play) || (SB.receiversOn(play, -1).length > SB.receiversOn(play, 1).length ? -1 : 1);
    return SB.applyPassConcept(play, c.id, c.both ? 0 : (m[1] === 'w' ? -str : str));
  };
  SB.hasRoutes = function (play) { return play.assignments.some(function (a) { return a.kind === 'route'; }); };
  /* a select for the import / library: concepts to strength / away + "type routes" */
  SB.passAliasSelect = function (cur, onch) {
    var h = SB.h, typed = cur && cur.indexOf('r:') === 0;
    var sel = h('select', {},
      h('option', { value: '' }, '- no routes (draw them yourself) -'),
      h('optgroup', { label: 'Pass concept' }, SB.PASS_CONCEPTS.map(function (c) {
        return c.both ? [h('option', { value: c.id, selected: cur === c.id }, c.name)] :
          [h('option', { value: c.id, selected: cur === c.id }, c.name + ' - to strength'), h('option', { value: c.id + ':w', selected: cur === c.id + ':w' }, c.name + ' - away from strength')];
      })),
      h('option', { value: 'r:', selected: typed }, 'Type the routes...'));
    var inp = h('input', { type: 'text', placeholder: 'X8 Z2 Y0 H1', value: typed ? cur.slice(2) : '', style: { width: '130px', display: typed ? '' : 'none' },
      onchange: function () { onch('r:' + this.value.trim()); } });
    sel.onchange = function () {
      if (this.value === 'r:') { inp.style.display = ''; inp.focus(); return; }
      inp.style.display = 'none'; onch(this.value);
    };
    return h('span', { style: { display: 'inline-flex', gap: '4px', alignItems: 'center' } }, sel, inp);
  };
})(window.SB = window.SB || {});
