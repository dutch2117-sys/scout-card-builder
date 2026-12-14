/* Scout Card Builder - shared helpers */
(function (SB) {
  'use strict';

  SB.uid = function (prefix) {
    return (prefix || 'id') + '_' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
  };
  SB.clone = function (o) { return JSON.parse(JSON.stringify(o)); };
  SB.clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  SB.round = function (v, p) { var m = Math.pow(10, p == null ? 2 : p); return Math.round(v * m) / m; };

  SB.esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };

  /* DOM builder: h('div', {class:'x', onclick:fn}, child, child...) */
  /* touch screen (iPad): bigger targets */
  SB.coarse = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  if (SB.coarse) document.documentElement.classList.add('touch');

  SB.h = function (tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v == null || v === false) return;
        if (k === 'class') el.className = v;
        else if (k === 'html') el.innerHTML = v;
        else if (k === 'text') el.textContent = v;
        else if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2), v);
        else if (k === 'value') el.value = v;
        else if (k === 'checked') el.checked = !!v;
        else if (k === 'selected') el.selected = !!v;
        else if (k === 'disabled') el.disabled = !!v;
        else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
        else el.setAttribute(k, v === true ? '' : v);
      });
    }
    for (var i = 2; i < arguments.length; i++) append(el, arguments[i]);
    return el;
  };
  function append(el, c) {
    if (c == null || c === false) return;
    if (Array.isArray(c)) { c.forEach(function (x) { append(el, x); }); return; }
    el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
  }

  SB.$ = function (sel, root) { return (root || document).querySelector(sel); };
  SB.$$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  SB.toast = function (msg, ms) {
    var t = SB.$('#toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(SB._toastT);
    SB._toastT = setTimeout(function () { t.classList.remove('show'); }, ms || 2200);
  };

  SB.download = function (filename, data, mime) {
    var blob = data instanceof Blob ? data : new Blob([data], { type: mime || 'text/plain' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  };

  SB.safeName = function (s) {
    return String(s || 'file').replace(/[^A-Za-z0-9 ._-]+/g, '').trim().replace(/\s+/g, ' ') || 'file';
  };

  /* ---------- geometry ---------- */
  SB.dist = function (a, b) { return Math.hypot(a.x - b.x, a.y - b.y); };

  // Ramer-Douglas-Peucker simplification
  SB.simplify = function (pts, eps) {
    if (pts.length < 3) return pts.slice();
    function d2seg(p, a, b) {
      var dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
      if (!l2) return Math.hypot(p.x - a.x, p.y - a.y);
      var t = SB.clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / l2, 0, 1);
      return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
    }
    function rec(s, e, out) {
      var mx = 0, idx = -1;
      for (var i = s + 1; i < e; i++) {
        var d = d2seg(pts[i], pts[s], pts[e]);
        if (d > mx) { mx = d; idx = i; }
      }
      if (mx > eps) { rec(s, idx, out); out.push(pts[idx]); rec(idx, e, out); }
    }
    var out = [pts[0]];
    rec(0, pts.length - 1, out);
    out.push(pts[pts.length - 1]);
    return out;
  };

  /* Smooth path (Catmull-Rom -> cubic bezier). pts = [{x,y}] in screen space. */
  SB.smoothPath = function (pts) {
    if (pts.length < 3) return SB.linePath(pts);
    var d = 'M' + f(pts[0].x) + ' ' + f(pts[0].y);
    for (var i = 0; i < pts.length - 1; i++) {
      var p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
      var c1x = p1.x + (p2.x - p0.x) / 6, c1y = p1.y + (p2.y - p0.y) / 6;
      var c2x = p2.x - (p3.x - p1.x) / 6, c2y = p2.y - (p3.y - p1.y) / 6;
      d += 'C' + f(c1x) + ' ' + f(c1y) + ',' + f(c2x) + ' ' + f(c2y) + ',' + f(p2.x) + ' ' + f(p2.y);
    }
    return d;
  };
  SB.linePath = function (pts) {
    return pts.map(function (p, i) { return (i ? 'L' : 'M') + f(p.x) + ' ' + f(p.y); }).join('');
  };
  function f(n) { return Math.round(n * 100) / 100; }

  /* sample points along the smooth curve so arrowheads point the right way */
  SB.sampleSmooth = function (pts, steps) {
    if (pts.length < 3) return pts.slice();
    var out = [pts[0]];
    steps = steps || 8;
    for (var i = 0; i < pts.length - 1; i++) {
      var p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
      var c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
      var c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
      for (var s = 1; s <= steps; s++) {
        var t = s / steps, u = 1 - t;
        out.push({
          x: u * u * u * p1.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * p2.x,
          y: u * u * u * p1.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * p2.y
        });
      }
    }
    return out;
  };

  /* Largest-remainder apportionment: split `total` among weights, min 1 each when possible */
  SB.apportion = function (weights, total, minEach) {
    var n = weights.length; if (!n) return [];
    var sum = weights.reduce(function (a, b) { return a + b; }, 0) || 1;
    var min = minEach || 0;
    var base = weights.map(function (w) { return Math.max(min, Math.floor(w / sum * total)); });
    var used = base.reduce(function (a, b) { return a + b; }, 0);
    var rem = weights.map(function (w, i) { return { i: i, r: (w / sum * total) - Math.floor(w / sum * total) }; })
      .sort(function (a, b) { return b.r - a.r; });
    var k = 0;
    while (used < total && rem.length) { base[rem[k % rem.length].i]++; used++; k++; }
    return base;
  };

  SB.pct = function (n, d) { return d ? Math.round(n / d * 100) : 0; };
  SB.fmt1 = function (n) { return (Math.round(n * 10) / 10).toFixed(1); };

})(window.SB = window.SB || {});
