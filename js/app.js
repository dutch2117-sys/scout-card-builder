/* Scout Card Builder - app shell: tabs, builder side panel, settings */
(function (SB) {
  'use strict';
  var h = SB.h;
  var CUR_KEY = 'scoutCardBuilder.current';
  var app = SB.app = { play: null, tab: 'builder', conceptId: 'power' };

  /* ---------------- startup ---------------- */
  function start() {
    SB.store.load();
    app.editor = new SB.Editor({
      wrap: SB.$('#fieldWrap'), tray: SB.$('#tray'), toolbar: SB.$('#toolbar'),
      onChange: function () { autosave(); renderSide(); },
      onView: function () { renderSide(); }
    });
    SB.$$('#tabs button').forEach(function (b) { b.addEventListener('click', function () { app.showTab(b.getAttribute('data-tab')); }); });
    var last = null;
    try { last = localStorage.getItem(CUR_KEY); } catch (e) { /* ignore */ }
    if (last && SB.store.getPlay(last)) app.openPlay(last, true); else app.newPlay(true);
    var tabFromUrl = (location.hash || '').slice(1);
    app.showTab(['library', 'import', 'script', 'settings'].indexOf(tabFromUrl) >= 0 ? tabFromUrl : 'builder');
    teamLabel();
  }

  function teamLabel() { SB.$('#teamLabel').textContent = SB.settings.teamName || ''; }

  app.showTab = function (name) {
    app.tab = name;
    SB.$$('#tabs button').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-tab') === name); });
    SB.$$('main > .tab').forEach(function (s) { s.hidden = s.id !== 'tab-' + name; });
    if (name === 'builder') app.editor.render();
    if (name === 'library') SB.renderLibrary(SB.$('#tab-library'));
    if (name === 'settings') renderSettings(SB.$('#tab-settings'));
    if (name === 'import') SB.renderImport(SB.$('#tab-import'));
    if (name === 'script') SB.renderScripts(SB.$('#tab-script'));
    try { history.replaceState(null, '', name === 'builder' ? location.pathname : '#' + name); } catch (e) { /* file:// */ }
  };

  function renderComing(root, title, text) {
    root.innerHTML = '';
    root.appendChild(h('div', { 'class': 'form coming' }, h('h2', {}, title), h('p', {}, text), h('p', { 'class': 'muted' }, 'This part is being built next.')));
  }

  /* ---------------- current card ---------------- */
  app.newPlay = function (quiet) {
    var opp = app.play ? app.play.opponentId : '';
    var p = SB.newPlay('pro', 'uci', { opponentId: opp });
    SB.applyConcept(p, app.conceptId, SB.signOfSide('R'), { stalk: SB.settings.stalk });
    setPlay(p);
    if (!quiet) { app.showTab('builder'); SB.toast('New card'); }
  };
  app.openPlay = function (id, quiet) {
    var p = SB.store.getPlay(id);
    if (!p) return;
    setPlay(SB.clone(p));
    if (!quiet) app.showTab('builder');
  };
  app.showLibrary = function (oppId) { SB.libraryFilter({ opp: oppId || '' }); app.showTab('library'); };
  app.onDeleted = function (id) { if (app.play && app.play.id === id) app.newPlay(true); };
  function setPlay(p) {
    app.play = p;
    if (p.concept) app.conceptId = p.concept.id;
    try { localStorage.setItem(CUR_KEY, p.id); } catch (e) { /* ignore */ }
    app.editor.load(p);
    renderSide();
  }
  function isSaved() { return !!SB.store.getPlay(app.play.id); }

  /* cards save themselves on every change */
  function autosave() {
    SB.store.savePlay(app.play);
    try { localStorage.setItem(CUR_KEY, app.play.id); } catch (e) { /* ignore */ }
  }

  /* ---------------- builder side panel ---------------- */
  function renderSide() {
    var root = SB.$('#builderSide'), P = app.play, ed = app.editor;
    if (!P) return;
    var keep = document.activeElement && root.contains(document.activeElement) ? document.activeElement.getAttribute('data-k') : null;
    root.innerHTML = '';
    function change(fn) { ed.change(fn, true); }

    // ---- card
    root.appendChild(h('h3', {}, 'Card'));
    root.appendChild(h('div', { 'class': 'row' }, h('input', { type: 'text', 'data-k': 'name', placeholder: SB.autoName(P), value: P.name || '', title: 'Card name (leave blank to name it automatically)',
      onchange: function () { var v = this.value.trim(); change(function () { P.name = v; }); } })));
    var opps = SB.store.opponents();
    root.appendChild(h('div', { 'class': 'row' }, h('select', { 'data-k': 'opp', onchange: function () {
      var v = this.value;
      if (v === '__new') {
        var n = prompt('Opponent name');
        v = n ? SB.store.addOpponent(n) : P.opponentId;
      }
      change(function () { P.opponentId = v; });
    } },
      h('option', { value: '' }, '- Opponent -'),
      opps.map(function (o) { return h('option', { value: o.id, selected: o.id === P.opponentId }, o.name); }),
      h('option', { value: '__new' }, '+ New opponent...'))));

    // ---- formation
    root.appendChild(h('h3', {}, 'Formation'));
    root.appendChild(h('div', { 'class': 'row' }, h('select', { 'data-k': 'form', title: 'Formation (from your formation sheet)', onchange: function () {
      var v = this.value; rebuild(function () { P.formation = v; });
    } }, SB.FORMATION_GROUPS.map(function (g) {
      return h('optgroup', { label: g }, SB.FORMATIONS.filter(function (f) { return f.group === g; }).map(function (f) {
        return h('option', { value: f.id, selected: f.id === P.formation }, SB.formationName(f) + '  (' + f.str + ')');
      }));
    }))));
    root.appendChild(h('div', { 'class': 'row' }, h('select', { 'data-k': 'bf', title: 'Backfield set', onchange: function () {
      var v = this.value; rebuild(function () { P.backfield = v; });
    } }, SB.BACKFIELDS.map(function (b) { return h('option', { value: b.id, selected: b.id === P.backfield }, SB.backfieldLabel(b)); }))));
    var pers = SB.personnel(P), ts = SB.tightSide(P);
    root.appendChild(h('div', { 'class': 'info' },
      h('b', {}, pers.code + ' personnel'), ' · ', pers.rb + ' RB, ' + pers.te + ' TE, ' + pers.wr + ' WR', h('br'),
      'Strength: ', h('b', {}, ts === 0 ? 'balanced' : 'offense ' + (SB.offSide(ts) === 'R' ? 'right' : 'left')),
      P.players.length !== 11 ? h('div', { style: { color: 'var(--bad)', fontWeight: 600 } }, P.players.length + ' players on the field - pick a different backfield') : null));

    // ---- run concept
    root.appendChild(h('h3', {}, 'Run concept'));
    root.appendChild(h('div', { 'class': 'row' }, h('select', { 'data-k': 'concept', onchange: function () { app.conceptId = this.value; renderSide(); } },
      SB.CONCEPT_FAMILIES.map(function (fam) {
        return h('optgroup', { label: fam === 'Misc' ? 'Other (check these)' : fam }, SB.CONCEPTS.filter(function (c) { return c.family === fam; }).map(function (c) {
          return h('option', { value: c.id, selected: c.id === app.conceptId }, c.name);
        }));
      }))));
    var c = SB.conceptById(app.conceptId);
    function dirBtn(side) {
      var dir = SB.signOfSide(side), info = SB.conceptAbbr(c, P, dir);
      var tag = info.solid === true ? 'solid' : info.solid === false ? 'flex' : '';
      var on = P.concept && P.concept.id === c.id && P.concept.dir === dir;
      return h('button', { 'class': 'btn' + (on ? ' on' : ''), style: { flex: 1, flexDirection: 'column', gap: 0, lineHeight: 1.15, padding: '5px 4px' },
        title: 'Draw ' + c.name + ' to the offense\'s ' + (side === 'R' ? 'right' : 'left'),
        onclick: function () { change(function () { SB.applyConcept(P, c.id, dir, { stalk: SB.settings.stalk }); }); ed.select(null); } },
        h('span', {}, 'Run ' + (side === 'R' ? 'right' : 'left')),
        h('span', { 'class': 'small muted' }, [tag, info.abbr].filter(Boolean).join(' · ') || ' '));
    }
    // put the buttons in the same left/right order the coach sees on screen
    var leftFirst = (SB.signOfSide('L') * app.editor.screenRight()) < 0;
    root.appendChild(h('div', { 'class': 'row' }, leftFirst ? [dirBtn('L'), dirBtn('R')] : [dirBtn('R'), dirBtn('L')]));
    root.appendChild(h('label', { 'class': 'chk small' }, h('input', { type: 'checkbox', checked: SB.settings.stalk, onchange: function () { SB.settings.stalk = this.checked; SB.store.save(); } }), 'Receivers stalk block'));
    root.appendChild(h('div', { 'class': 'small muted', style: { marginTop: '4px' } },
      c && c.family === 'Misc' ? 'This template is a rough guess - check it against your sheet and fix the lines.' : 'The template is a starting point. Click any player or line to change it.'));
    if (P.concept) root.appendChild(h('div', { 'class': 'info', style: { marginTop: '6px' } }, 'On this card: ', h('b', {}, SB.conceptLabel(P)), P.concept.abbr ? ' (' + P.concept.abbr + ')' : ''));

    // ---- scouting numbers (from the Hudl import)
    if (P.stats && P.stats.line) {
      root.appendChild(h('h3', {}, 'Scouting'));
      root.appendChild(h('div', { 'class': 'info small' }, h('b', {}, P.stats.hudlPlay + ' from ' + P.stats.hudlForm), h('br'), P.stats.line));
    }

    // ---- notes
    root.appendChild(h('h3', {}, 'Notes for the card'));
    root.appendChild(h('div', { 'class': 'row' }, h('input', { type: 'text', 'data-k': 'tags', placeholder: 'Tags, e.g. short yardage, red zone', value: (P.tags || []).join(', '),
      onchange: function () { var v = this.value.split(',').map(function (s) { return s.trim(); }).filter(Boolean); change(function () { P.tags = v; }); } })));
    root.appendChild(h('textarea', { 'data-k': 'notes', placeholder: 'Coaching points for the scout team...', value: P.notes || '',
      onchange: function () { var v = this.value; change(function () { P.notes = v; }); } }));

    // ---- card actions
    root.appendChild(h('h3', {}, 'This card'));
    root.appendChild(h('div', { 'class': 'row', style: { flexWrap: 'wrap' } },
      h('button', { 'class': 'btn primary', onclick: function () { app.newPlay(); } }, '+ New card'),
      h('button', { 'class': 'btn', onclick: function () {
        autosave(); var cpy = SB.store.duplicatePlay(P.id); app.openPlay(cpy.id); SB.toast('Copied - you are now editing the copy');
      } }, 'Duplicate'),
      h('button', { 'class': 'btn', onclick: function () { SB.exportPng(P); } }, 'Save picture'),
      h('button', { 'class': 'btn', title: 'Print this card (one page)', onclick: function () { SB.printCards([P]); } }, 'Print'),
      h('button', { 'class': 'btn', title: 'Show full screen for the iPad / projector', onclick: function () { SB.present([P]); } }, 'Present')));
    root.appendChild(h('div', { 'class': 'savestate' + (isSaved() ? ' ok' : '') }, isSaved() ? '✓ Saved in this browser' : 'Saves automatically when you change something'));

    if (keep) { var k = root.querySelector('[data-k="' + keep + '"]'); if (k) k.focus(); }
  }

  /* formation / backfield change: rebuild players, redraw the concept if there was one */
  function rebuild(fn) {
    var P = app.play, ed = app.editor;
    var had = P.assignments.length, concept = P.concept;
    ed.change(function () {
      fn();
      SB.buildPlayers(P);
      if (concept) SB.applyConcept(P, concept.id, concept.dir, { stalk: SB.settings.stalk });
      else P.concept = null;
    });
    if (had && !concept) SB.toast('Lines were cleared for the new formation (Undo to go back)', 3200);
  }

  /* ---------------- settings ---------------- */
  function renderSettings(root) {
    var S = SB.settings;
    root.innerHTML = '';
    function save() { SB.store.save(); teamLabel(); }
    function field(label, input, help) {
      return h('div', { 'class': 'f' }, h('label', {}, label), input, help ? h('div', { 'class': 'help' }, help) : null);
    }
    function select(key, opts, after) {
      return h('select', { onchange: function () { S[key] = this.value; save(); if (after) after(); } },
        opts.map(function (o) { return h('option', { value: o[0], selected: S[key] === o[0] }, o[1]); }));
    }
    root.appendChild(h('div', { 'class': 'form' },
      h('h2', {}, 'Team'),
      field('Team name', h('input', { type: 'text', value: S.teamName, placeholder: 'Shows on printed cards', onchange: function () { S.teamName = this.value.trim(); save(); } })),
      field('Hash marks', select('hashStd', [['HS', 'High school (hashes 53\'4" apart)'], ['NCAA', 'College (40\' apart)'], ['NFL', 'NFL (18\'6" apart)']])),
      field('How plays are shown', select('view', [['offense', 'Offense view - offense at the bottom, play going up the page'], ['defense', 'Defense view - offense on top, like the formation sheets']], function () { app.editor.renderAll(); renderSide(); })),
      field('Offense\'s right on the formation sheets', select('sheetView', [['defense', 'Left side of the page (drawn from the defense\'s view)'], ['offense', 'Right side of the page (drawn from the offense\'s view)']], function () {
        if (app.play) { SB.relabel(app.play, true); app.editor.renderAll(); renderSide(); }
      }), 'Decides which tackle is LT/RT, which receiver is X/Z, and how "Right/Left" from Hudl is placed.'),
      field('Print color', select('printColor', [['bw', 'Black & white'], ['color', 'Color']])),
      field('Printed page', select('orientation', [['landscape', 'Landscape (sideways) - one card per page'], ['portrait', 'Portrait (tall) - one card per page']]))));

    var file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: function () {
      var f = this.files[0]; if (!f) return;
      var replace = confirm('OK = REPLACE everything in this browser with the backup.\nCancel = ADD the backup\'s cards to what you have.');
      var r = new FileReader();
      r.onload = function () {
        try {
          SB.store.importJSON(r.result, replace ? 'replace' : 'merge');
          SB.toast(replace ? 'Backup loaded' : 'Added ' + (SB.store.lastMergeCount || 0) + ' cards');
          renderSettings(root); teamLabel();
        } catch (e) { alert('Could not read that file: ' + e.message); }
      };
      r.readAsText(f);
    } });
    root.appendChild(h('div', { 'class': 'form' },
      h('h2', {}, 'Your data'),
      h('p', { 'class': 'small muted', style: { marginTop: 0 } }, 'Cards are saved in this browser only. Download a backup to move them to another computer or share with another coach. ' +
        SB.store.plays().length + ' cards, ' + SB.store.opponents().length + ' opponents saved.'),
      h('div', { 'class': 'row', style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
        h('button', { 'class': 'btn primary', onclick: function () { SB.store.downloadBackup(); } }, 'Download backup'),
        h('button', { 'class': 'btn', onclick: function () { file.click(); } }, 'Load a backup...'),
        h('button', { 'class': 'btn warn', onclick: function () {
          if (!confirm('Erase ALL cards, opponents and settings in this browser? Download a backup first if you might want them.')) return;
          if (!confirm('Really erase everything? This cannot be undone.')) return;
          SB.store.data = { plays: [] }; SB.store.importJSON(JSON.stringify({ plays: [] }), 'replace');
          app.newPlay(true); renderSettings(root); teamLabel();
        } }, 'Erase everything'), file)));
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})(window.SB = window.SB || {});
