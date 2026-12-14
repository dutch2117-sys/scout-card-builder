/* Scout Card Builder - SVG field + play renderer (used by editor, library thumbnails, print, present) */
(function (SB) {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';
  var K = 20; // px per yard in the SVG viewBox

  SB.THEMES = {
    field: { bg: '#2d6a3e', stripe: '#33774a', line: 'rgba(255,255,255,.35)', hash: 'rgba(255,255,255,.55)', side: '#ffffff', los: '#4fc3f7', text: 'rgba(255,255,255,.55)', run: null, block: '#ffffff', halo: 'rgba(0,0,0,.55)', ink: '#ffffff' },
    light: { bg: '#ffffff', stripe: '#ffffff', line: '#cfd6dd', hash: '#9aa5b1', side: '#6b7785', los: '#1d4ed8', text: '#8a94a0', run: null, block: '#111827', halo: 'rgba(255,255,255,.9)', ink: '#111827' },
    bw: { bg: '#ffffff', stripe: '#ffffff', line: '#d4d4d4', hash: '#8a8a8a', side: '#555555', los: '#000000', text: '#777777', run: '#000000', block: '#000000', halo: 'rgba(255,255,255,.9)', ink: '#000000', bwPlayers: true }
  };

  /* basic line colors (editor tray + Settings) */
  SB.LINE_COLORS = [['#111827', 'Black'], ['#ffffff', 'White'], ['#dc2626', 'Red'], ['#f97316', 'Orange'], ['#f59e0b', 'Gold'],
    ['#16a34a', 'Green'], ['#2563eb', 'Blue'], ['#7c3aed', 'Purple']];
  /* the color a line asks for: its own, else the set color for its kind (ball carrier's path, motion), else '' (automatic) */
  SB.lineColor = function (a) {
    if (a.color) return a.color;
    var S = SB.settings || {};
    if (a.kind === 'run' && !a.dash && a.end !== 'block') return S.colorRun || '';
    if (a.kind === 'motion') return S.colorMotion || '';
    return '';
  };

  function el(tag, attrs, parent) {
    var e = document.createElementNS(NS, tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { if (attrs[k] != null) e.setAttribute(k, attrs[k]); });
    if (parent) parent.appendChild(e);
    return e;
  }

  function trim(pts, a, b) {
    // remove `a` px from the start and `b` px from the end of a polyline
    var out = pts.slice();
    function len(p, q) { return Math.hypot(p.x - q.x, p.y - q.y); }
    function cut(arr, d) {
      while (arr.length > 1 && d > 0) {
        var l = len(arr[0], arr[1]);
        if (l > d) {
          var t = d / l;
          arr[0] = { x: arr[0].x + (arr[1].x - arr[0].x) * t, y: arr[0].y + (arr[1].y - arr[0].y) * t };
          return arr;
        }
        d -= l; arr.shift();
      }
      return arr;
    }
    out = cut(out, a);
    out.reverse(); out = cut(out, b); out.reverse();
    return out;
  }

  function Field(opts) {
    opts = opts || {};
    this.opts = opts;
    this.V = SB.VIEW;
    var W = (SB.VIEW.xmax - SB.VIEW.xmin) * K, H = (SB.VIEW.ymax - SB.VIEW.ymin) * K;
    this.W = W; this.H = H;
    this.svg = el('svg', { viewBox: '0 0 ' + W + ' ' + H, xmlns: NS, 'class': 'field-svg', preserveAspectRatio: 'xMidYMid meet' });
    this.view = 'defense';
    this.bx = 0;
  }

  Field.prototype.toScreen = function (wx, wy) {
    var V = this.V;
    var k = this.k || K;
    if (this.view === 'offense') return { x: (V.xmax - wx) * k, y: (V.ymax - wy) * k };
    return { x: (wx - V.xmin) * k, y: (wy - V.ymin) * k };
  };
  Field.prototype.toWorld = function (sx, sy) {
    var V = this.V;
    var k = this.k || K;
    if (this.view === 'offense') return { x: V.xmax - sx / k, y: V.ymax - sy / k };
    return { x: sx / k + V.xmin, y: sy / k + V.ymin };
  };
  Field.prototype.clientToWorld = function (cx, cy) {
    var pt = this.svg.createSVGPoint();
    pt.x = cx; pt.y = cy;
    var m = this.svg.getScreenCTM();
    if (!m) return { x: 0, y: 0 };
    var p = pt.matrixTransform(m.inverse());
    return this.toWorld(p.x, p.y);
  };

  /* draw(play, state)
     state: {theme, view, labels, thumb, selPlayer, selAssign, preview:{pid,pts,kind}, handles:bool, hideAssign:[ids]} */
  Field.prototype.draw = function (play, state) {
    state = state || {};
    var self = this, svg = this.svg;
    var th = SB.THEMES[state.theme || 'field'];
    this.view = state.view || (SB.settings && SB.settings.view) || 'defense';
    var hashKey = (SB.settings && SB.settings.hashStd) || 'HS';
    var hashX = SB.FIELD.hashes[hashKey] || 8.9;
    var bx = play.hash === 'L' ? -hashX : play.hash === 'R' ? hashX : 0; // ball position on the field (world x)
    // hash 'L'/'R' are PAGE sides (as drawn); ball sits that far from field center
    this.bx = bx;
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    // per-play window: run cards are short, pass cards are taller
    // full: the whole field width (sideline to sideline), stretched top to bottom to fill the screen (aspect = width / height)
    this.k = state.full ? 13 : K;   // fewer px per yard = players and lines look bigger on the wide field
    var V = this.V = state.box || (state.full ? SB.fullBox(play, state.full) : SB.viewBox(play));
    var W = this.W = (V.xmax - V.xmin) * this.k, H = this.H = (V.ymax - V.ymin) * this.k;
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    var thumb = !!state.thumb;

    el('rect', { x: 0, y: 0, width: W, height: H, fill: th.bg }, svg);

    // ---- field markings (field-x -> ball-relative = fx - bx)
    var g = el('g', { 'class': 'field-art' }, svg);
    // stripes every 5 yards, like a mowed field
    if (th.stripe !== th.bg && !thumb) {
      for (var sy = Math.floor(V.ymin / 5) * 5; sy < V.ymax; sy += 5) {
        if ((sy / 5) % 2 === 0) continue;
        var s1 = this.toScreen(V.xmin, sy), s2 = this.toScreen(V.xmax, Math.min(sy + 5, V.ymax));
        el('rect', { x: Math.min(s1.x, s2.x), y: Math.min(s1.y, s2.y), width: Math.abs(s2.x - s1.x), height: Math.abs(s2.y - s1.y), fill: th.stripe }, g);
      }
    }
    // big field numbers (yards from the line of scrimmage), on the numbers 9 yd in from each sideline, turned like a real field
    if (state.full && !thumb) {
      var numIn = 9, nh = 2;   // top of the numbers 9 yd from the sideline, numbers 2 yd tall
      for (var nd = 5; nd <= V.ymax - 1; nd += 5) {
        [-1, 1].forEach(function (side) {
          var fx = side * (SB.FIELD.halfWidth - numIn - nh / 2) - bx;
          if (fx < V.xmin || fx > V.xmax) return;
          var c = self.toScreen(fx, nd);
          var scrSide = (self.toScreen(fx + side, nd).x - c.x) > 0 ? 1 : -1;   // which way the sideline is on screen
          var t = el('text', { x: c.x, y: c.y, 'text-anchor': 'middle', 'dominant-baseline': 'central', fill: 'rgba(255,255,255,.5)',
            'font-size': nh * self.k * (nd % 10 ? 0.8 : 1.25), 'font-weight': 800, 'font-family': 'system-ui,sans-serif', 'letter-spacing': '2',
            transform: 'rotate(' + (scrSide > 0 ? 90 : -90) + ' ' + c.x.toFixed(1) + ' ' + c.y.toFixed(1) + ')', 'pointer-events': 'none' }, g);
          t.textContent = nd;
        });
      }
    }
    // yard lines every 5 yds from LOS
    for (var d = -15; d <= 60; d += 5) {
      if (d < V.ymin || d > V.ymax) continue;
      if (d === 0) continue;
      var a = this.toScreen(V.xmin, d), b = this.toScreen(V.xmax, d);
      el('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, stroke: th.line, 'stroke-width': 1 }, g);
      if (!thumb && d > 0 && !state.full) {
        var tp = this.toScreen(V.xmin + 0.5, d);
        var t = el('text', { x: this.view === 'offense' ? tp.x - 18 : tp.x + 4, y: tp.y - 3, fill: th.text, 'font-size': 11, 'font-family': 'system-ui,sans-serif' }, g);
        t.textContent = d;
      }
    }
    // hash marks (every yard) and sideline ticks
    var cols = [-hashX - bx, hashX - bx];
    for (var yy = Math.ceil(V.ymin); yy <= V.ymax; yy++) {
      cols.forEach(function (cx) {
        if (cx < V.xmin || cx > V.xmax) return;
        var p = self.toScreen(cx, yy);
        el('line', { x1: p.x - 5, y1: p.y, x2: p.x + 5, y2: p.y, stroke: th.hash, 'stroke-width': 1.2 }, g);
      });
    }
    // sidelines
    [-SB.FIELD.halfWidth - bx, SB.FIELD.halfWidth - bx].forEach(function (sx) {
      if (sx < V.xmin - 0.5 || sx > V.xmax + 0.5) return;
      var p1 = self.toScreen(sx, V.ymin), p2 = self.toScreen(sx, V.ymax);
      el('line', { x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, stroke: th.side, 'stroke-width': 3 }, g);
      // short ticks every yard, pointing in toward the field (screen direction depends on the view)
      var inward = (sx < -bx ? 1 : -1) * (self.view === 'offense' ? -1 : 1);
      for (var y2 = Math.ceil(V.ymin); y2 <= V.ymax; y2++) {
        var q = self.toScreen(sx, y2);
        el('line', { x1: q.x, y1: q.y, x2: q.x + 8 * inward, y2: q.y, stroke: th.side, 'stroke-width': 1 }, g);
      }
    });
    // optional 1-yard grid (Builder only)
    if (state.grid && !thumb) {
      for (var gx = Math.ceil(V.xmin); gx <= V.xmax; gx++) {
        var g1 = this.toScreen(gx, V.ymin), g2 = this.toScreen(gx, V.ymax);
        el('line', { x1: g1.x, y1: g1.y, x2: g2.x, y2: g2.y, stroke: 'rgba(255,255,255,' + (gx % 5 ? '.09' : '.2') + ')', 'stroke-width': 1 }, g);
      }
      for (var gy = Math.ceil(V.ymin); gy <= V.ymax; gy++) {
        var g3 = this.toScreen(V.xmin, gy), g4 = this.toScreen(V.xmax, gy);
        el('line', { x1: g3.x, y1: g3.y, x2: g4.x, y2: g4.y, stroke: 'rgba(255,255,255,.09)', 'stroke-width': 1 }, g);
      }
    }
    // line of scrimmage
    var l1 = this.toScreen(V.xmin, 0.55), l2 = this.toScreen(V.xmax, 0.55);
    el('line', { x1: l1.x, y1: l1.y, x2: l2.x, y2: l2.y, stroke: th.los, 'stroke-width': 2.4, 'stroke-opacity': .9 }, g);

    // ---- assignments
    var ag = el('g', { 'class': 'assigns' }, svg);
    var byId = {};
    play.players.forEach(function (p) { byId[p.id] = p; });
    var hide = state.hideAssign || [];
    play.assignments.forEach(function (a) {
      if (hide.indexOf(a.id) >= 0) return;
      var p = byId[a.pid];
      if (!p) return;
      self.drawAssign(ag, a, p, th, state, thumb);
    });
    if (state.preview && state.preview.pts && state.preview.pts.length) {
      var pp = byId[state.preview.pid];
      if (pp) {
        var tmp = { id: '_prev', pid: pp.id, kind: state.preview.kind || 'route', pts: state.preview.pts, end: state.preview.end || (state.preview.kind === 'block' ? 'block' : 'arrow'), dash: !!state.preview.dash, smooth: !!state.preview.smooth };
        self.drawAssign(ag, tmp, pp, th, { preview: true }, thumb);
      }
    }

    // ---- defense (open circles; defense.js)
    if (play.defense && play.defense.players && play.defense.players.length) {
      var dg = el('g', { 'class': 'defense' }, svg);
      var dStroke = th.bwPlayers ? '#000000' : th.bg === '#ffffff' ? '#b91c1c' : '#fecaca';
      var dFill = th.bg === '#ffffff' ? '#ffffff' : 'rgba(255,255,255,.12)';
      play.defense.players.forEach(function (d) {
        var s = self.toScreen(d.x, d.y), sel = state.selDef === d.id;
        var g = el('g', { 'data-def': d.id, style: 'cursor:pointer' }, dg);
        if (sel) el('circle', { cx: s.x, cy: s.y, r: 15.5, fill: 'none', stroke: '#fde047', 'stroke-width': 3 }, g);
        el('circle', { cx: s.x, cy: s.y, r: 10.6, fill: dFill, stroke: dStroke, 'stroke-width': 2.2 }, g);
        el('circle', { cx: s.x, cy: s.y, r: 16.6, fill: 'transparent', 'data-def': d.id }, g);
      });
    }

    // ---- players
    var pg = el('g', { 'class': 'players' }, svg);
    play.players.forEach(function (p) { self.drawPlayer(pg, p, th, state, thumb); });

    // ---- coach's text boxes (on top of everything)
    if (!thumb && play.texts && play.texts.length) {
      var tg = el('g', { 'class': 'texts' }, svg);
      play.texts.forEach(function (t) { self.drawText(tg, t, byId, th, state); });
    }

    // ---- selection handles
    if (state.handles && state.selAssign) {
      var sa = play.assignments.filter(function (x) { return x.id === state.selAssign; })[0];
      if (sa) {
        var hg = el('g', { 'class': 'handles' }, svg);
        sa.pts.forEach(function (q, i) {
          var s = self.toScreen(q.x, q.y);
          var h = el('circle', { cx: s.x, cy: s.y, r: SB.coarse ? 11 : 7, fill: '#fde047', stroke: '#111', 'stroke-width': 1.5, 'data-handle': i, 'data-aid': sa.id, 'class': 'handle', style: 'cursor:grab' }, hg);
        });
        // midpoint "add" handles
        var pl = byId[sa.pid];
        var chain = [{ x: pl.x, y: pl.y }].concat(sa.pts);
        for (var i = 0; i < chain.length - 1; i++) {
          var m = self.toScreen((chain[i].x + chain[i + 1].x) / 2, (chain[i].y + chain[i + 1].y) / 2);
          el('circle', { cx: m.x, cy: m.y, r: SB.coarse ? 8 : 4.5, fill: 'rgba(253,224,71,.5)', stroke: '#111', 'stroke-width': 1, 'data-mid': i, 'data-aid': sa.id, 'class': 'handle', style: 'cursor:copy' }, hg);
        }
      }
    }
    return svg;
  };

  /* text box: t {id, x, y, text, size:'s'|'m'|'l', pid?}. With pid, x/y are an offset from that player (moves with him). */
  var TEXT_SIZES = { s: 10.5, m: 13, l: 17 };
  SB.textPos = function (play, t) {
    var p = t.pid && SB.getPlayer(play, t.pid);
    return p ? { x: p.x + t.x, y: p.y + t.y } : { x: t.x, y: t.y };
  };
  SB.wrapText = function (s, n) {
    var out = [];
    String(s || '').split('\n').forEach(function (line) {
      var words = line.split(/\s+/), cur = '';
      words.forEach(function (w) {
        if (cur && (cur + ' ' + w).length > n) { out.push(cur); cur = w; } else cur = cur ? cur + ' ' + w : w;
      });
      out.push(cur);
    });
    return out;
  };
  Field.prototype.drawText = function (parent, t, byId, th, state) {
    var p = t.pid && byId[t.pid];
    var w = p ? { x: p.x + t.x, y: p.y + t.y } : { x: t.x, y: t.y };
    var s = this.toScreen(w.x, w.y);
    var fs = TEXT_SIZES[t.size] || TEXT_SIZES.m;
    var lines = SB.wrapText(t.text || 'Text', t.size === 'l' ? 18 : 26);
    var maxLen = Math.max.apply(null, lines.map(function (l) { return l.length; }).concat([1]));
    var bw = maxLen * fs * 0.56 + 12, lh = fs * 1.22, bh = lines.length * lh + 8;
    var sel = state.selText === t.id;
    var g = el('g', { 'data-text': t.id, 'class': 'tbox', style: 'cursor:move' }, parent);
    if (p) {   // thin leader line from the player to the box
      var ps = this.toScreen(p.x, p.y);
      el('line', { x1: ps.x, y1: ps.y, x2: s.x, y2: s.y, stroke: th.ink, 'stroke-width': 1, 'stroke-dasharray': '2 3', opacity: .7 }, g);
    }
    el('rect', { x: s.x - bw / 2, y: s.y - bh / 2, width: bw, height: bh, rx: 4,
      fill: th.bwPlayers ? '#ffffff' : 'rgba(255,255,255,.94)', stroke: sel ? '#eab308' : (th.bg === '#ffffff' ? '#111827' : 'rgba(0,0,0,.35)'),
      'stroke-width': sel ? 3 : 1.2 }, g);
    var txt = el('text', { x: s.x, y: s.y - bh / 2 + 4 + fs * 0.95, 'text-anchor': 'middle', 'font-size': fs, 'font-weight': 600, fill: '#111827', 'font-family': 'system-ui,sans-serif', 'pointer-events': 'none' }, g);
    lines.forEach(function (l, i) {
      var sp = el('tspan', { x: s.x, dy: i ? lh : 0 }, txt);
      sp.textContent = l || ' ';
    });
  };

  Field.prototype.playerRadius = function (p) { return p.type === 'OL' ? 9.6 : 10.6; };

  Field.prototype.drawPlayer = function (parent, p, th, state, thumb) {
    var s = this.toScreen(p.x, p.y);
    var T = SB.TYPES[p.type] || SB.TYPES.WR;
    var g = el('g', { 'data-player': p.id, 'class': 'player' + (state.selPlayer === p.id ? ' sel' : ''), style: 'cursor:pointer' }, parent);
    var r = this.playerRadius(p);
    var fill = T.fill, stroke = T.stroke, text = T.text;
    if (th.bwPlayers) {
      fill = p.type === 'OL' ? '#9ca3af' : '#ffffff'; stroke = '#000'; text = '#000';
      if (p.type === 'FB') fill = '#e5e7eb';
    }
    if (state.selPlayer === p.id) {
      el('circle', { cx: s.x, cy: s.y, r: r + 5, fill: 'none', stroke: '#fde047', 'stroke-width': 3 }, g);
    }
    if (p.center) {
      el('rect', { x: s.x - r, y: s.y - r, width: r * 2, height: r * 2, fill: fill, stroke: stroke, 'stroke-width': 1.8, rx: 1.5 }, g);
    } else if (p.type === 'QB') {
      el('circle', { cx: s.x, cy: s.y, r: r, fill: fill, stroke: stroke, 'stroke-width': 2 }, g);
    } else {
      el('circle', { cx: s.x, cy: s.y, r: r, fill: fill, stroke: stroke, 'stroke-width': 1.8 }, g);
    }
    if (!thumb && state.labels !== false) {
      var lab = p.label || '';
      var t = el('text', { x: s.x, y: s.y + 4, 'text-anchor': 'middle', 'font-size': lab.length > 1 ? 9.5 : 12, 'font-weight': 700, fill: text, 'font-family': 'system-ui,sans-serif', 'pointer-events': 'none' }, g);
      t.textContent = lab;
    }
    // transparent hit area (bigger for touch)
    el('circle', { cx: s.x, cy: s.y, r: r + (SB.coarse ? 14 : 6), fill: 'transparent', 'data-player': p.id }, g);
  };

  Field.prototype.drawAssign = function (parent, a, p, th, state, thumb) {
    var self = this;
    var chainW = [{ x: p.x, y: p.y }].concat(a.pts);
    var pts = chainW.map(function (q) { return self.toScreen(q.x, q.y); });
    if (pts.length < 2) return;
    var T = SB.TYPES[p.type] || SB.TYPES.WR;
    var isBlock = a.kind === 'block' || a.end === 'block';
    var col;
    if (th.run) col = th.run;
    else if (th.bg === '#ffffff') col = (a.kind === 'ball') ? '#6b7280' : (isBlock ? th.block : T.stroke === '#1f2937' ? '#111827' : T.fill);
    else col = isBlock ? th.block : (a.kind === 'ball' ? '#fde68a' : T.fill === '#ffffff' ? '#f8fafc' : T.fill);
    if (th.bg === '#ffffff' && !th.run && !isBlock && a.kind !== 'ball') col = darken(T.fill);
    if (th.bg === '#ffffff' && !th.run && !isBlock && a.kind !== 'ball' && p.type === 'QB') col = '#374151'; // white QB -> dark line on paper
    var want = th.run ? '' : SB.lineColor(a);   // black & white printing stays black
    if (want) col = (th.bg === '#ffffff' && want.toLowerCase() === '#ffffff') ? '#111827' : want;
    var sw = a.thin ? 1.8 : (th.bg === '#ffffff' ? 2.6 : 3);
    var poly = (a.smooth && pts.length > 2) ? SB.sampleSmooth(pts, 10) : pts;
    var R = this.playerRadius(p) + 1.5;
    var endLen = a.end === 'arrow' ? 9 : (a.end === 'block' ? 0 : 0);
    poly = trim(poly, R, endLen);
    if (poly.length < 2) return;
    var d = SB.linePath(poly);
    var g = el('g', { 'class': 'assign' + (state.selAssign === a.id ? ' sel' : ''), 'data-assign': a.id }, parent);
    // halo for contrast
    el('path', { d: d, fill: 'none', stroke: th.halo, 'stroke-width': sw + 3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', opacity: th.bg === '#ffffff' ? 0 : 1 }, g);
    var path = el('path', { d: d, fill: 'none', stroke: col, 'stroke-width': state.selAssign === a.id ? sw + 1.2 : sw, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
      'stroke-dasharray': a.dash ? (a.thin ? '3 4' : '7 5') : null, 'stroke-opacity': state.preview ? .7 : 1 }, g);
    // end decoration
    var last = poly[poly.length - 1], prev = poly[poly.length - 2];
    var ang = Math.atan2(last.y - prev.y, last.x - prev.x);
    if (a.end === 'arrow') {
      var L = 11, Wd = 5.2;
      var tip = { x: last.x + Math.cos(ang) * L, y: last.y + Math.sin(ang) * L };
      var b1 = { x: last.x + Math.cos(ang + Math.PI / 2) * Wd, y: last.y + Math.sin(ang + Math.PI / 2) * Wd };
      var b2 = { x: last.x + Math.cos(ang - Math.PI / 2) * Wd, y: last.y + Math.sin(ang - Math.PI / 2) * Wd };
      el('polygon', { points: [tip, b1, b2].map(function (q) { return q.x.toFixed(1) + ',' + q.y.toFixed(1); }).join(' '), fill: col, stroke: th.bg === '#ffffff' ? 'none' : th.halo, 'stroke-width': .8 }, g);
    } else if (a.end === 'block') {
      var Lh = 9.5;
      var b1 = { x: last.x + Math.cos(ang + Math.PI / 2) * Lh, y: last.y + Math.sin(ang + Math.PI / 2) * Lh };
      var b2 = { x: last.x + Math.cos(ang - Math.PI / 2) * Lh, y: last.y + Math.sin(ang - Math.PI / 2) * Lh };
      el('line', { x1: b1.x, y1: b1.y, x2: b2.x, y2: b2.y, stroke: col, 'stroke-width': sw + .6, 'stroke-linecap': 'round' }, g);
    }
    // route number badge
    if (a.routeNum != null && !thumb && state.routeNums === true) {   // off: coach wants clean routes (number stays in the route tray)
      var bpos = last;
      var tb = el('g', {}, g);
      el('circle', { cx: bpos.x + Math.cos(ang) * 17, cy: bpos.y + Math.sin(ang) * 17, r: 7.5, fill: '#111827', stroke: '#fff', 'stroke-width': 1 }, tb);
      var tt = el('text', { x: bpos.x + Math.cos(ang) * 17, y: bpos.y + Math.sin(ang) * 17 + 3.5, 'text-anchor': 'middle', 'font-size': 10, 'font-weight': 700, fill: '#fff', 'font-family': 'system-ui,sans-serif' }, tb);
      tt.textContent = a.routeNum;
    }
    // wide invisible hit path
    if (!state.preview) el('path', { d: d, fill: 'none', stroke: 'transparent', 'stroke-width': 16, 'data-assign': a.id, style: 'cursor:pointer' }, g);
  };

  function darken(hex) {
    var m = /^#([0-9a-f]{6})$/i.exec(hex);
    if (!m) return hex;
    var n = parseInt(m[1], 16), r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    r = Math.round(r * .72); g = Math.round(g * .72); b = Math.round(b * .72);
    return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
  }

  /* Window of field shown for a play. depth: 'run' (short) or 'pass' (tall). */
  SB.DEPTHS = { run: 12.5, pass: 21 };
  SB.viewBox = function (play) {
    var minY = 0;
    (play.players || []).forEach(function (p) { if (p.y < minY) minY = p.y; });
    (play.assignments || []).forEach(function (a) { a.pts.forEach(function (q) { if (q.y < minY) minY = q.y; }); });   // swings, deep drops
    var ymin = Math.floor(Math.min(-5.5, minY - 1.7) * 2) / 2;
    // width fits the widest player or line (+ room), symmetric around the ball
    var mx = 0;
    (play.players || []).forEach(function (p) { mx = Math.max(mx, Math.abs(p.x)); });
    (play.assignments || []).forEach(function (a) { a.pts.forEach(function (q) { mx = Math.max(mx, Math.abs(q.x)); }); });
    (play.texts || []).forEach(function (t) { mx = Math.max(mx, Math.abs(SB.textPos(play, t).x) + 2.5); });
    if (play.defense) (play.defense.players || []).forEach(function (d) { mx = Math.max(mx, Math.abs(d.x)); });
    var half = Math.ceil(SB.clamp(mx + 2.5, 12, 30));   // wide splits widen the window
    return { xmin: -half, xmax: half, ymin: ymin, ymax: SB.DEPTHS[play.depth] || SB.DEPTHS.run };
  };

  /* the whole field, sideline to sideline, as tall as the screen allows (aspect = screen width / height) */
  SB.fullBox = function (play, aspect) {
    var b = SB.viewBox(play);
    var hashX = SB.FIELD.hashes[(SB.settings && SB.settings.hashStd) || 'HS'] || 8.9;
    var bx = play.hash === 'L' ? -hashX : play.hash === 'R' ? hashX : 0;
    var half = SB.FIELD.halfWidth + 1.2;
    var x0 = -half - bx, x1 = half - bx, y0 = b.ymin, y1 = b.ymax;
    x0 = Math.min(x0, b.xmin); x1 = Math.max(x1, b.xmax);
    var w = x1 - x0, need = w / (aspect || 1.6), have = y1 - y0;
    need = Math.min(need, 48);   // a tall portrait screen still shows a sensible piece of field
    if (need > have) { var ex = need - have; y0 -= ex * 0.2; y1 += ex * 0.8; }
    else { var ew = have * (aspect || 1.6) - w; x0 -= ew / 2; x1 += ew / 2; }
    return { xmin: x0, xmax: x1, ymin: y0, ymax: y1 };
  };

  SB.Field = Field;

  /* convenience: a static SVG element for a play */
  SB.renderPlaySvg = function (play, state) {
    var f = new Field();
    f.draw(play, state || {});
    return f.svg;
  };

  /* SVG -> PNG blob (for downloads / pasting into slides) */
  SB.svgToPng = function (svg, scale, cb) {
    var clone = svg.cloneNode(true);
    clone.setAttribute('xmlns', NS);
    var vb = clone.getAttribute('viewBox').split(' ').map(Number);
    clone.setAttribute('width', vb[2]); clone.setAttribute('height', vb[3]);
    var xml = new XMLSerializer().serializeToString(clone);
    var img = new Image();
    img.onload = function () {
      var c = document.createElement('canvas');
      c.width = vb[2] * scale; c.height = vb[3] * scale;
      var ctx = c.getContext('2d');
      ctx.scale(scale, scale);
      ctx.drawImage(img, 0, 0, vb[2], vb[3]);
      c.toBlob(function (b) { cb(b); }, 'image/png');
    };
    img.onerror = function () { cb(null); };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
  };

})(window.SB = window.SB || {});
