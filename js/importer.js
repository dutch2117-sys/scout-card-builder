/* Scout Card Builder - import Hudl breakdown data: columns -> formations -> run plays -> tendency report -> auto-built cards */
(function (SB) {
  'use strict';
  var h = SB.h;

  /* Our fields and the column names Hudl programs commonly use for them (first match with data wins) */
  SB.IMPORT_FIELDS = [
    { k: 'form', label: 'Formation', need: true, syn: ['OFF FORM', 'OFF FORMATION', 'FORMATION', 'FORM', 'BASIC FORMATION'] },
    { k: 'play', label: 'Play name', need: true, syn: ['OFF PLAY', 'PLAY', 'PLAY NAME', 'OFF PLAY NAME', 'CALL'] },
    { k: 'type', label: 'Run or pass', syn: ['PLAY TYPE', 'RUN PASS', 'R/P', 'TYPE'] },
    { k: 'dir', label: 'Play direction', syn: ['PLAY DIR', 'PLAY DIRECTION', 'DIRECTION', 'RUN DIR', 'DIR'] },
    { k: 'gain', label: 'Gain / loss', syn: ['GN/LS', 'GAIN/LOSS', 'GAIN', 'GN LS', 'YARDS', 'YDS'] },
    { k: 'down', label: 'Down', syn: ['DN', 'DOWN'] },
    { k: 'dist', label: 'Distance', syn: ['DIST', 'DISTANCE', 'TO GO'] },
    { k: 'hash', label: 'Hash', syn: ['HASH'] },
    { k: 'str', label: 'Formation strength', syn: ['OFF STR', 'OFF STRENGTH', 'FORM STR', 'STRENGTH'] },
    { k: 'result', label: 'Result', syn: ['RESULT'] },
    { k: 'pers', label: 'Personnel', syn: ['PERSONNEL', 'OFF PERS', 'PERS'] },
    { k: 'family', label: 'Play family', syn: ['PLAY FAMILY', 'FAMILY'] },
    { k: 'backfield', label: 'Backfield', syn: ['BACKFIELD', 'BACKFIELD SET'] },
    { k: 'odk', label: 'O / D / K', syn: ['ODK'] },
    { k: 'qtr', label: 'Quarter', syn: ['QTR', 'QUARTER'] },
    { k: 'yard', label: 'Yard line', syn: ['YARD LN', 'YARD LINE', 'YDLN'] },
    { k: 'num', label: 'Play #', syn: ['PLAY #', 'PLAY NUM', 'PLAY NO'] },
    { k: 'opp', label: 'Opponent', syn: ['OPP TEAM', 'OPPONENT'] }
  ];

  function norm(s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9#]/g, ''); }
  function title(s) { return String(s || '').toLowerCase().replace(/\b[a-z]/g, function (c) { return c.toUpperCase(); }).replace(/\bQb\b/g, 'QB').replace(/\bRb\b/g, 'RB').replace(/\bWr\b/g, 'WR').replace(/\bBd\b/g, 'BD').replace(/\bRpo\b/g, 'RPO'); }
  function count(list, fn) {
    var m = {};
    list.forEach(function (x) { var k = fn(x); if (k === '' || k == null) return; m[k] = (m[k] || 0) + 1; });
    return m;
  }
  function top(m) { return Object.keys(m).sort(function (a, b) { return m[b] - m[a]; }); }
  function lev(a, b) {
    var d = [], i, j;
    for (i = 0; i <= a.length; i++) d[i] = [i];
    for (j = 0; j <= b.length; j++) d[0][j] = j;
    for (i = 1; i <= a.length; i++) for (j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
  }

  /* ---------------- state ---------------- */
  var S = { step: 'start', rows: null, headers: null, map: {}, file: '', oppId: '', oppName: '', mode: 'replace', built: null, err: '' };
  SB.importState = S;

  function scout() { return SB.store.data.scout; }
  function snaps() { var r = scout()[S.oppId]; return r ? r.snaps : []; }
  function valid(list) { return (list || snaps()).filter(function (s) { return !s.penalty; }); }
  function runs(list) { return valid(list).filter(function (s) { return s.type === 'run'; }); }

  /* ---------------- reading the file ---------------- */
  SB.importFile = function (file) {
    S.err = '';
    return SB.readSpreadsheet(file).then(function (res) {
      var rows = res.rows;
      // header row = first row (of the first 10) where most cells are words, not numbers
      var hi = 0;
      for (var i = 0; i < Math.min(10, rows.length); i++) {
        var words = rows[i].filter(function (c) { return c && isNaN(+c); }).length;
        if (words >= 3) { hi = i; break; }
      }
      S.headers = rows[hi].map(function (c) { return String(c || '').replace(/\s+/g, ' ').trim(); });
      S.rows = rows.slice(hi + 1);
      S.file = file.name;
      S.map = detect(S.headers, S.rows);
      var oppCol = S.map.opp;
      if (oppCol >= 0) {
        var oc = count(S.rows, function (r) { return r[oppCol]; });
        S.oppName = top(oc)[0] || '';
      } else S.oppName = '';
      var found = SB.store.opponents().filter(function (o) { return o.name.toLowerCase() === S.oppName.toLowerCase(); })[0];
      S.oppId = found ? found.id : '';
      S.mode = 'replace';
      S.step = 'columns';
    });
  };

  function detect(headers, rows) {
    var saved = SB.store.data.importMap || {}, map = {};
    function hasData(ci) { return rows.some(function (r) { return r[ci] && String(r[ci]).trim() !== ''; }); }
    SB.IMPORT_FIELDS.forEach(function (f) {
      var ci = -1;
      if (saved[f.k]) ci = headers.indexOf(saved[f.k]);
      if (ci < 0) {
        var cands = [];
        f.syn.forEach(function (syn) {
          headers.forEach(function (hd, i) { if (norm(hd) === norm(syn) && cands.indexOf(i) < 0) cands.push(i); });
        });
        ci = cands.filter(hasData)[0];
        if (ci == null) ci = cands.length ? cands[0] : -1;
      }
      map[f.k] = ci;
    });
    return map;
  }

  function toSnaps() {
    var M = S.map;
    function g(r, k) { return M[k] >= 0 ? String(r[M[k]] == null ? '' : r[M[k]]).trim() : ''; }
    function side(v) { v = v.toUpperCase(); return v[0] === 'L' ? 'L' : v[0] === 'R' ? 'R' : v[0] === 'M' ? 'M' : ''; }
    var out = [];
    S.rows.forEach(function (r) {
      var odk = g(r, 'odk');
      if (odk && !/^O/i.test(odk)) return;
      var t = g(r, 'type').toLowerCase(), res = g(r, 'result');
      var type = /run|rush/.test(t) ? 'run' : /pass/.test(t) ? 'pass' : '';
      if (!type) {
        if (/rush/i.test(res)) type = 'run';
        else if (/pass|complete|incomplete|sack|intercept/i.test(res)) type = 'pass';
      }
      var form = g(r, 'form').replace(/\s+/g, ' ').toUpperCase(), play = g(r, 'play').replace(/\s+/g, ' ').toUpperCase();
      var gain = parseFloat(g(r, 'gain'));
      var str = g(r, 'str').toUpperCase();
      out.push({
        num: g(r, 'num'), qtr: g(r, 'qtr'), yard: g(r, 'yard'),
        down: parseInt(g(r, 'down'), 10) || 0, dist: parseInt(g(r, 'dist'), 10) || 0,
        hash: side(g(r, 'hash')), dir: side(g(r, 'dir')).replace('M', ''),
        str: /^BAL/.test(str) ? 'B' : side(str).replace('M', ''),
        form: form, play: play, type: type, gain: isNaN(gain) ? null : gain,
        result: res, pers: g(r, 'pers'), family: g(r, 'family').toUpperCase(),
        penalty: /penalty|timeout/i.test(res) || (!form && !play && !type)
      });
    });
    return out;
  }

  /* ---------------- name matching (remembered) ---------------- */
  function guessFormation(name) {
    var k = norm(name);
    if (!k) return '';
    if (k === 'EMPTY') return 'empty-a';   // coach: 3 WR one side, 2 the other
    if (k === 'QUADS') return 'quads-a';
    var best = '', bd = 99;
    SB.FORMATIONS.forEach(function (f) {
      [f.name, f.label, SB.formationName(f)].forEach(function (n) {
        var d = norm(n) === k ? 0 : lev(norm(n), k);
        if (d < bd) { bd = d; best = f.id; }
      });
    });
    return bd <= (k.length > 6 ? 2 : 1) ? best : '';
  }
  SB.formationAlias = function (name) {
    var a = SB.store.data.aliases.formation[name];
    if (a && typeof a === 'object') {
      // matched to one of your formations that was deleted since: needs matching again
      if (a.f && /^cf_/.test(a.f) && !SB.FORMATIONS.some(function (x) { return x.id === a.f; })) return { f: '', bf: a.bf };
      return a;
    }
    // a typo of a name you already matched ("TIGHT BUCH" ~ "TIGHT BUNCH") gets the same answer
    var all = SB.store.data.aliases.formation, k = norm(name);
    var near = Object.keys(all).filter(function (n) { return all[n] && all[n].f && k.length > 4 && lev(norm(n), k) <= 2; })[0];
    if (near) return { f: all[near].f, bf: all[near].bf, guessed: true };
    var gf = guessFormation(name);
    return { f: gf, bf: fitBackfield(gf, SB.store.data.importDefaults.backfield), guessed: true };
  };
  /* always 5 eligibles: 5 receivers (Empty, Police...) means no back; 3 receivers (Pro, Split...) means 2 backs */
  function fitBackfield(fid, bf) {
    if (!fid) return bf;
    var f = SB.formationById(fid), b = SB.backfieldById(bf), fam = SB.backfieldFamily(bf);
    var n = f.el.length + b.backs.length;
    if (n > 5) return fam === 'uc' ? 'uc0' : 'gun0';
    if (n < 5 && b.backs.length < 2) return fam === 'gun' ? 'gun2' : fam === 'pistol' ? 'pistol2' : 'uci';
    return bf;
  }
  SB.fitBackfield = fitBackfield;
  SB.hudlFormTitle = function (n) { return title(n); };
  /* their Hudl name now means formation fid (remembered); unmatched typos of it ("TIGHT BUCH") follow */
  SB.matchHudlFormation = function (name, fid) {
    var A = SB.store.data.aliases.formation, k = norm(name), bf = fitBackfield(fid, SB.store.data.importDefaults.backfield || SB.formationById(fid).bf);
    A[name] = { f: fid, bf: bf };
    var sc = SB.store.data.scout || {}, seen = {};
    Object.keys(sc).forEach(function (o) { (sc[o].snaps || []).forEach(function (s) { if (s.form) seen[s.form] = 1; }); });
    Object.keys(seen).forEach(function (o) {
      if (o === name || norm(o).length <= 4 || lev(norm(o), k) > 2) return;
      if (!SB.formationAlias(o).f) A[o] = { f: fid, bf: bf };
    });
  };

  /* their formations that don't match any of ours yet (to draw on the Formations tab).
     snapList: snaps (default: every opponent's scout data). -> [{name, snaps, runs, opps:[names]}] by snaps */
  SB.formationsToDraw = function (snapList) {
    var oppName = {};
    SB.store.opponents().forEach(function (o) { oppName[o.id] = o.name; });
    if (!snapList) {
      snapList = [];
      var sc = SB.store.data.scout || {};
      Object.keys(sc).forEach(function (oid) { (sc[oid].snaps || []).forEach(function (s) { snapList.push(Object.assign({ _opp: oid }, s)); }); });
    }
    var out = {};
    snapList.forEach(function (s) {
      if (s.penalty || !s.form) return;
      if (SB.formationAlias(s.form).f) return;
      var o = out[s.form] || (out[s.form] = { name: s.form, snaps: 0, runs: 0, opps: {} });
      o.snaps++; if (s.type === 'run') o.runs++;
      if (s._opp && oppName[s._opp]) o.opps[oppName[s._opp]] = 1;
    });
    return Object.keys(out).map(function (k) { var o = out[k]; o.opps = Object.keys(o.opps); return o; })
      .sort(function (a, b) { return b.snaps - a.snaps; });
  };

  var PLAY_RULES = [
    [/^QB ?POWER|QBPOWER/, 'qbpower'], [/^QB ?COUNTER/, 'qbcounter'], [/^QB ?DRAW/, 'qbdraw'],
    [/SPLIT ?ZONE/, 'splitzone'], [/ZONE ?READ/, 'zoneread'], [/INSIDE ?ZONE|^IZ\b|^ZONE$/, 'zone'],
    [/OUTSIDE ?ZONE|STRETCH|^OZ\b/, 'stretch'], [/JET/, 'jet'], [/SPEED ?OPTION/, 'speedoption'],
    [/COUNTER/, 'counter'], [/POWER/, 'power'], [/TRAP/, 'trap'], [/WHAM/, 'wham'],
    [/LEAD ?DRAW|DRAW/, 'leaddraw'], [/TOSS|PITCH/, 'toss'], [/SWEEP/, 'sweep'],
    [/DUO|CRUNCH/, 'crunch'], [/\bISO\b|^LEAD\b/, 'lead'], [/DIVE/, 'dive']
  ];
  function guessConcept(name) {
    for (var i = 0; i < PLAY_RULES.length; i++) if (PLAY_RULES[i][0].test(name)) return PLAY_RULES[i][1];
    return '';
  }
  SB.playAlias = function (name) {
    var a = SB.store.data.aliases.play[name];
    if (a != null) return { c: a };
    return { c: guessConcept(name), guessed: true };
  };

  /* ---------------- stats ---------------- */
  function avg(list) {
    var g = list.filter(function (s) { return s.gain != null; });
    return g.length ? g.reduce(function (a, s) { return a + s.gain; }, 0) / g.length : null;
  }
  function success(s) {
    if (/TD|touchdown/i.test(s.result)) return true;
    if (s.gain == null) return false;
    var d = s.dist || 10;
    if (s.down === 1) return s.gain >= 0.4 * d;
    if (s.down === 2) return s.gain >= 0.6 * d;
    return s.gain >= d;
  }
  function explosive(s) { return s.gain != null && s.gain >= (s.type === 'pass' ? 16 : 10); }
  function pctOf(list, fn) { return list.length ? SB.pct(list.filter(fn).length, list.length) : 0; }
  function ydLabel(v) { return v == null ? '-' : SB.fmt1(v); }
  function distBucket(d) { return !d ? '' : d <= 3 ? 'short (1-3)' : d <= 6 ? 'medium (4-6)' : 'long (7+)'; }
  var ORD = ['', '1st', '2nd', '3rd', '4th'];
  SB.snapSuccess = function (x) { return success(x); };
  SB.snapExplosive = function (x) { return explosive(x); };
  SB.validSnaps = function (list) { return valid(list); };

  SB.runPlayStats = function (allRuns, playName, formName) {
    var pr = allRuns.filter(function (s) { return s.play === playName; });
    var sub = formName ? pr.filter(function (s) { return s.form === formName; }) : pr;
    return {
      playSnaps: pr.length, totalRuns: allRuns.length, share: SB.pct(pr.length, allRuns.length),
      snaps: sub.length, ypc: avg(sub), explosive: pctOf(sub, explosive), success: pctOf(sub, success),
      dirs: count(sub, function (s) { return s.dir; }), hashes: count(sub, function (s) { return s.hash; }),
      downs: count(sub, function (s) { return s.down ? ORD[s.down] : ''; })
    };
  };

  /* ---------------- building cards ---------------- */
  function pageHash(offSide) { return offSide === 'M' || !offSide ? 'M' : (SB.signOfSide(offSide) < 0 ? 'L' : 'R'); }

  SB.buildScoutCards = function (oppId, nPlays, perPlay) {
    var all = runs(scout()[oppId].snaps);
    var usable = all.filter(function (s) {
      var c = SB.playAlias(s.play).c, f = SB.formationAlias(s.form).f;
      return c && SB.conceptById(c) && f;
    });
    var byPlay = count(usable, function (s) { return s.play; });
    var plays = top(byPlay).slice(0, nPlays);
    var made = [];
    plays.forEach(function (pn) {
      var pr = usable.filter(function (s) { return s.play === pn; });
      var forms = count(pr, function (s) { return s.form; });
      top(forms).slice(0, perPlay).forEach(function (fn, i) {
        if (i > 0 && forms[fn] < 2) return; // second formation only if they really use it
        made.push(SB.buildScoutCard(oppId, pn, fn, all));
      });
    });
    return made;
  };

  /* one card: run play pn from Hudl formation fn (existing card = numbers refreshed). Returns {id, name, updated?} */
  SB.buildScoutCard = function (oppId, pn, fn, all) {
    all = all || runs(scout()[oppId].snaps);
    var ps = all.filter(function (s) { return s.play === pn && s.form === fn; });
    var dirs = count(ps, function (s) { return s.dir; }), strs = count(ps, function (s) { return s.str; }), hs = count(ps, function (s) { return s.hash; });
    var dir = top(dirs)[0] || 'R', str = top(strs)[0] || '', hash = top(hs)[0] || 'M';
    var key = oppId + '|' + pn + '|' + fn;
    var st = SB.runPlayStats(all, pn, fn);
    var fa = SB.formationAlias(fn), cid = SB.playAlias(pn).c;
    var stats = {
      source: 'hudl', key: key, hudlPlay: pn, hudlForm: fn, imported: Date.now(),
      snaps: st.snaps, playSnaps: st.playSnaps, totalRuns: st.totalRuns, share: st.share,
      ypc: st.ypc, explosive: st.explosive, success: st.success, dirs: st.dirs, hashes: st.hashes, downs: st.downs
    };
    stats.line = SB.statsLine(stats);
    var existing = SB.store.plays().filter(function (p) { return p.stats && p.stats.key === key; })[0];
    if (existing) {
      existing.stats = stats; SB.store.savePlay(existing);
      return { id: existing.id, name: existing.name, updated: true };
    }
    var p = makeCard(fa, cid, dir, str, oppId);
    p.hash = pageHash(hash);
    p.name = title(pn) + ' ' + (dir === 'L' ? 'Left' : 'Right') + ' - ' + SB.formationName(SB.formationById(fa.f));
    p.stats = stats;
    p.tags = ['scout'];
    SB.store.savePlay(p);
    return { id: p.id, name: p.name };
  };


  /* a starting card for one of their PASS plays: formation, strength, hash and their numbers - the coach draws the routes */
  SB.buildPassCard = function (oppId, pn, fn) {
    var all = valid(scout()[oppId].snaps).filter(function (s) { return s.type === 'pass'; });
    var ps = all.filter(function (s) { return s.play === pn && s.form === fn; });
    var key = oppId + '|' + pn + '|' + fn;
    var existing = SB.store.plays().filter(function (p) { return p.stats && p.stats.key === key; })[0];
    var fa = SB.formationAlias(fn);
    if (existing) return { id: existing.id, name: existing.name, have: true };
    if (!fa.f) return null;
    var strs = count(ps, function (s) { return s.str; }), hs = count(ps, function (s) { return s.hash; });
    var pr = all.filter(function (s) { return s.play === pn; });
    var stats = { source: 'hudl', type: 'pass', key: key, hudlPlay: pn, hudlForm: fn, imported: Date.now(),
      snaps: ps.length, playSnaps: pr.length, totalPasses: all.length, share: SB.pct(pr.length, all.length),
      avg: avg(ps), success: pctOf(ps, success), hashes: count(ps, function (s) { return s.hash; }), downs: count(ps, function (s) { return s.down ? ORD[s.down] : ''; }) };
    stats.line = pr.length + ' of ' + all.length + ' passes (' + stats.share + '%)' + (stats.avg != null ? ' · ' + SB.fmt1(stats.avg) + ' avg' : '') +
      ' · ' + stats.success + '% success · from this formation ' + ps.length + 'x';
    var p = makeCard(fa, '', 'R', top(strs)[0] || '', oppId);
    p.hash = pageHash(top(hs)[0] || 'M');
    p.depth = 'pass';
    p.name = title(pn) + ' - ' + SB.formationName(SB.formationById(fa.f));
    p.stats = stats;
    p.tags = ['scout', 'pass'];
    var n = SB.applyPassAlias ? SB.applyPassAlias(p, SB.passAlias(pn).v) : 0;
    p.depth = 'pass';
    SB.store.savePlay(p);
    return { id: p.id, name: p.name, routes: n };
  };

  /* pass cards for their top N pass plays (up to K formations each); routes from the pass matches */
  SB.buildScoutPassCards = function (oppId, nPlays, perPlay) {
    var ps = valid(scout()[oppId].snaps).filter(function (s) { return s.type === 'pass'; }), out = [];
    var pc = count(ps, function (s) { return s.play; });
    top(pc).filter(Boolean).slice(0, nPlays).forEach(function (pn) {
      var fc = count(ps.filter(function (s) { return s.play === pn; }), function (s) { return s.form; });
      top(fc).filter(function (f) { return f && SB.formationAlias(f).f; }).slice(0, perPlay).forEach(function (fn) {
        var r = SB.buildPassCard(oppId, pn, fn);
        if (r) out.push(r);
      });
    });
    return out;
  };
  /* pass cards already built that have no routes yet, and a match to draw them from */
  SB.passCardsToFill = function (oppId) {
    return SB.store.plays().filter(function (p) {
      return p.stats && p.stats.type === 'pass' && (!oppId || p.opponentId === oppId) && !SB.hasRoutes(p) && SB.passAlias(p.stats.hudlPlay).v;
    });
  };
  SB.fillPassCards = function (oppId) {
    var list = SB.passCardsToFill(oppId), n = 0;
    list.forEach(function (p) { if (SB.applyPassAlias(p, SB.passAlias(p.stats.hudlPlay).v)) { p.depth = 'pass'; SB.store.savePlay(p); n++; } });
    return n;
  };

  /* a card in the formation, turned so its strength is where they lined up, concept drawn the way they ran it */
  function makeCard(fa, conceptId, dir, str, oppId) {
    var bf = fitBackfield(fa.f, fa.bf || 'gun1_l');
    var probe = SB.newPlay(fa.f, bf.replace(/_(l|r)$/, '_l'));
    var ts0 = SB.tightSide(probe);
    var want = (str === 'L' || str === 'R') ? SB.signOfSide(str) : 0;
    var mirror = !!(want && ts0 && ts0 !== want);
    var finalStr = mirror ? -ts0 : ts0;
    // a back that lines up beside the QB goes away from the strength (drag him if not)
    if (/_(l|r)$/.test(bf) && finalStr) {
      var pre = mirror ? finalStr : -finalStr;
      bf = bf.replace(/_(l|r)$/, pre < 0 ? '_l' : '_r');
    }
    var p = SB.newPlay(fa.f, bf, { opponentId: oppId });
    if (mirror) SB.mirrorPlay(p);
    if (conceptId) SB.applyRun(p, conceptId, SB.signOfSide(dir || 'R'), { stalk: SB.settings.stalk });   // Run Book drawing if there is one
    SB.defaultDefense(p);
    return p;
  }

  SB.statsLine = function (st) {
    var d = st.dirs || {};
    var parts = [st.playSnaps + ' of ' + st.totalRuns + ' runs (' + st.share + '%)'];
    if (st.ypc != null) parts.push(SB.fmt1(st.ypc) + ' YPC');
    parts.push(st.explosive + '% explosive (10+)');
    parts.push(st.success + '% success');
    var f = 'from this formation ' + st.snaps + 'x';
    if (d.L || d.R) f += ', went right ' + (d.R || 0) + ' / left ' + (d.L || 0);
    parts.push(f);
    return parts.join(' · ');
  };

  /* =================================================================
     UI
     ================================================================= */
  var root;
  SB.renderImport = function (r) { root = r || root; draw(); };

  function draw() {
    root.innerHTML = '';
    var wrap = h('div', { 'class': 'imp' });
    root.appendChild(wrap);
    wrap.appendChild(stepper());
    if (S.err) wrap.appendChild(h('div', { 'class': 'err' }, S.err));
    ({ start: stepStart, columns: stepColumns, forms: stepForms, plays: stepPlays, report: stepReport })[S.step](wrap);
  }
  function go(step) { S.step = step; S.err = ''; draw(); root.scrollTop = 0; }

  function stepper() {
    var steps = [['start', '1. File'], ['columns', '2. Columns'], ['forms', '3. Formations'], ['plays', '4. Run plays'], ['report', '5. Report & cards']];
    var haveRows = !!S.rows, haveData = !!(S.oppId && scout()[S.oppId]);
    return h('div', { 'class': 'stepper' }, steps.map(function (s) {
      var ok = s[0] === 'start' || (s[0] === 'columns' ? haveRows : haveData);
      return h('button', { 'class': 'st' + (S.step === s[0] ? ' on' : ''), disabled: !ok, onclick: function () { go(s[0]); } }, s[1]);
    }));
  }

  function nav(back, next, nextLabel, extra) {
    return h('div', { 'class': 'nav' },
      back ? h('button', { 'class': 'btn', onclick: function () { go(back); } }, '← Back') : null,
      h('span', { style: { flex: 1 } }), extra || null,
      next ? h('button', { 'class': 'btn primary', onclick: next }, nextLabel || 'Next →') : null);
  }

  /* ---- 1. file ---- */
  function stepStart(w) {
    var input = h('input', { type: 'file', accept: '.xlsx,.csv,.txt,.tsv', hidden: true, onchange: function () { if (this.files[0]) load(this.files[0]); } });
    function load(f) {
      SB.toast('Reading ' + f.name + '...');
      SB.importFile(f).then(draw, function (e) { S.err = 'Could not read that file. ' + (e && e.message ? e.message : ''); draw(); });
    }
    var drop = h('div', { 'class': 'drop', onclick: function () { input.click(); } },
      h('div', { 'class': 'big' }, 'Drop your Hudl export here, or click to choose it'),
      h('div', { 'class': 'muted small' }, 'Excel (.xlsx) or CSV. In Hudl: open the playlist > select the clips > Export > Breakdown data.'), input);
    drop.addEventListener('dragover', function (e) { e.preventDefault(); drop.classList.add('over'); });
    drop.addEventListener('dragleave', function () { drop.classList.remove('over'); });
    drop.addEventListener('drop', function (e) { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files[0]) load(e.dataTransfer.files[0]); });
    w.appendChild(h('h2', {}, 'Import scout data'));
    w.appendChild(drop);

    var saved = Object.keys(scout()).map(function (k) { return scout()[k]; }).filter(function (r) { return SB.store.opponentName(r.id); });
    if (saved.length) {
      w.appendChild(h('h3', {}, 'Saved scouting data'));
      w.appendChild(h('table', { 'class': 'tbl' },
        h('tr', {}, h('th', {}, 'Opponent'), h('th', {}, 'Snaps'), h('th', {}, 'Runs'), h('th', {}, 'Files'), h('th', {}, '')),
        saved.map(function (r) {
          return h('tr', {},
            h('td', {}, h('b', {}, SB.store.opponentName(r.id))),
            h('td', {}, valid(r.snaps).length), h('td', {}, runs(r.snaps).length),
            h('td', { 'class': 'small muted' }, (r.files || []).join(', ')),
            h('td', { style: { textAlign: 'right' } },
              h('button', { 'class': 'btn small primary', onclick: function () { S.oppId = r.id; go('report'); } }, 'Open report'), ' ',
              h('button', { 'class': 'btn small', onclick: function () { S.oppId = r.id; go('forms'); } }, 'Fix names'), ' ',
              h('button', { 'class': 'btn small warn', onclick: function () {
                if (!confirm('Delete the scouting data for ' + SB.store.opponentName(r.id) + '? Cards already built stay.')) return;
                delete scout()[r.id]; SB.store.save(); draw();
              } }, 'Delete')));
        })));
    }
  }

  /* ---- 2. columns + opponent ---- */
  function stepColumns(w) {
    w.appendChild(h('h2', {}, 'Check the columns'));
    w.appendChild(h('p', { 'class': 'muted' }, S.file + ': ' + S.rows.length + ' rows. The app guessed which column is which - fix any that are wrong. It remembers this for next time.'));
    var tbl = h('table', { 'class': 'tbl' }, h('tr', {}, h('th', {}, 'What we need'), h('th', {}, 'Your column'), h('th', {}, 'Sample values')));
    SB.IMPORT_FIELDS.forEach(function (f) {
      var ci = S.map[f.k];
      var samples = [];
      if (ci >= 0) S.rows.forEach(function (r) { var v = r[ci]; if (v && samples.indexOf(v) < 0 && samples.length < 5) samples.push(v); });
      tbl.appendChild(h('tr', { 'class': f.need && ci < 0 ? 'bad' : '' },
        h('td', {}, f.label, f.need ? h('span', { 'class': 'req' }, ' *') : null),
        h('td', {}, h('select', { onchange: function () { S.map[f.k] = +this.value; draw(); } },
          h('option', { value: -1 }, '- not in my file -'),
          S.headers.map(function (hd, i) { return hd ? h('option', { value: i, selected: i === ci }, hd) : null; }))),
        h('td', { 'class': 'small muted' }, ci >= 0 ? (samples.join(', ') || '(empty column)') : '')));
    });
    w.appendChild(tbl);

    // opponent
    var opps = SB.store.opponents();
    var nameIn = h('input', { type: 'text', value: S.oppId ? '' : S.oppName, placeholder: 'Opponent name', style: { maxWidth: '280px' }, oninput: function () { S.oppName = this.value; } });
    var have = S.oppId && scout()[S.oppId];
    w.appendChild(h('div', { 'class': 'form', style: { marginTop: '16px' } },
      h('h2', {}, 'Which opponent is this?'),
      h('div', { 'class': 'row', style: { display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' } },
        h('select', { style: { maxWidth: '280px' }, onchange: function () { S.oppId = this.value; draw(); } },
          h('option', { value: '' }, '+ New opponent'),
          opps.map(function (o) { return h('option', { value: o.id, selected: o.id === S.oppId }, o.name); })),
        S.oppId ? null : nameIn),
      have ? h('div', { style: { marginTop: '10px' } },
        h('div', { 'class': 'small' }, 'You already have ' + valid(scout()[S.oppId].snaps).length + ' snaps saved for this opponent.'),
        h('label', { 'class': 'chk' }, h('input', { type: 'radio', name: 'mode', checked: S.mode === 'add', onchange: function () { S.mode = 'add'; } }), 'Add these snaps (another game)'),
        h('label', { 'class': 'chk' }, h('input', { type: 'radio', name: 'mode', checked: S.mode !== 'add', onchange: function () { S.mode = 'replace'; } }), 'Replace them with this file')) : null));

    w.appendChild(nav('start', function () {
      var miss = SB.IMPORT_FIELDS.filter(function (f) { return f.need && !(S.map[f.k] >= 0); });
      if (miss.length) { S.err = 'Pick a column for: ' + miss.map(function (f) { return f.label; }).join(', '); return draw(); }
      if (!S.oppId) {
        if (!String(S.oppName || '').trim()) { S.err = 'Type the opponent name.'; return draw(); }
        S.oppId = SB.store.addOpponent(S.oppName);
      }
      var im = {};
      SB.IMPORT_FIELDS.forEach(function (f) { if (S.map[f.k] >= 0) im[f.k] = S.headers[S.map[f.k]]; });
      SB.store.data.importMap = im;
      var list = toSnaps(), cur = scout()[S.oppId];
      if (cur && S.mode === 'add') { cur.snaps = cur.snaps.concat(list); cur.files = (cur.files || []).concat(S.file); }
      else scout()[S.oppId] = { id: S.oppId, snaps: list, files: [S.file], imported: Date.now() };
      SB.store.save();
      SB.toast(list.length + ' snaps saved for ' + SB.store.opponentName(S.oppId));
      go('forms');
    }, 'Save snaps & continue →'));
  }

  /* ---- 3. formations ---- */
  function formSelect(cur, onch, blank) {
    return h('select', { onchange: onch },
      h('option', { value: '' }, blank || '- skip (no cards) -'),
      SB.FORMATION_GROUPS.map(function (g) {
        return h('optgroup', { label: g }, SB.FORMATIONS.filter(function (f) { return f.group === g; }).map(function (f) {
          return h('option', { value: f.id, selected: f.id === cur }, SB.formationName(f) + ' (' + f.str + ')');
        }));
      }));
  }
  function bfSelect(cur, onch) {
    var seen = {};
    return h('select', { onchange: onch }, SB.BACKFIELDS.map(function (b) {
      var base = b.id.replace(/_(l|r)$/, '_l');
      if (seen[base]) return null;
      seen[base] = 1;
      return h('option', { value: base, selected: (cur || '').replace(/_(l|r)$/, '_l') === base }, b.side ? b.name + ' (away from strength)' : b.name);
    }));
  }
  function stepForms(w) {
    var list = valid(), rn = runs();
    var fc = count(list, function (s) { return s.form; }), rc = count(rn, function (s) { return s.form; });
    var names = top(fc);
    var A = SB.store.data.aliases.formation;
    function setAlias(n, f, bf) {
      var cur = SB.formationAlias(n);
      A[n] = { f: f != null ? f : cur.f, bf: bf != null ? bf : cur.bf };
      // unconfirmed look-alike names (typos) follow along
      if (f) names.forEach(function (o) { if (o !== n && !A[o] && norm(o).length > 4 && lev(norm(o), norm(n)) <= 2) A[o] = { f: f, bf: A[n].bf }; });
      SB.store.save();
    }
    w.appendChild(h('h2', {}, 'Match their formations to your sheet'));
    w.appendChild(h('p', { 'class': 'muted' }, 'Hudl doesn\'t say where the backs line up, so pick a backfield for each. Your choices are remembered for every opponent.'));
    var allBf = h('div', { 'class': 'row', style: { display: 'flex', gap: '8px', alignItems: 'center', marginBottom: '10px', flexWrap: 'wrap' } },
      h('span', {}, 'Set every backfield to'),
      bfSelect(SB.store.data.importDefaults.backfield, function () {
        var v = this.value;
        SB.store.data.importDefaults.backfield = v;
        names.forEach(function (n) { setAlias(n, null, fitBackfield(SB.formationAlias(n).f, v)); });
        draw();
      }));
    w.appendChild(allBf);
    var todo = SB.formationsToDraw(list);
    if (todo.length) {
      w.appendChild(h('div', { 'class': 'need-draw' },
        h('h3', {}, 'Formations you still need to draw (' + todo.length + ')'),
        h('p', { 'class': 'small muted' }, 'These don\'t look like any formation you have. Draw each one once on the Formations tab - it is saved for the whole staff and matched automatically on every future import. ' +
          'Or pick a close one in the table below.'),
        h('table', { 'class': 'tbl' }, h('tr', {}, h('th', {}, 'Their name'), h('th', {}, 'Snaps'), h('th', {}, 'Runs'), h('th', {}, 'Start from'), h('th', {})),
          todo.map(function (t) {
            var start = { v: '' };
            return h('tr', {},
              h('td', {}, h('b', {}, t.name)), h('td', {}, t.snaps), h('td', {}, t.runs),
              h('td', {}, formSelect('', function () { start.v = this.value; }, 'Just the line')),
              h('td', {}, h('button', { 'class': 'btn small primary', onclick: function () { SB.drawFormationFor(t.name, start.v, 'import'); } }, 'Draw it')));
          }))));
    }
    var tbl = h('table', { 'class': 'tbl' }, h('tr', {}, h('th', {}, 'Their name'), h('th', {}, 'Snaps'), h('th', {}, 'Runs'), h('th', {}, 'Your formation'), h('th', {}, 'Backfield'), h('th', {}, 'Looks like')));
    names.forEach(function (n) {
      var a = SB.formationAlias(n);
      var strs = count(list.filter(function (s) { return s.form === n; }), function (s) { return s.str; });
      var preview = h('div', { 'class': 'mini' });
      if (a.f) {
        var p = makeCard({ f: a.f, bf: a.bf }, null, 'R', top(strs)[0] || '', '');
        p.assignments = [];
        preview.appendChild(SB.renderPlaySvg(p, { theme: 'light', thumb: true, view: SB.settings.view }));
      }
      tbl.appendChild(h('tr', { 'class': a.f ? (a.guessed ? 'guess' : '') : 'bad' },
        h('td', {}, h('b', {}, n), a.guessed && a.f ? h('div', { 'class': 'small muted' }, 'best guess - check it') : null),
        h('td', {}, fc[n]), h('td', {}, rc[n] || 0),
        h('td', {}, formSelect(a.f, function () { setAlias(n, this.value, null); draw(); }),
          h('div', {}, h('button', { 'class': 'link small', title: 'Draw their ' + n + ' on the Formations tab', onclick: function () { SB.drawFormationFor(n, a.f || '', 'import'); } }, a.f ? 'or draw a new one' : 'Draw it'))),
        h('td', {}, bfSelect(a.bf, function () { setAlias(n, null, this.value); draw(); })),
        h('td', {}, preview)));
    });
    w.appendChild(tbl);
    w.appendChild(nav('columns', function () {
      names.forEach(function (n) { if (!A[n]) { var a = SB.formationAlias(n); A[n] = { f: a.f, bf: a.bf }; } });
      SB.store.save();
      go('plays');
    }));
  }

  /* ---- 4. run plays ---- */
  function conceptSelect(cur, onch) {
    return h('select', { onchange: onch },
      h('option', { value: '' }, '- don\'t build a card -'),
      SB.CONCEPT_FAMILIES.map(function (fam) {
        return h('optgroup', { label: fam === 'Misc' ? 'Other (check these)' : fam }, SB.CONCEPTS.filter(function (c) { return c.family === fam; }).map(function (c) {
          return h('option', { value: c.id, selected: c.id === cur }, c.name);
        }));
      }));
  }
  function stepPlays(w) {
    var rn = runs(), pc = count(rn, function (s) { return s.play; });
    var A = SB.store.data.aliases.play;
    w.appendChild(h('h2', {}, 'Match their run plays to a run concept'));
    w.appendChild(h('p', { 'class': 'muted' }, 'The concept decides how the blocking is drawn. Pick "don\'t build" for plays you will draw yourself. Remembered for next time.'));
    var tbl = h('table', { 'class': 'tbl' }, h('tr', {}, h('th', {}, 'Their play'), h('th', {}, 'Runs'), h('th', {}, 'YPC'), h('th', {}, 'Run concept')));
    top(pc).forEach(function (n) {
      var a = SB.playAlias(n);
      tbl.appendChild(h('tr', { 'class': a.c ? (a.guessed ? 'guess' : '') : 'bad' },
        h('td', {}, h('b', {}, n || '(no play name)'), a.guessed && a.c ? h('div', { 'class': 'small muted' }, 'best guess - check it') : null),
        h('td', {}, pc[n]), h('td', {}, ydLabel(avg(rn.filter(function (s) { return s.play === n; })))),
        h('td', {}, conceptSelect(a.c, function () { A[n] = this.value; SB.store.save(); draw(); }))));
    });
    w.appendChild(tbl);
    // pass plays -> routes
    var ps = valid().filter(function (s) { return s.type === 'pass'; }), qc = count(ps, function (s) { return s.play; });
    var Q = SB.store.data.aliases.pass;
    if (top(qc).length) {
      w.appendChild(h('h2', { style: { marginTop: '18px' } }, 'Match their pass plays to routes'));
      w.appendChild(h('p', { 'class': 'muted' }, 'Pass cards get these routes drawn for them. Pick a pass concept (to their strength or away), or type the routes like X8 Z2 Y0 H1. Remembered for next time.'));
      var qt = h('table', { 'class': 'tbl' }, h('tr', {}, h('th', {}, 'Their play'), h('th', {}, 'Snaps'), h('th', {}, 'Avg'), h('th', {}, 'Routes')));
      top(qc).filter(Boolean).forEach(function (n) {
        var a = SB.passAlias(n);
        qt.appendChild(h('tr', { 'class': a.v ? (a.guessed ? 'guess' : '') : '' },
          h('td', {}, h('b', {}, n), a.guessed && a.v ? h('div', { 'class': 'small muted' }, 'best guess - check it') : null),
          h('td', {}, qc[n]), h('td', {}, ydLabel(avg(ps.filter(function (s) { return s.play === n; })))),
          h('td', {}, SB.passAliasSelect(a.v, function (v) { Q[n] = v; SB.store.save(); }))));
      });
      w.appendChild(qt);
    }
    var noType = valid().filter(function (s) { return !s.type; }).length;
    if (noType) w.appendChild(h('p', { 'class': 'small muted' }, noType + ' snaps have no run/pass value and are left out of run stats.'));
    w.appendChild(nav('forms', function () {
      top(pc).forEach(function (n) { if (A[n] == null) A[n] = SB.playAlias(n).c; });
      top(qc).filter(Boolean).forEach(function (n) { if (Q[n] == null) Q[n] = SB.passAlias(n).v; });
      SB.store.save();
      go('report');
    }, 'See the report →'));
  }

  /* ---- 5. report + build ---- */
  function bar(p) { return h('span', { 'class': 'bar' }, h('i', { style: { width: p + '%' } }), h('em', {}, p + '%')); }
  function stepReport(w) {
    var all = valid(), rn = runs(), ps = all.filter(function (s) { return s.type === 'pass'; });
    var name = SB.store.opponentName(S.oppId);
    w.appendChild(h('h2', {}, name + ' - tendencies'));
    var rp = SB.pct(rn.length, rn.length + ps.length);
    w.appendChild(h('div', { 'class': 'kpis' },
      kpi(all.length, 'snaps'), kpi(rp + '%', 'run'), kpi((100 - rp) + '%', 'pass'),
      kpi(ydLabel(avg(rn)), 'yards per carry'), kpi(pctOf(rn, explosive) + '%', 'runs of 10+'), kpi(pctOf(rn, success) + '%', 'run success')));
    w.appendChild(h('p', { 'class': 'small muted' }, 'Left / right are read as the offense\'s left and right. Success = 40% of the distance on 1st down, 60% on 2nd, all of it on 3rd/4th. Penalties are left out.'));

    // build cards
    var nIn = h('input', { type: 'number', min: 1, max: 30, value: S.nPlays || 6, style: { width: '64px' } });
    var kSel = h('select', { style: { width: 'auto' } }, [1, 2, 3].map(function (k) { return h('option', { value: k, selected: k === (S.perPlay || 2) }, k); }));
    var res = h('div');
    if (S.built && S.built.opp === S.oppId) res.appendChild(builtList(S.built.list));
    w.appendChild(h('div', { 'class': 'form build' },
      h('h2', {}, 'Build cards'),
      h('div', { 'class': 'row', style: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' } },
        'Top', nIn, 'run plays, in up to', kSel, 'formations each',
        h('button', { 'class': 'btn primary', onclick: function () {
          S.nPlays = Math.max(1, +nIn.value || 6); S.perPlay = +kSel.value;
          var list = SB.buildScoutCards(S.oppId, S.nPlays, S.perPlay);
          S.built = { opp: S.oppId, list: list };
          SB.toast(list.length ? 'Built ' + list.length + ' cards' : 'No cards built - match formations and run plays first');
          draw();
        } }, 'Build cards')),
      h('div', { 'class': 'small muted', style: { marginTop: '6px' } }, 'Each card is drawn in the formation, strength, direction and hash they use most, with their numbers on it. Building again updates the numbers but keeps your drawing changes.'),
      res, passBuild()));
    function passBuild() {
      if (!ps.length) return null;
      var pn = h('input', { type: 'number', min: 1, max: 30, value: S.nPass || 6, style: { width: '64px' } });
      var fill = SB.passCardsToFill(S.oppId).length;
      return h('div', { style: { marginTop: '12px', paddingTop: '10px', borderTop: '1px solid var(--line)' } },
        h('div', { 'class': 'row', style: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' } },
          'Top', pn, 'pass plays, in their most-used formation',
          h('button', { 'class': 'btn primary', onclick: function () {
            S.nPass = Math.max(1, +pn.value || 6);
            var list = SB.buildScoutPassCards(S.oppId, S.nPass, 1), withR = list.filter(function (r) { return r.routes; }).length, fresh = list.filter(function (r) { return !r.have; }).length;
            SB.toast(list.length ? 'Pass cards: ' + fresh + ' new, ' + withR + ' with routes drawn' : 'No pass cards built - match their formations first', 5000);
            S.built = { opp: S.oppId, list: list.concat(S.built && S.built.opp === S.oppId ? S.built.list : []) };
            draw();
          } }, 'Build pass cards'),
          fill ? h('button', { 'class': 'btn', title: 'Pass cards you already have with no routes yet', onclick: function () {
            var n = SB.fillPassCards(S.oppId); SB.toast('Drew routes on ' + n + ' card' + (n === 1 ? '' : 's')); draw();
          } }, 'Draw routes on ' + fill + ' pass card' + (fill === 1 ? '' : 's')) : null),
        h('div', { 'class': 'small muted', style: { marginTop: '6px' } }, 'Routes come from step 4 (Match their pass plays). Plays matched to "no routes" get a card you draw yourself.'));
    }

    // run plays
    var pc = count(rn, function (s) { return s.play; });
    w.appendChild(h('h3', {}, 'Run plays'));
    w.appendChild(h('table', { 'class': 'tbl' },
      h('tr', {}, h('th', {}, 'Play'), h('th', {}, 'Concept'), h('th', {}, 'Runs'), h('th', {}, '% of runs'), h('th', {}, 'YPC'), h('th', {}, '10+'), h('th', {}, 'Success'), h('th', {}, 'Right / Left'), h('th', {}, 'Formations')),
      top(pc).map(function (n) {
        var st = SB.runPlayStats(rn, n), c = SB.conceptById(SB.playAlias(n).c);
        var fs = count(rn.filter(function (s) { return s.play === n; }), function (s) { return s.form; });
        return h('tr', {},
          h('td', {}, h('b', {}, n)), h('td', { 'class': 'small' }, c ? c.name : h('span', { 'class': 'muted' }, '-')),
          h('td', {}, st.playSnaps), h('td', {}, bar(st.share)), h('td', {}, ydLabel(st.ypc)),
          h('td', {}, st.explosive + '%'), h('td', {}, st.success + '%'),
          h('td', {}, (st.dirs.R || 0) + ' / ' + (st.dirs.L || 0)),
          h('td', { 'class': 'small' }, top(fs).slice(0, 3).map(function (f) { return f + ' ' + fs[f]; }).join(', ')));
      })));

    // down & distance
    w.appendChild(h('h3', {}, 'Down & distance'));
    var dd = [];
    [1, 2, 3, 4].forEach(function (d) {
      var dl = all.filter(function (s) { return s.down === d; });
      if (!dl.length) return;
      var buckets = d === 1 ? [''] : ['short (1-3)', 'medium (4-6)', 'long (7+)'];
      buckets.forEach(function (b) {
        var bl = b ? dl.filter(function (s) { return distBucket(s.dist) === b; }) : dl;
        if (!bl.length) return;
        var br = bl.filter(function (s) { return s.type === 'run'; });
        var tp = count(br, function (s) { return s.play; });
        dd.push(h('tr', {}, h('td', {}, h('b', {}, ORD[d]), b ? ' & ' + b : ''), h('td', {}, bl.length),
          h('td', {}, bar(SB.pct(br.length, bl.filter(function (s) { return s.type; }).length))),
          h('td', { 'class': 'small' }, top(tp).slice(0, 3).map(function (p) { return p + ' ' + tp[p]; }).join(', ') || '-')));
      });
    });
    w.appendChild(h('table', { 'class': 'tbl' }, h('tr', {}, h('th', {}, 'Situation'), h('th', {}, 'Snaps'), h('th', {}, 'Run %'), h('th', {}, 'Top runs')), dd));

    // hash
    w.appendChild(h('h3', {}, 'By hash'));
    w.appendChild(h('table', { 'class': 'tbl' }, h('tr', {}, h('th', {}, 'Ball on'), h('th', {}, 'Snaps'), h('th', {}, 'Run %'), h('th', {}, 'Runs went right / left'), h('th', {}, 'Top runs')),
      ['L', 'M', 'R'].map(function (k) {
        var hl = all.filter(function (s) { return s.hash === k; });
        if (!hl.length) return null;
        var hr = hl.filter(function (s) { return s.type === 'run'; }), dc = count(hr, function (s) { return s.dir; }), tp = count(hr, function (s) { return s.play; });
        return h('tr', {}, h('td', {}, h('b', {}, { L: 'Left hash', M: 'Middle', R: 'Right hash' }[k])), h('td', {}, hl.length),
          h('td', {}, bar(SB.pct(hr.length, hl.filter(function (s) { return s.type; }).length))),
          h('td', {}, (dc.R || 0) + ' / ' + (dc.L || 0)),
          h('td', { 'class': 'small' }, top(tp).slice(0, 3).map(function (p) { return p + ' ' + tp[p]; }).join(', ') || '-'));
      })));

    // formations
    var fc = count(all, function (s) { return s.form; });
    w.appendChild(h('h3', {}, 'Formations'));
    w.appendChild(h('table', { 'class': 'tbl' }, h('tr', {}, h('th', {}, 'Formation'), h('th', {}, 'Snaps'), h('th', {}, 'Run %'), h('th', {}, 'Top plays')),
      top(fc).map(function (f) {
        var fl = all.filter(function (s) { return s.form === f; });
        var tp = count(fl, function (s) { return s.play; });
        var fa = SB.formationAlias(f);
        return h('tr', {}, h('td', {}, h('b', {}, f), fa.f ? h('span', { 'class': 'small muted' }, ' = ' + SB.formationName(SB.formationById(fa.f))) : null),
          h('td', {}, fl.length), h('td', {}, bar(SB.pct(fl.filter(function (s) { return s.type === 'run'; }).length, fl.filter(function (s) { return s.type; }).length))),
          h('td', { 'class': 'small' }, top(tp).slice(0, 4).map(function (p) { return p + ' ' + tp[p]; }).join(', ')));
      })));
    w.appendChild(nav('plays', null));
  }
  function kpi(v, l) { return h('div', { 'class': 'kpi' }, h('b', {}, v), h('span', {}, l)); }
  function builtList(list) {
    if (!list.length) return h('p', { 'class': 'err' }, 'No cards were built. Match their formations (step 3) and run plays (step 4) first.');
    return h('div', { style: { marginTop: '10px' } },
      h('div', { 'class': 'small' }, h('b', {}, list.filter(function (x) { return !x.updated && !x.have; }).length + ' new'), ', ' + list.filter(function (x) { return x.updated || x.have; }).length + ' already built:'),
      h('ul', { 'class': 'built' }, list.map(function (x) {
        return h('li', {}, h('a', { href: '#', onclick: function (e) { e.preventDefault(); SB.app.openPlay(x.id); } }, x.name), x.updated ? h('span', { 'class': 'muted small' }, ' (numbers updated)') : x.have ? h('span', { 'class': 'muted small' }, ' (already had it)') : x.routes ? h('span', { 'class': 'muted small' }, ' (routes drawn)') : null);
      })),
      h('button', { 'class': 'btn', onclick: function () { SB.app.showLibrary(S.oppId); } }, 'See them in the Library'));
  }

})(window.SB = window.SB || {});
