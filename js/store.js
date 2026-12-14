/* Scout Card Builder - saved data (browser localStorage) + settings + JSON backup/restore */
(function (SB) {
  'use strict';

  var LOCAL_KEY = 'scoutCardBuilder.v1';      // this browser's own cards
  var KEY = LOCAL_KEY;                        // switches to the team cache when signed in (cloud.js)

  SB.DEFAULT_SETTINGS = {
    teamName: '',
    sheetView: 'defense',   // page-left of the formation sheet = offense's RIGHT (see SB.rightSign)
    view: 'offense',        // how plays are shown: 'offense' (offense at the bottom, going up - coach's choice) or 'defense' (like the formation sheets)
    hashStd: 'HS',          // HS | NCAA | NFL
    orientation: 'landscape',
    printColor: 'bw',       // printed cards: 'bw' (coach's choice) | 'color'. The screen is always in color.
    stalk: true,
    defense: 'base',        // front put on new cards: 'base' | 'tiger' | '' (none) - defense.js            // concepts draw receiver stalk blocks
    colorRun: '#dc2626',    // ball carrier's path (solid 'run' lines); '' = the player's color
    colorMotion: '#f59e0b', // motion lines; '' = the player's color
    routeNames: {}          // custom names for route numbers, e.g. {6: 'Square-in'}
  };

  function blank() {
    return {
      version: 1,
      settings: SB.clone(SB.DEFAULT_SETTINGS),
      opponents: [],        // {id, name}
      plays: [],            // play objects (see CLAUDE.md)
      scripts: [],          // practice scripts
      formations: [],       // the coach's own formations (formbuilder.js), added to every formation menu
      week: { opp: '' },
      season: { cur: '' },  // current season ('' = automatic); opponents carry .season, missing = current    // this week's opponent, shared with the staff ('' = none, just building the library)
      marks: [],            // a coach's call on one of their plays: {id, opp, key:'type|play|form', v:'want'|'skip', by, at} (Library)
      runbook: [],          // Run Book: the coach's drawing of each run per formation (runbook.js)
      aliases: { formation: {}, play: {}, pass: {} }, // Hudl name -> {f: formation id, bf: backfield id} / run concept id ('' = no card)
      importMap: null,      // our field -> their column header (remembered)
      importDefaults: { backfield: 'gun1_l' },
      scout: {}             // opponentId -> {id, snaps:[...], files:[...], imported}
    };
  }

  var store = SB.store = { data: blank(), lastError: null };

  store.load = function () {
    try {
      var raw = SB.kv.get(KEY);
      if (raw) store.data = normalize(JSON.parse(raw));
    } catch (e) {
      store.lastError = e;
      console.warn('Could not read saved data', e);
    }
    SB.settings = store.data.settings;
    return store.data;
  };

  /* switch between this browser's own data and the team playbook cache (cloud.js).
     Settings (view, print color ...) belong to the device and come along. */
  store.LOCAL_KEY = LOCAL_KEY;
  store.key = function () { return KEY; };
  store.useKey = function (key) {
    if (key === KEY) return;
    store.save(true);
    var s = store.data.settings;
    KEY = key;
    store.data = blank();
    store.load();
    store.data.settings = s; SB.settings = s;
    store.save(true);
  };
  store.readKey = function (key) {
    try { var raw = SB.kv.get(key); return raw ? normalize(JSON.parse(raw)) : null; } catch (e) { return null; }
  };
  store.normalize = function (d) { return normalize(d); };
  store.setKey = function (key) { KEY = key; };   // before load(), at startup only
  store.blank = blank;

  function normalize(d) {
    var b = blank();
    d = d || {};
    Object.keys(b).forEach(function (k) { if (d[k] == null) d[k] = b[k]; });
    d.settings = Object.assign(SB.clone(SB.DEFAULT_SETTINGS), d.settings || {});
    d.aliases = Object.assign({ formation: {}, play: {}, pass: {} }, d.aliases || {});
    d.importDefaults = Object.assign({ backfield: 'gun1_l' }, d.importDefaults || {});
    d.scout = d.scout || {};
    d.plays.forEach(function (p) { if (!p.depth) p.depth = 'run'; if (!p.tags) p.tags = []; });
    return d;
  }

  var saveT = null;
  store.save = function (now) {
    clearTimeout(saveT);
    function go() {
      SB.kv.set(KEY, JSON.stringify(store.data)).then(function () { store.lastError = null; }, function (e) {
        store.lastError = e;
        SB.toast('Could not save - browser storage is full. Download a backup in Settings.', 5000);
      });
      if (store.onSave) try { store.onSave(); } catch (e2) { console.warn(e2); }   // team sync (cloud.js)
    }
    if (now) go(); else saveT = setTimeout(go, 250);
  };

  /* ---------- plays ---------- */
  store.plays = function () { return store.data.plays; };
  store.getPlay = function (id) { return store.data.plays.filter(function (p) { return p.id === id; })[0] || null; };
  store.savePlay = function (play) {
    play.updated = Date.now();
    var copy = SB.clone(play);
    var i = store.data.plays.findIndex(function (p) { return p.id === play.id; });
    if (i >= 0) store.data.plays[i] = copy; else store.data.plays.unshift(copy);
    store.save();
    return copy;
  };
  store.deletePlay = function (id) {
    store.data.plays = store.data.plays.filter(function (p) { return p.id !== id; });
    store.save();
  };
  store.duplicatePlay = function (id) {
    var p = store.getPlay(id);
    if (!p) return null;
    var c = SB.clone(p);
    c.id = SB.uid('play');
    c.name = (p.name || SB.autoName(p)) + ' (copy)';
    c.created = c.updated = Date.now();
    var i = store.data.plays.indexOf(p);
    store.data.plays.splice(i + 1, 0, c);
    store.save();
    return c;
  };

  /* ---------- opponents ---------- */
  store.opponents = function () { return store.data.opponents; };

  /* ---------- want / skip calls on their plays (one item each, so two coaches never overwrite each other) ---------- */
  store.markId = function (opp, key) {
    var s = opp + '|' + key, a = 5381, b = 52711;
    for (var i = 0; i < s.length; i++) { var c = s.charCodeAt(i); a = (Math.imul(a, 33) ^ c) >>> 0; b = (Math.imul(b, 31) ^ c) >>> 0; }
    return 'm_' + a.toString(36) + b.toString(36);
  };
  store.mark = function (opp, key) {
    var id = store.markId(opp, key);
    return store.data.marks.filter(function (m) { return m.id === id; })[0] || null;
  };
  store.setMark = function (opp, key, v) {
    var id = store.markId(opp, key);
    store.data.marks = store.data.marks.filter(function (m) { return m.id !== id; });
    if (v) store.data.marks.push({ id: id, opp: opp, key: key, v: v, at: Date.now(),
      by: SB.cloud && SB.cloud.user ? (SB.cloud.user.name || SB.cloud.user.email) : "" });
    store.save();
  };
  store.opponentName = function (id) {
    var o = store.data.opponents.filter(function (x) { return x.id === id; })[0];
    return o ? o.name : '';
  };
  /* ---- seasons: the fall a card is for. December already counts as next year's season. */
  SB.currentSeason = function () {
    var c = (store.data.season || {}).cur;
    if (c) return String(c);
    var d = new Date();
    return String(d.getMonth() >= 11 ? d.getFullYear() + 1 : d.getFullYear());
  };
  SB.seasonOf = function (o) { return (o && o.season) ? String(o.season) : SB.currentSeason(); };
  SB.seasons = function () {
    var m = {}; m[SB.currentSeason()] = 1;
    store.data.opponents.forEach(function (o) { m[SB.seasonOf(o)] = 1; });
    return Object.keys(m).sort().reverse();
  };
  /* start a new season: every opponent still in the current season stays in it (stamped), the next year becomes current */
  SB.startSeason = function (next) {
    var cur = SB.currentSeason();
    store.data.opponents.forEach(function (o) { if (!o.season) o.season = cur; });
    store.data.season = { cur: String(next || (+cur + 1)), at: Date.now() };
    if (store.data.week && store.data.week.opp) store.data.week = { opp: '', at: Date.now() };
    store.save();
  };
  store.setOpponentSeason = function (id, season) {
    var o = store.data.opponents.filter(function (x) { return x.id === id; })[0];
    if (o) { o.season = String(season); store.save(); }
  };

  store.addOpponent = function (name) {
    name = String(name || '').trim();
    if (!name) return '';
    var ex = store.data.opponents.filter(function (x) { return x.name.toLowerCase() === name.toLowerCase(); })[0];
    if (ex) return ex.id;
    var o = { id: SB.uid('opp'), name: name, season: SB.currentSeason ? SB.currentSeason() : '' };
    store.data.opponents.push(o);
    store.data.opponents.sort(function (a, b) { return a.name.localeCompare(b.name); });
    store.save();
    return o.id;
  };

  /* ---------- backup / restore ---------- */
  store.exportJSON = function () {
    return JSON.stringify({ app: 'scout-card-builder', exported: new Date().toISOString(), data: store.data }, null, 1);
  };
  store.downloadBackup = function () {
    var d = new Date().toISOString().slice(0, 10);
    SB.download('scout-cards-backup-' + d + '.json', store.exportJSON(), 'application/json');
  };
  /* mode: 'merge' (add cards/opponents you don't have) or 'replace' (wipe and load) */
  store.importJSON = function (text, mode) {
    var obj = JSON.parse(text);
    var d = obj && obj.data ? obj.data : obj;
    if (!d || !Array.isArray(d.plays)) throw new Error('This file is not a Scout Card Builder backup.');
    d = normalize(d);
    if (mode === 'replace') {
      store.data = d;
    } else {
      var have = {};
      store.data.plays.forEach(function (p) { have[p.id] = 1; });
      var oppMap = {};
      d.opponents.forEach(function (o) { oppMap[o.id] = store.addOpponent(o.name); });
      var added = 0;
      d.plays.forEach(function (p) {
        if (have[p.id]) return;
        if (p.opponentId) p.opponentId = oppMap[p.opponentId] || '';
        store.data.plays.push(p); added++;
      });
      ['formation', 'play', 'pass'].forEach(function (k) { Object.assign(store.data.aliases[k], d.aliases[k] || {}); });
      Object.keys(d.scout || {}).forEach(function (k) {
        var nid = oppMap[k];
        if (nid && !store.data.scout[nid]) { var r = d.scout[k]; r.id = nid; store.data.scout[nid] = r; }
      });
      (d.scripts || []).forEach(function (s) {
        if (!store.data.scripts.some(function (x) { return x.id === s.id; })) store.data.scripts.push(s);
      });
      (d.marks || []).forEach(function (m) {
        var nid = oppMap[m.opp]; if (!nid) return;
        var id = store.markId(nid, m.key), same = store.data.marks.filter(function (x) { return x.id === id; })[0];
        if (!same) store.data.marks.push(Object.assign({}, m, { id: id, opp: nid }));
        else if ((m.at || 0) > (same.at || 0)) Object.assign(same, m, { id: id, opp: nid });
      });
      (d.formations || []).forEach(function (t) {
        var same = store.data.formations.filter(function (x) { return x.id === t.id; })[0];
        if (!same) store.data.formations.push(t);
        else if ((t.updated || 0) > (same.updated || 0)) store.data.formations[store.data.formations.indexOf(same)] = t;
      });
      (d.runbook || []).forEach(function (t) {
        var same = store.data.runbook.filter(function (x) { return x.id === t.id; })[0];
        if (!same) store.data.runbook.push(t);
        else if ((t.updated || 0) > (same.updated || 0)) store.data.runbook[store.data.runbook.indexOf(same)] = t;
      });
      store.lastMergeCount = added;
    }
    SB.settings = store.data.settings;
    store.save(true);
  };

  /* 'Empty A'..'Empty D' etc. for the duplicate names on the sheet */
  SB.formationName = function (f) {
    var m = /-([a-d])$/.exec(f.id);
    return f.name + (m && !/ [A-D]$/.test(f.name) ? ' ' + m[1].toUpperCase() : '');
  };

  /* default card name when the coach didn't type one: "Power right - Pro" */
  SB.autoName = function (play) {
    var f = SB.formationById(play.formation);
    var c = SB.conceptLabel ? SB.conceptLabel(play).replace(/ \((solid|flex)\)$/, '') : '';
    return (c ? c + ' - ' : '') + (f ? SB.formationName(f) : 'Play');
  };

})(window.SB = window.SB || {});
