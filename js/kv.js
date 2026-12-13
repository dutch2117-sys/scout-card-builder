/* Scout Card Builder - where the browser keeps the playbook.
   IndexedDB (hundreds of MB) instead of localStorage alone (about 5 MB for the whole site).
   SB.kv.ready(keys) loads the big values into memory once at startup; after that get() is instant
   and set() writes in the background. While a value is small (< 1.5 MB) a copy also goes to
   localStorage, which is written at once (safe if the tab closes right away); bigger values live
   only in IndexedDB. On load the newer of the two copies wins. No IndexedDB (rare) -> localStorage only. */
(function (SB) {
  'use strict';
  var DB = 'scoutCardBuilder', STORE = 'kv', MIRROR_MAX = 1500000;
  var db = null, cache = {}, stamp = {};

  function openDb() {
    return new Promise(function (ok) {
      try {
        if (!window.indexedDB) return ok(null);
        var rq = indexedDB.open(DB, 1);
        rq.onupgradeneeded = function () { rq.result.createObjectStore(STORE); };
        rq.onsuccess = function () { ok(rq.result); };
        rq.onerror = function () { ok(null); };
        rq.onblocked = function () { ok(null); };
      } catch (e) { ok(null); }
    });
  }
  function idbGet(k) {
    return new Promise(function (ok) {
      try {
        var rq = db.transaction(STORE, 'readonly').objectStore(STORE).get(k);
        rq.onsuccess = function () { ok(rq.result || null); };
        rq.onerror = function () { ok(null); };
      } catch (e) { ok(null); }
    });
  }
  function idbPut(k, rec) {
    return new Promise(function (ok, bad) {
      try {
        var tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).put(rec, k);
        tx.oncomplete = function () { ok(); };
        tx.onerror = tx.onabort = function () { bad(tx.error || new Error('IndexedDB write failed')); };
      } catch (e) { bad(e); }
    });
  }
  function lsGet(k) {
    try { var s = localStorage.getItem(k); return s == null ? null : { s: s, t: +(localStorage.getItem(k + ':t') || 0) }; } catch (e) { return null; }
  }

  SB.kv = {
    usingIdb: function () { return !!db; },
    /* load these keys into memory (call once before the app reads its data) */
    ready: function (keys) {
      return openDb().then(function (d) {
        db = d;
        return Promise.all(keys.map(function (k) {
          var ls = lsGet(k);
          if (!db) { if (ls) { cache[k] = ls.s; stamp[k] = ls.t; } return; }
          return idbGet(k).then(function (rec) {
            var best = rec && (!ls || (rec.t || 0) >= ls.t) ? rec : ls;
            if (!best) return;
            cache[k] = best.s; stamp[k] = best.t || 0;
            // first run with IndexedDB: move the old localStorage copy in
            if (!rec || (ls && ls.t > (rec.t || 0))) return idbPut(k, { s: best.s, t: best.t || Date.now() }).catch(function () { /* keep localStorage */ });
          });
        }));
      });
    },
    get: function (k) {
      if (k in cache) return cache[k];
      var ls = lsGet(k);
      return ls ? ls.s : null;
    },
    /* returns a promise; rejects only when nothing could be stored */
    set: function (k, s) {
      var t = Date.now(), lsOk = false;
      cache[k] = s; stamp[k] = t;
      try {
        if (s.length < MIRROR_MAX || !db) { localStorage.setItem(k, s); localStorage.setItem(k + ':t', String(t)); lsOk = true; }
        else { localStorage.removeItem(k); localStorage.removeItem(k + ':t'); }   // too big: free the space, IndexedDB has it
      } catch (e) { if (!db) return Promise.reject(e); }
      if (!db) return Promise.resolve();
      return idbPut(k, { s: s, t: t }).catch(function (e) { if (!lsOk) throw e; });
    },
    remove: function (k) {
      delete cache[k];
      try { localStorage.removeItem(k); localStorage.removeItem(k + ':t'); } catch (e) { /* ignore */ }
      if (db) try { db.transaction(STORE, 'readwrite').objectStore(STORE).delete(k); } catch (e) { /* ignore */ }
    }
  };
})(window.SB = window.SB || {});
