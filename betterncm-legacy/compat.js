// Compatibility host for running the original NiceNCM theme modules inside the
// 32-bit CloudMusic 2.10.x CEF process. Playback and metadata stay in the old
// client; this layer only translates its state into the SDK shape the themes use.
const createLegacyPlatform = (() => {
  const namespace = window.NiceNCM;
  const upstreamSdk = namespace.sdk;

  function deferred() {
    let resolve, reject;
    const promise = new Promise((ok, fail) => { resolve = ok; reject = fail; });
    return {promise, resolve, reject};
  }

  function failed(message, code) {
    const error = new Error(message);
    if (code) error.code = code;
    return Promise.reject(error);
  }

  function emptyPage(extra) {
    return Object.assign({items: [], total: 0, more: false, nextOffset: 0, meta: null}, extra || {});
  }

  function emptyPlaylistPage(playlistId) {
    return {songs: [], total: 0, meta: {id: String(playlistId || ""), name: "", trackIds: []}};
  }

  function normalizeUrl(url, size) {
    if (!url) return "";
    let value = String(url).trim()
      .replace(/^orpheus:\/\/cache\/\?/i, "")
      .replace(/^http:\/\/(?=(?:p\d+\.music\.126\.net|m\d+\.music\.126\.net|nos\.netease\.com)\/)/i, "https://");
    if (size && /^https:\/\/(?:[^/]+\.)?(?:music\.126\.net|nos\.netease\.com)\//i.test(value)) {
      const pixels = Math.max(1, Math.round(Number(size) || 0));
      const hashAt = value.indexOf("#");
      const hash = hashAt >= 0 ? value.slice(hashAt) : "";
      const withoutHash = hashAt >= 0 ? value.slice(0, hashAt) : value;
      const queryAt = withoutHash.indexOf("?");
      const path = queryAt >= 0 ? withoutHash.slice(0, queryAt) : withoutHash;
      const query = queryAt >= 0 ? withoutHash.slice(queryAt + 1) : "";
      // CloudMusic song objects often already carry a small thumbnail size
      // (for example ?param=100y100). Appending another param leaves the old
      // value in front and the CDN keeps serving that low-resolution copy.
      const parts = query ? query.split("&").filter(Boolean).filter(part => {
        const key = part.split("=", 1)[0].toLowerCase();
        return key !== "param" && key !== "thumbnail" && key !== "imageview" && key !== "enlarge";
      }) : [];
      parts.push("param=" + pixels + "y" + pixels);
      value = path + "?" + parts.join("&") + hash;
    }
    return value;
  }

  function artistsOf(song) {
    if (!song) return [];
    if (Array.isArray(song.ar)) return song.ar;
    if (Array.isArray(song.artists)) return song.artists;
    if (song.artist) return [{id: 0, name: String(song.artist)}];
    return [];
  }

  function makeSong(snapshot, fallbackId) {
    if (!snapshot || (!snapshot.title && !snapshot.cover && !snapshot.artist)) return null;
    const title = String(snapshot.title || "未知歌曲").trim() || "未知歌曲";
    const artistLabel = String(snapshot.artist || snapshot.artistsLabel || "").trim() || "未知艺人";
    const artistNames = artistLabel.split(/\s+\/\s+/).filter(Boolean);
    const rawArtists = Array.isArray(snapshot.artists) && snapshot.artists.length
      ? snapshot.artists
      : artistNames.map(name => ({id: 0, name}));
    const cover = normalizeUrl(snapshot.cover || snapshot.picUrl || "");
    const albumName = String(snapshot.album || snapshot.albumName || "未知专辑").trim() || "未知专辑";
    const durationMs = Math.max(0, Number(snapshot.duration) || 0) * 1000;
    const stableId = snapshot.id != null && String(snapshot.id).trim()
      ? String(snapshot.id)
      : fallbackId || ("legacy-" + JSON.stringify([title, artistLabel, cover]).slice(0, 120));
    const song = {
      id: stableId,
      name: title,
      ar: rawArtists.map(item => ({
        id: Number.isFinite(Number(item && item.id)) && Number(item.id) > 0 ? Number(item.id) : 0,
        name: String((item && (item.name || item.nickname)) || "未知艺人")
      })),
      artists: rawArtists.map(item => ({id: 0, name: String((item && item.name) || "未知艺人")})),
      al: {
        id: snapshot.albumId ? Number(snapshot.albumId) || 0 : 0,
        name: albumName,
        picUrl: cover
      },
      album: {id: 0, name: albumName, picUrl: cover},
      dt: durationMs,
      duration: durationMs,
      localPath: "",
      _legacy: true
    };
    return song;
  }

  function normalizeRecommendedPlaylists(payload) {
    return (Array.isArray(payload && payload.result) ? payload.result : [])
      .map(item => ({
        id: item.id,
        name: item.name || "推荐歌单",
        coverImgUrl: normalizeUrl(item.coverImgUrl || item.picUrl || "", 640),
        playCount: Number(item.playCount) || 0,
        creator: item.creator || {nickname: item.copywriter || "网易云音乐"},
        alg: item.alg || ""
      }))
      .filter(item => item.id && item.name);
  }

  const recommendationPageSize = 15;

  // The legacy endpoint ignores offset. Continue after the displayed page,
  // including a page restored from the current account's snapshot.
  function recommendationPage(items, previous = []) {
    const pool = [...new Map(items.map(item => [String(item.id), item])).values()];
    const last = previous[previous.length - 1];
    const start = last ? pool.findIndex(item => String(item.id) === String(last.id)) + 1 : 0;
    return pool.slice(start).concat(pool.slice(0, start)).slice(0, recommendationPageSize);
  }

  function activeIndex(lines, position) {
    if (!Array.isArray(lines) || !lines.length || !Number.isFinite(lines[0] && lines[0].time) ||
        !Number.isFinite(position)) return -1;
    let low = 0, high = lines.length;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (lines[middle].time <= position) low = middle + 1;
      else high = middle;
    }
    return low - 1;
  }

  function normalizeCurrentLyrics(snapshot) {
    const source = snapshot && snapshot.lyricLines;
    if (Array.isArray(source) && source.length) {
      const lines = source.map((line, index) => ({
        time: Number.isFinite(Number(line.time)) ? Number(line.time) : index,
        text: String(line.text || line.originalLyric || "").trim(),
        translation: String(line.translation || line.translatedLyric || "").trim(),
        romanization: String(line.romanization || line.romanLyric || "").trim(),
        words: Array.isArray(line.words) ? line.words : undefined
      })).filter(line => line.text);
      const synced = source.some(line => Number.isFinite(Number(line.time))) &&
        !source.some(line => line.unsynced === true || line.unsynced);
      if (synced) lines.sort((a, b) => a.time - b.time);
      return {
        lines,
        timedLines: [],
        synced,
        source: "网易云音乐",
        instrumental: false,
        song: null,
        status: "ready",
        error: null
      };
    }
    const plain = Array.isArray(snapshot && snapshot.lyrics) ? snapshot.lyrics : [];
    const lines = plain.map((text, index) => ({time: index, text: String(text || "").trim()}))
      .filter(line => line.text);
    const synced = !!snapshot && snapshot.activeIndex >= 0 && lines.length > 1;
    return {
      lines: synced ? lines.map((line, index) => ({...line, time: index})) : lines.map(line => ({...line, time: null})),
      timedLines: [],
      synced,
      source: "网易云音乐",
      instrumental: false,
      song: null,
      status: lines.length ? "ready" : "ready",
      error: null
    };
  }

  function create(options) {
    const adapter = options.adapter;
    const onMode = options.setMode || function () {};
    const openConfig = options.openConfig || function () {};
    const notify = options.notify || function () {};
    const getCloseBehavior = options.getCloseBehavior || function () { return "tray"; };
    const ns = window.NiceNCM;
    const listenerSets = {
      player: new Set(),
      lyrics: new Set(),
      library: new Set(),
      error: new Set()
    };
    let disposed = false;
    let timer = null;
    let windowFocused = true;
    let initialized = deferred();
    let currentSnapshot = {title: "", artist: "", cover: "", playing: false, elapsed: 0, duration: 0, lyrics: [], activeIndex: -1};
    let currentSong = null;
    let playId = "legacy-play-0";
    let songSerial = 0;
    let lastPlaying = false;
    let lastSongKey = "";
    let lastStatus = "paused";
    let currentPlayback = {
      status: "paused", current: 0, duration: 0, volume: 0.7, playId,
      songId: null, buffering: false, pendingStatus: null
    };
    let trackQueue = [];
    const queueCache = new Map();
    let shuffle = false;
    let repeatOne = false;
    let pendingMessage = "";
    let playbackSource = "legacy";
    let dynamicLoader = null;
    let dynamicLoading = null;
    let lastAudibleVolume = 0.7;
    let stopEndListener = null;
    let windowStatus = "restore";
    let windowMaximized = false;
    let windowWatchers = 0;
    const windowSubscribers = new Set();

    function emit(set, value) {
      for (const fn of Array.from(set)) {
        try { fn(value); } catch (error) { console.warn("NiceNCM Legacy:", error); }
      }
    }

    function reportError(error) {
      if (!error) return;
      emit(listenerSets.error, error instanceof Error ? error : new Error(String(error)));
    }

    function readLegacy() {
      try {
        return adapter && typeof adapter.read === "function" ? adapter.read() || currentSnapshot : currentSnapshot;
      } catch (error) {
        pendingMessage = String(error && error.message || error);
        return currentSnapshot;
      }
    }

    function songKeyOf(snapshot) {
      return JSON.stringify([
        snapshot && snapshot.id, snapshot && snapshot.title, snapshot && snapshot.artist,
        snapshot && snapshot.album, snapshot && snapshot.cover
      ]);
    }

    function readLegacyMode() {
      try {
        const setting = window.dc && window.dc.setting;
        const mode = setting && typeof setting.hS === "function" ? setting.hS() : "";
        if (typeof mode === "string" && mode) {
          shuffle = mode === "playrandom";
          repeatOne = mode === "playcycle";
          return mode;
        }
      } catch (_) {}
      return "";
    }

    function setLegacyMode(mode) {
      try {
        const ctl = window.ctl;
        if (ctl && ctl.defPlayer && typeof ctl.defPlayer.HP === "function") {
          ctl.defPlayer.HP(null, mode);
          return true;
        }
      } catch (_) {}
      try {
        const setting = window.dc && window.dc.setting;
        if (setting && typeof setting.cS === "function") {
          setting.cS(null, mode);
          return true;
        }
      } catch (_) {}
      return false;
    }

    function readLegacyVolume() {
      try {
        const player = window.ctl && window.ctl.cefPlayer;
        if (player && typeof player.K6 === "function") {
          const value = Number(player.K6());
          if (Number.isFinite(value) && value >= 0 && value <= 1) return value;
        }
      } catch (_) {}
      return null;
    }

    function writeLegacyVolume(value) {
      try {
        const player = window.ctl && window.ctl.cefPlayer;
        if (player && typeof player.F6 === "function") {
          player.F6(value);
          return true;
        }
      } catch (_) {}
      try {
        const channel = window.channel;
        if (channel && typeof channel.call === "function") {
          channel.call("audioplayer.setVolume", function () {}, ["", "", value]);
          return true;
        }
      } catch (_) {}
      return false;
    }

    function createDynamicLoader(source) {
      if (source !== "roaming" && source !== "heartmode") return null;
      return function loadMore(state) {
        if (source === "roaming") return upstreamSdk.recommendations.getPrivateRoaming();
        return upstreamSdk.recommendations.getHeartMode(state.song ? {
          songId: state.song.id,
          startMusicId: state.queue.length ? state.queue[0].id : state.song.id
        } : {});
      };
    }

    function callLegacyWindowCommand(name, args) {
      try {
        const channel = window.channel;
        if (!channel || typeof channel.call !== "function") return false;
        channel.call(name, function () {}, Array.isArray(args) ? args : []);
        return true;
      } catch (error) {
        return false;
      }
    }

    function inferWindowMaximized() {
      try {
        const screen = window.screen;
        if (!screen || !window.outerWidth || !window.outerHeight ||
            !screen.availWidth || !screen.availHeight) return windowMaximized;
        const widthMatches = Math.abs(window.outerWidth - screen.availWidth) <= 2;
        const heightMatches = Math.abs(window.outerHeight - screen.availHeight) <= 2;
        return widthMatches && heightMatches;
      } catch (_) {
        return windowMaximized;
      }
    }

    function currentWindowState() {
      const doc = window.document;
      const fullscreen = Boolean(
        windowStatus === "fullScreen" ||
        (doc && (doc.fullscreenElement || doc.webkitFullscreenElement))
      );
      return {
        status: windowStatus,
        maximized: windowMaximized || windowStatus === "maximize" || fullscreen,
        fullscreen: fullscreen
      };
    }

    function publishWindowState() {
      const state = currentWindowState();
      for (const subscriber of Array.from(windowSubscribers)) {
        try { subscriber(state); } catch (error) { console.warn("NiceNCM Legacy window state:", error); }
      }
    }

    function applyWindowStatus(status) {
      const next = typeof status === "string" ? status : (status && status.status) || "";
      if (next) windowStatus = next;
      if (next === "maximize" || next === "fullScreen") windowMaximized = true;
      else if (next === "restore" || next === "main" || next === "minimize" || next === "hide" || next === "show") {
        windowMaximized = false;
      }
      publishWindowState();
    }

    function refreshWindowBounds() {
      const inferred = inferWindowMaximized();
      if (inferred !== windowMaximized) {
        windowMaximized = inferred;
        publishWindowState();
      } else {
        publishWindowState();
      }
    }

    function watchWindowState() {
      if (windowWatchers > 0) return;
      windowWatchers = 1;
      try {
        const bus = window.legacyNativeCmder;
        if (bus && typeof bus.appendRegisterCall === "function") {
          bus.appendRegisterCall("SizeStatus", "winhelper", applyWindowStatus);
        }
      } catch (_) {}
      try {
        window.addEventListener("resize", refreshWindowBounds);
        window.document.addEventListener("fullscreenchange", publishWindowState);
        window.document.addEventListener("webkitfullscreenchange", publishWindowState);
      } catch (_) {}
    }

    function unwatchWindowState() {
      if (windowWatchers === 0) return;
      windowWatchers = 0;
      try {
        const bus = window.legacyNativeCmder;
        if (bus && typeof bus.removeRegisterCall === "function") {
          bus.removeRegisterCall("SizeStatus", "winhelper");
        }
      } catch (_) {}
      try {
        window.removeEventListener("resize", refreshWindowBounds);
        window.document.removeEventListener("fullscreenchange", publishWindowState);
        window.document.removeEventListener("webkitfullscreenchange", publishWindowState);
      } catch (_) {}
    }

    function showWindowAction(action) {
      const changed = callLegacyWindowCommand("winhelper.showWindow", [action]);
      if (changed) {
        if (action === "maximize") applyWindowStatus("maximize");
        else if (action === "restore") applyWindowStatus("restore");
      }
      return changed;
    }

    function toggleLegacyMaximize() {
      const action = windowMaximized || windowStatus === "maximize" ? "restore" : "maximize";
      if (showWindowAction(action)) return Promise.resolve();
      if (clickLegacy([".m-winctrl .icn.revert.max", ".m-winctrl .icn.max", "#max"])) {
        return Promise.resolve();
      }
      return Promise.reject(new Error("老版网易云未响应最大化命令"));
    }

    function loadDynamicContinuation() {
      if (!dynamicLoader) return Promise.resolve(false);
      if (dynamicLoading) return dynamicLoading;
      const loader = dynamicLoader;
      let job;
      job = Promise.resolve()
        .then(() => loader(snapshotPlayerState()))
        .then(value => {
          if (disposed || dynamicLoader !== loader) return false;
          const batch = Array.isArray(value) ? value
            : value && Array.isArray(value.items) ? value.items : [];
          const known = new Set(trackQueue.map(song => String(song.id)));
          const additions = [];
          for (const song of batch) {
            if (!song || song.id == null || known.has(String(song.id))) continue;
            known.add(String(song.id));
            additions.push(song);
          }
          if (!additions.length) {
            return false;
          }
          if (!adapter || typeof adapter.append !== "function" || !adapter.append(additions)) return false;
          poll();
          return true;
        })
        .catch(error => {
          if (!disposed && dynamicLoader === loader) reportError(error);
          return false;
        })
        .finally(() => {
          if (dynamicLoading === job) dynamicLoading = null;
        });
      dynamicLoading = job;
      return job;
    }

    function currentQueuePosition() {
      if (!currentSong) return -1;
      return trackQueue.findIndex(song => String(song.id) === String(currentSong.id));
    }

    async function handlePlaybackEnd() {
      if (disposed || repeatOne || !dynamicLoader) return;
      const index = currentQueuePosition();
      if (index >= 0 && index < trackQueue.length - 1) return;
      if (!(await loadDynamicContinuation())) return;
      poll();
      if (!adapter || typeof adapter.action !== "function" || !adapter.action("next")) {
        reportError(new Error("漫游推荐已加载，但老版播放器未能继续播放"));
        return;
      }
      setTimeout(poll, 160);
    }

    function normalizeHotSearches(response) {
      const root = response && (response.data || response.result) || response || {};
      const list = Array.isArray(root) ? root
        : Array.isArray(root.hots) ? root.hots
        : Array.isArray(root.hotSearches) ? root.hotSearches
        : Array.isArray(root.hotList) ? root.hotList
        : Array.isArray(root.data) ? root.data : [];
      return Array.from(new Set(list.map(item => {
        if (typeof item === "string") return item.trim();
        return String(item && (
          item.searchWord || item.keyword || item.first || item.word || item.name ||
          item.content || item.hotWord || item.query
        ) || "").trim();
      }).filter(Boolean))).slice(0, 8);
    }

    async function readHotSearches() {
      try {
        const current = await upstreamSdk.songs.hotSearches();
        if (Array.isArray(current) && current.length) return current;
      } catch (_) {}
      try {
        return normalizeHotSearches(await ns._transport.request("/api/hot/search/info/get", {}));
      } catch (_) {
        return [];
      }
    }

    function refreshQueue() {
      if (!adapter || typeof adapter.queue !== "function") return false;
      let items;
      try {
        items = adapter.queue();
      } catch (_) {
        return false;
      }
      if (!Array.isArray(items)) return false;
      const next = [];
      for (let index = 0; index < items.length; index += 1) {
        const raw = items[index];
        const rawId = raw && raw.id != null ? String(raw.id) : "";
        if (currentSong && rawId && String(currentSong.id) === rawId) {
          next.push(currentSong);
          continue;
        }
        const itemKey = songKeyOf(raw) + "|" + index;
        let song = queueCache.get(itemKey);
        if (!song) {
          song = makeSong(raw, "legacy-queue-" + index);
          queueCache.set(itemKey, song);
        }
        if (song) next.push(song);
      }
      trackQueue = next;
      return true;
    }

    function poll() {
      if (disposed) return;
      const snapshot = readLegacy();
      currentSnapshot = snapshot;
      readLegacyMode();
      const key = songKeyOf(snapshot);
      const songChanged = key !== lastSongKey;
      if (songChanged) {
        lastSongKey = key;
        songSerial += 1;
        currentSong = makeSong(snapshot, "legacy-song-" + songSerial);
        playId = "legacy-play-" + songSerial + "-" + Date.now().toString(36);
      } else if (!currentSong && snapshot) {
        currentSong = makeSong(snapshot, "legacy-song-" + songSerial);
      }
      if (!refreshQueue()) {
        if (songChanged) trackQueue = currentSong ? [currentSong] : [];
      }
      const playing = !!snapshot.playing;
      lastPlaying = playing;
      lastStatus = playing ? "playing" : (currentSong ? "paused" : "stopped");
      const elapsed = Math.max(0, Number(snapshot.elapsed) || 0);
      const duration = Math.max(0, Number(snapshot.duration) || 0);
      const nativeVolume = readLegacyVolume();
      const volume = nativeVolume === null ? currentPlayback.volume : nativeVolume;
      if (volume > 0.001) lastAudibleVolume = volume;
      const playback = {
        status: lastStatus,
        current: duration > 0 ? Math.min(elapsed, duration) : elapsed,
        duration,
        volume,
        playId,
        songId: currentSong ? currentSong.id : null,
        buffering: false,
        pendingStatus: null
      };
      currentPlayback = playback;
      const state = {
        song: currentSong,
        playback,
        queue: trackQueue.slice(),
        source: playbackSource,
        shuffle,
        repeatOne,
        dynamic: !!dynamicLoader,
        loading: false
      };
      emit(listenerSets.player, state);
      schedulePoll();
    }

    function snapshotPlayerState() {
      return {
        song: currentSong,
        playback: currentPlayback,
        queue: trackQueue.slice(),
        source: playbackSource,
        shuffle,
        repeatOne,
        dynamic: !!dynamicLoader,
        loading: false
      };
    }

    const player = {
      getState: snapshotPlayerState,
      subscribe(fn) {
        listenerSets.player.add(fn);
        try { fn(snapshotPlayerState()); } catch (error) { reportError(error); }
        return () => listenerSets.player.delete(fn);
      },
      async toggle() {
        if (!currentSong) return failed("请先在网易云播放一首歌", "PLAY_UNAVAILABLE");
        if (!adapter.action("toggle")) return failed("请在网易云原播放栏操作", "PLAY_UNAVAILABLE");
        poll();
      },
      async pause() {
        if (lastPlaying && !adapter.action("toggle")) return failed("请在网易云原播放栏暂停", "PLAY_UNAVAILABLE");
        poll();
      },
      async resume() {
        if (!currentSong) return failed("请先在网易云播放一首歌", "PLAY_UNAVAILABLE");
        if (!lastPlaying && !adapter.action("toggle")) return failed("请在网易云原播放栏继续播放", "PLAY_UNAVAILABLE");
        poll();
      },
      async stop() {
        if (lastPlaying) adapter.action("toggle");
        poll();
      },
      async next(settings) {
        const index = currentQueuePosition();
        if ((index < 0 || index >= trackQueue.length - 1) && dynamicLoader) {
          const loaded = await loadDynamicContinuation();
          if (loaded) poll();
        }
        if (!adapter.action("next")) return failed("请在网易云原播放栏切歌", "PLAY_UNAVAILABLE");
        poll();
        setTimeout(poll, 160);
      },
      async previous() {
        if (!adapter.action("prev")) return failed("请在网易云原播放栏切歌", "PLAY_UNAVAILABLE");
        poll();
      },
      async seek(seconds) {
        if (!(Number(seconds) >= 0) || !(await adapter.seek(Number(seconds)))) {
          return failed("请在网易云原播放栏调整进度", "PLAY_UNAVAILABLE");
        }
        poll();
      },
      async setShuffle(value) {
        const next = !!value;
        const mode = next ? "playrandom" : (repeatOne ? "playcycle" : "playorder");
        if (!setLegacyMode(mode)) return failed("老版客户端暂时无法切换播放模式", "PLAY_UNAVAILABLE");
        shuffle = next;
        if (next) repeatOne = false;
        poll();
      },
      async setRepeatOne(value) {
        const next = !!value;
        const mode = next ? "playcycle" : (shuffle ? "playrandom" : "playorder");
        if (!setLegacyMode(mode)) return failed("老版客户端暂时无法切换播放模式", "PLAY_UNAVAILABLE");
        repeatOne = next;
        if (next) shuffle = false;
        poll();
      },
      async moveQueue(from, to) {
        if (!adapter || typeof adapter.moveQueue !== "function" || !adapter.moveQueue(from, to)) {
          return failed("老版客户端暂时无法调整队列顺序", "PLAY_UNAVAILABLE");
        }
        poll();
      },
      async insertNext(song) {
        if (!song) return failed("未找到目标歌曲", "PLAY_UNAVAILABLE");
        if (!adapter || typeof adapter.append !== "function" ||
            !adapter.append([song], {insertNext: true})) {
          return failed("老版客户端暂时无法插入下一首", "PLAY_UNAVAILABLE");
        }
        poll();
      },
      async append(items) {
        if (!Array.isArray(items) || !items.length) return;
        if (adapter && typeof adapter.append === "function" && adapter.append(items)) {
          poll();
        }
      },
      async clearContinuation() {
        dynamicLoader = null;
        playbackSource = "legacy";
        poll();
      },
      async setVolume(value) { return music.setVolume(value); }
    };

    const recommendationApi = Object.assign({}, upstreamSdk.recommendations, {
      async getRecommendedPlaylists(previous) {
        try {
          const response = await ns._transport.request("/api/personalized/playlist", {
            limit: recommendationPageSize * 3,
            offset: 0
          });
          const items = normalizeRecommendedPlaylists(response);
          if (items.length >= 6) return recommendationPage(items, previous);
        } catch (error) {
          console.warn("NiceNCM Legacy recommended playlist fallback", error);
        }
        return upstreamSdk.recommendations.getRecommendedPlaylists();
      }
    });

    const sdk = {
      version: 17,
      apiContractVersion: "1.0",
      whenReady: () => Promise.resolve(),
      presentation: ns._presentation,
      artwork: Object.freeze({
        getUrl: (url, size) => normalizeUrl(url, size)
      }),
      localMusic: Object.freeze({
        isLocal: song => !!(song && (song.localPath || String(song.id || "").startsWith("local:"))),
        getArtwork: song => normalizeUrl(song && (song.al && song.al.picUrl || song.picUrl || ""), 640)
      }),
      coverColors: ns._coverColors,
      lyrics: Object.freeze({
        activeIndex: namespace._lyricSession.activeIndex,
        progress: () => 0
      }),
      themeSettings: ns._themeSettings,
      listening: Object.freeze({
        dayKey: ns._listening && ns._listening.dayKey,
        bounds: ns._listening && ns._listening.bounds,
        open(owner) {
          const store = ns._listening.create(window.localStorage, owner || "guest");
          return Object.freeze({
            period: (...args) => store.period(...args),
            month: (...args) => store.month(...args),
            history: () => store.history()
          });
        }
      }),
      recentTracks: Object.freeze({
        list: owner => ns._recentTracks(window.localStorage, owner || "guest").list().slice()
      }),
      account: upstreamSdk.account,
      songs: Object.freeze({
        async get(id) {
          if (currentSong && String(currentSong.id) === String(id)) return currentSong;
          return upstreamSdk.songs.get(id);
        },
        async getMany(ids) {
          const values = ids || [];
          const currentMatch = currentSong && values.find(id => String(id) === String(currentSong.id));
          if (!currentMatch) return upstreamSdk.songs.getMany(values);
          const rest = values.filter(id => String(id) !== String(currentSong.id));
          const fetched = rest.length ? await upstreamSdk.songs.getMany(rest) : [];
          const byId = new Map(fetched.map(song => [String(song.id), song]));
          byId.set(String(currentSong.id), currentSong);
          return values.map(id => byId.get(String(id))).filter(Boolean);
        },
        search: (...args) => upstreamSdk.songs.search(...args),
        hotSearches: readHotSearches,
        getLyrics: upstreamSdk.songs.getLyrics,
        listLiked: upstreamSdk.songs.listLiked,
        getLikedIds: upstreamSdk.songs.getLikedIds,
        setLiked: upstreamSdk.songs.setLiked,
        like: upstreamSdk.songs.like,
        unlike: upstreamSdk.songs.unlike,
        getUrl: upstreamSdk.songs.getUrl
      }),
      artists: upstreamSdk.artists,
      albums: upstreamSdk.albums,
      playlists: upstreamSdk.playlists,
      recommendations: recommendationApi,
      cloud: upstreamSdk.cloud,
      comments: upstreamSdk.comments,
      cache: upstreamSdk.cache,
      window: Object.freeze({
        initialize: async () => {},
        minimize: async function () {
          if (showWindowAction("minimize")) return;
          if (clickLegacy([".m-winctrl .icn.min", "#min"])) return;
          throw new Error("老版网易云未响应最小化命令");
        },
        toggleMaximize: async () => toggleLegacyMaximize(),
        maximize: async function () {
          if (showWindowAction("maximize")) return;
          if (clickLegacy([".m-winctrl .icn.max", "#max"])) return;
          throw new Error("老版网易云未响应最大化命令");
        },
        restore: async function () {
          if (showWindowAction("restore")) return;
          if (clickLegacy([".m-winctrl .icn.revert.max"])) return;
          throw new Error("老版网易云未响应还原窗口命令");
        },
        close: async () => closeLegacy(),
        hideToTray: async function () {
          if (showWindowAction("hide")) return;
          if (clickLegacy([".m-winctrl .icn.min", "#min"])) return;
          throw new Error("老版网易云未响应隐藏窗口命令");
        },
        activate: async function () {
          if (showWindowAction("show")) {
            callLegacyWindowCommand("winhelper.bringWindowToTop", []);
            return;
          }
          throw new Error("老版网易云未响应显示窗口命令");
        },
        drag: async function () {
          if (callLegacyWindowCommand("winhelper.dragWindow", [])) return;
          throw new Error("老版网易云未响应拖动窗口命令");
        },
        resize: async function (edge) {
          var allowed = ["left", "top", "right", "bottom", "topleft", "topright", "bottomleft", "bottomright"];
          if (!allowed.includes(edge)) throw new TypeError("unsupported resize edge");
          if (callLegacyWindowCommand("winhelper.sizeWindow", [edge])) return;
          throw new Error("老版网易云未响应调整窗口大小命令");
        },
        setWindowCorners: async () => true,
        observeState(fn) {
          if (typeof fn !== "function") return {toggleMaximize: async () => {}, dispose() {}};
          windowSubscribers.add(fn);
          watchWindowState();
          fn(currentWindowState());
          return {
            toggleMaximize: async () => toggleLegacyMaximize(),
            dispose() {
              if (!windowSubscribers.delete(fn)) return;
              if (windowSubscribers.size === 0) unwatchWindowState();
            }
          };
        },
        watchWindowCorners() {
          return {update() {}, dispose() {}};
        },
        subscribeClose() { return () => {}; },
        subscribeActivate() { return () => {}; }
      }),
      settings: Object.freeze({
        getPlayback: () => ({previousVolume: 0.7}),
        setPlayback: () => {},
        getNowPlaying: () => ({webApi: false, fileOutput: false, port: 9863}),
        setNowPlaying: () => {}
      }),
      shortcuts: Object.freeze({
        getPlayerControls: async () => ({closeBehavior: "tray"}),
        savePlayerControls: async value => value
      }),
      playback: Object.freeze({getState: snapshotPlayerState}),
      librarySnapshots: upstreamSdk.librarySnapshots,
      nowPlaying: Object.freeze({getState: () => ({transport: {available: false}})}),
      systemMedia: Object.freeze({}),
      audioCache: Object.freeze({getState: () => ({}), clearMemory() {}}),
      music: null,
      player: null,
      persistence: null
    };

    Object.defineProperty(ns, "sdk", {value: sdk, writable: true, configurable: true});

    function clickLegacy(selectors) {
      for (const selector of selectors) {
        try {
          const element = document.querySelector(selector);
          if (element) {
            element.click();
            return true;
          }
        } catch (_) {}
      }
      return false;
    }

    function closeLegacy() {
      const behavior = String(getCloseBehavior() || "tray");
      if (behavior === "exit") {
        if (callLegacyWindowCommand("app.exit", [])) return Promise.resolve();
        if (clickLegacy([".m-winctrl .icn.cls", "#quit"])) return Promise.resolve();
        return Promise.reject(new Error("老版网易云未响应退出命令"));
      }
      if (showWindowAction("hide")) return Promise.resolve();
      if (clickLegacy([".m-winctrl .icn.min", "#min"])) return Promise.resolve();
      return Promise.reject(new Error("老版网易云未响应隐藏窗口命令"));
    }

    const lyrics = namespace._lyricSession.createSession(player);
    const library = ns._createLibrarySession(
      sdk,
      player,
      () => Promise.resolve(),
      () => Promise.resolve(),
      reportError
    );
    const libraryReady = library.initialize();
    const libraryCommands = {...library};
    delete libraryCommands.initialize;
    delete libraryCommands.dispose;

    const music = {
      player,
      library: Object.freeze(libraryCommands),
      lyrics,
      ready: Promise.resolve(),
      initialized: libraryReady,
      play(song, options) {
        if (!song) return failed("未找到目标歌曲", "PLAY_UNAVAILABLE");
        const settings = options && typeof options === "object" ? options : {};
        if (!settings.queue && currentSong && String(currentSong.id) === String(song.id)) {
          return player.toggle();
        }
        const source = settings.queue && typeof settings.source === "string"
          ? settings.source : "legacy";
        const dynamicSource = source === "roaming" || source === "heartmode";
        if (typeof settings.shuffle === "boolean") {
          setLegacyMode(settings.shuffle && !dynamicSource ? "playrandom" : "playorder");
        }
        if (!adapter || typeof adapter.play !== "function" ||
            !adapter.play(song, {queue: settings.queue, shuffle: settings.shuffle})) {
          return failed("老版客户端未能开始播放该歌曲", "PLAY_UNAVAILABLE");
        }
        playbackSource = source;
        dynamicLoader = createDynamicLoader(source);
        dynamicLoading = null;
        if (dynamicSource && shuffle) {
          setLegacyMode(repeatOne ? "playcycle" : "playorder");
          shuffle = false;
        }
        setTimeout(poll, 160);
        return Promise.resolve();
      },
      setVolume(value) {
        const volume = Math.max(0, Math.min(1, Number(value)));
        if (!Number.isFinite(volume)) return failed("无效音量", "PLAY_UNAVAILABLE");
        if (!writeLegacyVolume(volume)) {
          return failed("老版客户端暂时无法调整音量", "PLAY_UNAVAILABLE");
        }
        currentPlayback = {...currentPlayback, volume};
        if (volume > 0.001) lastAudibleVolume = volume;
        poll();
        setTimeout(poll, 80);
        return Promise.resolve();
      },
      volume: () => currentPlayback.volume,
      toggleMute() { return music.setVolume(currentPlayback.volume ? 0 : lastAudibleVolume); },
      close: async () => closeLegacy(),
      leave(action, opts) {
        try {
          const result = typeof action === "function" ? action() : undefined;
          return Promise.resolve(result);
        } catch (error) {
          return Promise.reject(error);
        }
      },
      onError(fn) {
        listenerSets.error.add(fn);
        return () => listenerSets.error.delete(fn);
      }
    };
    sdk.player = player;
    sdk.music = {createSession: () => ({view: music, dispose: async () => {}})};
    if (!ns._appShortcuts) {
      ns._appShortcuts = {
        isCapturing: () => false,
        setCapturing() {},
        matches(id, event) {
          if (!event) return false;
          if (id === "returnOriginal") return event.ctrlKey && event.shiftKey && event.code === "KeyO";
          if (id === "prevTrack") return event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey && event.key === "ArrowLeft";
          if (id === "nextTrack") return event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey && event.key === "ArrowRight";
          return false;
        },
        list: () => [],
        set() {},
        reset() {},
        resetAll() {},
        fromEvent: () => null,
        formatBinding: () => ""
      };
    }
    ns._recentTracks = function (storage, owner) {
      const key = "nicencm.legacy.recent.v1." + (owner || "guest");
      let items = [];
      try {
        const parsed = JSON.parse(storage.getItem(key));
        if (Array.isArray(parsed)) items = parsed.slice(0, 100);
      } catch (_) {}
      let lastId = null;
      return {
        list: () => items.slice(),
        record(value) {
          const song = value && value.song;
          const playback = value && value.playback;
          if (!song || !playback || playback.status !== "playing" || playback.playId === lastId) return false;
          lastId = playback.playId;
          items = [song, ...items.filter(item => String(item.id) !== String(song.id))].slice(0, 100);
          try { storage.setItem(key, JSON.stringify(items)); } catch (_) {}
          return true;
        },
        clear() {
          items = [];
          try { storage.removeItem(key); } catch (_) {}
        }
      };
    };
    if (!ns._lyricCard) {
      ns._lyricCard = {
        mount(app, button) {
          if (button) button.hidden = true;
          return {update() {}, dispose() {}};
        }
      };
    }
    ns._native = {
      ready: () => false,
      call: () => failed("本机原生桥接不可用", "BRIDGE_UNAVAILABLE"),
      subscribe: () => () => {},
      callArgs: () => failed("本机原生桥接不可用", "BRIDGE_UNAVAILABLE")
    };
    ns._postDiagnostic = () => {};
    ns.log = message => console.warn("NiceNCM Legacy:", message);
    ns.ui = {
      setMode: mode => onMode(mode),
      openSettings: () => openConfig(),
      music,
      get mode() { return options.getMode ? options.getMode() : "original"; }
    };
    ns.themes = ns.themes || {};
    ns.themes.list = () => ["spotify", "apple"];
    ns.themes.describe = () => [
      {id: "spotify", name: "Spotify", description: "Spotify 风格界面", builtin: true, hasSettings: true},
      {id: "apple", name: "Apple Music", description: "Apple Music 风格界面", builtin: true, hasSettings: true}
    ];

    if (adapter && typeof adapter.onEnd === "function") {
      try {
        stopEndListener = adapter.onEnd(function () {
          handlePlaybackEnd();
        });
      } catch (_) {}
    }

    function start() {
      if (timer || disposed) return;
      poll();
      document.addEventListener("lyrics-updated", poll);
      document.addEventListener("visibilitychange", onVisibilityChange);
      window.addEventListener("focus", onWindowFocus);
      window.addEventListener("blur", onWindowBlur);
      if (initialized) initialized.resolve({});
    }

    function nextPollDelay() {
      if (document.hidden) return 1500;
      if (!windowFocused) return 1200;
      return currentPlayback.status === "playing" ? 250 : 900;
    }

    function schedulePoll() {
      if (disposed) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(function () {
        timer = null;
        if (!disposed) poll();
      }, nextPollDelay());
    }

    function onVisibilityChange() {
      poll();
    }

    function onWindowFocus() {
      windowFocused = true;
      poll();
    }

    function onWindowBlur() {
      windowFocused = false;
      poll();
    }

    function dispose() {
      disposed = true;
      if (timer) clearTimeout(timer);
      timer = null;
      document.removeEventListener("lyrics-updated", poll);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("focus", onWindowFocus);
      window.removeEventListener("blur", onWindowBlur);
      listenerSets.player.clear();
      listenerSets.library.clear();
      listenerSets.error.clear();
      windowSubscribers.clear();
      unwatchWindowState();
      if (typeof stopEndListener === "function") {
        try { stopEndListener(); } catch (_) {}
      }
      stopEndListener = null;
      lyrics.dispose();
      library.dispose();
      if (adapter && typeof adapter.dispose === "function") adapter.dispose();
    }

    start();
    return {ns, sdk, music, player, library, lyrics, start, dispose, poll};
  }

  return {create, makeSong, normalizeCurrentLyrics, normalizeRecommendedPlaylists, normalizeUrl, recommendationPage};
})();
