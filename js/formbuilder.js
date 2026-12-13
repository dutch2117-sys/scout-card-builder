/* Scout Card Builder - Formations tab: the coach builds his own formations (data.formations).
   They are added to SB.FORMATIONS (group 'Our formations') so every formation menu, the Hudl name
   matching, the Run Book and the importer can use them. A formation stores the line and the
   eligibles near the line; the QB and the backs still come from the backfield menu.
   Stored like the sheet's formations: ol = [u], el = [[u, v, type, y]] (u = OL spacings, 1.6 yd). */
(function (SB) {
  'use strict';
  var h = SB.h;
  var GROUP = 'Our formations';
  var SHEET_GROUPS = SB.FORMATION_GROUPS.slice();
  var U = 1.6;                      // yards per OL spacing (SB.uToX)
  var BACK_DEPTH = -2.2;            // deeper than this = a back (comes from the backfield menu)

  SB.customFormations = function () { return (SB.store.data.formations || []); };

  /* put the coach's formations into the menus (call after loading / any change) */
  SB.syncFormations = function () {
    var mine = SB.customFormations();
    for (var i = SB.FORMATIONS.length - 1; i >= 0; i--) if (SB.FORMATIONS[i].custom) SB.FORMATIONS.splice(i, 1);
    mine.forEach(function (f) { SB.FORMATIONS.push(Object.assign({}, f, { group: GROUP, custom: true })); });
    SB.FORMATION_GROUPS.length = 0;
    if (mine.length) SB.FORMATION_GROUPS.push(GROUP);
    SHEET_GROUPS.forEach(function (g) { SB.FORMATION_GROUPS.push(g); });
  };

  function strOf(el) {
    var l = 0, r = 0;
    el.forEach(function (e) { if (e[0] < -0.2) l++; else if (e[0] > 0.2) r++; });
    return Math.max(l, r) + 'x' + Math.min(l, r);
  }

  /* a formation from the players on the draft card */
  function fromPlay(P, name, old) {
    var c = P.players.filter(function (p) { return p.center; })[0] || { x: 0 };
    var cx = c.x;
    var ol = P.players.filter(function (p) { return p.type === 'OL'; }).map(function (p) { return SB.round((p.x - cx) / U, 2); }).sort(function (a, b) { return a - b; });
    var el = P.players.filter(function (p) { return p.type !== 'OL' && p.type !== 'QB' && p.y >= BACK_DEPTH; })
      .sort(function (a, b) { return a.x - b.x; })
      .map(function (p) { var y = SB.round(p.y, 2); return [SB.round((p.x - cx) / U, 2), Math.abs(y) < 0.4 ? 0 : 1, p.type, Math.abs(y) < 0.4 ? 0 : y]; });
    var f = {
      id: old ? old.id : 'cf_' + SB.uid('f').replace(/^f_?/, ''),
      name: name, label: name, variant: '', str: strOf(el), ol: ol, olx: [], el: el,
      bf: P.backfield || 'uc1', created: old ? old.created : Date.now(), updated: Date.now()
    };
    if (old && old.createdBy) f.createdBy = old.createdBy;
    return f;
  }

  /* ---------------- page ---------------- */
  var root, ed, D = { draft: null, editing: null, dirty: false, start: '' };
  var FOR = null;   // { hudl: their Hudl name, back: tab to return to } while drawing one of their formations

  /* open the editor to draw their formation (from the Import page / Library / list below); saving matches it */
  SB.drawFormationFor = function (hudl, startId, back) {
    if (SB.app.tab === 'formations' && !SB.formationsLeaving()) return;
    root = root || SB.$('#tab-formations');
    D.draft = null;
    openDraft(null, startId || '', SB.hudlFormTitle(hudl), true);
    FOR = { hudl: hudl, back: back || SB.app.tab };
    SB.app.showTab('formations');
    if (SB.app.tab !== 'formations') { D.draft = null; FOR = null; }
  };
  function leaveDraft() {
    var back = FOR && FOR.back;
    D.draft = null; FOR = null;
    if (back && back !== 'formations') SB.app.showTab(back); else drawList();
  }

  SB.renderFormations = function (r) {
    root = r || root;
    if (D.draft) drawEditor(); else drawList();
  };
  SB.formationsEditing = function () { return !!D.draft; };
  SB.formationsLeaving = function () { return !(D.draft && D.dirty) || confirm('Leave without saving this formation?'); };

  function thumb(f) {
    var p = SB.newPlay(f.id, SB.fitBackfield ? SB.fitBackfield(f.id, f.bf || 'uc1') : (f.bf || 'uc1'));
    return SB.renderPlaySvg(p, { theme: 'light', view: SB.settings.view });
  }
  function cardsUsing(id) { return SB.store.plays().filter(function (p) { return p.formation === id; }); }

  function formationSelect(value, onchange, blankLabel) {
    return h('select', { onchange: function () { onchange(this.value); } },
      h('option', { value: '', selected: !value }, blankLabel),
      SB.FORMATION_GROUPS.map(function (g) {
        return h('optgroup', { label: g }, SB.FORMATIONS.filter(function (f) { return f.group === g; }).map(function (f) {
          return h('option', { value: f.id, selected: f.id === value }, SB.formationName(f) + '  (' + f.str + ')');
        }));
      }));
  }

  function drawList() {
    root.innerHTML = '';
    var mine = SB.customFormations();
    root.appendChild(h('div', { 'class': 'lib-filters' }, h('h2', { style: { margin: '0 12px 0 0' } }, 'Formations')));
    root.appendChild(h('p', { 'class': 'small muted', style: { maxWidth: '760px' } },
      'Build a formation once and it shows up in every formation menu - the Builder, the Run Book, and the Import screen (a Hudl formation with the same name is matched automatically). ' +
      'Line up the linemen and receivers; the QB and backs come from the backfield menu like always.'));
    var start = '';
    root.appendChild(h('div', { 'class': 'row fb-new' },
      h('span', { 'class': 'small' }, 'Start from'),
      formationSelect('', function (v) { start = v; }, 'Just the line (5 linemen)'),
      h('button', { 'class': 'btn primary', onclick: function () { openDraft(null, start); } }, '+ New formation')));

    var todo = SB.formationsToDraw ? SB.formationsToDraw() : [];
    if (todo.length) {
      root.appendChild(h('div', { 'class': 'need-draw' },
        h('h3', {}, 'Their formations you still need to draw (' + todo.length + ')'),
        h('p', { 'class': 'small muted' }, 'From your Hudl imports: these names don\'t match any formation yet. Draw one and it is matched on every import from now on.'),
        h('table', { 'class': 'tbl' }, h('tr', {}, h('th', {}, 'Hudl name'), h('th', {}, 'Opponent'), h('th', {}, 'Snaps'), h('th', {}, 'Runs'), h('th', {})),
          todo.map(function (t) {
            return h('tr', {}, h('td', {}, h('b', {}, t.name)), h('td', { 'class': 'small' }, t.opps.join(', ')), h('td', {}, t.snaps), h('td', {}, t.runs),
              h('td', {}, h('button', { 'class': 'btn small primary', onclick: function () { SB.drawFormationFor(t.name, '', 'formations'); } }, 'Draw it')));
          }))));
    }
    root.appendChild(h('h3', {}, 'Your formations'));
    if (!mine.length) root.appendChild(h('p', { 'class': 'small muted' }, 'None yet. Pick a starting point above (or just the line) and click + New formation.'));
    var grid = h('div', { 'class': 'cards' });
    mine.slice().sort(function (a, b) { return a.name.localeCompare(b.name); }).forEach(function (f) {
      var n = cardsUsing(f.id).length;
      grid.appendChild(h('div', { 'class': 'card' },
        h('div', { 'class': 'thumb', title: 'Change this formation', onclick: function () { openDraft(f); } }, thumb(f)),
        h('div', { 'class': 'meta' },
          h('div', { 'class': 'nm' }, f.name),
          h('div', { 'class': 'sub' }, f.str + ' · ' + n + ' card' + (n === 1 ? '' : 's')),
          f.createdBy ? h('div', { 'class': 'sub by' }, 'by ' + f.createdBy) : null),
        h('div', { 'class': 'acts' },
          h('button', { 'class': 'btn small primary', onclick: function () { openDraft(f); } }, 'Change'),
          h('button', { 'class': 'btn small', onclick: function () { openDraft(null, f.id, f.name + ' 2'); } }, 'Copy'),
          h('span', { style: { flex: 1 } }),
          h('button', { 'class': 'btn small warn', onclick: function () {
            if (!confirm('Delete the formation "' + f.name + '"?' + (n ? '\n' + n + ' card' + (n === 1 ? '' : 's') + ' use it. They keep their players and drawing, but will show "Deleted formation".' : ''))) return;
            SB.store.data.formations = SB.customFormations().filter(function (x) { return x.id !== f.id; });
            SB.syncFormations(); SB.store.save(true); drawList(); SB.toast('Deleted ' + f.name);
          } }, 'Delete'))));
    });
    root.appendChild(grid);
  }

  function openDraft(f, startId, name, noDraw) {
    var P;
    if (f) { P = SB.newPlay(f.id, f.bf || 'uc1'); P.name = f.name; }
    else {
      P = SB.newPlay(startId || '', '');
      if (!startId) { P.formation = ''; }
      else { var sf = SB.formationById(startId); P.backfield = SB.fitBackfield ? SB.fitBackfield(startId, sf.bf || 'uc1') : 'uc1'; SB.buildPlayers(P); }
      P.name = name || (startId ? SB.formationName(SB.formationById(startId)) + ' (mine)' : '');
      if (!P.players.some(function (p) { return p.type === 'QB'; })) {
        // the line-only card: add a QB under center so it looks like a formation
        P.players.push({ id: 'qb', type: 'QB', x: 0, y: -1, label: 'Q' });
        P.backfield = 'uc0';
      }
    }
    P.defense = null; P.assignments = [];
    D.draft = P; D.editing = f || null; D.dirty = !f;
    FOR = null;
    if (!noDraw) drawEditor();
  }

  function addPlayer(P, type) {
    var n = P.players.filter(function (p) { return p.type !== 'OL' && p.type !== 'QB'; });
    var l = n.filter(function (p) { return p.x < 0; }).length, r = n.filter(function (p) { return p.x > 0; }).length;
    var side = l <= r ? -1 : 1;
    var id = 'n' + SB.uid('p').slice(-5);
    if (type === 'OL') {
      var ol = P.players.filter(function (p) { return p.type === 'OL'; });
      var edge = ol.reduce(function (m, p) { return side < 0 ? Math.min(m, p.x) : Math.max(m, p.x); }, 0);
      P.players.push({ id: id, type: 'OL', x: SB.round(edge + side * U, 2), y: 0, label: '' });
      return;
    }
    if (type === 'TE') {
      var ol2 = P.players.filter(function (p) { return p.type === 'OL'; });
      var e2 = ol2.reduce(function (m, p) { return side < 0 ? Math.min(m, p.x) : Math.max(m, p.x); }, 0);
      P.players.push({ id: id, type: 'TE', x: SB.round(e2 + side * U, 2), y: 0, label: '' });
      return;
    }
    // receiver: outside the widest player on that side, off the ball if someone is on the line there
    var wide = n.filter(function (p) { return p.x * side > 0; }).reduce(function (m, p) { return Math.max(m, Math.abs(p.x)); }, 6);
    P.players.push({ id: id, type: 'WR', x: SB.round(side * Math.min(wide + 3, 19), 2), y: 0, label: '' });
  }

  function drawEditor() {
    var P = D.draft;
    root.innerHTML = '';
    var side = h('aside', { 'class': 'side' }), stage = h('div', { 'class': 'stage' });
    var fw = h('div', { 'class': 'field-wrap' }), hint = h('div', { 'class': 'tray' });
    stage.appendChild(fw); stage.appendChild(hint);
    root.appendChild(h('div', { 'class': 'builder fb-edit' }, side, stage));
    ed = new SB.Editor({ wrap: fw, tray: null, toolbar: null, onChange: function () { D.dirty = true; renderSide(); }, onView: renderSide });
    ed.renderTray = function () { renderHint(); };
    ed.setTool = function () { /* only moving players here: no draw / text tools */ };
    ed.load(P);
    renderHint();

    function change(fn) { ed.change(fn, true); D.dirty = true; renderSide(); }
    function renderHint() {
      var sel = ed.sel && ed.sel.pid && ed.player(ed.sel.pid);
      hint.innerHTML = '';
      if (sel) {
        var canGo = !sel.center && sel.type !== 'QB';
        hint.appendChild(h('div', { 'class': 'head' },
          h('span', { 'class': 'title' }, (sel.label || sel.type) + ' selected'),
          h('span', { 'class': 'small muted' }, 'Position'),
          h('span', { 'class': 'seg' }, [['WR', 'Receiver'], ['TE', 'Tight end'], ['RB', 'Back'], ['OL', 'Lineman']].map(function (t) {
            return h('button', { 'class': 'btn small' + (sel.type === t[0] ? ' on' : ''), disabled: sel.center || sel.type === 'QB', onclick: function () {
              change(function () { sel.type = t[0]; SB.relabel(P); });
            } }, t[1]);
          })),
          h('span', { style: { flex: 1 } }),
          canGo ? h('button', { 'class': 'btn small warn', onclick: function () {
            var id = sel.id;
            change(function () { P.players = P.players.filter(function (p) { return p.id !== id; }); SB.relabel(P); });
            ed.sel = { pid: null, aid: null }; ed.renderAll();
          } }, 'Remove him') : null,
          h('button', { 'class': 'btn small', onclick: function () { ed.select(null); } }, 'Done')));
        return;
      }
      hint.appendChild(h('div', { 'class': 'hint', html: '<b>Drag players</b> to line them up. <b>Click a player</b> to change his position or remove him. ' +
        'Players on the ball or just off it are saved with the formation; the QB and backs come from the backfield menu. <kbd>Ctrl/Cmd+Z</kbd> undo.' }));
    }

    function renderSide() {
      side.innerHTML = '';
      side.appendChild(h('button', { 'class': 'btn', style: { marginBottom: '8px' }, onclick: function () {
        if (D.dirty && !confirm('Leave without saving this formation?')) return;
        leaveDraft();
      } }, FOR && FOR.back === 'import' ? '◀ Back to Import' : FOR && FOR.back === 'library' ? '◀ Back to Library' : '◀ Formations'));
      if (FOR) side.appendChild(h('div', { 'class': 'info small need-draw', style: { marginBottom: '8px' } },
        'Drawing their ', h('b', {}, FOR.hudl), '. When you save, every snap Hudl calls "' + FOR.hudl + '" uses this formation - now and on future imports.'));
      side.appendChild(h('h3', {}, 'Name'));
      side.appendChild(h('div', { 'class': 'row' }, h('input', { type: 'text', value: P.name || '', placeholder: 'e.g. Doubles Stack (use their Hudl name to auto-match)',
        oninput: function () { P.name = this.value; D.dirty = true; } })));

      side.appendChild(h('h3', {}, 'Add players'));
      side.appendChild(h('div', { 'class': 'row', style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } },
        h('button', { 'class': 'btn small', onclick: function () { change(function () { addPlayer(P, 'WR'); SB.relabel(P); }); } }, '+ Receiver'),
        h('button', { 'class': 'btn small', onclick: function () { change(function () { addPlayer(P, 'TE'); SB.relabel(P); }); } }, '+ Tight end'),
        h('button', { 'class': 'btn small', onclick: function () { change(function () { addPlayer(P, 'OL'); SB.relabel(P); }); } }, '+ Lineman')));
      side.appendChild(h('div', { 'class': 'row', style: { marginTop: '6px' } },
        h('button', { 'class': 'btn small', onclick: function () { change(function () { SB.mirrorPlay(P); }); } }, 'Mirror (flip left-right)')));

      side.appendChild(h('h3', {}, 'Backfield'));
      side.appendChild(h('div', { 'class': 'row' }, h('select', { onchange: function () {
        var v = this.value;
        change(function () {
          // keep the line and receivers as drawn, swap the QB and backs
          var keep = P.players.filter(function (p) { return p.type !== 'QB' && !(p.y < BACK_DEPTH && p.type !== 'OL'); });
          var bf = SB.backfieldById(v);
          var add = [{ id: 'qb', type: 'QB', x: bf.qb[0], y: bf.qb[1], label: 'Q' }].concat(bf.backs.map(function (b, i) { return { id: 'b' + (i + 1), type: b[0], x: b[1], y: b[2], label: '' }; }));
          P.players = keep.filter(function (p) { return !/^b\d$/.test(p.id); }).concat(add);
          P.backfield = v; SB.relabel(P);
        });
      } }, SB.BACKFIELDS.map(function (b) { return h('option', { value: b.id, selected: b.id === P.backfield }, SB.backfieldLabel(b)); }))));
      side.appendChild(h('div', { 'class': 'small muted' }, 'Only for the picture and the default - every card can still pick its own backfield.'));

      var el = P.players.filter(function (p) { return p.type !== 'OL' && p.type !== 'QB' && p.y >= BACK_DEPTH; });
      var backs = P.players.filter(function (p) { return p.type !== 'OL' && p.type !== 'QB' && p.y < BACK_DEPTH; });
      var nOL = P.players.filter(function (p) { return p.type === 'OL'; }).length;
      var total = P.players.length;
      side.appendChild(h('div', { 'class': 'info small', style: { marginTop: '8px' } },
        nOL + ' linemen, ' + el.length + ' receivers / tight ends, ' + backs.length + ' back' + (backs.length === 1 ? '' : 's') + ' + QB', h('br'),
        'Strength ' + strOf(el.map(function (p) { return [p.x / U]; })),
        total !== 11 ? h('div', { style: { color: 'var(--bad)', fontWeight: 600 } }, total + ' players - add or remove to make 11') : null));

      side.appendChild(h('h3', {}, 'Save'));
      side.appendChild(h('button', { 'class': 'btn primary', style: { width: '100%' }, onclick: save }, D.editing ? 'Save changes' : 'Save formation'));
      side.appendChild(h('div', { 'class': 'savestate' + (D.dirty ? '' : ' ok') }, D.dirty ? 'Not saved yet' : '✓ Saved - it is in every formation menu'));
    }

    function save() {
      var name = String(P.name || '').trim();
      if (!name) { alert('Give the formation a name first.'); return; }
      var taken = SB.FORMATIONS.filter(function (f) { return SB.formationName(f).toLowerCase() === name.toLowerCase() && (!D.editing || f.id !== D.editing.id); })[0];
      if (taken) { alert('There is already a formation called "' + name + '". Pick another name.'); return; }
      if (!P.players.some(function (p) { return p.center; })) { alert('The formation needs a center.'); return; }
      var f = fromPlay(P, name, D.editing);
      var list = SB.customFormations();
      var i = list.findIndex(function (x) { return x.id === f.id; });
      if (i >= 0) list[i] = f; else list.push(f);
      SB.store.data.formations = list;
      SB.syncFormations();
      SB.store.save(true);
      D.editing = f; D.dirty = false;
      if (FOR) {
        // their Hudl name now means this formation (remembered for every future import)
        SB.matchHudlFormation(FOR.hudl, f.id);
        SB.store.save(true);
        SB.toast('Saved "' + name + '" - their ' + FOR.hudl + ' now matches it', 4000);
        leaveDraft();
        return;
      }
      var n = cardsUsing(f.id).length;
      SB.toast(n ? 'Saved. ' + n + ' card' + (n === 1 ? '' : 's') + ' already use it and keep their own players.' : 'Saved - "' + name + '" is now in every formation menu', 4000);
      renderSide();
    }
    renderSide();
  }
})(window.SB = window.SB || {});
