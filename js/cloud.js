/* Scout Card Builder - team playbook: shared storage in Firebase (Google sign-in + Firestore).
   Off unless js/firebase-config.js sets SB.FIREBASE_CONFIG and the page is opened from its web address.

   Signed in and on the team list: SB.store works on the team cache (localStorage TEAM_KEY).
   Every save is compared, item by item (card, script, Run Book drawing, opponent, scout data),
   with what the cloud last had; only the changed items are sent. Other coaches' changes arrive live.
   The browser's own cards stay untouched under the old key (store.LOCAL_KEY).
   Firestore: one collection per kind, one document per item {j: JSON text, u: time, su: server time, by: coach};
   a deleted item stays as a small marker {del: true} so every browser hears about it.
   Opening the site only asks for documents changed since this browser's last visit (su > cursor);
   once a week (or Settings > Reload everything) it reads everything again.
   'team/config' {admins:[emails], coaches:[emails]}; 'trash' keeps deleted cards for restoring. */
(function (SB) {
  'use strict';
  var TEAM_KEY = 'scoutCardBuilder.team.v1';
  var SYNC_KEY = 'scoutCardBuilder.team.synced';
  var MODE_KEY = 'scoutCardBuilder.mode';
  var SDK = 'https://www.gstatic.com/firebasejs/13.5.0/';
  var LISTS = ['plays', 'scripts', 'runbook', 'opponents', 'formations', 'marks'];
  var SINGLES = ['importMap', 'importDefaults', 'week', 'season'];
  var KINDS = LISTS.concat(['scout', 'shared', 'alias']);   // alias: one document per Hudl name you matched
  var TRASHED = { plays: 1, scripts: 1, runbook: 1, formations: 1 };

  /* state: off | loading | signedOut | checking | denied | ready | error */
  var cloud = SB.cloud = { state: 'off', user: null, role: null, team: null, pending: 0, failed: 0, backend: null, TEAM_KEY: TEAM_KEY };

  /* ---------------- small helpers ---------------- */
  function hash(s) {   // cyrb53: short fingerprint of an item's JSON
    var h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (var i = 0, ch; i < s.length; i++) {
      ch = s.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
  }
  function me() { return cloud.user ? (cloud.user.name || cloud.user.email) : ''; }
  cloud.isTeam = function () { return cloud.state === 'ready'; };

  /* local items of a kind, as {id: item} */
  function localItems(kind) {
    var d = SB.store.data, m = {};
    if (LISTS.indexOf(kind) >= 0) (d[kind] || []).forEach(function (x) { if (x && x.id) m[x.id] = x; });
    else if (kind === 'scout') Object.keys(d.scout || {}).forEach(function (k) { if (d.scout[k]) m[k] = d.scout[k]; });
    else if (kind === 'alias') ['formation', 'play', 'pass'].forEach(function (t) {
      var A = (d.aliases || {})[t] || {};
      Object.keys(A).forEach(function (n) { m[aliasId(t, n)] = { t: t, n: n, v: A[n] }; });
    });
    else SINGLES.forEach(function (k) { if (d[k] != null) m[k] = d[k]; });
    return m;
  }
  function aliasId(t, n) { return (t === 'pass' ? 'q' : t[0]) + '_' + hash(n); }
  function putLocal(kind, id, val) {
    var d = SB.store.data;
    if (LISTS.indexOf(kind) >= 0) {
      var arr = d[kind], i = arr.findIndex(function (x) { return x.id === id; });
      if (i >= 0) arr[i] = val;
      else if (kind === 'plays') arr.unshift(val);
      else arr.push(val);
      if (kind === 'opponents') arr.sort(function (a, b) { return String(a.name).localeCompare(b.name); });
    } else if (kind === 'scout') d.scout[id] = val;
    else if (kind === 'alias') { if (val && val.t) { d.aliases[val.t] = d.aliases[val.t] || {}; d.aliases[val.t][val.n] = val.v; } }
    else if (id === 'aliases') {
      // the old all-in-one list (before each name got its own document): take names we don't have yet
      ['formation', 'play', 'pass'].forEach(function (t) {
        var mine = d.aliases[t], theirs = (val && val[t]) || {};
        Object.keys(theirs).forEach(function (n) { if (!(n in mine)) mine[n] = theirs[n]; });
      });
    }
    else d[id] = val;
  }
  function removeLocal(kind, id) {
    var d = SB.store.data;
    if (LISTS.indexOf(kind) >= 0) d[kind] = d[kind].filter(function (x) { return x.id !== id; });
    else if (kind === 'scout') delete d.scout[id];
    else if (kind === 'alias') ['formation', 'play', 'pass'].forEach(function (t) {
      var A = d.aliases[t];
      Object.keys(A).forEach(function (n) { if (aliasId(t, n) === id) delete A[n]; });
    });
  }

  /* ---------------- sync state ---------------- */
  var FULL_EVERY = 7 * 864e5, MARGIN = 5 * 60000;
  var cursor = {};   // kind -> newest server time (ms) seen from the cloud
  var fullAt = 0;    // when this browser last read everything
  var fullMode = {}; // kind -> this session's listener reads everything
  var synced = {};   // kind -> id -> hash of what the cloud has
  var mem = {};      // kind -> id -> JSON of what the cloud has (only for trashable kinds; memory only)
  var loaded = {};   // kind -> first full snapshot arrived
  var unsub = [];
  function resetSync() { synced = {}; mem = {}; loaded = {}; KINDS.forEach(function (k) { synced[k] = {}; mem[k] = {}; }); }
  resetSync();
  function loadSynced(project) {
    resetSync();
    try {
      var o = JSON.parse(localStorage.getItem(SYNC_KEY) || 'null');
      cursor = {}; fullAt = 0;
      if (o && o.project === project) {
        KINDS.forEach(function (k) { synced[k] = o.synced[k] || {}; });
        cursor = o.cursor || {}; fullAt = o.fullAt || 0;
      }
    } catch (e) { /* start fresh */ }
    // what the cache holds and the cloud had at last sync -> remember it for the trash
    KINDS.forEach(function (k) {
      if (!TRASHED[k]) return;
      var m = localItems(k);
      Object.keys(m).forEach(function (id) { var j = JSON.stringify(m[id]); if (synced[k][id] === hash(j)) mem[k][id] = j; });
    });
  }
  var saveSyncT = null;
  function saveSynced() {
    clearTimeout(saveSyncT);
    saveSyncT = setTimeout(function () {
      saveSyncedNow();
    }, 300);
  }
  function saveSyncedNow() {
    clearTimeout(saveSyncT);
    try { localStorage.setItem(SYNC_KEY, JSON.stringify({ project: cloud.project, synced: synced, cursor: cursor, fullAt: fullAt })); } catch (e) { /* ignore */ }
  }

  /* ---------------- incoming changes ---------------- */
  var changed = { kinds: {}, plays: {}, by: {} }, refreshT = null;
  function noteChange(kind, id, by) {
    changed.kinds[kind] = 1;
    if (kind === 'plays') changed.plays[id] = 1;
    if (by && by !== me()) changed.by[by] = 1;
    clearTimeout(refreshT);
    refreshT = setTimeout(function () {
      var c = changed; changed = { kinds: {}, plays: {}, by: {} };
      SB.store.save(true);
      if (SB.app && SB.app.refresh) SB.app.refresh(c);
    }, 250);
  }

  /* one listener batch: [{type:'added'|'modified'|'removed', id, data}] ; full = true on the first complete snapshot */
  function applyRemote(kind, changes, full, allIds) {
    var s = synced[kind], local = localItems(kind);
    changes.forEach(function (ch) {
      if (ch.su && (!cursor[kind] || ch.su > cursor[kind])) cursor[kind] = ch.su;
      var id = ch.id, cur = local[id], curH = cur != null ? hash(JSON.stringify(cur)) : null;
      var localEdited = cur != null && curH !== s[id];       // changed here and not sent yet: keep ours
      if (ch.type === 'removed' || (ch.data && ch.data.del)) {
        if (localEdited) return;
        if (cur != null) { removeLocal(kind, id); noteChange(kind, id); }
        delete s[id]; delete mem[kind][id];
        return;
      }
      var j = ch.data && ch.data.j;
      if (typeof j !== 'string') return;
      var h = hash(j);
      if (s[id] === h && !localEdited) return;              // already have it
      if (localEdited && curH !== h) return;
      var val;
      try { val = JSON.parse(j); } catch (e) { return; }
      putLocal(kind, id, val);
      s[id] = h; if (TRASHED[kind]) mem[kind][id] = j;
      noteChange(kind, id, ch.data.by);
    });
    if (full && allIds) {
      // deleted by another coach while this browser was away (or by an older version of the site)
      Object.keys(s).forEach(function (id) {
        if (allIds[id]) return;
        var cur = local[id];
        if (cur == null || hash(JSON.stringify(cur)) === s[id]) {
          if (cur != null) { removeLocal(kind, id); noteChange(kind, id); }
          delete s[id]; delete mem[kind][id];
        }
      });
    }
    if (full) {
      loaded[kind] = true;
      if (!cursor[kind]) cursor[kind] = 1;    // read it all once; from now on only newer documents
    }
    saveSynced();
    if (full && KINDS.every(function (k) { return loaded[k]; })) {
      if (KINDS.every(function (k) { return fullMode[k]; })) fullAt = Date.now();
      saveSyncedNow();
      setState('ready');
      schedulePush(10);
      if (myPres.play || myPres.script) { presSent = ''; sendPresence(); }
    }
  }

  /* ---------------- outgoing changes ---------------- */
  var pushT = null;
  function schedulePush(ms) {
    if (!cloud.backend || !cloud.user) return;
    clearTimeout(pushT);
    pushT = setTimeout(push, ms == null ? 800 : ms);
    updatePill();
  }
  cloud.flush = function () { clearTimeout(pushT); return push(); };

  function push() {
    pushT = null;
    if (cloud.state !== 'ready') return Promise.resolve();
    var B = cloud.backend, jobs = [], who = me(), now = Date.now(), touched = false;
    KINDS.forEach(function (kind) {
      if (!loaded[kind]) return;
      var m = localItems(kind), s = synced[kind];
      Object.keys(m).forEach(function (id) {
        var it = m[id], j = JSON.stringify(it), h = hash(j);
        if (s[id] === h) return;
        if (TRASHED[kind] && it && typeof it === 'object') {
          it.updatedBy = who;
          if (!it.createdBy) it.createdBy = who;
          j = JSON.stringify(it); h = hash(j); touched = true;
        }
        s[id] = h; if (TRASHED[kind]) mem[kind][id] = j;
        jobs.push(job(B.set(kind, id, { j: j, u: now, by: who }), kind, id));
      });
      Object.keys(s).forEach(function (id) {
        if (m[id] != null || kind === 'shared') return;
        var old = mem[kind][id];
        delete s[id]; delete mem[kind][id];
        if (old) jobs.push(job(B.set('trash', kind + '__' + id, { j: old, kind: kind, u: now, by: who }), 'trash', id));
        jobs.push(job(B.set(kind, id, { del: true, u: now, by: who }), kind, id, true));   // a marker, so every browser hears about it
      });
    });
    if (touched) SB.store.save(true);
    if (!jobs.length) { updatePill(); return Promise.resolve(); }
    saveSynced();
    cloud.pending += jobs.length; updatePill();
    return Promise.all(jobs);

    function job(p, kind, id, isDel) {
      return Promise.resolve(p).then(function () {
        cloud.pending--; cloud.failed = 0; updatePill();
      }, function (e) {
        cloud.pending--; cloud.failed++;
        console.warn('Team save failed', kind, id, e);
        if (!isDel && synced[kind]) delete synced[kind][id];   // try again on the next save
        saveSynced(); updatePill();
        if (cloud.failed === 1) SB.toast('Could not save to the team playbook (' + ((e && e.code) || 'no connection') + '). It stays on this computer and will try again.', 6000);
        clearTimeout(retryT); retryT = setTimeout(function () { schedulePush(0); }, 30000);
      });
    }
  }
  var retryT = null;

  /* ---------------- entering / leaving team mode ---------------- */
  function enterTeam() {
    try { localStorage.setItem(MODE_KEY, 'team'); } catch (e) { /* ignore */ }
    SB.store.useKey(TEAM_KEY);
    loadSynced(cloud.project);
    listenAll();
    presence = {}; presSent = '';
    listenPresence();
    unsub.push(cloud.backend.listenDoc('team', 'config', function (data) {
      cloud.team = data || { admins: [], coaches: [] };
      if (SB.app && SB.app.refresh) SB.app.refresh({ kinds: { team: 1 }, plays: {}, by: {} });
    }, function () { /* coaches can read it; ignore */ }));
    if (SB.app && SB.app.refresh) SB.app.refresh({ kinds: { all: 1 }, plays: {}, by: {}, switched: true });
  }
  function listenAll() {
    var fresh = Date.now() - fullAt < FULL_EVERY;
    KINDS.forEach(function (kind) {
      var first = true;
      var since = fresh && cursor[kind] && Object.keys(synced[kind]).length ? Math.max(0, cursor[kind] - MARGIN) : null;
      fullMode[kind] = since == null;
      unsub.push(cloud.backend.listen(kind, function (changes, allIds, fromCache) {
        var full = first && !fromCache;
        if (full) first = false;
        applyRemote(kind, changes, full, since == null ? allIds : null);
      }, listenError, since));
    });
  }
  /* Settings > Reload everything: read the whole team playbook again */
  cloud.reloadAll = function () {
    if (cloud.state !== 'ready') return;
    unsub.forEach(function (f) { try { f(); } catch (e) { /* ignore */ } });
    unsub = []; loaded = {}; fullAt = 0; cursor = {};
    saveSyncedNow();
    setState('loading');
    listenAll();
    unsub.push(cloud.backend.listenDoc('team', 'config', function (data) { cloud.team = data || { admins: [], coaches: [] }; }, function () { /* ignore */ }));
  };
  function leaveTeam(why) {
    unsub.forEach(function (f) { try { f(); } catch (e) { /* ignore */ } });
    unsub = [];
    clearTimeout(pushT);
    resetSync();
    if (SB.store.key() !== SB.store.LOCAL_KEY) {
      SB.store.useKey(SB.store.LOCAL_KEY);
      if (SB.app && SB.app.refresh) SB.app.refresh({ kinds: { all: 1 }, plays: {}, by: {}, switched: true });
    }
    if (why !== 'denied') try { localStorage.removeItem(MODE_KEY); } catch (e) { /* ignore */ }
  }
  function listenError(e) {
    console.warn('Team playbook listener', e);
    if (e && e.code === 'permission-denied') { leaveTeam('denied'); setState('denied'); }
    else setState('error');
  }

  /* who is this coach on the team list? */
  function checkTeam() {
    setState('checking');
    var B = cloud.backend, email = cloud.user.email;
    return B.getDoc('team', 'config').then(function (cfg) {
      if (!cfg) {
        // first sign-in of the head coach (named in the security rules) creates the team list
        cfg = { admins: [email], coaches: [] };
        return B.setDoc('team', 'config', cfg).then(function () { return cfg; });
      }
      return cfg;
    }).then(function (cfg) {
      cloud.team = cfg;
      cloud.role = (cfg.admins || []).indexOf(email) >= 0 ? 'head' : (cfg.coaches || []).indexOf(email) >= 0 ? 'coach' : 'head';
      setState('loading');
      enterTeam();
    }, function (e) {
      if (e && e.code === 'permission-denied') { leaveTeam('denied'); setState('denied'); }
      else { console.warn(e); leaveTeam('error'); setState('error'); }
    });
  }

  /* ---------------- who has what open (presence/{uid}) ----------------
     Written only when a coach opens or leaves a card or script (plus a refresh every 15 min while
     editing), so 15 coaches cost a few hundred writes a day. Older than 30 min = gone. */
  var PRES_STALE = 30 * 60000, PRES_REFRESH = 15 * 60000;
  var presence = {}, presT = null, myPres = { play: '', script: '' }, presSent = '', presAt = 0;
  cloud.setEditing = function (what) {
    myPres = Object.assign({ play: '', script: '' }, what || {});
    clearTimeout(presT);
    presT = setTimeout(sendPresence, 800);
  };
  cloud.stillEditing = function () {   // called on edits: keep the notice alive during long sessions
    if (Date.now() - presAt > PRES_REFRESH && (myPres.play || myPres.script)) { presSent = ''; sendPresence(); }
  };
  function sendPresence() {
    if (cloud.state !== 'ready' || !cloud.user) return;
    var key = myPres.play + '|' + myPres.script;
    if (key === presSent) return;
    presSent = key; presAt = Date.now();
    Promise.resolve(cloud.backend.setDoc('presence', cloud.user.uid, { name: me(), email: cloud.user.email, play: myPres.play, script: myPres.script, at: presAt }))
      .catch(function (e) { presSent = ''; console.warn('presence', e); });
  }
  function clearPresence() {
    if (!cloud.backend || !cloud.user || !presSent || presSent === '|') return;
    presSent = '|';
    try { cloud.backend.setDoc('presence', cloud.user.uid, { name: me(), email: cloud.user.email, play: '', script: '', at: Date.now() }); } catch (e) { /* ignore */ }
  }
  /* other coaches who have this card / script open: [{name, at}] */
  cloud.editors = function (what) {
    var out = [], now = Date.now(), uid = cloud.user && cloud.user.uid;
    Object.keys(presence).forEach(function (id) {
      var p = presence[id];
      if (!p || id === uid || now - (p.at || 0) > PRES_STALE) return;
      if ((what.play && p.play === what.play) || (what.script && p.script === what.script)) out.push({ name: p.name || p.email, at: p.at });
    });
    return out;
  };
  /* everyone signed in lately: [{name, play, script, at}] */
  cloud.online = function () {
    var now = Date.now();
    return Object.keys(presence).map(function (id) { return Object.assign({ uid: id }, presence[id]); })
      .filter(function (p) { return now - (p.at || 0) < PRES_STALE; });
  };
  function listenPresence() {
    unsub.push(cloud.backend.listen('presence', function (changes) {
      changes.forEach(function (ch) { if (ch.type === 'removed') delete presence[ch.id]; else presence[ch.id] = ch.data; });
      if (SB.app && SB.app.refresh) SB.app.refresh({ kinds: { presence: 1 }, plays: {}, by: {} });
    }, function (e) { console.warn('presence listener', e); }));
  }
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') clearPresence();
    else if (myPres.play || myPres.script) { presSent = ''; cloud.setEditing(myPres); }
  });

  /* ---------------- public actions ---------------- */
  cloud.signIn = function () {
    if (!cloud.backend) return;
    cloud.backend.signIn().catch(function (e) {
      if (e && /popup-closed|cancelled-popup/.test(e.code || '')) return;
      alert('Google sign-in did not finish: ' + ((e && (e.message || e.code)) || e));
    });
  };
  cloud.signOut = function () {
    if (!cloud.backend) return;
    var go = function () { cloud.backend.signOut(); };
    if (cloud.pending) cloud.flush().then(go, go); else go();
  };
  cloud.setTeamList = function (cfg) { return cloud.backend.setDoc('team', 'config', cfg); };
  cloud.trashList = function () { return cloud.backend.listTrash(40); };
  cloud.restore = function (t) {
    var val = JSON.parse(t.j);
    putLocal(t.kind, val.id, val);
    SB.store.save(true);
    return cloud.backend.del('trash', t.id);
  };
  /* copy this browser's own cards (made before signing in) into the team playbook */
  cloud.localCounts = function () {
    var d = SB.store.readKey(SB.store.LOCAL_KEY);
    // only what is not in the team playbook yet
    function missing(kind) {
      if (!d) return 0;
      var have = {}; (SB.store.data[kind] || []).forEach(function (x) { have[x.id] = 1; });
      return d[kind].filter(function (x) { return !have[x.id]; }).length;
    }
    return { plays: missing('plays'), scripts: missing('scripts'), runbook: missing('runbook') };
  };
  cloud.copyLocalToTeam = function () {
    var d = SB.store.readKey(SB.store.LOCAL_KEY);
    if (!d) return 0;
    SB.store.importJSON(JSON.stringify({ data: d }), 'merge');
    // the merge keeps the team's own Hudl matches; add the ones only this browser had
    ['formation', 'play', 'pass'].forEach(function (k) {
      var t = SB.store.data.aliases[k], mine = d.aliases[k] || {};
      Object.keys(mine).forEach(function (n) { if (!(n in t)) t[n] = mine[n]; });
    });
    if (!SB.store.data.importMap && d.importMap) SB.store.data.importMap = d.importMap;
    SB.store.save(true);
    return SB.store.lastMergeCount || 0;
  };

  /* ---------------- status pill in the top bar ---------------- */
  function setState(s) {
    var was = cloud.state;
    cloud.state = s; updatePill();
    if (was !== s && SB.app && SB.app.refresh && SB.app.play) SB.app.refresh({ kinds: { team: 1 }, plays: {}, by: {} });   // Settings shows the new status
  }
  function updatePill() {
    var b = document.getElementById('cloudBtn');
    if (!b) return;
    var st = cloud.state, txt = '', cls = '';
    if (st === 'off') { b.hidden = true; return; }
    b.hidden = false;
    if (st === 'signedOut') { txt = 'Sign in to team'; cls = 'out'; }
    else if (st === 'denied') { txt = 'Not on team list'; cls = 'bad'; }
    else if (st === 'error') { txt = 'Team: offline'; cls = 'bad'; }
    else if (st !== 'ready') { txt = 'Connecting...'; }
    else if (cloud.failed) { txt = 'Not saved - retrying'; cls = 'bad'; }
    else if (cloud.pending || pushT && SB.store.key() === TEAM_KEY && hasUnsent()) { txt = 'Saving...'; cls = 'busy'; }
    else { txt = 'Team ✓ saved'; cls = 'ok'; }
    b.textContent = txt;
    b.className = 'cloud-pill ' + cls;
    b.title = cloud.user ? 'Signed in as ' + cloud.user.email : 'Share cards with the other coaches';
  }
  function hasUnsent() {
    return KINDS.some(function (kind) {
      if (!loaded[kind]) return false;
      var m = localItems(kind), s = synced[kind];
      return Object.keys(m).some(function (id) { return s[id] !== hash(JSON.stringify(m[id])); }) ||
        (kind !== 'shared' && Object.keys(s).some(function (id) { return m[id] == null; }));
    });
  }
  cloud.updatePill = updatePill;

  /* ---------------- Firebase backend ---------------- */
  function loadScript(src) {
    return new Promise(function (ok, bad) {
      var s = document.createElement('script');
      s.src = src; s.onload = ok; s.onerror = function () { bad(new Error('Could not load ' + src)); };
      document.head.appendChild(s);
    });
  }
  function firebaseBackend(fb, cfg) {
    var app = fb.initializeApp(cfg), auth = app.auth(), db = app.firestore();
    function col(kind) { return db.collection(kind); }
    return {
      project: cfg.projectId,
      onAuth: function (fn) { return auth.onAuthStateChanged(function (u) { fn(u ? { email: String(u.email || '').toLowerCase(), name: u.displayName || '', uid: u.uid } : null); }); },
      signIn: function () {
        var prov = new fb.auth.GoogleAuthProvider();
        prov.setCustomParameters({ prompt: 'select_account' });
        return auth.signInWithPopup(prov).catch(function (e) {
          if (e && (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment')) return auth.signInWithRedirect(prov);
          throw e;
        });
      },
      signOut: function () { return auth.signOut(); },
      listen: function (kind, fn, err, since) {
        var q = since == null ? col(kind) : col(kind).where('su', '>', fb.firestore.Timestamp.fromMillis(since));
        return q.onSnapshot(function (snap) {
          if (snap.metadata.hasPendingWrites) {
            // our own writes echo back first; only take changes made elsewhere
            var others = snap.docChanges().filter(function (c) { return !c.doc.metadata.hasPendingWrites; });
            if (!others.length) return;
            fn(others.map(conv), null, true);
            return;
          }
          var all = {};
          snap.docs.forEach(function (d) { if (!d.get('del')) all[d.id] = 1; });
          fn(snap.docChanges().map(conv), all, snap.metadata.fromCache);
        }, err);
        function conv(c) {
          var d = c.doc.data(), su = d.su && d.su.toMillis ? d.su.toMillis() : null;
          return { type: c.type, id: c.doc.id, data: d, su: su };
        }
      },
      listenDoc: function (kind, id, fn, err) {
        return col(kind).doc(id).onSnapshot(function (d) { fn(d.exists ? d.data() : null); }, err);
      },
      getDoc: function (kind, id) { return col(kind).doc(id).get().then(function (d) { return d.exists ? d.data() : null; }); },
      setDoc: function (kind, id, data) { return col(kind).doc(id).set(data); },
      set: function (kind, id, data) { data.su = fb.firestore.FieldValue.serverTimestamp(); return col(kind).doc(id).set(data); },
      del: function (kind, id) { return col(kind).doc(id).delete(); },
      listTrash: function (n) {
        return col('trash').orderBy('u', 'desc').limit(n).get().then(function (q) {
          return q.docs.map(function (d) { var x = d.data(); x.id = d.id; return x; });
        });
      }
    };
  }

  /* hook a backend in (the real Firebase one, or a stand-in for testing) */
  cloud.attach = function (backend) {
    cloud.backend = backend;
    cloud.project = backend.project;
    SB.store.onSave = function () { if (cloud.state === 'ready') schedulePush(); };
    backend.onAuth(function (u) {
      if (u && cloud.user && u.uid === cloud.user.uid && cloud.state === 'ready') return;
      if (!u) { cloud.user = null; cloud.role = null; cloud.team = null; leaveTeam('signout'); setState('signedOut'); return; }
      cloud.user = u;
      checkTeam();
    });
  };

  cloud.init = function () {
    var cfg = SB.FIREBASE_CONFIG;
    if (!cfg || !/^https?:$/.test(location.protocol)) { setState('off'); return; }
    // came back signed in last time: start on the team cache so the page doesn't flash this browser's own cards
    try { if (localStorage.getItem(MODE_KEY) === 'team') SB.store.setKey(TEAM_KEY); } catch (e) { /* ignore */ }
    setState('loading');
    loadScript(SDK + 'firebase-app-compat.js')
      .then(function () { return Promise.all([loadScript(SDK + 'firebase-auth-compat.js'), loadScript(SDK + 'firebase-firestore-compat.js')]); })
      .then(function () { cloud.attach(firebaseBackend(window.firebase, cfg)); })
      .catch(function (e) {
        console.warn(e);
        setState('error');
        if (SB.store.key() === TEAM_KEY) SB.toast('Can\'t reach the team playbook - showing the cards saved on this computer. Changes will not be shared until you are back online.', 7000);
      });
  };

  window.addEventListener('pagehide', clearPresence);
  window.addEventListener('beforeunload', function (e) {
    if (cloud.state === 'ready' && (cloud.pending || hasUnsent())) { cloud.flush(); e.preventDefault(); e.returnValue = ''; }
  });
})(window.SB = window.SB || {});
