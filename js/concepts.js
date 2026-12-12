/* Scout Card Builder - run concept templates.
   Each concept draws OL / back / TE assignments from whatever formation + backfield is on the field.
   Everything is only a STARTING POINT - drag any point, or delete and redraw. */
(function (SB) {
  'use strict';

  /* ---------- context ---------- */
  function mk(play, D) {
    var P = play.players;
    var o = { play: play, D: D, P: P, A: [] };
    var ol = P.filter(function (p) { return p.type === 'OL'; }).sort(function (a, b) { return a.x - b.x; });
    o.C = ol.filter(function (p) { return p.center; })[0] || ol[Math.floor(ol.length / 2)];
    o.line = P.filter(function (p) {
      return p.type === 'OL' || (p.type === 'TE' && p.y > -0.3 && Math.abs(p.x) < 7.5);
    }).sort(function (a, b) { return a.x - b.x; });
    o.ci = o.line.indexOf(o.C);
    o.ps = function (k) { return o.line[o.ci + D * k]; };
    o.bs = function (k) { return o.line[o.ci - D * k]; };
    o.qb = P.filter(function (p) { return p.type === 'QB'; })[0];
    // outermost players on each side of the line
    o.psEnd = o.ps(1) ? o.line[D > 0 ? o.line.length - 1 : 0] : o.C;
    o.bsEnd = o.bs(1) ? o.line[D > 0 ? 0 : o.line.length - 1] : o.C;
    o.offLine = P.filter(function (p) { return (p.type === 'TE' || p.type === 'WR') && p.y <= -0.3 && Math.abs(p.x) < 8; });
    // backs
    var backs = P.filter(function (p) { return p.type === 'RB' || p.type === 'FB'; });
    o.backs = backs;
    var fbs = backs.filter(function (b) { return b.type === 'FB'; }), rbs = backs.filter(function (b) { return b.type === 'RB'; });
    if (fbs.length && rbs.length) { o.fb = fbs[0]; o.tb = rbs[0]; }
    else if (backs.length >= 2) {
      var s = backs.slice().sort(function (a, b) { return a.y - b.y; });
      if (Math.abs(s[0].y - s[1].y) > 0.8) { o.tb = s[0]; o.fb = s[1]; }
      else {
        var ps = backs.slice().sort(function (a, b) { return (b.x - a.x) * D; });
        o.fb = ps[0]; o.tb = ps[1];
      }
    } else if (backs.length === 1) o.tb = backs[0];
    o.add = function (p, kind, pts, ex) {
      if (!p) return null;
      var a = SB.newAssignment(p.id, kind, pts.map(function (q) { return { x: SB.round(q.x, 2), y: SB.round(q.y, 2) }; }), ex);
      o.A.push(a);
      return a;
    };
    o.has = function (pid) { return o.A.some(function (a) { return a.pid === pid; }); };
    return o;
  }

  function psx(o, k) {
    var p = o.ps(k);
    if (p) return p.x;
    return k <= 0 ? o.C.x : psx(o, k - 1) + o.D;
  }
  function gapX(o, k) { return (psx(o, k - 1) + psx(o, k)) / 2; } // gap k: 1 = A (between C and playside guard)
  function pt(x, y) { return { x: x, y: y }; }

  /* standard OL block shapes (offsets are pushed toward playside by D) */
  function zone(o, p, a, y) { return [pt(p.x + o.D * (a == null ? 0.9 : a), y == null ? 1.0 : y)]; }
  function base(o, p) { return [pt(p.x, 1.1)]; }
  function down(o, p, a) { return [pt(p.x - o.D * (a == null ? 0.8 : a), 1.0)]; }
  function reach(o, p, a) { return [pt(p.x + o.D * (a == null ? 1.3 : a), 0.8)]; }
  function pass(o, p) { return [pt(p.x, -0.9)]; }
  function eachLine(o, fn) { o.line.forEach(function (p, i) { fn(p, (i - o.ci) * o.D); }); }
  function blockAll(o, fn, skip) {
    eachLine(o, function (p, rel) {
      if (skip && skip.indexOf(p.id) >= 0) return;
      var pts = fn(p, rel);
      if (pts) o.add(p, 'block', pts);
    });
  }
  function meshPoint(tb, p1) { return pt(tb.x + (p1.x - tb.x) * 0.38, tb.y + (p1.y - tb.y) * 0.38); }
  function handoff(o, tb, p1) {
    if (o.qb && tb && p1) o.add(o.qb, 'ball', [meshPoint(tb, p1)]);
  }
  function run(o, tb, pts, smooth) { if (tb) return o.add(tb, 'run', pts, { smooth: smooth !== false, end: 'arrow' }); }
  function blockPath(o, p, pts, smooth, dash) { return o.add(p, 'block', pts, { smooth: !!smooth, dash: !!dash }); }
  function leadBlocker(o) { // FB if present, else an off-line TE / wing, else null
    if (o.fb) return o.fb;
    return o.offLine.filter(function (p) { return p.type === 'TE'; })[0] || null;
  }

  /* ---------- concepts ---------- */
  var C = [];
  function def(c) { C.push(c); }

  // Lead / Iso : FB leads through the B gap at the LB, HB follows
  def({
    id: 'lead', name: 'Lead (Iso)', family: 'Inside', abbr: { solid: 'LDSL', flex: 'LDFX' }, backs: 2,
    gen: function (o) {
      var D = o.D, aim = gapX(o, 2);
      blockAll(o, function (p, rel) { return rel < 0 || rel === 0 ? [pt(p.x + D * 0.35, 1.1)] : [pt(p.x + D * 0.25, 1.1)]; });
      var lb = leadBlocker(o);
      if (lb) blockPath(o, lb, [pt(aim, 0.1), pt(aim, 3.4)], false);
      if (o.tb) {
        var r = run(o, o.tb, [pt(aim + D * 0.2, 0.8), pt(aim + D * 0.5, 6.5)]);
        handoff(o, o.tb, r.pts[0]);
      }
    }
  });

  // Lead Draw
  def({
    id: 'leaddraw', name: 'Lead Draw', family: 'Inside', abbr: { solid: 'LDRSL', flex: 'LDRFX' }, backs: 2,
    gen: function (o) {
      var D = o.D, aim = gapX(o, 2);
      blockAll(o, function (p) { return pass(o, p); });
      var lb = leadBlocker(o);
      if (lb) blockPath(o, lb, [pt(aim, 0.2), pt(aim, 3.4)], false);
      if (o.tb) run(o, o.tb, [pt(aim, -1.2), pt(aim + D * 0.3, 6.5)]);
      if (o.qb) o.add(o.qb, 'ball', [pt(o.qb.x, o.qb.y - 2.4)]);
    }
  });

  // Lead Stretch
  def({
    id: 'leadstretch', name: 'Lead Stretch', family: 'Outside', abbr: { solid: 'LDSTRGSL', flex: 'LDSTRGFX' }, backs: 2,
    gen: function (o) {
      var D = o.D, e = o.psEnd;
      blockAll(o, function (p, rel) { return zone(o, p, rel > 0 ? 1.7 : 1.5, 0.9); });
      var lb = leadBlocker(o);
      if (lb) blockPath(o, lb, [pt(e.x + D * 2.4, -0.2), pt(e.x + D * 3.2, 2.8)], true);
      if (o.tb) {
        var r = run(o, o.tb, [pt(o.tb.x + D * 2.6, o.tb.y + 0.6), pt(e.x + D * 2.2, 0.6), pt(e.x + D * 3.4, 6.5)]);
        handoff(o, o.tb, r.pts[0]);
      }
    }
  });

  // Power O (1 back) / LD Power O (2 back, guard pull)
  def({
    id: 'power', name: 'Power', family: 'Gap', abbr: { solid: 'PWRSL', flex: 'PWROP' }, backs: 0,
    gen: function (o) {
      var D = o.D, psG = o.ps(1), psT = o.ps(2), psE = o.ps(3), bsG = o.bs(1);
      var holeX = psE ? psE.x : (psT ? psT.x + D * 0.9 : (psG ? psG.x + D * 0.9 : o.C.x + D * 1.5));
      var endX = psE ? psE.x : (psT ? psT.x : (psG ? psG.x : o.C.x));
      var emol = pt(endX + D * 1.0, 0.9);
      var pullers = [];
      blockAll(o, function (p, rel) {
        if (rel === 0) return [pt(p.x + D * 0.6, 1.0)];
        if (rel > 0) return down(o, p, 0.6);
        if (rel === -1) { pullers.push(p); return null; }
        return [pt(p.x, 1.0)]; // backside protection
      });
      if (bsG) {
        var kick = blockPath(o, bsG, [pt(bsG.x + D * 0.4, -1.0), pt(emol.x - D * 0.4, -0.9), pt(emol.x, 0.9)], true);
        if (kick) kick.end = 'block';
      }
      var lb = leadBlocker(o);
      if (lb) blockPath(o, lb, [pt(holeX - D * 0.4, -0.5), pt(holeX - D * 0.4, 3.3)], true);
      if (o.tb) {
        var r = run(o, o.tb, [pt(holeX - D * 0.5, 0.8), pt(holeX + D * 0.2, 6.5)]);
        handoff(o, o.tb, r.pts[0]);
      }
    }
  });

  // Counter OF
  def({
    id: 'counter', name: 'Counter', family: 'Gap', abbr: { solid: 'CTROF', flex: 'CTROFO' }, backs: 0,
    gen: function (o) {
      var D = o.D, psG = o.ps(1), psT = o.ps(2), psE = o.ps(3), bsG = o.bs(1), bsT = o.bs(2);
      var endX = psE ? psE.x : (psT ? psT.x : (psG ? psG.x : o.C.x));
      var holeX = psE ? psE.x : (psT ? psT.x + D * 0.9 : o.C.x + D * 1.5);
      var emol = pt(endX + D * 1.0, 0.9);
      var wrapper = o.fb || bsT;
      blockAll(o, function (p, rel) {
        if (rel === 0) return [pt(p.x + D * 0.6, 1.0)];
        if (rel > 0) return down(o, p, 0.6);
        if (p === bsG) return null;
        if (p === wrapper) return null;
        return [pt(p.x + D * 0.5, 1.0)];
      });
      if (bsG) blockPath(o, bsG, [pt(bsG.x + D * 0.4, -1.0), pt(emol.x - D * 0.4, -0.9), pt(emol.x, 0.9)], true);
      if (wrapper) {
        var w0 = wrapper;
        var pts = o.fb ? [pt(w0.x - D * 0.9, w0.y + 0.2), pt(holeX - D * 0.9, -1.1), pt(holeX - D * 0.3, 3.2)]
                       : [pt(w0.x + D * 0.4, -1.0), pt(holeX - D * 0.7, -1.0), pt(holeX - D * 0.3, 3.2)];
        blockPath(o, w0, pts, true);
      }
      if (o.tb) {
        var r = run(o, o.tb, [pt(o.tb.x - D * 1.0, o.tb.y + 0.1), pt(holeX - D * 0.6, 0.5), pt(holeX + D * 0.4, 6.5)]);
        handoff(o, o.tb, r.pts[0]);
      }
    }
  });

  // Trap
  def({
    id: 'trap', name: 'Trap', family: 'Inside', abbr: null, backs: 0,
    gen: function (o) {
      var D = o.D, psG = o.ps(1) || o.C, bsG = o.bs(1);
      blockAll(o, function (p, rel) {
        if (p === bsG) return null;
        if (rel === 0) return [pt(p.x + D * 0.7, 1.0)];
        if (rel === 1) return [pt(p.x + D * 0.2, 3.0)]; // climb
        if (rel > 1) return [pt(p.x + D * 0.3, 1.1)];
        return [pt(p.x + D * 0.8, 0.9)];
      });
      if (bsG) blockPath(o, bsG, [pt(bsG.x + D * 0.5, -0.7), pt(psG.x + D * 0.1, 0.9)], true);
      if (o.tb) {
        var r = run(o, o.tb, [pt(psG.x - D * 0.1, 0.6), pt(psG.x + D * 0.1, 6)]);
        handoff(o, o.tb, r.pts[0]);
      }
      if (o.fb) blockPath(o, o.fb, [pt(psG.x + D * 0.8, 0.0), pt(psG.x + D * 0.8, 3.0)], false);
    }
  });

  // Wham
  def({
    id: 'wham', name: 'Wham', family: 'Inside', abbr: null, backs: 0,
    gen: function (o) {
      var D = o.D, psG = o.ps(1) || o.C;
      var w = o.fb || o.offLine.filter(function (p) { return p.type === 'TE'; })[0];
      blockAll(o, function (p, rel) {
        if (rel === 0) return [pt(p.x + D * 0.7, 1.0)];
        if (rel === 1) return [pt(p.x + D * 0.1, 3.0)]; // PSG climbs
        if (rel > 1) return [pt(p.x, 1.1)];
        return [pt(p.x + D * 0.8, 0.9)];
      });
      if (w) blockPath(o, w, [pt((w.x + psG.x) / 2 - D * 0.2, -1.0), pt(psG.x - D * 0.3, 0.9)], true);
      if (o.tb) {
        var r = run(o, o.tb, [pt(psG.x + D * 0.1, 0.6), pt(psG.x + D * 0.3, 6)]);
        handoff(o, o.tb, r.pts[0]);
      }
    }
  });

  // Inside zone
  def({
    id: 'zone', name: 'Inside Zone', family: 'Inside', abbr: { solid: 'ZNSL', flex: 'ZNFX' }, backs: 0,
    gen: function (o) {
      var D = o.D, aim = gapX(o, 2);
      blockAll(o, function (p) { return zone(o, p, 0.9); });
      var lb = o.fb;
      if (lb) blockPath(o, lb, [pt(aim + D * 0.6, 0.2), pt(aim + D * 0.6, 3.2)], false);
      if (o.tb) {
        var r = run(o, o.tb, [pt(aim, 0.8), pt(aim + D * 0.5, 6.5)]);
        handoff(o, o.tb, r.pts[0]);
      }
    }
  });

  // Split zone
  def({
    id: 'splitzone', name: 'Split Zone', family: 'Inside', abbr: null, backs: 0,
    gen: function (o) {
      var D = o.D, aim = gapX(o, 2), bsT = o.bs(2) || o.bs(1) || o.C;
      var sp = o.fb || o.offLine.filter(function (p) { return p.type === 'TE'; })[0];
      blockAll(o, function (p) { return zone(o, p, 0.9); });
      if (sp) blockPath(o, sp, [pt((sp.x + bsT.x) / 2, -1.1), pt(bsT.x - D * 0.4, 0.9)], true);
      if (o.tb) {
        var r = run(o, o.tb, [pt(aim, 0.8), pt(aim + D * 0.4, 6.5)]);
        handoff(o, o.tb, r.pts[0]);
      }
    }
  });

  // Outside zone / stretch
  def({
    id: 'stretch', name: 'Stretch (Outside Zone)', family: 'Outside', abbr: { solid: 'STR', flex: 'STRFX' }, backs: 0,
    gen: function (o) {
      var D = o.D, e = o.psEnd;
      blockAll(o, function (p, rel) { return zone(o, p, rel > 0 ? 1.7 : 1.5, 0.9); });
      if (o.fb) blockPath(o, o.fb, [pt(e.x + D * 2.4, -0.2), pt(e.x + D * 3.2, 2.8)], true);
      if (o.tb) {
        var r = run(o, o.tb, [pt(o.tb.x + D * 2.6, o.tb.y + 0.6), pt(e.x + D * 2.2, 0.6), pt(e.x + D * 3.4, 6.5)]);
        handoff(o, o.tb, r.pts[0]);
      }
    }
  });

  // Lead toss / sweep
  def({
    id: 'toss', name: 'Lead Toss', family: 'Outside', abbr: null, backs: 2,
    gen: function (o) {
      var D = o.D, e = o.psEnd, psG = o.ps(1);
      blockAll(o, function (p, rel) {
        if (p === psG) return null;
        if (rel > 0) return reach(o, p, 1.4);
        return zone(o, p, 1.0, 0.9);
      });
      if (psG) blockPath(o, psG, [pt(psG.x + D * 0.3, -1.0), pt(e.x + D * 2.4, -0.3), pt(e.x + D * 3.4, 2.6)], true);
      if (o.fb) blockPath(o, o.fb, [pt(o.fb.x + D * 2.4, o.fb.y), pt(e.x + D * 3.2, 0.2), pt(e.x + D * 4.2, 3.8)], true);
      if (o.tb) {
        run(o, o.tb, [pt(o.tb.x + D * 3.0, o.tb.y + 0.2), pt(e.x + D * 3.8, -0.8), pt(e.x + D * 5.0, 3.0), pt(e.x + D * 5.4, 8)]);
        if (o.qb) o.add(o.qb, 'ball', [pt(o.tb.x + D * 2.2, o.tb.y + 0.15)]);
      }
    }
  });

  // Crunch / Duo : two double teams climbing to the LBs
  def({
    id: 'crunch', name: 'Crunch (Duo)', family: 'Inside', abbr: null, backs: 0,
    gen: function (o) {
      var D = o.D, C0 = o.C, g = o.ps(1), t = o.ps(2), e = o.ps(3);
      var a = gapX(o, 1), b = gapX(o, 3);
      blockAll(o, function (p, rel) {
        if (p === C0) return [pt(a, 1.0)];
        if (p === g) return [pt(a, 1.0)];
        if (p === t) return [pt(e ? b : t.x - D * 0.3, 1.0)];
        if (p === e) return [pt(b, 1.0)];
        if (rel < 0) return [pt(p.x + D * 0.6, 0.9)];
        return [pt(p.x, 1.0)];
      });
      // climbs
      if (C0) o.add(C0, 'block', [pt(a, 1.0), pt(a + D * 0.2, 3.3)], { dash: true });
      if (e) o.add(e, 'block', [pt(b, 1.0), pt(b, 3.3)], { dash: true });
      else if (t) o.add(t, 'block', [pt(t.x - D * 0.3, 1.0), pt(t.x, 3.3)], { dash: true });
      if (o.fb) blockPath(o, o.fb, [pt(gapX(o, 2), 0.2), pt(gapX(o, 2), 3.2)], false);
      if (o.tb) {
        var r = run(o, o.tb, [pt(gapX(o, 2), 0.8), pt(gapX(o, 2) + D * 0.3, 6.5)]);
        handoff(o, o.tb, r.pts[0]);
      }
    }
  });

  // Straight dive
  def({
    id: 'dive', name: 'Dive', family: 'Inside', abbr: null, backs: 0,
    gen: function (o) {
      var D = o.D, aim = gapX(o, 1);
      blockAll(o, function (p, rel) { return [pt(p.x + D * 0.4, 1.1)]; });
      if (o.fb) blockPath(o, o.fb, [pt(aim + D * 0.9, 0.1), pt(aim + D * 0.9, 3.2)], false);
      if (o.tb) {
        var r = run(o, o.tb, [pt(aim, 0.8), pt(aim, 6)]);
        handoff(o, o.tb, r.pts[0]);
      }
    }
  });

  // Zone read (QB keeps / gives)
  def({
    id: 'zoneread', name: 'Zone Read', family: 'Inside', abbr: null, backs: 0,
    gen: function (o) {
      var D = o.D, aim = gapX(o, 2), be = o.bsEnd;
      blockAll(o, function (p, rel) { return rel < -1 ? null : zone(o, p, 0.9); });
      if (o.tb) {
        var r = run(o, o.tb, [pt(aim, 0.8), pt(aim + D * 0.5, 6.5)]);
        if (o.qb) o.add(o.qb, 'ball', [pt(o.qb.x + D * 0.4, o.qb.y)]);
      }
      if (o.qb) o.add(o.qb, 'run', [pt(be.x - D * 0.5, -0.5), pt(be.x - D * 1.8, 5)], { dash: true, smooth: true });
    }
  });

  // Jet sweep : nearest off-line receiver in motion
  def({
    id: 'jet', name: 'Jet Sweep', family: 'Outside', abbr: null, backs: 0,
    gen: function (o) {
      var D = o.D, e = o.psEnd;
      var m = o.offLine.slice().sort(function (a, b) { return Math.abs(a.x) - Math.abs(b.x); })[0] ||
        o.P.filter(function (p) { return p.type === 'WR'; }).sort(function (a, b) { return Math.abs(a.x) - Math.abs(b.x); })[0];
      blockAll(o, function (p, rel) { return rel >= 0 ? reach(o, p, 1.4) : zone(o, p, 1.0, 0.9); });
      if (m) {
        o.add(m, 'motion', [pt(0, -3.0 - 0.0), pt(e.x + D * 3.0, -2.2)], { smooth: true, dash: true, end: 'arrow' });
        o.add(m, 'run', [pt(e.x + D * 4.5, 0.2), pt(e.x + D * 6, 7)], { smooth: true, end: 'arrow', dash: false });
      }
      if (o.tb) blockPath(o, o.tb, [pt(o.tb.x + D * 0.3, 0.6)], false);
    }
  });

  /* ---- other concepts from your sheet (rough templates - verify) ---- */

  def({
    id: 'cut', name: 'F/U Cut', family: 'Misc', abbr: null, backs: 2,
    gen: function (o) {
      var D = o.D, aim = gapX(o, 1);
      blockAll(o, function (p) { return zone(o, p, 0.9); });
      if (o.fb) blockPath(o, o.fb, [pt(o.fb.x + D * 1.5, o.fb.y + 1.5), pt(o.psEnd.x + D * 1.2, 1.2)], false);
      if (o.tb) {
        var r = run(o, o.tb, [pt(o.tb.x - D * 1.4, o.tb.y + 1.6), pt(o.C.x - D * 2.4, 1.0), pt(o.C.x - D * 3.0, 6)]);
        handoff(o, o.tb, r.pts[0]);
      }
    }
  });

  def({
    id: 'belly', name: 'Belly', family: 'Misc', abbr: null, backs: 2,
    gen: function (o) {
      var D = o.D, aim = gapX(o, 1);
      blockAll(o, function (p, rel) { return [pt(p.x + D * 0.3, 1.1)]; });
      if (o.fb) run(o, o.fb, [pt(o.fb.x + D * 1.6, o.fb.y + 1.0), pt(o.psEnd.x + D * 4.5, o.fb.y + 2.0)]);
      if (o.tb) {
        var r = run(o, o.tb, [pt(aim, 0.8), pt(aim, 6)]);
        handoff(o, o.tb, r.pts[0]);
      }
    }
  });

  def({
    id: 'bend', name: 'Bend', family: 'Misc', abbr: null, backs: 2,
    gen: function (o) {
      var D = o.D, aim = gapX(o, 1);
      blockAll(o, function (p, rel) { return zone(o, p, 0.8); });
      if (o.fb) blockPath(o, o.fb, [pt(o.fb.x - D * 1.4, o.fb.y + 1.4), pt(o.C.x - D * 2.0, 0.5)], false);
      if (o.tb) {
        var r = run(o, o.tb, [pt(o.tb.x + D * 1.4, o.tb.y + 1.3), pt(aim - D * 1.2, 0.6), pt(aim - D * 1.7, 6)]);
        handoff(o, o.tb, r.pts[0]);
      }
    }
  });

  def({
    id: 'splithandback', name: 'Split Handback', family: 'Misc', abbr: null, backs: 2,
    gen: function (o) {
      var D = o.D, e = o.psEnd;
      blockAll(o, function (p, rel) { return zone(o, p, 0.9); });
      if (o.fb) blockPath(o, o.fb, [pt(o.fb.x + D * 1.4, o.fb.y + 1.4), pt(e.x + D * 0.8, 1.4)], false);
      if (o.tb) {
        var r = run(o, o.tb, [pt(o.tb.x - D * 1.4, o.tb.y + 1.4), pt(o.C.x - D * 2.4, 1.0), pt(o.C.x - D * 3.2, 6)]);
        handoff(o, o.tb, r.pts[0]);
      }
    }
  });

  def({
    id: 'flip', name: 'FB Flip', family: 'Misc', abbr: null, backs: 2,
    gen: function (o) {
      var D = o.D, aim = gapX(o, 2), e = o.psEnd;
      blockAll(o, function (p, rel) { return zone(o, p, 1.0); });
      if (o.fb) {
        var r = run(o, o.fb, [pt(o.fb.x + D * 1.6, o.fb.y + 1.2), pt(aim + D * 1.0, 0.6), pt(aim + D * 1.5, 6)]);
        handoff(o, o.fb, r.pts[0]);
      }
      if (o.tb) o.add(o.tb, 'block', [pt(o.tb.x - D * 1.8, o.tb.y + 1.4)], { dash: true, end: 'arrow' });
    }
  });

  def({
    id: 'handback', name: 'Handback', family: 'Misc', abbr: null, backs: 0,
    gen: function (o) {
      var D = o.D, e = o.psEnd;
      blockAll(o, function (p, rel) { return rel >= 0 ? zone(o, p, 1.2) : zone(o, p, 1.0); });
      if (o.tb) {
        var r = run(o, o.tb, [pt(o.tb.x - D * 1.4, o.tb.y + 1.6), pt(o.C.x - D * 2.4, 1.0), pt(o.C.x - D * 3.4, 6)]);
        handoff(o, o.tb, r.pts[0]);
      }
      if (o.fb) blockPath(o, o.fb, [pt(o.fb.x + D * 1.5, o.fb.y + 1.2), pt(e.x + D * 1.2, 1.2)], false);
    }
  });

  def({
    id: 'search', name: 'Search', family: 'Misc', abbr: null, backs: 2,
    gen: function (o) {
      var D = o.D, aim = gapX(o, 1);
      blockAll(o, function (p, rel) { return [pt(p.x, 1.1)]; });
      if (o.fb) run(o, o.fb, [pt(aim, 0.6), pt(aim, 3.6)], false);
      if (o.tb) {
        var r = run(o, o.tb, [pt(aim + D * 0.3, 0.8), pt(aim + D * 0.3, 6)]);
        handoff(o, o.tb, r.pts[0]);
      }
    }
  });

  /* ---- concepts seen in Hudl data (added session 3) ---- */

  // Sweep (pin & pull): playside OL reach, playside guard pulls and leads the edge, back takes a wide handoff
  def({
    id: 'sweep', name: 'Sweep', family: 'Outside', abbr: null, backs: 0,
    gen: function (o) {
      var D = o.D, e = o.psEnd, psG = o.ps(1);
      blockAll(o, function (p, rel) {
        if (p === psG) return null;
        if (rel > 0) return reach(o, p, 1.4);
        return zone(o, p, 1.0, 0.9);
      });
      if (psG) blockPath(o, psG, [pt(psG.x + D * 0.4, -1.0), pt(e.x + D * 2.2, -0.4), pt(e.x + D * 3.4, 2.8)], true);
      if (o.fb) blockPath(o, o.fb, [pt(e.x + D * 1.6, -0.6), pt(e.x + D * 2.4, 1.2)], true);
      if (o.tb) {
        var r = run(o, o.tb, [pt(o.tb.x + D * 2.2, o.tb.y + 0.4), pt(e.x + D * 3.8, -0.7), pt(e.x + D * 5.2, 3.0), pt(e.x + D * 5.6, 8)]);
        handoff(o, o.tb, r.pts[0]);
      }
    }
  });

  // Speed option: OL reach playside, leave the end man on the line unblocked; QB attacks him, back keeps pitch relationship
  def({
    id: 'speedoption', name: 'Speed Option', family: 'Outside', abbr: null, backs: 0,
    gen: function (o) {
      var D = o.D, e = o.psEnd;
      blockAll(o, function (p, rel) { return rel > 0 ? reach(o, p, 1.4) : zone(o, p, 1.0, 0.9); });
      var readX = e.x + D * 1.6;
      if (o.qb) o.add(o.qb, 'run', [pt(o.qb.x + D * 2.5, Math.min(o.qb.y + 1.2, -0.8)), pt(readX, -0.2), pt(readX + D * 0.6, 5)], { smooth: true, end: 'arrow' });
      if (o.tb) {
        o.add(o.tb, 'run', [pt(o.tb.x + D * 3.0, o.tb.y + 0.2), pt(readX + D * 3.2, -1.4), pt(readX + D * 4.2, 5)], { smooth: true, end: 'arrow' });
        if (o.qb) o.add(o.qb, 'ball', [pt(readX + D * 3.0, -1.6)], { dash: true, thin: true });
      }
    }
  });

  // QB versions: the QB carries, the back leads / fakes
  function qbVariant(baseId, id, name, family, after) {
    def({
      id: id, name: name, family: family, abbr: null, backs: 0, qbRun: true,
      gen: function (o) {
        var rb = o.tb, qb = o.qb;
        if (!qb) return;
        var base = SB.conceptById(baseId);
        o.tb = qb; o.qb = null;
        if (after === 'lead' && !o.fb) o.fb = rb;
        base.gen(o);
        if (after === 'fake' && rb && rb !== o.fb) o.add(rb, 'run', [pt(rb.x - o.D * 2.2, rb.y + 1.6)], { dash: true, end: 'arrow' });
      }
    });
  }
  qbVariant('power', 'qbpower', 'QB Power', 'Gap', 'lead');
  qbVariant('counter', 'qbcounter', 'QB Counter', 'Gap', 'fake');
  qbVariant('leaddraw', 'qbdraw', 'QB Draw', 'Inside', 'lead');

  SB.CONCEPTS = C;
  SB.conceptById = function (id) { return C.filter(function (c) { return c.id === id; })[0]; };
  SB.CONCEPT_FAMILIES = ['Inside', 'Outside', 'Gap', 'Misc'];

  /* solid = toward the tight end / strength; flex = away */
  SB.conceptAbbr = function (concept, play, dir) {
    var ts = SB.tightSide(play);
    var solid = ts === 0 ? null : (dir === ts);
    var ab = concept.abbr ? (solid === false ? concept.abbr.flex : concept.abbr.solid) : '';
    return { abbr: ab || '', solid: solid };
  };

  /* Apply a concept to a play. dir = +1 (page-right) or -1 (page-left). Clears existing assignments. */
  SB.applyConcept = function (play, conceptId, dir, opts) {
    opts = opts || {};
    var c = SB.conceptById(conceptId);
    if (!c) return play;
    var o = mk(play, dir);
    c.gen(o);
    // everyone not yet assigned: stalk blocks for receivers / wings
    play.players.forEach(function (p) {
      if (o.has(p.id)) return;
      if (p.type === 'WR') { if (opts.stalk !== false) o.add(p, 'block', [pt(p.x, 2.2)], { stalk: true }); }
      else if (p.type === 'TE' && p.y <= -0.3) o.add(p, 'block', [pt(p.x, 1.2)]);
    });
    play.assignments = o.A;
    var info = SB.conceptAbbr(c, play, dir);
    play.concept = { id: c.id, dir: dir, solid: info.solid, abbr: info.abbr };
    return play;
  };

  SB.conceptLabel = function (play) {
    if (!play.concept) return '';
    var c = SB.conceptById(play.concept.id);
    if (!c) return '';
    var side = SB.offSide(play.concept.dir * 1);
    var s = c.name + ' ' + (SB.offSide(play.concept.dir) === 'R' ? 'right' : 'left');
    if (play.concept.solid === true) s += ' (solid)';
    else if (play.concept.solid === false) s += ' (flex)';
    return s;
  };

})(window.SB = window.SB || {});
