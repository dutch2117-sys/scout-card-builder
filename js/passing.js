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
    { id: 'slants',   name: 'All Slants',   side: [2, 2, 2, 2],        both: true, note: 'quick game slants' }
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
})(window.SB = window.SB || {});
