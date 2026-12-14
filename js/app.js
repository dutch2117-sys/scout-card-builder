/* Scout Card Builder - app shell: tabs, builder side panel, settings */
(function (SB) {
  'use strict';
  var h = SB.h;
  var CUR_KEY = 'scoutCardBuilder.current';
  var app = SB.app = { play: null, tab: 'home', conceptId: 'power' };

  /* ---------------- startup ---------------- */
  function start() {
    if (SB.cloud) SB.cloud.init();   // may switch the store to the team playbook cache before it loads
    SB.store.load();
    SB.syncFormations();             // the coach's own formations into every menu
    app.editor = new SB.Editor({
      wrap: SB.$('#fieldWrap'), tray: SB.$('#tray'), toolbar: SB.$('#toolbar'),
      onChange: function () { autosave(); renderSide(); },
      onView: function () { renderSide(); }
    });
    SB.$$('#tabs button').forEach(function (b) { b.addEventListener('click', function () { app.showTab(b.getAttribute('data-tab')); }); });
    SB.$('.brand').addEventListener('click', function () { app.showTab('home'); });
    SB.$('#cloudBtn').addEventListener('click', function () {
      if (SB.cloud.state === 'signedOut') SB.cloud.signIn(); else app.showTab('settings');
    });
    SB.cloud && SB.cloud.updatePill();
    app.newPlay(true);               // the builder always starts with a blank card (saved cards are in the Library)
    var tabFromUrl = (location.hash || '').slice(1);
    app.showTab(['builder', 'library', 'runbook', 'formations', 'import', 'script', 'settings'].indexOf(tabFromUrl) >= 0 ? tabFromUrl : 'home');
    teamLabel();
  }

  function teamLabel() { SB.$('#teamLabel').textContent = SB.settings.teamName || ''; weekPicker(); }

  /* top bar: this week's opponent (shared with the staff) */
  function weekPicker() {
    var sel = SB.$('#weekSel');
    if (!sel) return;
    var wk = SB.thisWeek ? SB.thisWeek() : '';
    sel.innerHTML = '';
    sel.appendChild(h('option', { value: '' }, 'No opponent'));
    SB.store.opponents().forEach(function (o) { sel.appendChild(h('option', { value: o.id, selected: o.id === wk }, o.name)); });
    sel.value = wk;
    sel.parentNode.classList.toggle('set', !!wk);
    sel.onchange = function () {
      SB.setThisWeek(this.value);
      SB.toast(this.value ? 'This week: ' + SB.store.opponentName(this.value) : 'No opponent this week');
      redrawTab({ kinds: { week: 1 }, plays: {}, by: {} });
    };
  }
  app.weekPicker = weekPicker;

  /* another coach changed something (cloud.js), or the store switched between team / this computer */
  var lastEdit = 0, refreshWaiting = null;
  app.refresh = function (c) {
    SB.syncFormations();
    if (c.switched) {                      // different data set: start a fresh card
      if (app.play && !SB.store.getPlay(app.play.id)) app.newPlay(true);
      teamLabel();
    } else if (app.play && c.plays[app.play.id]) {
      var p = SB.store.getPlay(app.play.id);
      if (!p) SB.toast('Another coach deleted the card you have open. It will be saved again if you keep editing.', 6000);
      else if (Date.now() - lastEdit > 4000) { setPlay(SB.clone(p)); app.editor.render(); }
    }
    weekPicker();
    var who = Object.keys(c.by || {});
    if (who.length && !c.switched) SB.toast('Updated by ' + who.join(', '), 2500);
    redrawTab(c);
  };
  function redrawTab(c) {
    var y = window.scrollY;
    redrawTab2(c);
    if (window.scrollY !== y) window.scrollTo(0, y);   // keep the coach's place on the page
  }
  function redrawTab2(c) {
    var a = document.activeElement, t = app.tab;
    // don't pull the page out from under someone typing
    if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== 'checkbox' && a.closest('main')) {
      if (!refreshWaiting) { refreshWaiting = c; a.addEventListener('blur', function () { var w = refreshWaiting; refreshWaiting = null; setTimeout(function () { redrawTab(w); }, 50); }, { once: true }); }
      return;
    }
    if (t === 'home') renderHome(SB.$('#tab-home'));
    else if (t === 'library') SB.renderLibrary(SB.$('#tab-library'));
    else if (t === 'settings') renderSettings(SB.$('#tab-settings'));
    else if (t === 'script') SB.renderScripts(SB.$('#tab-script'));
    else if (t === 'runbook' && !SB.runBookEditing()) SB.renderRunBook(SB.$('#tab-runbook'));
    else if (t === 'formations' && !SB.formationsEditing()) SB.renderFormations(SB.$('#tab-formations'));
    else if (t === 'builder') renderSide();
    else if (t === 'import' && c.switched) SB.renderImport(SB.$('#tab-import'));
  }

  /* tell the other coaches which card / script this coach has open (cloud.js presence) */
  function tellEditing() {
    if (!SB.cloud || !SB.cloud.setEditing) return;
    var t = app.tab;
    SB.cloud.setEditing({
      play: t === 'builder' && app.play && SB.store.getPlay(app.play.id) ? app.play.id : '',
      script: t === 'script' && SB.currentScriptId ? SB.currentScriptId() || '' : ''
    });
  }
  app.tellEditing = tellEditing;
  app.showTab = function (name) {
    if (app.tab === 'runbook' && name !== 'runbook' && SB.runBookLeaving && !SB.runBookLeaving()) return;
    if (app.tab === 'formations' && name !== 'formations' && !SB.formationsLeaving()) return;
    app.tab = name;
    SB.$$('#tabs button').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-tab') === name); });
    SB.$$('main > .tab').forEach(function (s) { s.hidden = s.id !== 'tab-' + name; });
    if (name === 'home') renderHome(SB.$('#tab-home'));
    if (name === 'builder') app.editor.render();
    if (name === 'library') SB.renderLibrary(SB.$('#tab-library'));
    if (name === 'settings') renderSettings(SB.$('#tab-settings'));
    if (name === 'import') SB.renderImport(SB.$('#tab-import'));
    if (name === 'script') SB.renderScripts(SB.$('#tab-script'));
    if (name === 'runbook') SB.renderRunBook(SB.$('#tab-runbook'));
    if (name === 'formations') SB.renderFormations(SB.$('#tab-formations'));
    tellEditing();
    try { history.replaceState(null, '', name === 'home' ? location.pathname : '#' + name); } catch (e) { /* file:// */ }
    window.scrollTo(0, 0);
  };

  /* ---------------- home page ---------------- */
  function renderHome(root) {
    var S = SB.settings, plays = SB.store.plays(), opps = SB.store.opponents(), scripts = (SB.store.data.scripts || []);
    root.innerHTML = '';
    function tile(cls, title, text, go) {
      return h('button', { 'class': 'tile ' + cls, onclick: go }, h('b', {}, title), h('span', {}, text));
    }
    root.appendChild(h('div', { 'class': 'home' },
      h('div', { 'class': 'hero' },
        h('h1', {}, S.teamName ? S.teamName + ' Scout Cards' : 'Scout Card Builder'),
        h('p', {}, 'Build scout-team cards from your opponent\'s Hudl breakdown, then print them, show them on the iPad, or script practice.')),
      h('div', { 'class': 'tiles' },
        tile('main', 'Build a play', 'Start a new card from a blank line', function () { app.newPlay(true); app.showTab('builder'); }),
        tile('', 'Run Book', SB.runbook().length ? SB.runbook().length + ' runs drawn your way' : 'Draw each run once per formation - every card uses it', function () { app.showTab('runbook'); }),
        tile('', 'Formations', (SB.customFormations().length ? SB.customFormations().length + ' of your own + ' : '') + 'the 48 from your sheet - build new ones', function () { app.showTab('formations'); }),
        tile('', 'Import scout data', 'Load a Hudl export, see their tendencies, auto-build cards', function () { app.showTab('import'); }),
        tile('', 'Library', plays.length + ' card' + (plays.length === 1 ? '' : 's') + ', ' + opps.length + ' opponent' + (opps.length === 1 ? '' : 's'), function () { app.showTab('library'); }),
        tile('', 'Practice script', scripts.length ? scripts.length + ' script' + (scripts.length === 1 ? '' : 's') + ' - reps by period' : 'Periods and rep counts from their real tendencies', function () { app.showTab('script'); })),
      recent(plays),
      h('div', { 'class': 'steps' },
        h('h3', {}, 'Each week'),
        h('ol', {},
          h('li', {}, h('b', {}, 'Import'), ' the opponent\'s Hudl export (Excel or CSV).'),
          h('li', {}, h('b', {}, 'Build cards'), ' for their top runs - they come out in the formations they really use.'),
          h('li', {}, h('b', {}, 'Fix or draw'), ' anything in the Builder.'),
          h('li', {}, h('b', {}, 'Script practice'), ' - reps follow how often they run each play.'),
          h('li', {}, h('b', {}, 'Print or present'), ' the cards for the scout team.')),
        h('p', { 'class': 'small muted' }, 'Your cards are saved in this browser. Use Settings > Download backup to move them or share them with another coach.'))));
  }
  function recent(plays) {
    if (!plays.length) return null;
    var list = plays.slice().sort(function (a, b) { return (b.updated || 0) - (a.updated || 0); }).slice(0, 4);
    return h('div', { 'class': 'recent' }, h('h3', {}, 'Pick up where you left off'),
      h('div', { 'class': 'rgrid' }, list.map(function (p) {
        return h('button', { 'class': 'rcard', onclick: function () { app.openPlay(p.id); } },
          SB.renderPlaySvg(p, { theme: 'light', view: SB.settings.view }),
          h('b', {}, p.name || SB.autoName(p)),
          h('span', { 'class': 'small muted' }, SB.store.opponentName(p.opponentId) || ''));
      })));
  }

  function renderComing(root, title, text) {
    root.innerHTML = '';
    root.appendChild(h('div', { 'class': 'form coming' }, h('h2', {}, title), h('p', {}, text), h('p', { 'class': 'muted' }, 'This part is being built next.')));
  }

  /* ---------------- current card ---------------- */
  app.newPlay = function (quiet) {
    var opp = app.play && app.play.opponentId ? app.play.opponentId : (SB.thisWeek ? SB.thisWeek() : '');
    var p = SB.newPlay('', '', { opponentId: opp });   // blank: the 5 linemen only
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
    app.routeLeft = '';
    tellEditing();
    if (p.concept) app.conceptId = p.concept.id;
    try { localStorage.setItem(CUR_KEY, p.id); } catch (e) { /* ignore */ }
    app.editor.load(p);
    renderSide();
  }
  function isSaved() { return !!SB.store.getPlay(app.play.id); }

  /* cards save themselves on every change */
  function autosave() {
    lastEdit = Date.now();
    if (SB.cloud && SB.cloud.stillEditing) SB.cloud.stillEditing();
    if (app.play.stats) app.play.edited = true;   // Library badge: changed by hand after it was built
    SB.store.savePlay(app.play);
    tellEditing();   // a new card counts once it is saved
    try { localStorage.setItem(CUR_KEY, app.play.id); } catch (e) { /* ignore */ }
  }

  /* ---------------- builder side panel ---------------- */
  function renderSide() {
    var root = SB.$('#builderSide'), P = app.play, ed = app.editor;
    if (!P) return;
    var keep = document.activeElement && root.contains(document.activeElement) ? document.activeElement.getAttribute('data-k') : null;
    root.innerHTML = '';
    function change(fn) { ed.change(fn, true); }
    /* collapsible steps; what a coach opens / closes is remembered while the site is open */
    var base = root;
    app.secOpen = app.secOpen || {};
    function sec(key, title, hint, open) {
      if (key in app.secOpen) open = app.secOpen[key];
      var d = h('details', { 'class': 'sec', open: open ? true : null }, h('summary', {}, h('span', { 'class': 'sec-t' }, title), hint ? h('span', { 'class': 'sec-h' }, hint) : null));
      d.addEventListener('toggle', function () { app.secOpen[key] = d.open; });
      base.appendChild(d);
      root = d;
    }
    function endSec() { root = base; }

    // ---- another coach has this card open
    var others = SB.cloud && SB.cloud.editors ? SB.cloud.editors({ play: P.id }) : [];
    if (others.length) root.appendChild(h('div', { 'class': 'editing-warn' },
      h('b', {}, '✎ ' + others.map(function (o) { return o.name; }).join(', ') + (others.length === 1 ? ' has' : ' have') + ' this card open'),
      h('div', { 'class': 'small' }, 'If you both change it, the last save wins. To work on your own version, make a copy.'),
      h('button', { 'class': 'btn small', onclick: function () {
        var c = SB.store.duplicatePlay(P.id);
        if (c) { app.openPlay(c.id, true); SB.toast('Opened your own copy'); }
      } }, 'Make my own copy')));

    // ---- formation
    sec('form', '1. Formation', P.formation ? SB.formationName(SB.formationById(P.formation)) : 'start here', true);
    root.appendChild(h('div', { 'class': 'row' }, h('select', { 'data-k': 'form', title: 'Formation (from your formation sheet)', onchange: function () {
      var v = this.value; rebuild(function () {
        P.formation = v;
        if (v && !P.backfield) P.backfield = SB.fitBackfield ? SB.fitBackfield(v, 'uc1') : 'uc1';
      });
    } }, h('option', { value: '', selected: !P.formation }, '- Pick a formation -'), SB.FORMATION_GROUPS.map(function (g) {
      return h('optgroup', { label: g }, SB.FORMATIONS.filter(function (f) { return f.group === g; }).map(function (f) {
        return h('option', { value: f.id, selected: f.id === P.formation }, SB.formationName(f) + '  (' + f.str + ')');
      }));
    }))));
    if (!P.formation) {
      root.appendChild(h('div', { 'class': 'info' }, 'Only the line is on the field. Pick a formation to add the QB, backs and receivers.'));
    } else root.appendChild(h('div', { 'class': 'row' }, h('select', { 'data-k': 'bf', title: 'Backfield set', onchange: function () {
      var v = this.value; rebuild(function () { P.backfield = v; });
    } }, SB.BACKFIELDS.map(function (b) { return h('option', { value: b.id, selected: b.id === P.backfield }, SB.backfieldLabel(b)); }))));
    var pers = SB.personnel(P), ts = SB.tightSide(P);
    if (P.formation) root.appendChild(h('div', { 'class': 'info' },
      h('b', {}, pers.code + ' personnel'), ' · ', pers.rb + ' RB, ' + pers.te + ' TE, ' + pers.wr + ' WR', h('br'),
      'Strength: ', h('b', {}, ts === 0 ? 'balanced' : 'offense ' + (SB.offSide(ts) === 'R' ? 'right' : 'left')),
      P.players.length !== 11 ? h('div', { style: { color: 'var(--bad)', fontWeight: 600 } }, P.players.length + ' players on the field - pick a different backfield') : null));

    // ---- defense (defense.js)
    if (P.formation) {
      root.appendChild(h('h4', {}, 'Defense'));
      var cur = P.defense && P.defense.front || '';
      root.appendChild(h('div', { 'class': 'row seg def-seg' }, [['', 'None'], ['base', 'Base'], ['tiger', 'Tiger']].map(function (o) {
        return h('button', { 'class': 'btn small' + (cur === o[0] ? ' on' : ''), title: o[0] ? 'Line up our ' + o[1] + ' front against this formation' : 'No defense on this card',
          onclick: function () { change(function () { SB.placeDefense(P, o[0]); }); } }, o[1]);
      })));
      root.appendChild(h('div', { 'class': 'small muted' }, cur
        ? 'Open circles on the field. Drag any of them to line them up the way you want; click one to remove it or line the front up again.'
        : 'No defense shown on this card.'));
    }

    // ---- run concept
    var isPass = P.depth === 'pass' || (P.stats && P.stats.type === 'pass') || !!P.pass;
    sec('run', '2. Run', P.concept ? SB.conceptLabel(P) : 'blocking + ball carrier', !!P.formation && !isPass);
    if (!P.formation) root.appendChild(h('div', { 'class': 'small muted' }, 'Pick a formation first, then a run concept draws the blocking and the run for you.'));
    else runConcept();
    function runConcept() {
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
        onclick: function () {
          var used = false;
          change(function () { used = SB.applyRun(P, c.id, dir, { stalk: SB.settings.stalk, exact: true }); });
          ed.select(null);
          if (used) SB.toast('Drawn from your Run Book');
        } },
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
    }

    // ---- pass: type routes + pass concepts
    sec('pass', '2. Pass', P.pass ? P.pass.name : 'type routes or a concept', !!P.formation && isPass);
    if (!P.formation) root.appendChild(h('div', { 'class': 'small muted' }, 'Pick a formation first.'));
    else passSection();
    function passSection() {
      var box = h('input', { type: 'text', 'data-k': 'routes', placeholder: 'Type routes: X8 Z9 Y6 H1', value: app.routeLeft || '',
        title: 'A player letter and a route number (0-9) or name: X8, Z go, Y stick, R swing',
        onkeydown: function (e) { if (e.key === 'Enter') { e.preventDefault(); typeRoutes(this); } } });
      root.appendChild(h('div', { 'class': 'row', style: { display: 'flex', gap: '6px' } }, box,
        h('button', { 'class': 'btn primary', onclick: function () { typeRoutes(box); } }, 'Draw')));
      var names = SB.settings.routeNames || {};
      root.appendChild(h('div', { 'class': 'small muted route-key' },
        SB.ROUTES.map(function (r) { return h('span', {}, h('b', {}, r.n), ' ' + (names[r.n] || r.name)); }),
        h('div', {}, 'Names work too: Z go, Y stick, H drag, R swing. Or click a receiver and press 0-9.')));
      function typeRoutes(inp) {
        var t = inp.value, res = null;
        if (!t.trim()) return;
        change(function () { res = SB.applyRouteText(P, t); });
        ed.select(null);
        if (res.bad.length) SB.toast('Could not read: ' + res.bad.join(', ') + (res.done.length ? ' (drew ' + res.done.length + ')' : '') + '. Use a player letter (' +
          P.players.filter(function (p) { return p.type !== 'OL' && p.type !== 'QB' && p.label; }).map(function (p) { return p.label; }).join(' ') + ') and a route.', 6000);
        else SB.toast('Drew ' + res.done.join(', '));
        app.routeLeft = res.bad.length ? res.bad.join(' ') : '';
        var nb = SB.$('[data-k="routes"]'); if (nb) nb.value = app.routeLeft;
      }

      var pc = SB.passConceptById(app.passId) || SB.PASS_CONCEPTS[0];
      root.appendChild(h('div', { 'class': 'row', style: { marginTop: '8px' } }, h('select', { 'data-k': 'pass', onchange: function () { app.passId = this.value; renderSide(); } },
        SB.PASS_CONCEPTS.map(function (c) { return h('option', { value: c.id, selected: c.id === pc.id }, c.name + ' - ' + c.note); }))));
      var sr = ed.screenRight();
      function go(sx) {
        return function () {
          var n = 0;
          change(function () { n = SB.applyPassConcept(P, pc.id, sx); });
          ed.select(null);
          SB.toast(n ? pc.name + ': drew ' + n + ' route' + (n === 1 ? '' : 's') : 'No receivers on that side');
        };
      }
      root.appendChild(h('div', { 'class': 'row', style: { display: 'flex', gap: '6px' } },
        pc.both ? h('button', { 'class': 'btn', style: { flex: 1 }, onclick: go(0) }, pc.name + ' - both sides') : [
          h('button', { 'class': 'btn', style: { flex: 1 }, title: pc.name + ' to the receivers on the left of the screen', onclick: go(-sr) }, '◀ Left side'),
          h('button', { 'class': 'btn', style: { flex: 1 }, title: pc.name + ' to the receivers on the right of the screen', onclick: go(sr) }, 'Right side ▶')]));
      root.appendChild(h('div', { 'class': 'small muted' }, 'Receivers are counted from the outside: #1 is the widest. Change any route by clicking the player.'));
    }

    // ---- 3. details: name, opponent, scouting numbers, notes
    sec('details', '3. Details', (P.opponentId ? SB.store.opponentName(P.opponentId) : 'name, opponent') + ' · notes', false);
    // ---- card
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

    // ---- scouting numbers (from the Hudl import)
    if (P.stats && P.stats.line) {
      root.appendChild(h('h4', {}, 'Scouting'));
      root.appendChild(h('div', { 'class': 'info small' }, h('b', {}, P.stats.hudlPlay + ' from ' + P.stats.hudlForm), h('br'), P.stats.line));
    }

    // ---- notes
    root.appendChild(h('h4', {}, 'Notes for the card'));
    root.appendChild(h('div', { 'class': 'row' }, h('input', { type: 'text', 'data-k': 'tags', placeholder: 'Tags, e.g. short yardage, red zone', value: (P.tags || []).join(', '),
      onchange: function () { var v = this.value.split(',').map(function (s) { return s.trim(); }).filter(Boolean); change(function () { P.tags = v; }); } })));
    root.appendChild(h('textarea', { 'data-k': 'notes', placeholder: 'Coaching points for the scout team...', value: P.notes || '',
      onchange: function () { var v = this.value; change(function () { P.notes = v; }); } }));

    // ---- card actions
    endSec();
    root.appendChild(h('h3', {}, 'This card'));
    root.appendChild(h('div', { 'class': 'row', style: { flexWrap: 'wrap' } },
      h('button', { 'class': 'btn primary', onclick: function () { app.newPlay(); } }, '+ New card'),
      h('button', { 'class': 'btn', onclick: function () {
        autosave(); var cpy = SB.store.duplicatePlay(P.id); app.openPlay(cpy.id); SB.toast('Copied - you are now editing the copy');
      } }, 'Duplicate'),
      h('button', { 'class': 'btn', title: 'Copy this card\'s routes and motions (by player letter) to put on other cards', onclick: function () {
        var c = SB.copyRoutes(P);
        SB.toast(c.items.length ? 'Copied ' + c.items.length + ' route' + (c.items.length === 1 ? '' : 's') + ' - open another card and click Paste routes, or paste on many cards from the Library' : 'No routes on this card to copy');
        renderSide();
      } }, 'Copy routes'),
      SB.routeClip() && SB.routeClip().items.length ? h('button', { 'class': 'btn', title: 'Routes copied from ' + SB.routeClip().from, onclick: function () {
        var r = null; change(function () { r = SB.pasteRoutes(P, SB.routeClip()); });
        SB.toast('Pasted ' + r.n + ' route' + (r.n === 1 ? '' : 's') + (r.missing.length ? ' - no ' + r.missing.join(', ') + ' on this card' : ''), 5000);
      } }, 'Paste routes') : null,
      h('button', { 'class': 'btn', onclick: function () { SB.exportPng(P); } }, 'Save picture'),
      h('button', { 'class': 'btn', title: 'Print this card (one page)', onclick: function () { SB.printCards([P]); } }, 'Print'),
      h('button', { 'class': 'btn', title: 'Show full screen for the iPad / projector', onclick: function () { SB.present([P]); } }, 'Present')));
    root.appendChild(h('div', { 'class': 'savestate' + (isSaved() ? ' ok' : '') }, isSaved() ? '✓ Saved in this browser' : 'Saves automatically when you change something'));

    if (keep) { var k = base.querySelector('[data-k="' + keep + '"]'); if (k) k.focus(); }
  }

  /* formation / backfield change: rebuild players, redraw the concept if there was one */
  function rebuild(fn) {
    var P = app.play, ed = app.editor;
    var had = P.assignments.length, concept = P.concept;
    ed.change(function () {
      fn();
      SB.buildPlayers(P);
      if (concept) SB.applyRun(P, concept.id, concept.dir, { stalk: SB.settings.stalk, exact: true });
      else P.concept = null;
      if (P.defense === undefined) SB.defaultDefense(P);   // first formation on a new card
      else SB.refitDefense(P);                             // line the front up on the new formation
    });
    if (had && !concept) SB.toast('Lines were cleared for the new formation (Undo to go back)', 3200);
  }

  /* ---------------- team playbook (cloud.js) ---------------- */
  function teamSection(root) {
    var C = SB.cloud, box = h('div', { 'class': 'form team-box' }, h('h2', {}, 'Team playbook (shared with your staff)'));
    function p(t, cls) { box.appendChild(h('p', { 'class': cls || 'small' }, t)); }
    function btns() { box.appendChild(h('div', { 'class': 'row', style: { display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' } }, [].slice.call(arguments))); }
    var st = C ? C.state : 'off';
    if (st === 'off') {
      p(SB.FIREBASE_CONFIG ? 'Open the site from its web address (not a file on this computer) to use the team playbook.'
        : 'Sharing between coaches is not switched on for this site yet. Cards stay in this browser.', 'small muted');
      return box;
    }
    if (st === 'signedOut') {
      p('Sign in with Google to work in the team playbook. Every coach on the team list sees the same cards, scripts, Run Book and scout data, and changes show up on everyone\'s screen within seconds.');
      btns(h('button', { 'class': 'btn primary', onclick: function () { C.signIn(); } }, 'Sign in with Google'));
      return box;
    }
    if (st === 'denied') {
      p('You are signed in as ' + C.user.email + ', but that email is not on the team list yet. Ask the head coach to add it here in Settings, then reload the page.', 'small warnbox');
      btns(h('button', { 'class': 'btn', onclick: function () { C.signOut(); } }, 'Sign out / use another account'));
      return box;
    }
    if (st === 'error') {
      p('Can\'t reach the team playbook right now (no internet?). You are seeing the cards last saved on this computer. Reload the page when you are back online.', 'small warnbox');
      return box;
    }
    if (st !== 'ready') { p('Connecting to the team playbook...', 'small muted'); return box; }

    p('Signed in as ' + (C.user.name ? C.user.name + ' (' + C.user.email + ')' : C.user.email) + (C.role === 'head' ? ' - head coach' : ' - coach') + '. Everything you build is saved to the team playbook.');
    btns(h('button', { 'class': 'btn', onclick: function () { C.signOut(); } }, 'Sign out'));

    var lc = C.localCounts();
    if (lc.plays || lc.scripts || lc.runbook) {
      box.appendChild(h('h3', {}, 'Cards made on this computer before signing in'));
      p([lc.plays && lc.plays + ' card' + (lc.plays === 1 ? '' : 's'), lc.scripts && lc.scripts + ' script' + (lc.scripts === 1 ? '' : 's'), lc.runbook && lc.runbook + ' Run Book drawing' + (lc.runbook === 1 ? '' : 's')].filter(Boolean).join(', ') +
        ' saved in this browser only (made before you signed in). Copy them into the team playbook so the staff can see them.', 'small muted');
      btns(h('button', { 'class': 'btn primary', onclick: function () {
        var n = C.copyLocalToTeam();
        SB.toast(n ? 'Copied ' + n + ' card' + (n === 1 ? '' : 's') + ' to the team playbook' : 'Everything was already in the team playbook');
        renderSettings(root);
      } }, 'Copy to the team playbook'));
    }

    // who is on the site right now
    var on = C.online ? C.online() : [];
    if (on.length) box.appendChild(h('div', { 'class': 'small', style: { margin: '8px 0' } }, h('b', {}, 'On the site now: '),
      on.map(function (p) { return p.name || p.email; }).join(', ')));

    // team list
    var T = C.team || { admins: [], coaches: [] };
    box.appendChild(h('h3', {}, 'Coaches on the team list'));
    var list = h('ul', { 'class': 'team-list' });
    function row(email, head) {
      list.appendChild(h('li', {}, h('span', {}, email), h('span', { 'class': 'muted small' }, head ? ' head coach' : ''),
        C.role === 'head' && email !== C.user.email ? h('button', { 'class': 'btn small', onclick: function () {
          if (!confirm('Remove ' + email + ' from the team list? They will no longer see or change the team\'s cards.')) return;
          var n = { admins: (T.admins || []).filter(function (x) { return x !== email; }), coaches: (T.coaches || []).filter(function (x) { return x !== email; }) };
          C.setTeamList(n).then(function () { SB.toast('Removed ' + email); }, function (e) { alert('Could not change the list: ' + (e.code || e.message)); });
        } }, 'Remove') : null));
    }
    (T.admins || []).forEach(function (e) { row(e, true); });
    (T.coaches || []).forEach(function (e) { if ((T.admins || []).indexOf(e) < 0) row(e, false); });
    box.appendChild(list);
    if (C.role === 'head') {
      var inp = h('input', { type: 'email', placeholder: 'coach@school.org (the Google account they sign in with)', style: { flex: '1', minWidth: '240px' } });
      var asHead = h('input', { type: 'checkbox' });
      function add() {
        var e = inp.value.trim().toLowerCase();
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) { alert('Type the coach\'s full email address.'); return; }
        var n = { admins: (T.admins || []).slice(), coaches: (T.coaches || []).slice() };
        if (asHead.checked) { if (n.admins.indexOf(e) < 0) n.admins.push(e); }
        else if (n.coaches.indexOf(e) < 0 && n.admins.indexOf(e) < 0) n.coaches.push(e);
        C.setTeamList(n).then(function () { SB.toast('Added ' + e + ' - they can sign in now'); }, function (er) { alert('Could not change the list: ' + (er.code || er.message)); });
      }
      inp.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') add(); });
      btns(inp, h('button', { 'class': 'btn primary', onclick: add }, '+ Add coach'));
      btns(h('label', { 'class': 'small' }, asHead, ' Also lets them add and remove coaches (head coach)'));
    } else p('Only a head coach can add or remove coaches.', 'small muted');

    // recently deleted
    box.appendChild(h('div', { 'class': 'small muted', style: { margin: '10px 0' } },
      'The site only downloads what changed since your last visit (and everything once a week). If something looks out of date: ',
      h('button', { 'class': 'btn small', onclick: function () { C.reloadAll(); SB.toast('Reloading the whole team playbook...'); } }, 'Reload everything')));
    box.appendChild(h('h3', {}, 'Recently deleted'));
    var tr = h('div', {}, h('button', { 'class': 'btn small', onclick: function () {
      tr.innerHTML = 'Loading...';
      C.trashList().then(function (items) {
        tr.innerHTML = '';
        if (!items.length) { tr.appendChild(h('p', { 'class': 'small muted' }, 'Nothing deleted yet.')); return; }
        var names = { plays: 'Card', scripts: 'Script', runbook: 'Run Book' };
        items.forEach(function (t) {
          var v; try { v = JSON.parse(t.j); } catch (e) { return; }
          var nm = t.kind === 'plays' ? (v.name || SB.autoName(v)) : t.kind === 'runbook' ? ((SB.conceptById(v.concept) || {}).name || v.concept) + ' - ' + ((SB.formationById(v.formation) || {}).name || '') : (v.name || 'Script');
          var line = h('div', { 'class': 'trash-row' },
            h('span', {}, h('b', {}, names[t.kind] + ': '), nm, h('span', { 'class': 'muted small' }, '  deleted by ' + (t.by || '?') + ', ' + new Date(t.u).toLocaleString())),
            h('button', { 'class': 'btn small', onclick: function () {
              C.restore(t).then(function () { SB.toast('Restored ' + nm); line.remove(); });
            } }, 'Restore'));
          tr.appendChild(line);
        });
      }, function (e) { tr.textContent = 'Could not load: ' + (e.code || e.message); });
    } }, 'Show recently deleted cards, scripts and drawings'));
    box.appendChild(tr);
    return box;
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
    function colorPick(key) {
      var box = h('span', { 'class': 'chips line-colors' });
      function draw() {
        box.innerHTML = '';
        box.appendChild(h('button', { 'class': 'btn small' + (!S[key] ? ' on' : ''), onclick: function () { S[key] = ''; save(); draw(); } }, 'Player\'s color'));
        SB.LINE_COLORS.forEach(function (c) {
          box.appendChild(h('button', { 'class': 'swatch' + (S[key] === c[0] ? ' on' : ''), title: c[1], style: { background: c[0] },
            onclick: function () { S[key] = c[0]; save(); draw(); } }));
        });
      }
      draw();
      return box;
    }
    root.appendChild(teamSection(root));
    root.appendChild(h('div', { 'class': 'form' },
      h('h2', {}, 'Team name & display'),
      field('Team name', h('input', { type: 'text', value: S.teamName, placeholder: 'Shows on printed cards', onchange: function () { S.teamName = this.value.trim(); save(); } })),
      field('Hash marks', select('hashStd', [['HS', 'High school (hashes 53\'4" apart)'], ['NCAA', 'College (40\' apart)'], ['NFL', 'NFL (18\'6" apart)']])),
      field('How plays are shown', select('view', [['offense', 'Offense view - offense at the bottom, play going up the page'], ['defense', 'Defense view - offense on top, like the formation sheets']], function () { app.editor.renderAll(); renderSide(); })),
      field('Offense\'s right on the formation sheets', select('sheetView', [['defense', 'Left side of the page (drawn from the defense\'s view)'], ['offense', 'Right side of the page (drawn from the offense\'s view)']], function () {
        if (app.play) { SB.relabel(app.play, true); app.editor.renderAll(); renderSide(); }
      }), 'Decides which tackle is LT/RT, which receiver is X/Z, and how "Right/Left" from Hudl is placed.'),
      field('Defense on new cards', select('defense', [['base', 'Base'], ['tiger', 'Tiger'], ['', 'No defense']]),
        'Cards you already have keep what they show. Change any card in the Builder under Defense.'),
      field('Ball carrier\'s path', colorPick('colorRun'), 'Solid run lines (the ball carrier). Any line can still get its own color in the Builder.'),
      field('Motion', colorPick('colorMotion')),
      field('Print color', select('printColor', [['bw', 'Black & white'], ['color', 'Color']]), 'Black & white prints every line black; pick Color to print the line colors.'),
      field('Printed page', select('orientation', [['landscape', 'Landscape (sideways) - one card per page'], ['portrait', 'Portrait (tall) - one card per page']]))));

    var team = SB.cloud && SB.cloud.isTeam();

    var file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: function () {
      var f = this.files[0]; if (!f) return;
      var replace = !team && confirm('OK = REPLACE everything in this browser with the backup.\nCancel = ADD the backup\'s cards to what you have.');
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
    var curS = SB.currentSeason();
    root.appendChild(h('div', { 'class': 'form' },
      h('h2', {}, 'Season'),
      h('p', { 'class': 'small muted', style: { marginTop: 0 } }, 'Opponents are filed by season in the Library. New opponents go into the current season. When the season is over, start the next one: this season\'s opponents move to Past seasons (nothing is deleted).' + (team ? ' The whole staff shares this.' : '')),
      h('div', { 'class': 'row', style: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' } },
        h('span', {}, 'Current season: ', h('b', {}, curS)),
        h('button', { 'class': 'btn', onclick: function () {
          var nx = String(+curS + 1);
          if (!confirm('Start the ' + nx + ' season? The ' + curS + ' opponents move to Past seasons in the Library. Their cards stay, and you can move any opponent back.')) return;
          SB.startSeason(nx); SB.toast('Now in the ' + nx + ' season'); renderSettings(root);
        } }, 'Start the ' + (+curS + 1) + ' season'),
        h('label', { 'class': 'small muted' }, 'or set it: ', h('input', { type: 'number', min: 2000, max: 2100, value: curS, style: { width: '90px' },
          onchange: function () { var v = String(+this.value || curS); SB.store.data.season = { cur: v, at: Date.now() }; SB.store.save(); SB.toast('Current season: ' + v); renderSettings(root); } })))));
    root.appendChild(h('div', { 'class': 'form' },
      h('h2', {}, 'Your data'),
      h('p', { 'class': 'small muted', style: { marginTop: 0 } }, (team
        ? 'You are working in the team playbook: cards save to it and every coach on the list sees them. A backup is a copy of the whole playbook; loading one ADDS its cards to the team. '
        : 'Cards are saved in this browser only. Download a backup to move them to another computer or share with another coach. ') +
        SB.store.plays().length + ' cards, ' + SB.store.opponents().length + ' opponents saved.'),
      h('div', { 'class': 'row', style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
        h('button', { 'class': 'btn primary', onclick: function () { SB.store.downloadBackup(); } }, 'Download backup'),
        h('button', { 'class': 'btn', onclick: function () { file.click(); } }, 'Load a backup...'),
        team ? null : h('button', { 'class': 'btn warn', onclick: function () {
          if (!confirm('Erase ALL cards, opponents and settings in this browser? Download a backup first if you might want them.')) return;
          if (!confirm('Really erase everything? This cannot be undone.')) return;
          SB.store.data = { plays: [] }; SB.store.importJSON(JSON.stringify({ plays: [] }), 'replace');
          app.newPlay(true); renderSettings(root); teamLabel();
        } }, 'Erase everything'), file)));
  }

  // the playbook lives in IndexedDB (kv.js): load it into memory first
  var booted = false;
  function boot() {
    if (booted) return; booted = true;
    SB.kv.ready([SB.store.LOCAL_KEY, SB.cloud ? SB.cloud.TEAM_KEY : 'scoutCardBuilder.team.v1']).then(start, start);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})(window.SB = window.SB || {});
