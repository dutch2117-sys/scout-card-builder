/* Scout Card Builder - the play editor: field interaction, bottom tray (routes / blocks / QB actions), draw tool, undo */
(function (SB) {
  'use strict';
  var h = SB.h;

  var KIND_NAMES = { route: 'Route', block: 'Block', run: 'Run path', motion: 'Motion', ball: 'Ball path' };
  var SNAP = 0.1;
  function snap(v) { return Math.round(v / SNAP) * SNAP; }
  function sp(p) { return { x: SB.round(snap(p.x), 2), y: SB.round(snap(p.y), 2) }; }

  function Editor(opts) {
    this.wrap = opts.wrap;
    this.trayEl = opts.tray;
    this.toolbarEl = opts.toolbar;
    this.onChange = opts.onChange || function () {};
    this.onView = opts.onView || function () {};
    this.field = new SB.Field();
    this.wrap.appendChild(this.field.svg);
    this.play = null;
    this.sel = { pid: null, aid: null };
    this.tool = 'select';
    this.drawKind = 'route';
    this.smoothDraw = true;
    this.flipRoutes = false;
    this.showMore = false;
    this.undoStack = [];
    this.redoStack = [];
    this.drag = null;
    this.preview = null;
    this.lockBox = null;
    this.bind();
  }
  SB.Editor = Editor;

  /* ---------------- state ---------------- */
  Editor.prototype.load = function (play) {
    this.play = play;
    this.sel = { pid: null, aid: null };
    this.undoStack = []; this.redoStack = [];
    this.renderAll();
  };
  Editor.prototype.snap = function () { return JSON.stringify(this.play); };
  /* every edit goes through change(): it records undo and tells the app */
  Editor.prototype.change = function (fn, keepSel) {
    var before = this.snap();
    fn.call(this);
    this.commit(before);
    if (!keepSel) this.fixSel();
    this.renderAll();
  };
  Editor.prototype.commit = function (before) {
    if (before === this.snap()) return false;
    this.undoStack.push(before);
    if (this.undoStack.length > 150) this.undoStack.shift();
    this.redoStack = [];
    this.onChange(this.play);
    return true;
  };
  Editor.prototype.restore = function (s) {
    var p = JSON.parse(s), cur = this.play;
    Object.keys(cur).forEach(function (k) { delete cur[k]; });
    Object.assign(cur, p);
    this.fixSel();
    this.renderAll();
    this.onChange(this.play, 'undo');
  };
  Editor.prototype.undo = function () {
    if (!this.undoStack.length) return SB.toast('Nothing to undo');
    this.redoStack.push(this.snap());
    this.restore(this.undoStack.pop());
  };
  Editor.prototype.redo = function () {
    if (!this.redoStack.length) return SB.toast('Nothing to redo');
    this.undoStack.push(this.snap());
    this.restore(this.redoStack.pop());
  };
  Editor.prototype.fixSel = function () {
    if (this.sel.tid && !this.text(this.sel.tid)) this.sel.tid = null;
    if (this.sel.did && !this.def(this.sel.did)) this.sel.did = null;
    if (this.sel.aid && !this.assign(this.sel.aid)) this.sel.aid = null;
    if (this.sel.pid && !this.player(this.sel.pid)) this.sel.pid = null;
  };
  Editor.prototype.text = function (id) { return (this.play.texts || []).filter(function (t) { return t.id === id; })[0]; };
  /* add a text box at world point w, or tied to player pid (sits just below him on screen and moves with him) */
  Editor.prototype.addText = function (w, pid) {
    var self = this, t = { id: SB.uid('t'), text: '', size: 'm' };
    if (pid) {
      t.pid = pid; t.x = 0; t.y = SB.settings.view === 'offense' ? -2.2 : 2.2;
    } else { t.x = SB.round(w.x, 2); t.y = SB.round(w.y, 2); }
    this.change(function () { if (!this.play.texts) this.play.texts = []; this.play.texts.push(t); });
    this.tool = 'select';
    this.sel = { pid: null, aid: null, tid: t.id };
    this.renderAll();
    setTimeout(function () { var ta = self.trayEl.querySelector('textarea'); if (ta) ta.focus(); }, 30);
  };
  Editor.prototype.player = function (id) { return SB.getPlayer(this.play, id); };
  Editor.prototype.def = function (id) { return ((this.play.defense && this.play.defense.players) || []).filter(function (d) { return d.id === id; })[0]; };
  Editor.prototype.assign = function (id) { return this.play.assignments.filter(function (a) { return a.id === id; })[0]; };
  Editor.prototype.select = function (pid, aid) {
    this.sel = { pid: pid || null, aid: aid || null };
    this.render(); this.renderTray();
  };
  Editor.prototype.setTool = function (t, kind) {
    this.tool = t;
    if (kind) this.drawKind = kind;
    this.wrap.classList.toggle('drawing', t === 'draw');
    this.renderToolbar(); this.renderTray();
    this.wrap.classList.toggle('texting', t === 'text');
    if (t === 'draw') SB.toast('Drawing ' + KIND_NAMES[this.drawKind].toLowerCase() + ': press on a player and drag');
    if (t === 'text') SB.toast('Click the field to place a text box (click a player to tie it to him)');
  };
  /* +1 / -1: which world direction is "screen right" */
  Editor.prototype.screenRight = function () { return SB.settings.view === 'offense' ? -1 : 1; };

  /* ---------------- render ---------------- */
  Editor.prototype.traySide = function () { return window.matchMedia && window.matchMedia('(min-width: 1000px)').matches; };
  /* the field fills the space it has: width / height of the field area */
  Editor.prototype.fieldAspect = function () {
    var w = this.field.svg.parentNode, W = w && w.clientWidth - 20, H = w && w.clientHeight - 20;
    return W > 50 && H > 50 ? W / H : 1.6;
  };
  Editor.prototype.renderAll = function () { this.render(); this.renderToolbar(); this.renderTray(); };
  Editor.prototype.render = function () {
    if (!this.play) return;
    this.field.draw(this.play, {
      theme: 'field', view: SB.settings.view, selPlayer: this.sel.pid, selAssign: this.sel.aid, selText: this.sel.tid, selDef: this.sel.did,
      handles: this.tool === 'select', preview: this.preview, box: this.lockBox, grid: !!SB.settings.grid, full: this.fieldAspect()
    });
  };

  /* ---------------- pointer interaction ---------------- */
  Editor.prototype.bind = function () {
    var self = this, svg = this.field.svg;
    svg.addEventListener('pointerdown', function (e) { self.down(e); });
    svg.addEventListener('pointermove', function (e) { self.move(e); });
    svg.addEventListener('pointerup', function (e) { self.up(e); });
    svg.addEventListener('pointercancel', function (e) { self.up(e); });
    document.addEventListener('keydown', function (e) { self.key(e); });
    var rt = null;
    window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(function () { if (self.play && self.isActive() && !self.drag) self.render(); }, 120); });
  };
  function attr(t, name) {
    var n = t && t.closest ? t.closest('[' + name + ']') : null;
    return n ? n.getAttribute(name) : null;
  }
  Editor.prototype.down = function (e) {
    if (!this.play || (e.button != null && e.button > 0)) return;
    e.preventDefault();
    var t = e.target, w = this.field.clientToWorld(e.clientX, e.clientY);
    var hi = attr(t, 'data-handle'), mi = attr(t, 'data-mid'), haid = attr(t, 'data-aid');
    var pid = attr(t, 'data-player'), aid = attr(t, 'data-assign'), tid = attr(t, 'data-text'), did = attr(t, 'data-def');
    // an empty text box goes away when you click somewhere else
    var prevT = this.sel.tid && this.text(this.sel.tid);
    if (prevT && !String(prevT.text || '').trim() && tid !== prevT.id) this.play.texts.splice(this.play.texts.indexOf(prevT), 1);
    try { this.field.svg.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ }
    this.lockBox = this.field.V;
    var before = this.snap();

    if (this.tool === 'text' && !tid) {
      this.lockBox = null;
      this.addText(w, pid);
      return;
    }
    if (did && this.tool !== 'draw' && this.tool !== 'text') {
      var dd = this.def(did);
      this.sel = { pid: null, aid: null, did: did };
      this.drag = { type: 'def', did: did, start: w, orig: { x: dd.x, y: dd.y }, before: before };
      this.render(); this.renderTray();
      return;
    }
    if (tid) {
      var tx = this.text(tid);
      this.sel = { pid: null, aid: null, tid: tid };
      this.drag = { type: 'text', tid: tid, start: w, orig: { x: tx.x, y: tx.y }, before: before };
      this.render(); this.renderTray();
      return;
    }
    if (this.tool === 'draw') {
      var from = pid || this.sel.pid;
      if (!from) { SB.toast('Start the line on a player'); this.lockBox = null; return; }
      var p = this.player(from);
      this.sel = { pid: from, aid: null };
      this.drag = { type: 'draw', pid: from, raw: [{ x: p.x, y: p.y }], before: before, moved: false };
      this.preview = { pid: from, pts: [], kind: this.drawKind, dash: this.drawKind === 'motion' || this.drawKind === 'ball' };
      this.render();
      return;
    }
    if (hi != null && haid) {
      this.sel.aid = haid;
      this.drag = { type: 'pt', aid: haid, i: +hi, before: before };
    } else if (mi != null && haid) {
      var a = this.assign(haid), pl = this.player(a.pid);
      var chain = [{ x: pl.x, y: pl.y }].concat(a.pts), i = +mi;
      a.pts.splice(i, 0, sp({ x: (chain[i].x + chain[i + 1].x) / 2, y: (chain[i].y + chain[i + 1].y) / 2 }));
      this.sel.aid = haid;
      this.drag = { type: 'pt', aid: haid, i: i, before: before, moved: true };
    } else if (pid) {
      var pp = this.player(pid);
      this.sel = { pid: pid, aid: null };
      this.drag = { type: 'player', pid: pid, start: w, orig: { x: pp.x, y: pp.y }, before: before,
        lines: SB.assignmentsFor(this.play, pid).map(function (x) { return { a: x, pts: SB.clone(x.pts) }; }) };
    } else if (aid) {
      var aa = this.assign(aid);
      this.sel = { pid: aa.pid, aid: aid };
      this.drag = { type: 'line', aid: aid, start: w, pts: SB.clone(aa.pts), before: before };
    } else {
      this.sel = { pid: null, aid: null };
      this.drag = null;
      this.lockBox = null;
    }
    this.render(); this.renderTray();
  };
  Editor.prototype.move = function (e) {
    var d = this.drag;
    if (!d) return;
    e.preventDefault();
    var w = this.field.clientToWorld(e.clientX, e.clientY);
    if (d.type === 'draw') {
      var last = d.raw[d.raw.length - 1];
      if (SB.dist(last, w) > 0.12) { d.raw.push(w); d.moved = true; }
      this.preview.pts = d.raw.slice(1);
      this.render();
      return;
    }
    if (d.start && !d.moved && SB.dist(d.start, w) < 0.3) return; // a tap, not a drag yet
    d.moved = true;
    if (d.type === 'pt') {
      var a = this.assign(d.aid);
      a.pts[d.i] = sp(w);
    } else if (d.type === 'player') {
      var dx = snap(w.x - d.start.x), dy = snap(w.y - d.start.y);
      var p = this.player(d.pid);
      p.x = SB.round(d.orig.x + dx, 2); p.y = SB.round(d.orig.y + dy, 2);
      d.lines.forEach(function (l) { l.a.pts = l.pts.map(function (q) { return { x: SB.round(q.x + dx, 2), y: SB.round(q.y + dy, 2) }; }); });
    } else if (d.type === 'def') {
      var df = this.def(d.did);
      df.x = SB.round(d.orig.x + snap(w.x - d.start.x), 2); df.y = SB.round(d.orig.y + snap(w.y - d.start.y), 2);
    } else if (d.type === 'text') {
      var tt = this.text(d.tid);
      tt.x = SB.round(d.orig.x + snap(w.x - d.start.x), 2); tt.y = SB.round(d.orig.y + snap(w.y - d.start.y), 2);
    } else if (d.type === 'line') {
      var ddx = snap(w.x - d.start.x), ddy = snap(w.y - d.start.y);
      this.assign(d.aid).pts = d.pts.map(function (q) { return { x: SB.round(q.x + ddx, 2), y: SB.round(q.y + ddy, 2) }; });
    }
    this.render();
  };
  Editor.prototype.up = function () {
    var d = this.drag;
    this.drag = null;
    if (!d) { this.lockBox = null; return; }
    if (d.type === 'draw') {
      this.preview = null;
      var p = this.player(d.pid);
      var simp = SB.simplify(d.raw, 0.35).slice(1).map(sp);
      var end = simp[simp.length - 1];
      if (d.moved && simp.length && SB.dist(end, p) > 0.6) {
        var k = this.drawKind;
        var a = SB.newAssignment(d.pid, k, simp, { smooth: this.smoothDraw && simp.length > 1 });
        if (k === 'route' || k === 'run') a.end = 'arrow';
        this.play.assignments.push(a);
        this.sel = { pid: d.pid, aid: a.id };
        this.growDepth(simp);
      }
    } else if (d.type === 'player' && d.moved && SB.settings.autoLabels !== false) {
      SB.relabel(this.play, true);
    }
    this.lockBox = null;
    this.commit(d.before);
    this.renderAll();
  };

  /* switch a run card to the taller pass window when something is drawn deep */
  Editor.prototype.growDepth = function (pts) {
    if (this.play.depth === 'pass') return;
    var deep = pts.some(function (q) { return q.y > SB.DEPTHS.run - 1.2; });
    if (deep) { this.play.depth = 'pass'; SB.toast('Made the field taller to fit a deep route'); }
  };

  Editor.prototype.key = function (e) {
    if (!this.play || !this.isActive()) return;
    var tag = (e.target && e.target.tagName) || '';
    if (/INPUT|TEXTAREA|SELECT/.test(tag)) return;
    var mod = e.metaKey || e.ctrlKey, k = e.key;
    if (mod && (k === 'z' || k === 'Z')) { e.preventDefault(); if (e.shiftKey) this.redo(); else this.undo(); return; }
    if (mod && (k === 'y' || k === 'Y')) { e.preventDefault(); this.redo(); return; }
    if (mod) return;
    if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); this.deleteSel(); }
    else if (k === 'Escape') { if (this.tool !== 'select') this.setTool('select'); else this.select(null); }
    else if (k === 't' || k === 'T') this.setTool(this.tool === 'text' ? 'select' : 'text');
    else if (k === 'd' || k === 'D') this.setTool(this.tool === 'draw' ? 'select' : 'draw');
    else if (k === 'v' || k === 'V') this.setTool('select');
    else if (/^[0-9]$/.test(k)) {
      // a receiver / back is selected: 0-9 gives him that route from the tree
      var p = this.sel.pid && this.player(this.sel.pid);
      if (p && p.type !== 'OL' && p.type !== 'QB') { e.preventDefault(); this.applyRoute(p, SB.ROUTES[+k]); this.renderTray(); }
    }
  };
  Editor.prototype.isActive = function () { return this.wrap.offsetParent !== null; };

  Editor.prototype.deleteSel = function () {
    var s = this.sel;
    if (s.did) {
      this.change(function () { this.play.defense.players = this.play.defense.players.filter(function (d) { return d.id !== s.did; }); });
      this.sel.did = null; this.renderAll();
      return;
    }
    if (s.tid) {
      this.change(function () { this.play.texts = this.play.texts.filter(function (t) { return t.id !== s.tid; }); });
      this.sel.tid = null; this.renderAll();
      return;
    }
    if (s.aid) {
      this.change(function () { this.play.assignments = this.play.assignments.filter(function (a) { return a.id !== s.aid; }); });
    } else if (s.pid) {
      var n = SB.assignmentsFor(this.play, s.pid).length;
      if (!n) return SB.toast('Nothing to delete - this player has no lines');
      this.change(function () { this.play.assignments = this.play.assignments.filter(function (a) { return a.pid !== s.pid; }); });
      SB.toast('Cleared ' + n + ' line' + (n > 1 ? 's' : '') + ' (Undo to bring back)');
    }
  };

  /* ---------------- toolbar ---------------- */
  Editor.prototype.renderToolbar = function () {
    var self = this, P = this.play, tb = this.toolbarEl;
    if (!tb || !P) return;
    tb.innerHTML = '';
    function b(label, title, fn, on, dis) {
      return h('button', { 'class': 'btn' + (on ? ' on' : ''), title: title, onclick: fn, disabled: dis }, label);
    }
    var sr = this.screenRight();
    // hash buttons are laid out as the coach sees them on screen
    var hashLeft = sr > 0 ? 'L' : 'R', hashRight = sr > 0 ? 'R' : 'L';
    function setHash(v) { self.change(function () { P.hash = v; }, true); }
    tb.appendChild(b('Select / move', 'Click players and lines, drag to move (V)', function () { self.setTool('select'); }, this.tool === 'select'));
    tb.appendChild(b('Draw', 'Draw a line from a player (D)', function () { self.setTool('draw'); }, this.tool === 'draw'));
    tb.appendChild(b('Text', 'Add a text box: click the field, or click a player to tie it to him (T)', function () { self.setTool(self.tool === 'text' ? 'select' : 'text'); }, this.tool === 'text'));
    tb.appendChild(h('select', { title: 'What kind of line the draw tool makes', onchange: function () { self.drawKind = this.value; if (self.tool !== 'draw') self.setTool('draw'); } },
      Object.keys(KIND_NAMES).map(function (k) { return h('option', { value: k, selected: k === self.drawKind }, KIND_NAMES[k]); })));
    tb.appendChild(h('label', { 'class': 'chk', title: 'Round off hand-drawn lines' },
      h('input', { type: 'checkbox', checked: this.smoothDraw, onchange: function () { self.smoothDraw = this.checked; } }), 'Smooth'));
    tb.appendChild(h('span', { 'class': 'sep' }));
    tb.appendChild(b('Undo', 'Undo (Ctrl/Cmd+Z)', function () { self.undo(); }, false, !this.undoStack.length));
    tb.appendChild(b('Redo', 'Redo (Ctrl/Cmd+Shift+Z)', function () { self.redo(); }, false, !this.redoStack.length));
    tb.appendChild(h('span', { 'class': 'sep' }));
    tb.appendChild(b('Mirror', 'Flip the whole play left-right', function () { self.change(function () { SB.mirrorPlay(P); }); }));
    tb.appendChild(b(SB.settings.view === 'offense' ? 'View: offense' : 'View: defense', 'Offense view = offense at the bottom going up. Defense view = offense on top, like the formation sheets.', function () {
      SB.settings.view = SB.settings.view === 'offense' ? 'defense' : 'offense';
      SB.store.save();
      self.renderAll();
      self.onView();
    }));
    tb.appendChild(h('span', { 'class': 'sep' }));
    tb.appendChild(h('span', { 'class': 'small muted' }, 'Ball'));
    tb.appendChild(h('span', { 'class': 'seg' },
      b('Left hash', 'Ball on the hash on the left of the screen', function () { setHash(hashLeft); }, P.hash === hashLeft),
      b('Middle', 'Ball in the middle of the field', function () { setHash('M'); }, P.hash === 'M'),
      b('Right hash', 'Ball on the hash on the right of the screen', function () { setHash(hashRight); }, P.hash === hashRight)));
    tb.appendChild(h('span', { 'class': 'seg' },
      b('Run view', 'Short field window (good for runs)', function () { self.change(function () { P.depth = 'run'; }, true); }, P.depth !== 'pass'),
      b('Pass view', 'Tall field window (room for deep routes)', function () { self.change(function () { P.depth = 'pass'; }, true); }, P.depth === 'pass')));
    tb.appendChild(h('span', { 'class': 'sep' }));
    tb.appendChild(b('Grid', 'Faint 1-yard grid to line players up (not printed)', function () { SB.settings.grid = !SB.settings.grid; SB.store.save(); self.renderAll(); }, !!SB.settings.grid));
    tb.appendChild(b('Clear lines', 'Erase every line on this card (players stay)', function () {
      if (!P.assignments.length) return;
      self.change(function () { P.assignments = []; P.concept = null; });
      SB.toast('All lines cleared (Undo to bring them back)');
    }));
  };

  /* ---------------- tray ---------------- */
  Editor.prototype.renderTray = function () {
    var T = this.trayEl, self = this;
    if (!T || !this.play) return;
    T.innerHTML = '';
    T.classList.toggle('tall', !!this.trayTall);
    if (!this.traySide()) T.appendChild(h('button', { 'class': 'tray-grip', title: this.trayTall ? 'Make the tray smaller' : 'Pull the tray up (more room for routes and options)',
      onclick: function () { self.trayTall = !self.trayTall; self.renderTray(); } }, this.trayTall ? '▼ Smaller' : '▲ Bigger'));
    var a = this.sel.aid && this.assign(this.sel.aid);
    var p = this.sel.pid && this.player(this.sel.pid);
    var tx = this.sel.tid && this.text(this.sel.tid);
    if (tx) return this.trayText(T, tx);
    var df = this.sel.did && this.def(this.sel.did);
    if (df) return this.trayDef(T, df);
    if (a) return this.trayLine(T, a);
    if (p) return this.trayPlayer(T, p);
    T.appendChild(h('div', { 'class': 'hint', html:
      this.tool === 'text'
        ? '<b>Text tool:</b> click anywhere on the field to place a text box, or click a player to tie the box to him (it moves when he moves). Press <kbd>Esc</kbd> when done.'
        : this.tool === 'draw'
        ? '<b>Draw tool:</b> press on a player and drag to draw his line. Lift to finish. Press <kbd>Esc</kbd> or click <b>Select / move</b> when done.'
        : '<b>Click a player</b> to give him a route, block or QB action. <b>Drag a player</b> to move him (his lines move too). ' +
          (this.play.defense && this.play.defense.players.length ? '<b>Drag a defender</b> (open circle) to line him up where you want. ' : '') +
          '<b>Click a line</b> to change it: drag the yellow dots, click a small dot to add a bend. ' +
          '<kbd>Delete</kbd> removes the selected line. <kbd>Ctrl/Cmd+Z</kbd> undo.' }));
  };

  /* tray for a selected defender */
  Editor.prototype.trayDef = function (T, d) {
    var self = this, D = this.play.defense;
    T.appendChild(h('div', { 'class': 'head' },
      h('span', { 'class': 'title' }, 'Defender'), h('span', { 'class': 'muted small' }, ' (' + SB.frontName(D.front) + ' front) - drag him to move him.'),
      h('span', { style: { flex: 1 } }),
      h('button', { 'class': 'btn small warn', onclick: function () { self.deleteSel(); } }, 'Remove this defender'),
      h('button', { 'class': 'btn small', onclick: function () {
        self.change(function () { SB.placeDefense(self.play, D.front || 'base'); }); self.sel.did = null; self.renderAll();
      } }, 'Line up the whole front again'),
      h('button', { 'class': 'btn small', onclick: function () { self.select(null); } }, 'Done')));
  };

  /* tray for a selected text box */
  Editor.prototype.trayText = function (T, t) {
    var self = this, before = null;
    var owner = t.pid && this.player(t.pid);
    var ta = h('textarea', { rows: 3, placeholder: 'Type what you want: "Jet motion on first sound, mesh with QB"...', value: t.text || '',
      style: { width: '100%', minHeight: '64px', fontSize: '15px' },
      onfocus: function () { before = self.snap(); },
      oninput: function () { t.text = this.value; self.render(); },
      onchange: function () { if (before) { self.commit(before); before = self.snap(); } } });
    T.appendChild(h('div', { 'class': 'head' },
      h('span', { 'class': 'title' }, 'Text box' + (owner ? ' - tied to ' + (owner.label || owner.type) : '')),
      h('span', { 'class': 'small muted' }, 'Size'),
      h('span', { 'class': 'seg' }, [['s', 'Small'], ['m', 'Medium'], ['l', 'Large']].map(function (z) {
        return h('button', { 'class': 'btn small' + ((t.size || 'm') === z[0] ? ' on' : ''), onclick: function () { self.change(function () { t.size = z[0]; }, true); } }, z[1]);
      })),
      h('select', { title: 'Tie the box to a player so it moves with him', style: { width: 'auto', minHeight: '28px', padding: '2px 6px' }, onchange: function () {
        var v = this.value, pos = SB.textPos(self.play, t);
        self.change(function () {
          if (v) { var pl = self.player(v); t.pid = v; t.x = SB.round(pos.x - pl.x, 2); t.y = SB.round(pos.y - pl.y, 2); }
          else { delete t.pid; t.x = SB.round(pos.x, 2); t.y = SB.round(pos.y, 2); }
        }, true);
      } }, h('option', { value: '' }, 'Not tied to a player'),
        this.play.players.filter(function (p) { return p.type !== 'OL'; }).map(function (p) {
          return h('option', { value: p.id, selected: p.id === t.pid }, 'Tied to ' + (p.label || p.type));
        })),
      h('button', { 'class': 'btn small warn', onclick: function () { self.deleteSel(); } }, 'Delete box'),
      h('button', { 'class': 'btn small', onclick: function () { if (!t.text) { self.deleteSel(); } else self.select(null); } }, 'Done')));
    T.appendChild(ta);
    T.appendChild(h('div', { 'class': 'small muted', style: { marginTop: '4px' } }, 'Drag the box on the field to move it. Press Enter for a new line. Empty boxes are removed when you click Done.'));
  };

  function playerTitle(p) { return (p.label ? p.label + ' - ' : '') + (SB.TYPES[p.type] ? SB.TYPES[p.type].name : p.type); }

  Editor.prototype.trayPlayer = function (T, p) {
    var self = this;
    var head = h('div', { 'class': 'head' },
      h('span', { 'class': 'title' }, playerTitle(p)),
      h('label', { 'class': 'small muted' }, 'Label ',
        h('input', { type: 'text', value: p.label || '', style: { width: '52px', minHeight: '28px', padding: '2px 6px' }, maxlength: 3,
          onchange: function () { var v = this.value.trim().toUpperCase(); self.change(function () { p.label = v; p.customLabel = !!v; if (!v) SB.relabel(self.play, true); }, true); } })),
      p.type !== 'OL' && p.type !== 'QB' ? h('select', { title: 'Change position', style: { width: 'auto', minHeight: '28px', padding: '2px 6px' },
        onchange: function () { var v = this.value; self.change(function () { p.type = v; SB.relabel(self.play, true); }, true); } },
        ['WR', 'TE', 'RB', 'FB'].map(function (t) { return h('option', { value: t, selected: p.type === t }, SB.TYPES[t].name); })) : null,
      this.drawButtons(p),
      h('button', { 'class': 'btn small', title: 'Write exactly what he does (moves with him)', onclick: function () { self.addText(null, p.id); } }, '+ Text'),
      h('button', { 'class': 'btn small warn', onclick: function () { self.deleteSel(); } }, 'Clear his lines'),
      h('button', { 'class': 'btn small', onclick: function () { self.select(null); } }, 'Done'));
    T.appendChild(head);
    if (p.type === 'OL') T.appendChild(this.olChips(p));
    else if (p.type === 'QB') T.appendChild(this.qbChips(p));
    else {
      T.appendChild(this.routeChips(p));
      T.appendChild(this.otherChips(p));
    }
  };

  Editor.prototype.drawButtons = function (p) {
    var self = this;
    var kinds = p.type === 'OL' ? ['block'] : p.type === 'QB' ? ['ball', 'run'] : p.type === 'RB' || p.type === 'FB' ? ['run', 'route', 'block', 'motion'] : ['route', 'block', 'motion'];
    return h('span', { 'class': 'seg' }, kinds.map(function (k) {
      return h('button', { 'class': 'btn small' + (self.tool === 'draw' && self.drawKind === k ? ' on' : ''), title: 'Draw your own ' + KIND_NAMES[k].toLowerCase(),
        onclick: function () { self.setTool('draw', k); } }, 'Draw ' + KIND_NAMES[k].toLowerCase());
    }));
  };

  /* little picture of a route for the tray */
  Editor.prototype.routeIcon = function (p, def, flip) {
    var out = Math.abs(p.x) > 0.75 ? (p.x < 0 ? -1 : 1) : 1;
    if (flip) out = -out;
    var sx = out * this.screenRight(), sy = SB.settings.view === 'offense' ? -1 : 1;
    var pts = [[0, 0]].concat(def.pts).map(function (q) { return { x: q[0] * sx, y: q[1] * sy }; });
    var xs = pts.map(function (q) { return q.x; }), ys = pts.map(function (q) { return q.y; });
    var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs), y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
    var size = Math.max(x1 - x0, y1 - y0, 4) + 3;
    var cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    var vb = (cx - size / 2) + ' ' + (cy - size / 2) + ' ' + size + ' ' + size;
    var sw = size / 16;
    var line = def.curve && pts.length > 2 ? SB.smoothPath(pts) : SB.linePath(pts);
    var l = pts[pts.length - 1], pr = pts[pts.length - 2];
    var ang = Math.atan2(l.y - pr.y, l.x - pr.x), A = sw * 2.6;
    var endMark = def.block
      ? '<line x1="' + (l.x + Math.cos(ang + 1.57) * A) + '" y1="' + (l.y + Math.sin(ang + 1.57) * A) + '" x2="' + (l.x + Math.cos(ang - 1.57) * A) + '" y2="' + (l.y + Math.sin(ang - 1.57) * A) + '" stroke="#111827" stroke-width="' + sw + '"/>'
      : '<polygon fill="#111827" points="' + [[l.x + Math.cos(ang) * A, l.y + Math.sin(ang) * A], [l.x + Math.cos(ang + 2.4) * A, l.y + Math.sin(ang + 2.4) * A], [l.x + Math.cos(ang - 2.4) * A, l.y + Math.sin(ang - 2.4) * A]].map(function (q) { return q[0].toFixed(2) + ',' + q[1].toFixed(2); }).join(' ') + '"/>';
    var svg = '<svg viewBox="' + vb + '" xmlns="http://www.w3.org/2000/svg"><path d="' + line + '" fill="none" stroke="#111827" stroke-width="' + sw + '" stroke-linecap="round" stroke-linejoin="round"/>' +
      endMark + '<circle cx="0" cy="0" r="' + sw * 1.8 + '" fill="#dc2626"/></svg>';
    return h('span', { html: svg });
  };

  Editor.prototype.applyRoute = function (p, def) {
    var self = this;
    this.change(function () {
      var P = self.play;
      P.assignments = P.assignments.filter(function (a) { return !(a.pid === p.id && (a.kind === 'route' || a.kind === 'block' || a.kind === 'run')); });
      var pts = SB.routePoints(p, def, self.flipRoutes);
      var a = SB.newAssignment(p.id, def.block ? 'block' : 'route', pts, { smooth: !!def.curve });
      if (def.n != null) a.routeNum = def.n;
      a.routeName = def.name;
      P.assignments.push(a);
      self.sel.aid = null;
      self.growDepth(pts);
    }, true);
  };

  Editor.prototype.currentRouteName = function (p) {
    var a = SB.assignmentsFor(this.play, p.id).filter(function (x) { return x.routeName; })[0];
    return a ? a.routeName : null;
  };

  Editor.prototype.routeChips = function (p) {
    var self = this, cur = this.currentRouteName(p);
    var names = SB.settings.routeNames || {};
    var row = h('div', { 'class': 'chips' }, h('span', { 'class': 'grouplabel' }, 'Routes'));
    function chip(def, label, name) {
      return h('button', { 'class': 'chip' + (cur === def.name ? ' on' : ''), title: name, onclick: function () { self.applyRoute(p, def); } },
        self.routeIcon(p, def, self.flipRoutes), label != null ? h('span', { 'class': 'n' }, label) : null, h('span', { 'class': 'nm' }, name));
    }
    SB.ROUTES.forEach(function (r) { row.appendChild(chip(r, r.n, names[r.n] || r.name)); });
    if (this.showMore) SB.ROUTES_MORE.forEach(function (r) { row.appendChild(chip(r, null, r.name)); });
    row.appendChild(h('div', { style: { display: 'flex', flexDirection: 'column', gap: '4px', justifyContent: 'center' } },
      h('button', { 'class': 'btn small', onclick: function () { self.showMore = !self.showMore; self.renderTray(); } }, this.showMore ? 'Fewer routes' : 'More routes'),
      h('button', { 'class': 'btn small' + (this.flipRoutes ? ' on' : ''), title: 'Break the route the other way (in <-> out)', onclick: function () { self.flipRoutes = !self.flipRoutes; self.renderTray(); } }, 'Flip in/out')));
    return row;
  };

  /* ---- shared geometry for quick blocks / runs ---- */
  Editor.prototype.lineInfo = function () {
    var P = this.play.players;
    var line = P.filter(function (p) { return p.type === 'OL' || (p.type === 'TE' && p.y > -0.3 && Math.abs(p.x) < 7.5); }).sort(function (a, b) { return a.x - b.x; });
    var c = line.filter(function (p) { return p.center; })[0] || line[Math.floor(line.length / 2)];
    var ci = line.indexOf(c);
    return {
      line: line, c: c,
      at: function (D, k) { return line[ci + D * k]; },
      end: function (D) { return D > 0 ? line[line.length - 1] : line[0]; },
      gap: function (D, k) { // 1 = A gap, 2 = B, 3 = C
        var a = line[ci + D * (k - 1)], b = line[ci + D * k];
        var ax = a ? a.x : c.x, bx = b ? b.x : ax + D * 1.4;
        return (ax + bx) / 2;
      }
    };
  };
  function pt(x, y) { return { x: SB.round(x, 2), y: SB.round(y, 2) }; }

  Editor.prototype.addLine = function (p, kind, pts, extra, replaceKinds) {
    var self = this;
    this.change(function () {
      var P = self.play, rk = replaceKinds || [kind];
      P.assignments = P.assignments.filter(function (a) { return !(a.pid === p.id && rk.indexOf(a.kind) >= 0); });
      var a = SB.newAssignment(p.id, kind, pts, extra);
      P.assignments.push(a);
      self.sel.aid = null;
      self.growDepth(pts);
    }, true);
  };

  /* a row of option buttons; dir options get screen-left / screen-right arrows */
  Editor.prototype.optRow = function (label, items) {
    var self = this, sr = this.screenRight();
    var row = h('div', { 'class': 'chips', style: { marginTop: '6px' } }, h('span', { 'class': 'grouplabel' }, label));
    items.forEach(function (it) {
      if (it.dir) {
        row.appendChild(h('span', { 'class': 'seg' },
          h('button', { 'class': 'btn small', title: it.name + ' to the left of the screen', onclick: function () { it.fn(-sr); } }, '◀ ' + it.name),
          h('button', { 'class': 'btn small', title: it.name + ' to the right of the screen', onclick: function () { it.fn(sr); } }, it.name + ' ▶')));
      } else {
        row.appendChild(h('button', { 'class': 'btn small', title: it.title || it.name, onclick: function () { it.fn(); } }, it.name));
      }
    });
    return row;
  };

  Editor.prototype.olChips = function (p) {
    var self = this, L = this.lineInfo();
    function blk(pts, ex) { self.addLine(p, 'block', pts, ex, ['block']); }
    var wrap = h('div');
    wrap.appendChild(this.optRow('Blocks', [
      { name: 'Base', fn: function () { blk([pt(p.x, 1.1)]); } },
      { name: 'Zone', dir: 1, fn: function (D) { blk([pt(p.x + 0.7 * D, 1.1)]); } },
      { name: 'Down', dir: 1, fn: function (D) { blk([pt(p.x + 1.1 * D, 0.9)]); } },
      { name: 'Reach', dir: 1, fn: function (D) { blk([pt(p.x + 1.6 * D, 0.6)]); } },
      { name: 'Climb', dir: 1, fn: function (D) { blk([pt(p.x + 0.5 * D, 1.0), pt(p.x + 0.9 * D, 3.5)]); } }
    ]));
    wrap.appendChild(this.optRow('Pulls', [
      { name: 'Pull - kick out', dir: 1, fn: function (D) {
        var e = L.end(D), tx = (e && e !== p ? e.x : p.x + 3 * D) + 1.0 * D;
        blk([pt(p.x + 0.5 * D, -1.0), pt(tx - 0.6 * D, -0.9), pt(tx, 0.9)], { smooth: true });
      } },
      { name: 'Pull - wrap', dir: 1, fn: function (D) {
        var e = L.end(D), ex = e && e !== p ? e.x : p.x + 3 * D;
        blk([pt(p.x + 0.5 * D, -1.0), pt(ex - 0.5 * D, -1.0), pt(ex + 0.1 * D, 3.3)], { smooth: true });
      } },
      { name: 'Pass set', fn: function () { blk([pt(p.x, -0.9)]); } }
    ]));
    return wrap;
  };

  Editor.prototype.qbChips = function (p) {
    var self = this;
    var gun = p.y < -2.5;
    function ball(pts, ex) { self.addLine(p, 'ball', pts, ex, ['ball']); }
    function move(pts, ex) { self.addLine(p, 'run', pts, Object.assign({ end: 'arrow' }, ex || {}), ['run']); }
    var wrap = h('div');
    wrap.appendChild(this.optRow('Ball', [
      { name: 'Handoff', dir: 1, fn: function (D) { ball([pt(p.x + 1.3 * D, p.y - (gun ? 0 : 0.6))]); } },
      { name: 'Toss', dir: 1, fn: function (D) { ball([pt(p.x + 4.2 * D, p.y - 1.2)]); } },
      { name: 'Pitch', dir: 1, fn: function (D) { ball([pt(p.x + 3.0 * D, p.y - 2.2)]); } }
    ]));
    wrap.appendChild(this.optRow('QB moves', [
      { name: '3-step drop', fn: function () { move([pt(p.x, p.y - (gun ? 1.2 : 2.6))]); } },
      { name: '5-step drop', fn: function () { move([pt(p.x, p.y - (gun ? 2.2 : 4.6))]); } },
      { name: '7-step drop', fn: function () { move([pt(p.x, p.y - (gun ? 3.2 : 6.6))]); } },
      { name: 'Rollout', dir: 1, fn: function (D) { move([pt(p.x + 1.6 * D, p.y - 1.6), pt(p.x + 5.5 * D, p.y - 1.2), pt(p.x + 7.5 * D, p.y + 0.6)], { smooth: true }); } },
      { name: 'Keep / run', dir: 1, fn: function (D) { move([pt(p.x + 3.5 * D, Math.min(p.y + 2.5, -0.4)), pt(p.x + 5.5 * D, 5)], { smooth: true }); } },
      { name: 'Sneak', fn: function () { move([pt(p.x, 2.6)]); } }
    ]));
    return wrap;
  };

  Editor.prototype.otherChips = function (p) {
    var self = this, L = this.lineInfo();
    var back = p.type === 'RB' || p.type === 'FB';
    function blk(pts, ex) { self.addLine(p, 'block', pts, ex, ['block', 'route', 'run']); }
    function run(pts, ex) { self.addLine(p, 'run', pts, Object.assign({ smooth: true, end: 'arrow' }, ex || {}), ['run', 'route', 'block']); }
    var items = [];
    if (back) {
      items.push({ name: 'Dive', dir: 1, fn: function (D) { var g = L.gap(D, 1); run([pt(g, 0.8), pt(g + 0.2 * D, 6)]); } });
      items.push({ name: 'Off tackle', dir: 1, fn: function (D) { var g = L.gap(D, 3); run([pt(g - 0.4 * D, 0.8), pt(g + 0.5 * D, 6.5)]); } });
      items.push({ name: 'Sweep', dir: 1, fn: function (D) { var e = L.end(D); run([pt(p.x + 2.5 * D, p.y + 0.3), pt(e.x + 3.5 * D, -0.6), pt(e.x + 5 * D, 6)]); } });
      items.push({ name: 'Lead block', dir: 1, fn: function (D) { var g = L.gap(D, 2); blk([pt(g, 0.2), pt(g, 3.3)]); } });
      items.push({ name: 'Pass pro', title: 'Step up and block', fn: function () { blk([pt(p.x, Math.min(p.y + 1.6, -0.8))]); } });
    } else {
      items.push({ name: 'Stalk', title: 'Stalk block the man over him', fn: function () { blk([pt(p.x, (p.y < -0.3 ? p.y : 0) + 2.2)]); } });
      items.push({ name: 'Crack', dir: 1, title: 'Block down inside', fn: function (D) { blk([pt(p.x + 2.6 * D, 2.0)]); } });
      if (p.type === 'TE') {
        items.push({ name: 'Base', fn: function () { blk([pt(p.x, p.y + 1.1)]); } });
        items.push({ name: 'Down', dir: 1, fn: function (D) { blk([pt(p.x + 1.1 * D, p.y + 0.9)]); } });
        items.push({ name: 'Reach', dir: 1, fn: function (D) { blk([pt(p.x + 1.6 * D, p.y + 0.6)]); } });
      }
    }
    var wrap = h('div', {}, this.optRow(back ? 'Runs / blocks' : 'Blocks', items));
    wrap.appendChild(this.optRow('Motion', this.motionItems(p)));
    if (!back) wrap.appendChild(this.optRow('Split', this.splitItems(p)));
    return wrap;
  };

  /* motion presets: D = world direction the motion goes */
  Editor.prototype.motionItems = function (p) {
    var self = this;
    function mo(pts, smooth) { self.addLine(p, 'motion', pts, { smooth: !!smooth }, ['motion']); }
    var y0 = Math.min(p.y, -1.3) - 0.6;
    return [
      { name: 'Jet', dir: 1, title: 'Full speed across the formation at the snap', fn: function (D) { mo([pt(p.x + D * Math.max(4, Math.abs(p.x) * 1.4), y0)]); } },
      { name: 'Orbit', dir: 1, title: 'Loops behind the backfield to the other side', fn: function (D) {
        var dx = Math.sign(-p.x) === D ? Math.max(5, Math.abs(p.x) * 1.2) : 5;   // across the formation, or a short loop outside
        mo([pt(p.x + D * 1.2, -2.8), pt(p.x + D * dx * 0.5, -5.6), pt(p.x + D * dx, -3.4)], true);
      } },
      { name: 'Short', dir: 1, title: 'Short motion (3 yards) - in to a tighter split or out', fn: function (D) { mo([pt(p.x + D * 3, Math.min(p.y, -0.6) - 0.4)]); } },
      { name: 'Return', dir: 1, title: 'Starts in motion, then comes back', fn: function (D) {
        mo([pt(p.x + D * 4, y0), pt(p.x + D * 1, y0 - 0.5)], true);
      } },
      { name: 'Across', dir: 1, title: 'Motion all the way across to the same split on the other side', fn: function (D) {
        var tx = -p.x; if (Math.abs(tx - p.x) < 2) tx = p.x + D * 8;
        if (Math.sign(tx - p.x) !== D) return SB.toast('He is already on that side - use the other arrow');
        mo([pt(tx, y0)]);
      } }
    ];
  };

  /* receiver splits, measured on this card's field (hash matters for "numbers") */
  Editor.prototype.splitItems = function (p) {
    var self = this, P = this.play;
    var hashX = SB.FIELD.hashes[(SB.settings && SB.settings.hashStd) || 'HS'] || 8.9;
    var bx = P.hash === 'L' ? -hashX : P.hash === 'R' ? hashX : 0;
    var side = Math.abs(p.x) > 0.5 ? Math.sign(p.x) : 1;
    var line = P.players.filter(function (q) { return q.id !== p.id && (q.type === 'OL' || (q.type === 'TE' && q.y > -0.3)) && Math.sign(q.x) === side; });
    var edge = line.reduce(function (m, q) { return Math.max(m, Math.abs(q.x)); }, 3);
    function to(fieldOrBall, v) {
      return function () {
        var nx = fieldOrBall === 'field' ? v * side - bx : v * side;
        if (Math.abs(nx) < edge + 1.2) nx = (edge + 1.2) * side;
        var dx = SB.round(nx - p.x, 2);
        self.change(function () {
          p.x = SB.round(p.x + dx, 2);
          SB.assignmentsFor(P, p.id).forEach(function (a) { a.pts = a.pts.map(function (q) { return { x: SB.round(q.x + dx, 2), y: q.y }; }); });
        });
      };
    }
    var num = SB.FIELD.halfWidth - 9;   // top of the numbers, 9 yd from the sideline
    return [
      { name: 'Tight', title: 'About 2 yards outside the end man on the line', fn: to('ball', edge + 2.2) },
      { name: 'Slot', title: 'Halfway between the tackle and the numbers', fn: to('ball', edge + 5) },
      { name: 'Wide', title: 'Just inside the numbers', fn: to('field', num - 3) },
      { name: 'Numbers', title: 'On the numbers', fn: to('field', num) },
      { name: 'Sideline', title: 'Max split - 4 yards from the sideline', fn: to('field', SB.FIELD.halfWidth - 4) }
    ];
  };

  Editor.prototype.trayLine = function (T, a) {
    var self = this, p = this.player(a.pid);
    function set(fn) { self.change(fn, true); }
    function seg(label, opts, cur, fn) {
      return h('span', { 'class': 'small', style: { display: 'inline-flex', gap: '6px', alignItems: 'center' } }, label,
        h('span', { 'class': 'seg' }, opts.map(function (o) {
          return h('button', { 'class': 'btn small' + (cur === o[0] ? ' on' : ''), onclick: function () { set(function () { fn(o[0]); }); } }, o[1]);
        })));
    }
    T.appendChild(h('div', { 'class': 'head' },
      h('span', { 'class': 'title' }, (p ? playerTitle(p) + ': ' : '') + (a.routeName || KIND_NAMES[a.kind] || 'Line')),
      h('button', { 'class': 'btn small', onclick: function () { self.select(a.pid); } }, 'Back to player'),
      h('button', { 'class': 'btn small warn', onclick: function () { self.deleteSel(); } }, 'Delete line')));
    T.appendChild(h('div', { 'class': 'chips', style: { gap: '14px' } },
      seg('Type', Object.keys(KIND_NAMES).map(function (k) { return [k, KIND_NAMES[k]]; }), a.kind, function (v) {
        a.kind = v;
        if (v === 'block') a.end = 'block';
        else if (a.end === 'block') a.end = 'arrow';
        a.dash = v === 'motion' || v === 'ball';
        a.thin = v === 'ball';
      }),
      seg('End', [['arrow', 'Arrow'], ['block', 'Block T'], ['none', 'None']], a.end, function (v) { a.end = v; }),
      seg('Line', [[false, 'Solid'], [true, 'Dashed']], !!a.dash, function (v) { a.dash = v; }),
      seg('Shape', [[false, 'Straight'], [true, 'Curved']], !!a.smooth, function (v) { a.smooth = v; }),
      h('button', { 'class': 'btn small', title: 'Mirror this line around the player (in <-> out)', onclick: function () {
        set(function () { a.pts.forEach(function (q) { q.x = SB.round(2 * p.x - q.x, 2); }); });
      } }, 'Flip in/out')));
    var kindCol = SB.lineColor(Object.assign({}, a, { color: '' }));
    T.appendChild(h('div', { 'class': 'chips line-colors' },
      h('span', { 'class': 'small' }, 'Color'),
      h('button', { 'class': 'btn small' + (!a.color ? ' on' : ''), title: kindCol ? 'The color set in Settings for this kind of line' : 'The player\'s color',
        onclick: function () { set(function () { delete a.color; }); } }, kindCol ? 'Standard' : 'Auto'),
      SB.LINE_COLORS.map(function (c) {
        return h('button', { 'class': 'swatch' + (a.color === c[0] ? ' on' : ''), title: c[1], style: { background: c[0] },
          onclick: function () { set(function () { a.color = c[0]; }); } });
      })));
    T.appendChild(h('div', { 'class': 'hint' }, 'Drag the yellow dots to reshape. Click a small dot to add a bend. Drag the line itself to move it.'));
  };

})(window.SB = window.SB || {});
