// IndexedDB-backed implementation of the original NiceNCM library cache.
// The upstream module expects a native SQLite bridge. The 32-bit CloudMusic
// renderer has IndexedDB instead, so this adapter preserves the same public
// contract, account isolation and expiry rules while keeping the data local.
(function (root) {
  "use strict";

  var namespace = root.NiceNCM;
  if (namespace._libraryCache) return;

  var DB_NAME = "nicencm-legacy-cache-v1";
  var DB_VERSION = 1;
  var STORE = "entries";
  var SHORT_TTL = 5 * 60 * 1000;
  var SNAPSHOT_TTL = 7 * 24 * 60 * 60 * 1000;
  var MAX_SHORT_ENTRIES = 200;
  var memory = new Map();
  var flights = new Map();
  var epochs = new Map();
  var writes = Promise.resolve();
  var dbPromise = null;
  var dbUnavailable = false;
  var writesSincePrune = 0;
  var stats = {
    hits: 0,
    misses: 0,
    writes: 0,
    failures: 0,
    memoryEntries: 0,
    storage: "memory"
  };

  function hasIndexedDB() {
    return !!(root.indexedDB && typeof root.indexedDB.open === "function");
  }

  function openDatabase() {
    if (!hasIndexedDB()) {
      dbUnavailable = true;
      stats.storage = "memory";
      return Promise.resolve(null);
    }
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve) {
      var settled = false;
      var timer = setTimeout(function () {
        // A brand-new Chromium profile can be busy initializing IndexedDB for
        // a moment. Do not poison the cache permanently: let the current call
        // fall back to memory and retry opening on the next request.
        dbPromise = null;
        finish(null);
      }, 1800);
      function finish(db) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(db || null);
      }
      var request;
      try {
        request = root.indexedDB.open(DB_NAME, DB_VERSION);
      } catch (_) {
        stats.failures++;
        finish(null);
        return;
      }
      request.onupgradeneeded = function () {
        var db = request.result;
        if (!db.objectStoreNames.contains(STORE)) {
          var store = db.createObjectStore(STORE, {keyPath: "id"});
          store.createIndex("updatedAt", "updatedAt", {unique: false});
          store.createIndex("owner", "owner", {unique: false});
        }
      };
      request.onsuccess = function () {
        var db = request.result;
        try {
          db.onversionchange = function () { db.close(); };
        } catch (_) {}
        // Requests made while a new profile was still initializing can have
        // fallen back to the in-memory map. Persist them as soon as this or a
        // later open succeeds instead of waiting for another unrelated write.
        flushMemory(db);
        if (settled) {
          dbPromise = Promise.resolve(db);
          dbUnavailable = false;
          stats.storage = "indexeddb";
          return;
        }
        finish(db);
      };
      request.onerror = function () {
        stats.failures++;
        dbPromise = null;
        finish(null);
      };
      request.onblocked = function () {
        // Another renderer can briefly hold the previous connection during a
        // reload. The timeout above keeps this call from stalling startup.
      };
    }).then(function (db) {
      if (!db) stats.storage = "memory";
      else {
        dbUnavailable = false;
        stats.storage = "indexeddb";
      }
      return db;
    });
    return dbPromise;
  }

  function flushMemory(db) {
    if (!db || !memory.size) return;
    try {
      var transaction = db.transaction(STORE, "readwrite");
      var store = transaction.objectStore(STORE);
      memory.forEach(function (record) { store.put(record); });
      transaction.onerror = function () { stats.failures++; };
      transaction.onabort = function () { stats.failures++; };
    } catch (_) {
      stats.failures++;
    }
  }

  function runTransaction(mode, action) {
    return openDatabase().then(function (db) {
      if (!db) return null;
      return new Promise(function (resolve) {
        var result = null;
        try {
          var transaction = db.transaction(STORE, mode);
          var request = action(transaction.objectStore(STORE));
          if (request) request.onsuccess = function () { result = request.result; };
          transaction.oncomplete = function () { resolve(result); };
          transaction.onerror = function () {
            stats.failures++;
            resolve(null);
          };
          transaction.onabort = function () {
            stats.failures++;
            resolve(null);
          };
        } catch (_) {
          stats.failures++;
          resolve(null);
        }
      });
    });
  }

  function readDatabase(id) {
    return runTransaction("readonly", function (store) {
      return store.get(id);
    });
  }

  function readAllDatabase() {
    return runTransaction("readonly", function (store) {
      return store.getAll();
    });
  }

  function putDatabase(record) {
    return runTransaction("readwrite", function (store) {
      return store.put(record);
    }).then(function () {
      stats.writes++;
      return true;
    });
  }

  function deleteDatabaseWhere(predicate) {
    return openDatabase().then(function (db) {
      if (!db) return false;
      return new Promise(function (resolve) {
        try {
          var transaction = db.transaction(STORE, "readwrite");
          var store = transaction.objectStore(STORE);
          var request = store.openCursor();
          request.onsuccess = function () {
            var cursor = request.result;
            if (!cursor) return;
            if (predicate(cursor.value)) cursor.delete();
            cursor.continue();
          };
          transaction.oncomplete = function () { resolve(true); };
          transaction.onerror = transaction.onabort = function () {
            stats.failures++;
            resolve(false);
          };
        } catch (_) {
          stats.failures++;
          resolve(false);
        }
      });
    });
  }

  function write(action) {
    var job = writes.then(action);
    writes = job.catch(function () { stats.failures++; });
    return job;
  }

  function remember(record) {
    memory.delete(record.id);
    memory.set(record.id, record);
    while (memory.size > 500) {
      var evicted = false;
      for (var id of memory.keys()) {
        if (id.indexOf("cache:") === 0) {
          memory.delete(id);
          evicted = true;
          break;
        }
      }
      if (!evicted) memory.delete(memory.keys().next().value);
    }
    stats.memoryEntries = memory.size;
  }

  async function readRecord(id) {
    if (memory.has(id)) return memory.get(id);
    var record = await readDatabase(id);
    if (record && typeof record === "object") remember(record);
    return record || null;
  }

  function deserialize(json) {
    return json === undefined || json === null ? undefined : JSON.parse(json);
  }

  function cacheId(owner, key) {
    return "cache:" + owner + ":" + key;
  }

  function snapshotId(owner, key) {
    return "snapshot:" + owner + ":" + key;
  }

  async function allRecords() {
    var records = new Map();
    var saved = await readAllDatabase();
    if (Array.isArray(saved)) {
      saved.forEach(function (record) {
        if (record && record.id) records.set(record.id, record);
      });
    }
    memory.forEach(function (record, id) {
      records.set(id, record);
    });
    return Array.from(records.values());
  }

  async function pruneShort(force) {
    writesSincePrune += 1;
    if (!force && writesSincePrune < 12) return;
    writesSincePrune = 0;
    var records = (await allRecords()).filter(function (record) {
      return record.kind === "cache";
    }).sort(function (a, b) {
      return Number(b.updatedAt) - Number(a.updatedAt);
    });
    var removed = records.slice(MAX_SHORT_ENTRIES);
    if (!removed.length) return;
    removed.forEach(function (record) { memory.delete(record.id); });
    var ids = new Set(removed.map(function (record) { return record.id; }));
    await deleteDatabaseWhere(function (record) { return ids.has(record.id); });
  }

  function accepts(record, ttl, options) {
    if (!record || typeof record.json !== "string") return false;
    var updatedAt = Number(record.updatedAt);
    if (!Number.isFinite(updatedAt) || updatedAt > Date.now()) return false;
    if (Date.now() - updatedAt >= ttl) return false;
    if (!options.accept) return true;
    try {
      return !!options.accept(deserialize(record.json));
    } catch (_) {
      return false;
    }
  }

  async function load(owner, key, loader, options) {
    if (!owner) return loader();
    owner = String(owner);
    key = String(key);
    options = options || {};
    var epoch = epochs.get(owner) || 0;
    var id = cacheId(owner, key);
    var token = id + ":epoch:" + epoch;
    if (flights.has(token)) return deserialize(await flights.get(token));

    var job = (async function () {
      var ttl = Math.max(1000, Number(options.ttl) || SHORT_TTL);
      var record = options.refresh ? null : await readRecord(id);
      if (!options.refresh && accepts(record, ttl, options) &&
          epoch === (epochs.get(owner) || 0)) {
        stats.hits++;
        return record.json;
      }

      stats.misses++;
      var value = await loader();
      var json = JSON.stringify(value);
      if (json !== undefined && epoch === (epochs.get(owner) || 0) &&
          (!options.accept || options.accept(value))) {
        var next = {
          id: id,
          kind: "cache",
          owner: String(owner),
          key: String(key),
          json: json,
          updatedAt: Date.now()
        };
        remember(next);
        await write(function () {
          return putDatabase(next).then(function () {
            return pruneShort(false);
          });
        });
      }
      return json;
    })();

    flights.set(token, job);
    try {
      return deserialize(await job);
    } finally {
      if (flights.get(token) === job) flights.delete(token);
    }
  }

  async function clear(owner) {
    if (!owner) return;
    var ownerText = String(owner);
    epochs.set(ownerText, (epochs.get(ownerText) || 0) + 1);
    var prefix = "cache:" + ownerText + ":";
    memory.forEach(function (_, id) {
      if (id.indexOf(prefix) === 0) memory.delete(id);
    });
    stats.memoryEntries = memory.size;
    await write(function () {
      return deleteDatabaseWhere(function (record) {
        return record.kind === "cache" && String(record.owner) === ownerText;
      });
    });
  }

  async function clearAll() {
    epochs.clear();
    memory.clear();
    stats.memoryEntries = 0;
    await write(function () {
      return deleteDatabaseWhere(function () { return true; });
    });
    return true;
  }

  function validSnapshotOwner(owner) {
    return /^[1-9]\d*$/.test(String(owner));
  }

  async function readSnapshot(owner, key) {
    if (!validSnapshotOwner(owner) || !key) return null;
    var record = await readRecord(snapshotId(owner, key));
    if (!record || Date.now() - Number(record.updatedAt) > SNAPSHOT_TTL) {
      if (record) {
        memory.delete(record.id);
        deleteDatabaseWhere(function (item) { return item.id === record.id; }).catch(function () {});
      }
      return null;
    }
    try {
      return JSON.parse(record.json);
    } catch (_) {
      stats.failures++;
      return null;
    }
  }

  async function saveSnapshot(owner, key, value) {
    if (!validSnapshotOwner(owner) || !key) return;
    var playlist = (key === "liked" || /^playlist:[1-9]\d*$/.test(key)) &&
      typeof value === "object" && value !== null && typeof value.complete === "boolean";
    var record = {
      id: snapshotId(owner, key),
      kind: "snapshot",
      owner: String(owner),
      key: String(key),
      json: JSON.stringify(value),
      updatedAt: Date.now()
    };
    if (playlist) {
      record.syncedTrackCount = value.complete && Array.isArray(value.songs)
        ? value.songs.length : null;
    }
    remember(record);
    await write(function () {
      return putDatabase(record).then(async function () {
        if (Date.now() - lastSnapshotPrune < 60 * 60 * 1000) return;
        lastSnapshotPrune = Date.now();
        var cutoff = Date.now() - SNAPSHOT_TTL;
        memory.forEach(function (item, id) {
          if (item.kind === "snapshot" && Number(item.updatedAt) < cutoff) memory.delete(id);
        });
        stats.memoryEntries = memory.size;
        await deleteDatabaseWhere(function (item) {
          return item.kind === "snapshot" && Number(item.updatedAt) < cutoff;
        });
      });
    });
  }

  var lastSnapshotPrune = 0;

  async function lastAccount() {
    var record = await readRecord("snapshot:last-account");
    if (!record || Date.now() - Number(record.updatedAt) > SNAPSHOT_TTL) return null;
    try {
      var account = JSON.parse(record.json);
      return account && /^[1-9]\d*$/.test(String(account.userId)) ? account : null;
    } catch (_) {
      stats.failures++;
      return null;
    }
  }

  async function rememberAccount(account) {
    var owner = String(account && account.userId);
    if (!validSnapshotOwner(owner)) return;
    var record = {
      id: "snapshot:last-account",
      kind: "meta",
      key: "last-account",
      json: JSON.stringify({
        userId: owner,
        nickname: account.profile && account.profile.nickname || account.nickname || ""
      }),
      updatedAt: Date.now()
    };
    remember(record);
    await write(function () { return putDatabase(record); });
  }

  async function forgetAccount(owner) {
    var current = await lastAccount();
    if (!current || String(current.userId) !== String(owner)) return;
    memory.delete("snapshot:last-account");
    stats.memoryEntries = memory.size;
    await write(function () {
      return deleteDatabaseWhere(function (record) {
        return record.id === "snapshot:last-account";
      });
    });
  }

  async function snapshotRecords(owner) {
    var ownerText = String(owner);
    return (await allRecords()).filter(function (record) {
      return record.kind === "snapshot" && String(record.owner) === ownerText;
    });
  }

  async function pendingPlaylists(owner, counts) {
    if (!owner) return [];
    var byKey = new Map();
    var records = await snapshotRecords(owner);
    records.forEach(function (record) {
      byKey.set(String(record.key), record);
    });
    if (counts) {
      var changed = [];
      counts.forEach(function (count, id) {
        var record = byKey.get("playlist:" + id);
        if (record && record.syncedTrackCount != null &&
            Number(record.syncedTrackCount) !== Number(count)) {
          changed.push("playlist:" + id);
        }
      });
      return changed;
    }
    var cutoff = Date.now() - SNAPSHOT_TTL;
    return records.filter(function (record) {
      var key = String(record.key);
      if (Number(record.updatedAt) < cutoff || record.syncedTrackCount != null) return false;
      if (key === "liked" || /^playlist:[1-9]\d*$/.test(key)) return true;
      if (/^amll:playlist:[1-9]\d*$/.test(key)) {
        return !byKey.has(key.slice("amll:".length));
      }
      return false;
    }).sort(function (a, b) {
      return Number(b.updatedAt) - Number(a.updatedAt);
    }).map(function (record) {
      return String(record.key);
    });
  }

  function sessionOwner(owner) {
    return /^(guest|[1-9]\d*)$/.test(String(owner));
  }

  async function readSession(owner) {
    if (!sessionOwner(owner)) throw new TypeError("invalid session owner");
    var record = await readRecord("session:" + owner);
    if (!record) return null;
    try {
      return JSON.parse(record.json);
    } catch (_) {
      return null;
    }
  }

  function saveSession(owner, value, serialized) {
    if (!sessionOwner(owner)) {
      return Promise.reject(new TypeError("invalid session owner"));
    }
    var json = serialized === undefined ? JSON.stringify(value) : serialized;
    if (typeof json !== "string") return Promise.resolve();
    if (json.length > 8 * 1024 * 1024) {
      return Promise.reject(new Error("Playback session is too large"));
    }
    var record = {
      id: "session:" + owner,
      kind: "session",
      owner: String(owner),
      json: json,
      updatedAt: Date.now()
    };
    remember(record);
    return write(function () { return putDatabase(record); });
  }

  async function readTracks() {
    // CloudMusic's private track database is unavailable to the plugin. Song
    // metadata is still cached by load() and missing rows fall back to the API.
    return [];
  }

  function getState() {
    return Object.freeze({
      hits: stats.hits,
      misses: stats.misses,
      writes: stats.writes,
      failures: stats.failures,
      memoryEntries: memory.size,
      activeRequests: flights.size,
      storage: stats.storage
    });
  }

  Object.defineProperty(namespace, "_libraryCache", {
    value: Object.freeze({
      load: load,
      clear: clear,
      clearAll: clearAll,
      pendingPlaylists: pendingPlaylists,
      revision: function (owner) { return epochs.get(String(owner)) || 0; },
      sessions: Object.freeze({read: readSession, save: saveSession}),
      snapshot: Object.freeze({
        read: readSnapshot,
        save: saveSnapshot,
        lastAccount: lastAccount,
        original: function () { return Promise.resolve(null); },
        rememberAccount: rememberAccount,
        forgetAccount: forgetAccount
      }),
      readTracks: readTracks,
      getState: getState
    }),
    configurable: false
  });
})(window);
