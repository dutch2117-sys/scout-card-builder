/* Scout Card Builder - core model: backfields, route bank, players, formations -> play skeletons */
(function (SB) {
  'use strict';

  /* ------------------------------------------------------------------
     COORDINATES
     World space = "sheet page space" (same as your formation PDF):
       x : + is page-right.   y : + is DOWNFIELD (toward the defense), backfield is negative.
       0,0 = ball (center), 1 unit = 1 yard.
     In the sheet view that matches your PDFs (offense on top, facing down) the offense's
     RIGHT is page-LEFT.  Settings > "Sheet view" controls that assumption.
  ------------------------------------------------------------------ */

  SB.FIELD = { halfWidth: 26.67, hashes: { HS: 8.9, NCAA: 10.0, NFL: 3.08 } };
  SB.VIEW = { xmin: -18, xmax: 18, ymin: -9.6, ymax: 21 };
  SB.OFF_BACK = -1.3;   // depth of an "off the ball" receiver

  // diagram units (1 = OL spacing) -> yards ; expands splits outside the box a little
  SB.uToX = function (u) {
    var a = Math.abs(u), s = u < 0 ? -1 : 1;
    // inside the box: 1 OL spacing = 1.6 yd (room to read and draw blocks); outside it splits stretch 1.6x
    return SB.round(s * (a <= 3 ? a * 1.6 : 4.8 + (a - 3) * 1.6), 2);
  };

  /* Which page side is the offense's RIGHT? */
  SB.rightSign = function () { return (SB.settings && SB.settings.sheetView === 'offense') ? 1 : -1; };
  SB.offSide = function (x) { // 'L' | 'R' | 'C' for a world x
    if (Math.abs(x) < 0.3) return 'C';
    return (x * SB.rightSign() > 0) ? 'R' : 'L';
  };
  SB.signOfSide = function (side) { return side === 'R' ? SB.rightSign() : -SB.rightSign(); };

  /* ---------------- player styling ---------------- */
  SB.TYPES = {
    OL: { name: 'Lineman', fill: '#4b5563', stroke: '#1f2937', text: '#fff' },
    QB: { name: 'Quarterback', fill: '#ffffff', stroke: '#111827', text: '#111827' },
    RB: { name: 'Back / HB', fill: '#22a559', stroke: '#14532d', text: '#fff' },
    FB: { name: 'Fullback', fill: '#facc15', stroke: '#854d0e', text: '#422006' },
    TE: { name: 'Tight end', fill: '#2563eb', stroke: '#1e3a8a', text: '#fff' },
    WR: { name: 'Receiver', fill: '#dc2626', stroke: '#7f1d1d', text: '#fff' }
  };
  SB.ELIGIBLE = { RB: 1, FB: 1, TE: 1, WR: 1, QB: 1 };

  /* ---------------- backfield sets ---------------- */
  // x is page-space; 'side' backfields come in a page-left / page-right pair
  SB.BACKFIELDS = [
    { id: 'uc1', name: 'Under center - 1 back', qb: [0, -1.1], backs: [['RB', 0, -5.2]] },
    { id: 'uci', name: 'I-formation (FB + HB)', qb: [0, -1.1], backs: [['FB', 0, -3.6], ['RB', 0, -6.6]] },
    { id: 'ucsplit', name: 'Split backs (under center)', qb: [0, -1.1], backs: [['RB', -2.2, -4.2], ['RB', 2.2, -4.2]] },
    { id: 'ucoff_l', side: -1, name: 'Offset I - FB offset', qb: [0, -1.1], backs: [['FB', -1.6, -3.6], ['RB', 0, -6.6]] },
    { id: 'ucoff_r', side: 1, name: 'Offset I - FB offset', qb: [0, -1.1], backs: [['FB', 1.6, -3.6], ['RB', 0, -6.6]] },
    { id: 'uc0', name: 'Under center - no back', qb: [0, -1.1], backs: [] },
    { id: 'gun1_l', side: -1, name: 'Gun - 1 back beside QB', qb: [0, -4.6], backs: [['RB', -2.0, -4.6]] },
    { id: 'gun1_r', side: 1, name: 'Gun - 1 back beside QB', qb: [0, -4.6], backs: [['RB', 2.0, -4.6]] },
    { id: 'gun2', name: 'Gun - 2 backs (QB between)', qb: [0, -4.6], backs: [['RB', -2.0, -4.6], ['RB', 2.0, -4.6]] },
    { id: 'gun0', name: 'Gun - empty (QB alone)', qb: [0, -4.6], backs: [] },
    { id: 'pistol1', name: 'Pistol - 1 back behind QB', qb: [0, -3.3], backs: [['RB', 0, -6.4]] },
    { id: 'pistol2', name: 'Pistol - 2 backs (split)', qb: [0, -3.3], backs: [['RB', -2.0, -6.0], ['RB', 2.0, -6.0]] },
    { id: 'pistoli', name: 'Pistol - I (FB + HB)', qb: [0, -3.3], backs: [['FB', 0, -5.2], ['RB', 0, -7.8]] }
  ];
  SB.backfieldById = function (id) { return SB.BACKFIELDS.filter(function (b) { return b.id === id; })[0] || SB.BACKFIELDS[0]; };
  SB.backfieldLabel = function (b) {
    if (!b.side) return b.name;
    var s = SB.offSide(b.side);
    return b.name + ' (offense ' + (s === 'R' ? 'right' : 'left') + ')';
  };
  SB.backfieldFamily = function (id) {
    if (/^gun/.test(id)) return 'gun';
    if (/^pistol/.test(id)) return 'pistol';
    return 'uc';
  };

  /* ---------------- formations ---------------- */
  SB.formationById = function (id) {
    if (!id) return null;            // blank card: line only
    var f = SB.FORMATIONS.filter(function (x) { return x.id === id; })[0];
    if (f) return f;
    // one of the coach's formations that was deleted: cards keep their players, the name says so
    if (/^cf_/.test(id)) return { id: id, name: 'Deleted formation', label: 'Deleted formation', group: 'Our formations', str: '', ol: [-2, -1, 0, 1, 2], olx: [], el: [], custom: true, gone: true };
    return SB.FORMATIONS[0];
  };

  /* Build a fresh play skeleton: players only (no assignments) */
  SB.newPlay = function (formationId, backfieldId, opts) {
    opts = opts || {};
    var play = {
      id: SB.uid('play'),
      name: '',
      opponentId: opts.opponentId || '',
      formation: formationId,
      backfield: backfieldId,
      hash: opts.hash || 'M',
      depth: opts.depth || 'run',
      players: [],
      assignments: [],
      texts: [],
      concept: null,
      notes: '',
      tags: [],
      stats: null,
      created: Date.now(),
      updated: Date.now()
    };
    SB.buildPlayers(play);
    return play;
  };

  /* (re)create players from formation + backfield. Assignments are cleared. */
  SB.buildPlayers = function (play, mirror) {
    var f = SB.formationById(play.formation);
    var P = [];
    if (!f) {                        // blank card: just the 5 linemen
      [-2, -1, 0, 1, 2].forEach(function (u) {
        P.push({ id: 'ol' + (u < 0 ? 'm' + (-u) : u), type: 'OL', x: SB.uToX(u), y: 0, label: '', center: u === 0 });
      });
      play.players = P; play.assignments = []; play.concept = null;
      SB.relabel(play);
      return play;
    }
    var bf = SB.backfieldById(play.backfield);
    // offensive line (center is u === 0)
    f.ol.concat(f.olx || []).sort(function (a, b) { return a - b; }).forEach(function (u) {
      P.push({ id: 'ol' + (u < 0 ? 'm' + (-u) : u), type: 'OL', x: SB.uToX(u), y: 0, label: '', center: u === 0, extra: (f.olx || []).indexOf(u) >= 0 });
    });
    // eligibles
    f.el.forEach(function (e, i) {
      var x = SB.uToX(e[0]), onLine = e[1] === 0;
      // on the line next to the box = TE; a wing tucked just off the tackle (Tuff, Duff, Puff, Ace Invert) = TE / H-back
      var isTE = (onLine && Math.abs(e[0]) <= 4.5) || (!onLine && Math.abs(e[0]) <= 3.3);
      // the coach's own formations also store the position type and exact depth: [u, v, type, y]
      P.push({ id: 'e' + (i + 1), type: e[2] || (isTE ? 'TE' : 'WR'), x: SB.round(x, 2), y: e[3] != null ? e[3] : (onLine ? 0 : SB.OFF_BACK), label: '' });
    });
    // backfield
    P.push({ id: 'qb', type: 'QB', x: bf.qb[0], y: bf.qb[1], label: 'Q' });
    bf.backs.forEach(function (b, i) {
      P.push({ id: 'b' + (i + 1), type: b[0], x: b[1], y: b[2], label: '' });
    });
    if (mirror) P.forEach(function (p) { p.x = -p.x; });
    play.players = P;
    play.assignments = [];
    SB.relabel(play);
    return play;
  };

  /* Default labels: OL by offense side, receivers X/Z/Y/U/A.., backs H/F */
  SB.relabel = function (play, keepCustom) {
    var P = play.players;
    var ol = P.filter(function (p) { return p.type === 'OL'; }).sort(function (a, b) { return a.x - b.x; });
    var ci = -1;
    ol.forEach(function (p, i) { if (p.center) ci = i; });
    if (ci < 0) ci = Math.floor(ol.length / 2);
    ol.forEach(function (p, i) {
      var k = i - ci;
      if (k === 0) { p.label = 'C'; return; }
      var side = SB.offSide(p.x) === 'R' ? 'R' : 'L';
      var n = Math.abs(k);
      p.label = side + (n === 1 ? 'G' : n === 2 ? 'T' : n === 3 ? 'X' : 'X' + (n - 2));
    });
    // receivers: ordered offense-left -> offense-right so X is the offense's left, Z the right
    var rs = SB.rightSign();
    var el = P.filter(function (p) { return p.type === 'WR' || p.type === 'TE'; })
      .sort(function (a, b) { return (a.x - b.x) * rs; });
    var used = {};
    function take(p, l) {
      if (!p) return;
      if (keepCustom && p.customLabel) { used[p.label] = 1; return; }
      p.label = l; used[l] = 1;
    }
    /* Coach's labels: receivers X, Z, Y, H - backs R and F.
       X = widest receiver on the offense's left, Z = widest on the right,
       then Y, H go to the tight ends (closest to the ball first), then slots (offense right first);
       an unused X/Z comes next. A 5th receiver (empty, no back) is the back split out: R. */
    var wrs = el.filter(function (p) { return p.type === 'WR'; });
    var wl = wrs.filter(function (p) { return p.x * rs < 0; });   // offense left side
    var wr = wrs.filter(function (p) { return p.x * rs >= 0; });  // offense right side
    var xP = wl[0], zP = wr[wr.length - 1];
    if (xP) take(xP, 'X');
    if (zP) take(zP, 'Z');
    var tes = el.filter(function (p) { return p.type === 'TE'; })
      .sort(function (a, b) { return Math.abs(a.x) - Math.abs(b.x); });
    var slots = wrs.filter(function (p) { return p !== xP && p !== zP; })
      .sort(function (a, b) { return (b.x - a.x) * rs || Math.abs(a.x) - Math.abs(b.x); });
    var nBacks = P.filter(function (p) { return p.type === 'RB' || p.type === 'FB'; }).length;
    // X or Z left over (no wide receiver on that side) goes to the next receiver; the back split out in empty is R
    var names = ['Y', 'H'].concat(['X', 'Z'].filter(function (l) { return !used[l]; }), nBacks ? [] : ['R'], ['W', 'V']), ni = 0;
    tes.concat(slots).forEach(function (p) {
      if (keepCustom && p.customLabel) { used[p.label] = 1; return; }
      while (used[names[ni]]) ni++;
      take(p, names[ni++] || 'W');
    });
    var backs = P.filter(function (p) { return p.type === 'RB' || p.type === 'FB'; }).sort(function (a, b) { return a.y - b.y; });
    var bNames = ['R', 'F', 'B'];
    backs.filter(function (p) { return p.type === 'FB'; }).forEach(function (p) { if (!(keepCustom && p.customLabel)) { p.label = 'F'; } used[p.label] = 1; });
    backs.filter(function (p) { return p.type === 'RB'; }).forEach(function (p) {
      if (keepCustom && p.customLabel) { used[p.label] = 1; return; }
      var l = bNames.filter(function (n) { return !used[n]; })[0] || 'B';
      p.label = l; used[l] = 1;
    });
    var qb = P.filter(function (p) { return p.type === 'QB'; })[0];
    if (qb && !(keepCustom && qb.customLabel)) qb.label = 'Q';
    return play;
  };

  /* ---------------- derived info ---------------- */
  SB.personnel = function (play) {
    var rb = 0, te = 0, wr = 0;
    play.players.forEach(function (p) {
      if (p.type === 'RB' || p.type === 'FB') rb++;
      else if (p.type === 'TE') te++;
      else if (p.type === 'WR') { if (p.label === 'R') rb++; else wr++; } // R split out in empty is still the back
    });
    return { rb: rb, te: te, wr: wr, code: '' + rb + te };
  };

  SB.passStrength = function (play) { // e.g. '2x2' counts receivers both sides of the ball (like your sheet)
    var l = 0, r = 0;
    play.players.forEach(function (p) {
      if (p.type === 'WR' || p.type === 'TE') { if (p.x < -0.3) l++; else if (p.x > 0.3) r++; }
    });
    // page-left first, as on the sheet
    return l + 'x' + r;
  };

  /* side (page sign) of the tight end / strength; 0 if even */
  SB.tightSide = function (play) {
    var l = 0, r = 0;
    play.players.forEach(function (p) {
      if (p.type === 'TE' && Math.abs(p.x) < 7.5) { if (p.x < 0) l++; else r++; }
    });
    if (l !== r) return l > r ? -1 : 1;
    // fall back to receiver strength
    l = 0; r = 0;
    play.players.forEach(function (p) { if (p.type === 'WR' || p.type === 'TE') { if (p.x < -0.3) l++; else if (p.x > 0.3) r++; } });
    if (l !== r) return l > r ? -1 : 1;
    return 0;
  };

  SB.getPlayer = function (play, id) { return play.players.filter(function (p) { return p.id === id; })[0]; };
  SB.assignmentsFor = function (play, pid) { return play.assignments.filter(function (a) { return a.pid === pid; }); };

  /* mirror whole play left<->right (page space) */
  SB.mirrorPlay = function (play) {
    play.players.forEach(function (p) { p.x = SB.round(-p.x, 2); });
    play.assignments.forEach(function (a) { a.pts.forEach(function (pt) { pt.x = SB.round(-pt.x, 2); }); });
    (play.texts || []).forEach(function (t) { t.x = SB.round(-t.x, 2); });
    if (play.defense) (play.defense.players || []).forEach(function (d) { d.x = SB.round(-d.x, 2); });
    play.hash = play.hash === 'L' ? 'R' : play.hash === 'R' ? 'L' : play.hash;
    if (play.concept && play.concept.dir) play.concept.dir = -play.concept.dir;
    // swap which backfield side variant, if any
    var m = /^(.*)_(l|r)$/.exec(play.backfield);
    if (m) play.backfield = m[1] + '_' + (m[2] === 'l' ? 'r' : 'l');
    SB.relabel(play, true);
    return play;
  };

  /* ---------------- route bank (standard 0-9 tree + extras) ----------------
     pts are [outside, downfield] offsets from the player's alignment.
     outside > 0 = toward the player's sideline, < 0 = toward the middle. */
  SB.ROUTES = [
    { n: 0, name: 'Hitch',     pts: [[0, 5], [-0.7, 4.1]] },
    { n: 1, name: 'Flat',      pts: [[1.8, 0.4], [5.2, 1.4]], curve: true },
    { n: 2, name: 'Slant',     pts: [[0, 1.6], [-4.6, 6.2]] },
    { n: 3, name: 'Comeback',  pts: [[0, 12], [1.8, 9.6]] },
    { n: 4, name: 'Curl',      pts: [[0, 11], [-1.2, 9.2]] },
    { n: 5, name: 'Out',       pts: [[0, 9], [5.2, 9]] },
    { n: 6, name: 'Dig',       pts: [[0, 12], [-8.5, 12]] },
    { n: 7, name: 'Corner',    pts: [[0, 10], [5.2, 15.5]] },
    { n: 8, name: 'Post',      pts: [[0, 10], [-5, 15.5]] },
    { n: 9, name: 'Go',        pts: [[0, 19]] }
  ];
  SB.ROUTES_MORE = [
    { id: 'seam',    name: 'Seam',        pts: [[-0.6, 18]] },
    { id: 'fade',    name: 'Fade',        pts: [[0.8, 3], [2.6, 16]], curve: true },
    { id: 'wheel',   name: 'Wheel',       pts: [[2.4, 0.6], [5.6, 4], [6.8, 14]], curve: true },
    { id: 'swing',   name: 'Swing',       pts: [[3.2, -2.6], [6.4, 0.2]], curve: true },
    { id: 'arrow',   name: 'Arrow',       pts: [[2.0, 0.3], [4.8, 1.2]] },
    { id: 'screen',  name: 'Screen',      pts: [[3.5, -1.4], [5.0, -0.2]], curve: true },
    { id: 'bubble',  name: 'Bubble',      pts: [[1.8, -0.9], [4.2, 0.1]], curve: true },
    { id: 'whip',    name: 'Whip',        pts: [[0, 3], [-1.8, 3.2], [1.6, 4.6]], curve: true },
    { id: 'stick',   name: 'Stick',       pts: [[0, 5.2], [-0.4, 5.2]] },
    { id: 'drag',    name: 'Drag',        pts: [[-1.2, 2.6], [-9, 2.8]], curve: true },
    { id: 'cross',   name: 'Cross (deep)', pts: [[-1.5, 6], [-12, 14]], curve: true },
    { id: 'pc',      name: 'Post-Corner', pts: [[0, 9], [-2.4, 12.5], [3.2, 18]] },
    { id: 'sluggo',  name: 'Slant-Go',    pts: [[0, 1.6], [-2.4, 4.6], [-2.4, 18]] },
    { id: 'hitchgo', name: 'Hitch-Go',    pts: [[0, 5], [0, 5.2], [0.8, 18]] },
    { id: 'outup',   name: 'Out-Up',      pts: [[0, 7], [3.4, 7], [3.4, 17]] },
    { id: 'check',   name: 'Check / Pick', pts: [[0, 3.5]] },
    { id: 'block',   name: 'Stalk block', pts: [[0.3, 2.2]], block: true }
  ];

  /* Convert a route def into world points for a player. flip = mirror the in/out direction */
  SB.routePoints = function (player, def, flip) {
    var s = Math.abs(player.x) > 0.75 ? (player.x < 0 ? -1 : 1) : 1;
    if (flip) s = -s;
    var base = player.y < -1.6 ? player.y : 0;
    return def.pts.map(function (p) {
      return { x: SB.round(player.x + s * p[0], 2), y: SB.round(base + p[1], 2) };
    });
  };

  /* Tendency-friendly helpers for assignments */
  SB.newAssignment = function (pid, kind, pts, extra) {
    var a = { id: SB.uid('a'), pid: pid, kind: kind, pts: pts, end: kind === 'block' ? 'block' : 'arrow', dash: false, smooth: false };
    if (kind === 'motion') { a.dash = true; }
    if (kind === 'ball') { a.dash = true; a.end = 'arrow'; a.thin = true; }
    if (extra) Object.keys(extra).forEach(function (k) { a[k] = extra[k]; });
    return a;
  };

})(window.SB = window.SB || {});
