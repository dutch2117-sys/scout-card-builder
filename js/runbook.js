/* Scout Card Builder - Run Book: the coach draws each run concept once per formation (solid / flex);
   every card built later (Hudl import, Builder run buttons, practice scripts) uses that drawing. */
(function (SB) {
  'use strict';
  var h = SB.h;

  /* ---------------- data ----------------
     template { id, concept, formation, backfield, side: 'solid'|'flex'|'any', dir, players, assignments, depth, updated }
     side: solid = run toward the tight end / strength, flex = away, any = balanced formation (dir says which way it was drawn) */
  function list() {
    var d = SB.store.data;
    if (!Array.isArray(d.runbook)) d.runbook = [];
    return d.runbook;
  }
  SB.runbook = list;

  /* solid / flex / any for a play running toward dir */
  SB.runSide = function (play, dir) {
    var ts = SB.tightSide(play);
    return ts === 0 ? 'any' : (dir === ts ? 'solid' : 'flex');
  };
  function flipBf(bf) {
    var m = /^(.*)_(l|r)$/.exec(bf || '');
    return m ? m[1] + '_' + (m[2] === 'l' ? 'r' : 'l') : bf;
  }
  function sideName(s) { return s === 'solid' ? 'Solid (to the TE / strength)' : s === 'flex' ? 'Flex (away from strength)' : 'Balanced'; }
  SB.runSideName = sideName;

  /* would template t need mirroring to fit a play (players already built) running toward dir? */
  function needMirror(t, play, dir) {
    if (t.side === 'any') return t.dir !== dir;
    return SB.tightSide({ players: t.players }) !== SB.tightSide(play);
  }

  /* find the coach's drawing for this concept / formation / direction.
     opts.exact: the backfield must match too (Builder). Otherwise any backfield of that formation will do
     (Hudl leaves the backfield blank, so the coach's drawing wins). */
  SB.findRunTemplate = function (conceptId, play, dir, opts) {
    if (!conceptId || !play.formation) return null;
    var side = SB.runSide(play, dir);
    var c = list().filter(function (t) { return t.concept === conceptId && t.formation === play.formation && t.side === side; });
    var exact = c.filter(function (t) { return (needMirror(t, play, dir) ? flipBf(t.backfield) : t.backfield) === play.backfield; })[0];
    if (exact || (opts && opts.exact)) return exact || null;
    return c.sort(function (a, b) { return b.updated - a.updated; })[0] || null;
  };

  /* draw a run on a play: the Run Book drawing if there is one, otherwise the standard template.
     Returns true when the Run Book drawing was used. */
  SB.applyRun = function (play, conceptId, dir, opts) {
    opts = opts || {};
    if (!conceptId) return false;
    var t = SB.findRunTemplate(conceptId, play, dir, opts);
    if (!t) { SB.applyConcept(play, conceptId, dir, opts); return false; }
    var m = needMirror(t, play, dir);
    var hash = play.hash;
    play.players = SB.clone(t.players);
    play.assignments = SB.clone(t.assignments);
    play.backfield = t.backfield;
    play.depth = t.depth || play.depth;
    var c = SB.conceptById(conceptId);
    var tdir = t.side === 'any' ? t.dir : (t.side === 'solid' ? SB.tightSide({ players: t.players }) : -SB.tightSide({ players: t.players }));
    play.concept = { id: conceptId, dir: tdir, solid: null, abbr: '' };
    if (m) SB.mirrorPlay(play);          // flips players, lines, concept.dir and the backfield variant
    play.hash = hash;
    var info = SB.conceptAbbr(c, play, play.concept.dir);
    play.concept.solid = info.solid; play.concept.abbr = info.abbr; play.concept.runbook = t.id;
    SB.relabel(play, true);
    return true;
  };

  function saveTemplate(d) {
    var L = list();
    var t = L.filter(function (x) { return x.concept === d.concept.id && x.formation === d.formation && x.side === d.side && x.backfield === d.backfield; })[0];
    if (!t) { t = { id: SB.uid('rb') }; L.push(t); }
    t.concept = d.concept.id; t.formation = d.formation; t.backfield = d.backfield; t.side = d.side; t.dir = d.concept.dir;
    t.players = SB.clone(d.players); t.assignments = SB.clone(d.assignments); t.depth = d.depth; t.updated = Date.now(); delete t.edited;
    SB.store.save(true);
    return t;
  }

  /* cards already built that this drawing fits */
  function cardsFor(t) {
    return SB.store.plays().filter(function (p) {
      return p.concept && p.concept.id === t.concept && p.formation === t.formation && SB.runSide(p, p.concept.dir) === t.side;
    });
  }
  function updateCards(t) {
    var n = 0;
    cardsFor(t).forEach(function (p) {
      var keep = { hash: p.hash, dir: p.concept.dir };
      if (SB.applyRun(p, t.concept, keep.dir, {})) { p.hash = keep.hash; SB.store.savePlay(p); n++; }
    });
    return n;
  }

  /* runs the opponents really ran that have no drawing yet */
  function needed() {
    var out = {}, scout = SB.store.data.scout || {};
    Object.keys(scout).forEach(function (oid) {
      (scout[oid].snaps || []).forEach(function (s) {
        if (s.penalty || s.type !== 'run' || !s.form || !s.play) return;
        var fa = SB.formationAlias(s.form), cid = SB.playAlias(s.play).c;
        if (!fa || !fa.f || !cid || !SB.conceptById(cid)) return;
        var side = (s.str === 'L' || s.str === 'R') && (s.dir === 'L' || s.dir === 'R') ? (s.str === s.dir ? 'solid' : 'flex') : 'any';
        var k = cid + '|' + fa.f + '|' + side;
        var o = out[k] || (out[k] = { concept: cid, formation: fa.f, bf: fa.bf, side: side, snaps: 0, opps: {}, str: s.str, dir: s.dir });
        o.snaps++; o.opps[SB.store.opponentName(oid)] = 1;
      });
    });
    return Object.keys(out).map(function (k) { return out[k]; }).filter(function (o) {
      return !list().some(function (t) {
        return t.concept === o.concept && t.formation === o.formation && (t.side === o.side || t.side === 'any' || o.side === 'any');
      });
    }).sort(function (a, b) { return b.snaps - a.snaps; });
  }

  /* ---------------- UI ---------------- */
  var root, ed, R = { draft: null, dirty: false, filter: '' };

  SB.renderRunBook = function (r) {
    root = r || root;
    if (R.draft) drawEditor(); else drawList();
  };

  function thumb(p) { return SB.renderPlaySvg(p, { theme: 'light', view: SB.settings.view }); }
  function tplPlay(t) {
    return { formation: t.formation, backfield: t.backfield, hash: 'M', depth: t.depth || 'run', players: t.players, assignments: t.assignments, concept: { id: t.concept, dir: t.dir } };
  }
  function title(t) {
    var c = SB.conceptById(t.concept), f = SB.formationById(t.formation);
    return (c ? c.name : t.concept) + ' - ' + (f ? SB.formationName(f) : '');
  }

  function drawList() {
    root.innerHTML = '';
    var page = h('div', { 'class': 'rb' });
    root.appendChild(page);
    page.appendChild(h('div', { 'class': 'rb-top' },
      h('div', {}, h('h2', {}, 'Run Book'),
        h('p', { 'class': 'muted' }, 'Draw each run the way you want the scout team to run it, once for each formation. From then on, cards built from a Hudl import, the Builder\'s Run buttons and practice scripts all use your drawing. Solid (toward the tight end / strength) and flex (away) are drawn separately; left and right are flipped for you.')),
      h('button', { 'class': 'btn primary', onclick: function () { openDraft({ concept: 'power', formation: 'pro', backfield: 'uci', side: 'solid' }); } }, '+ Draw a run')));

    // ---- what their film says is missing
    var need = needed();
    if (need.length) {
      page.appendChild(h('h3', {}, 'Runs your opponents use that aren\'t drawn yet'));
      page.appendChild(h('table', { 'class': 'tbl' },
        h('thead', {}, h('tr', {}, h('th', {}, 'Run'), h('th', {}, 'Formation'), h('th', {}, 'Direction'), h('th', {}, 'Snaps'), h('th', {}, 'Opponent'), h('th', {}, ''))),
        h('tbody', {}, need.slice(0, 15).map(function (o) {
          var c = SB.conceptById(o.concept), f = SB.formationById(o.formation);
          return h('tr', {},
            h('td', {}, h('b', {}, c.name)), h('td', {}, SB.formationName(f)), h('td', {}, o.side === 'any' ? '-' : o.side),
            h('td', {}, o.snaps), h('td', { 'class': 'small' }, Object.keys(o.opps).join(', ')),
            h('td', {}, h('button', { 'class': 'btn small', onclick: function () { openDraft({ concept: o.concept, formation: o.formation, backfield: o.bf, side: o.side, str: o.str, dir: o.dir }); } }, 'Draw it')));
        }))));
      if (need.length > 15) page.appendChild(h('div', { 'class': 'small muted' }, '+ ' + (need.length - 15) + ' more with fewer snaps'));
    }

    // ---- saved drawings, by family
    var L = list();
    page.appendChild(h('h3', {}, 'Your drawings (' + L.length + ')'));
    if (!L.length) {
      page.appendChild(h('div', { 'class': 'empty' }, 'Nothing drawn yet. Click "+ Draw a run", or "Draw it" next to a run from the list above. The computer draws a starting version; fix the blocks and paths, then Save.'));
      return;
    }
    page.appendChild(h('div', { 'class': 'row', style: { maxWidth: '320px', margin: '0 0 10px' } },
      h('input', { type: 'search', placeholder: 'Search run or formation...', value: R.filter, oninput: function () { R.filter = this.value; drawGrid(); } })));
    var grid = h('div', {});
    page.appendChild(grid);
    function drawGrid() {
      grid.innerHTML = '';
      var q = R.filter.toLowerCase();
      SB.CONCEPT_FAMILIES.forEach(function (fam) {
        var items = L.filter(function (t) { var c = SB.conceptById(t.concept); return c && c.family === fam && (!q || title(t).toLowerCase().indexOf(q) >= 0); })
          .sort(function (a, b) { return title(a).localeCompare(title(b)) || a.side.localeCompare(b.side); });
        if (!items.length) return;
        grid.appendChild(h('div', { 'class': 'rb-fam' }, fam === 'Misc' ? 'Other' : fam));
        grid.appendChild(h('div', { 'class': 'rb-grid' }, items.map(function (t) {
          var n = cardsFor(t).length, bf = SB.backfieldById(t.backfield);
          return h('div', { 'class': 'rb-card' },
            h('div', { 'class': 'th', onclick: function () { openTemplate(t); } }, thumb(tplPlay(t))),
            h('b', {}, title(t)),
            h('div', { 'class': 'small muted' }, (t.side === 'any' ? 'Balanced' : t.side === 'solid' ? 'Solid' : 'Flex') + ' · ' + SB.backfieldLabel(bf)),
            h('div', { 'class': 'acts' },
              h('button', { 'class': 'btn small', onclick: function () { openTemplate(t); } }, 'Edit'),
              n ? h('button', { 'class': 'btn small', title: 'Redraw the cards you already have with this drawing (name, notes, hash and scouting numbers stay)', onclick: function () {
                if (!confirm('Redraw ' + n + ' card' + (n === 1 ? '' : 's') + ' with this drawing? Lines you changed by hand on those cards will be replaced.')) return;
                var k = updateCards(t); SB.toast('Updated ' + k + ' card' + (k === 1 ? '' : 's'));
              } }, 'Update ' + n + ' card' + (n === 1 ? '' : 's')) : null,
              h('button', { 'class': 'btn small warn', onclick: function () {
                if (!confirm('Delete the ' + title(t) + ' (' + t.side + ') drawing? Cards already built keep their lines.')) return;
                L.splice(L.indexOf(t), 1); SB.store.save(true); drawList();
              } }, 'Delete')));
        })));
      });
    }
    drawGrid();
  }

  /* ---- editing one drawing ---- */
  function openTemplate(t) {
    R.draft = SB.clone(tplPlay(t));
    R.draft.side = t.side; R.draft.backfield = t.backfield; R.dirty = false;
    drawEditor();
  }
  /* new drawing: build the formation, point it the right way, computer draws a start */
  function openDraft(o) {
    var p = SB.newPlay(o.formation, SB.fitBackfield ? SB.fitBackfield(o.formation, o.backfield || 'uci') : (o.backfield || 'uci'));
    if (o.str === 'L' || o.str === 'R') {           // face the strength the way they line up
      var ts = SB.tightSide(p), want = SB.signOfSide(o.str);
      if (ts && ts !== want) SB.mirrorPlay(p);
    }
    p.side = o.side || 'solid';
    var existing = list().filter(function (t) { return t.concept === o.concept && t.formation === p.formation && t.side === p.side; })[0];
    if (existing) { openTemplate(existing); return; }
    redraw(p, o.concept, o.dir);
    R.draft = p; R.dirty = true;
    drawEditor();
  }
  /* (re)draw the computer's version of the run for the draft's formation / side */
  function redraw(p, conceptId, hudlDir) {
    var ts = SB.tightSide(p), dir;
    if (ts === 0) { p.side = 'any'; dir = (hudlDir === 'L' || hudlDir === 'R') ? SB.signOfSide(hudlDir) : (p.concept && p.concept.dir) || SB.signOfSide('R'); }
    else { if (p.side === 'any') p.side = 'solid'; dir = p.side === 'solid' ? ts : -ts; }
    SB.applyConcept(p, conceptId, dir, { stalk: SB.settings.stalk });
  }

  function drawEditor() {
    var P = R.draft;
    root.innerHTML = '';
    var side = h('aside', { 'class': 'side' }), stage = h('div', { 'class': 'stage' });
    var tb = h('div', { 'class': 'toolbar' }), fw = h('div', { 'class': 'field-wrap' }), tray = h('div', { 'class': 'tray' });
    stage.appendChild(tb); stage.appendChild(fw); stage.appendChild(tray);
    root.appendChild(h('div', { 'class': 'builder rb-edit' }, side, stage));
    ed = new SB.Editor({ wrap: fw, tray: tray, toolbar: tb, onChange: function () { R.dirty = true; renderSide(); }, onView: renderSide });
    ed.load(P);

    function regen(fn) {
      var cid = P.concept && P.concept.id;
      fn();
      var existing = list().filter(function (t) { return t.concept === cid && t.formation === P.formation && t.side === P.side && t.backfield === P.backfield; })[0];
      if (existing && !R.dirty) { openTemplate(existing); return; }
      ed.change(function () { SB.buildPlayers(P); redraw(P, cid); });
      R.dirty = true; renderSide();
    }

    function renderSide() {
      side.innerHTML = '';
      var c = SB.conceptById(P.concept.id), ts = SB.tightSide(P);
      side.appendChild(h('button', { 'class': 'btn', style: { marginBottom: '8px' }, onclick: function () {
        if (R.dirty && !confirm('Leave without saving this drawing?')) return;
        R.draft = null; drawList();
      } }, '◀ Run Book'));
      side.appendChild(h('h3', {}, 'Run'));
      side.appendChild(h('div', { 'class': 'row' }, h('select', { onchange: function () { var v = this.value; regen(function () { P.concept.id = v; }); } },
        SB.CONCEPT_FAMILIES.map(function (fam) {
          return h('optgroup', { label: fam === 'Misc' ? 'Other' : fam }, SB.CONCEPTS.filter(function (x) { return x.family === fam; }).map(function (x) {
            return h('option', { value: x.id, selected: x.id === P.concept.id }, x.name);
          }));
        }))));
      side.appendChild(h('h3', {}, 'Formation'));
      side.appendChild(h('div', { 'class': 'row' }, h('select', { onchange: function () {
        var v = this.value; regen(function () { P.formation = v; P.backfield = SB.fitBackfield ? SB.fitBackfield(v, P.backfield) : P.backfield; });
      } }, SB.FORMATION_GROUPS.map(function (g) {
        return h('optgroup', { label: g }, SB.FORMATIONS.filter(function (f) { return f.group === g; }).map(function (f) {
          return h('option', { value: f.id, selected: f.id === P.formation }, SB.formationName(f) + '  (' + f.str + ')');
        }));
      }))));
      side.appendChild(h('div', { 'class': 'row' }, h('select', { onchange: function () { var v = this.value; regen(function () { P.backfield = v; }); } },
        SB.BACKFIELDS.map(function (b) { return h('option', { value: b.id, selected: b.id === P.backfield }, SB.backfieldLabel(b)); }))));
      side.appendChild(h('h3', {}, 'Direction'));
      if (ts === 0) {
        side.appendChild(h('div', { 'class': 'info small' }, 'Balanced formation - drawn one way, flipped for the other.'));
      } else {
        side.appendChild(h('div', { 'class': 'row' }, ['solid', 'flex'].map(function (s) {
          var info = SB.conceptAbbr(c, P, s === 'solid' ? ts : -ts);
          return h('button', { 'class': 'btn' + (P.side === s ? ' on' : ''), style: { flex: 1, flexDirection: 'column', gap: 0, lineHeight: 1.15 },
            onclick: function () { if (P.side !== s) regen(function () { P.side = s; }); } },
            h('span', {}, s === 'solid' ? 'Solid' : 'Flex'), h('span', { 'class': 'small muted' }, (s === 'solid' ? 'to strength' : 'away') + (info.abbr ? ' · ' + info.abbr : '')));
        })));
      }
      side.appendChild(h('div', { 'class': 'small muted', style: { margin: '4px 0 8px' } }, 'Drawn toward the ' + (SB.offSide(P.concept.dir) === 'R' ? 'right' : 'left') + '. Cards going the other way are flipped automatically.'));
      side.appendChild(h('button', { 'class': 'btn', style: { width: '100%' }, onclick: function () {
        if (!confirm('Throw away your changes and start from the computer\'s drawing?')) return;
        ed.change(function () { SB.buildPlayers(P); redraw(P, P.concept.id); }); R.dirty = true; renderSide();
      } }, 'Start over from the standard drawing'));

      side.appendChild(h('h3', {}, 'Save'));
      side.appendChild(h('button', { 'class': 'btn primary', style: { width: '100%' }, onclick: function () {
        var t = saveTemplate(P); R.dirty = false;
        var n = cardsFor(t).length;
        if (n && confirm('Saved. ' + n + ' card' + (n === 1 ? '' : 's') + ' you already built use this run and formation. Redraw ' + (n === 1 ? 'it' : 'them') + ' with this drawing now?\n(Name, notes, hash and scouting numbers stay.)')) { var k = updateCards(t); SB.toast('Saved - updated ' + k + ' card' + (k === 1 ? '' : 's')); }
        else SB.toast('Saved to the Run Book');
        renderSide();
      } }, 'Save to Run Book'));
      side.appendChild(h('div', { 'class': 'savestate' + (R.dirty ? '' : ' ok') }, R.dirty ? 'Not saved yet' : '✓ Saved in the Run Book'));
      side.appendChild(h('div', { 'class': 'small muted', style: { marginTop: '10px' } },
        'Click any player for his block, route or path, drag dots to bend lines, Draw for your own lines. Hash and window size don\'t matter here.'));
    }
    renderSide();
  }

  SB.runBookEditing = function () { return !!R.draft; };
  SB.runBookLeaving = function () { return !(R.draft && R.dirty) || confirm('Leave without saving this Run Book drawing?'); };
})(window.SB = window.SB || {});
