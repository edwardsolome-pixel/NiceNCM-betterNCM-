function createLegacyAdapter() {
  const root = window;
  const doc = root && root.document ? root.document : null;
  const clock = root.performance && typeof root.performance.now === "function"
    ? function () { return root.performance.now(); }
    : function () { return Date.now(); };
  const progress = { playId: null, seconds: null, sampledAt: 0 };
  let registeredBus = null;
  let endHandler = null;
  let cachedSong = null;
  let songPending = false;
  let disposed = false;

  const playSelectors = [
    "#main-player .btnp",
    ".m-player-fm .btnp",
    ".m-player .btnp"
  ];
  const previousSelectors = [
    "#main-player .btnc-prv",
    ".m-player-fm .btnc-prv",
    ".m-player .btnc-prv",
    "#main-player a[data-action='prev']",
    ".m-player a[data-action='prev']",
    ".m-player .prv"
  ];
  const nextSelectors = [
    "#main-player .btnc-nxt",
    ".m-player-fm .btnc-nxt",
    ".m-player .btnc-nxt",
    "#main-player a[data-action='next']",
    ".m-player a[data-action='next']",
    ".m-player .nxt"
  ];
  const progressSelectors = [
    "#main-player .prg",
    ".m-player-fm .prg",
    ".m-player .prg"
  ];

  function asNumber(value) {
    if (value === null || value === undefined || value === "") return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }

  function parseClock(value) {
    if (typeof value === "number") return Number.isFinite(value) && value >= 0 ? value : null;
    if (typeof value !== "string") return null;
    const text = value.trim();
    if (!text) return null;
    const parts = text.split(":");
    if (parts.length < 2 || parts.length > 3) return null;
    let seconds = 0;
    for (let index = 0; index < parts.length; index += 1) {
      const number = Number(parts[index]);
      if (!Number.isFinite(number) || number < 0) return null;
      seconds = seconds * 60 + number;
    }
    return seconds;
  }

  function cleanInline(value) {
    if (value === null || value === undefined) return "";
    return String(value).replace(/\s+/g, " ").trim();
  }

  function elementText(element) {
    if (!element) return "";
    return cleanInline(element.textContent !== undefined ? element.textContent : element.innerText);
  }

  function elementList(value) {
    const result = [];
    if (!value) return result;
    for (let index = 0; index < value.length; index += 1) result.push(value[index]);
    return result;
  }

  function queryAll(selector) {
    if (!doc || typeof doc.querySelectorAll !== "function") return [];
    try {
      return elementList(doc.querySelectorAll(selector));
    } catch (error) {
      return [];
    }
  }

  function withinAll(element, selector) {
    if (!element || typeof element.querySelectorAll !== "function") return [];
    try {
      return elementList(element.querySelectorAll(selector));
    } catch (error) {
      return [];
    }
  }

  function within(element, selector) {
    return withinAll(element, selector)[0] || null;
  }

  function hasClass(element, name) {
    return Boolean(element && element.classList && typeof element.classList.contains === "function" && element.classList.contains(name));
  }

  function attribute(element, name) {
    if (!element || typeof element.getAttribute !== "function") return "";
    try {
      return element.getAttribute(name) || "";
    } catch (error) {
      return "";
    }
  }

  function isUsable(element) {
    if (!element || element.disabled === true) return false;
    if (element.hidden === true) return false;
    if (hasClass(element, "z-dis") || hasClass(element, "f-dn")) return false;
    let parent = element.parentElement;
    for (let depth = 0; parent && depth < 6; depth += 1) {
      if (parent.hidden === true || hasClass(parent, "f-dn") || hasClass(parent, "z-dis")) return false;
      parent = parent.parentElement;
    }
    return true;
  }

  function isVisible(element) {
    if (!isUsable(element)) return false;
    if (typeof element.getClientRects === "function") {
      try {
        if (element.getClientRects().length === 0) return false;
      } catch (error) {
        return true;
      }
    }
    return true;
  }

  function findFirst(selectors, visibleOnly) {
    let fallback = null;
    for (let selectorIndex = 0; selectorIndex < selectors.length; selectorIndex += 1) {
      const elements = queryAll(selectors[selectorIndex]);
      for (let elementIndex = 0; elementIndex < elements.length; elementIndex += 1) {
        const element = elements[elementIndex];
        if (!isUsable(element)) continue;
        if (isVisible(element)) return element;
        if (!fallback && !visibleOnly) fallback = element;
      }
    }
    return visibleOnly ? null : fallback;
  }

  function findControl(selectors) {
    return findFirst(selectors, true) || findFirst(selectors, false);
  }

  function firstText(selectors) {
    const element = findFirst(selectors, false);
    return element ? elementText(element) : "";
  }

  function rememberProgress(playId, seconds) {
    let id = playId;
    let position = seconds;
    if (id && typeof id === "object") {
      const object = id;
      id = object.playId !== undefined ? object.playId : (object.playID !== undefined ? object.playID : null);
      if (position === undefined || position === null) {
        position = object.current !== undefined ? object.current : object.position;
      }
    }
    const number = asNumber(position);
    if (number === null || number < 0) return;
    progress.seconds = number;
    progress.sampledAt = clock();
    if (id !== null && id !== undefined && id !== "") progress.playId = id;
  }

  function registerNative() {
    if (registeredBus || disposed) return;
    const bus = root.legacyNativeCmder;
    if (!bus || typeof bus.appendRegisterCall !== "function") return;
    let registered = false;
    try {
      bus.appendRegisterCall("PlayProgress", "audioplayer", rememberProgress);
      registered = true;
    } catch (error) {
      void error;
    }
    try {
      bus.appendRegisterCall("PlayState", "audioplayer", rememberPlayState);
      registered = true;
    } catch (error) {
      void error;
    }
    registeredBus = registered ? bus : null;
  }

  function rememberPlayState(playId, changedPlayId, state) {
    void changedPlayId;
    if (asNumber(state) !== 4 || typeof endHandler !== "function") return;
    try {
      endHandler({playId: playId, state: 4});
    } catch (error) {
      void error;
    }
  }

  function readableString(value) {
    return typeof value === "string" ? value.trim() : "";
  }

  function artistNames(value) {
    if (typeof value === "string") return cleanInline(value);
    if (value && typeof value === "object" && !Array.isArray(value)) {
      return cleanInline(value.name || value.nickname || value.title || value.artistName);
    }
    if (!Array.isArray(value)) return "";
    const names = [];
    for (let index = 0; index < value.length; index += 1) {
      const item = value[index];
      const name = typeof item === "string"
        ? cleanInline(item)
        : cleanInline(item && (item.name || item.nickname || item.artistName));
      if (name) names.push(name);
    }
    return names.join(" / ");
  }

  function coverValue(value) {
    if (typeof value === "string") return value.trim();
    if (Array.isArray(value)) {
      for (let index = 0; index < value.length; index += 1) {
        const found = coverValue(value[index]);
        if (found) return found;
      }
      return "";
    }
    if (!value || typeof value !== "object") return "";
    const fields = ["originUrl", "originalUrl", "originPicUrl", "picUrl", "coverUrl", "url", "src"];
    for (let index = 0; index < fields.length; index += 1) {
      if (typeof value[fields[index]] === "string" && value[fields[index]].trim()) return value[fields[index]].trim();
    }
    return "";
  }

  function songLayers(raw) {
    const layers = [];
    const seen = [];
    function add(value, depth) {
      if (!value || typeof value !== "object" || Array.isArray(value) || depth > 4 || seen.indexOf(value) >= 0) return;
      seen.push(value);
      layers.push(value);
      const keys = ["data", "song", "track", "from", "currentSong", "current", "playing"];
      for (let index = 0; index < keys.length; index += 1) add(value[keys[index]], depth + 1);
    }
    add(raw, 0);
    return layers;
  }

  function normalizeSong(raw) {
    const layers = songLayers(raw);
    let id = "";
    let title = "";
    let artist = "";
    let artists = [];
    let album = "";
    let cover = "";
    let duration = 0;
    for (let index = 0; index < layers.length && !id; index += 1) {
      const fields = ["id", "songId", "musicId", "trackId"];
      for (let field = 0; field < fields.length && !id; field += 1) {
        const value = layers[index][fields[field]];
        if (value !== null && value !== undefined && String(value).trim()) id = String(value).trim();
      }
    }
    for (let index = 0; index < layers.length && !title; index += 1) {
      const fields = ["name", "songName", "song_name", "title"];
      for (let field = 0; field < fields.length && !title; field += 1) {
        title = cleanInline(layers[index][fields[field]]);
      }
    }
    for (let index = 0; index < layers.length && !artist; index += 1) {
      const fields = ["artists", "ar", "artist", "author", "singers", "artistsName"];
      for (let field = 0; field < fields.length && !artist; field += 1) {
        artist = artistNames(layers[index][fields[field]]);
      }
    }
    for (let index = 0; index < layers.length && !artists.length; index += 1) {
      const fields = ["artists", "ar"];
      for (let field = 0; field < fields.length && !artists.length; field += 1) {
        const value = layers[index][fields[field]];
        if (Array.isArray(value)) {
          for (let itemIndex = 0; itemIndex < value.length; itemIndex += 1) {
            const item = value[itemIndex];
            const name = typeof item === "string"
              ? cleanInline(item)
              : cleanInline(item && (item.name || item.nickname || item.artistName));
            if (name) artists.push({ id: item && item.id ? item.id : 0, name: name });
          }
        }
      }
    }
    if (!artists.length && artist) {
      artists = artist.split(/\s+\/\s+/).filter(Boolean).map(name => ({ id: 0, name: name }));
    }
    for (let index = 0; index < layers.length && !album; index += 1) {
      const fields = ["album", "al"];
      for (let field = 0; field < fields.length && !album; field += 1) {
        const value = layers[index][fields[field]];
        if (typeof value === "string") album = cleanInline(value);
        else if (value && typeof value === "object") album = cleanInline(value.name || value.albumName);
      }
    }
    for (let index = 0; index < layers.length && !cover; index += 1) {
      const layer = layers[index];
      const fields = ["picUrl", "coverUrl", "cover", "cover_url", "albumPic", "pic"];
      for (let field = 0; field < fields.length && !cover; field += 1) cover = coverValue(layer[fields[field]]);
      if (!cover) cover = coverValue(layer.album);
      if (!cover) cover = coverValue(layer.al);
    }
    const forcedMilliseconds = ["durationMs", "duration_ms", "dt"];
    const genericDurations = ["duration", "interval"];
    outer:
    for (let index = 0; index < layers.length; index += 1) {
      for (let field = 0; field < forcedMilliseconds.length; field += 1) {
        const number = asNumber(layers[index][forcedMilliseconds[field]]);
        if (number !== null && number > 0) {
          duration = number / 1000;
          break outer;
        }
      }
      for (let field = 0; field < genericDurations.length; field += 1) {
        const number = asNumber(layers[index][genericDurations[field]]);
        if (number !== null && number > 0) {
          duration = number > 10000 ? number / 1000 : number;
          break outer;
        }
      }
    }
    return { id: id, title: title, artist: artist, artists: artists, album: album, cover: cover, duration: duration };
  }

  function readPlayingSong() {
    try {
      const ncm = root.betterncm && root.betterncm.ncm;
      if (!ncm || typeof ncm.getPlaying !== "function") return cachedSong;
      const result = ncm.getPlaying();
      if (result && typeof result.then === "function") {
        if (!songPending) {
          songPending = true;
          result.then(function (value) {
            if (value) cachedSong = value;
            songPending = false;
          }, function () {
            songPending = false;
          });
        }
        return cachedSong;
      }
      if (typeof result === "string" && result.trim().charAt(0) === "{") {
        try {
          cachedSong = JSON.parse(result);
        } catch (error) {
          return cachedSong;
        }
      } else if (result) {
        cachedSong = result;
      }
      return result || cachedSong;
    } catch (error) {
      return cachedSong;
    }
  }

  function readDomMeta() {
    const titleElement = findFirst([
      "#main-player .m-pinfo a.j-title",
      ".m-player-fm .m-pinfo a.j-title",
      ".m-pinfo a.j-title",
      "#main-player .m-pinfo h3 a.title",
      ".m-pinfo h3 a.title"
    ], true) || findFirst([
      "#main-player .m-pinfo a.j-title",
      ".m-player-fm .m-pinfo a.j-title",
      ".m-pinfo a.j-title"
    ], false);
    let title = titleElement
      ? cleanInline(attribute(titleElement, "title") || elementText(titleElement))
      : "";
    if (!title) title = firstText(["#main-player .m-pinfo .j-title[title]", ".m-player-fm .m-pinfo .j-title[title]"]);

    let artists = [];
    const artistNodes = queryAll("#main-player .m-pinfo p.j-title .artist, #main-player .m-pinfo p.j-title [data-action='max2'], .m-player-fm .m-pinfo p.j-title .artist, .m-player-fm .m-pinfo p.j-title [data-action='max2']");
    for (let index = 0; index < artistNodes.length; index += 1) {
      const name = elementText(artistNodes[index]);
      if (name && artists.indexOf(name) < 0) artists.push(name);
    }
    if (!artists.length) {
      const container = findFirst(["#main-player .m-pinfo p.j-title", ".m-player-fm .m-pinfo p.j-title", ".m-pinfo p.j-title"], true);
      const children = withinAll(container, ".artist, [data-action='max2']");
      for (let index = 0; index < children.length; index += 1) {
        const name = elementText(children[index]);
        if (name && artists.indexOf(name) < 0) artists.push(name);
      }
      if (!artists.length && container) {
        const text = elementText(container);
        if (text) artists.push(text);
      }
    }

    let cover = "";
    const imageNodes = queryAll("#main-player .m-pinfo img.j-cover, .m-player-fm .m-pinfo img.j-cover, .m-pinfo img.j-cover");
    for (let index = 0; index < imageNodes.length; index += 1) {
      const image = imageNodes[index];
      const source = readableString(attribute(image, "data-origin")) ||
        readableString(attribute(image, "data-src")) ||
        readableString(attribute(image, "src")) ||
        readableString(image.currentSrc) ||
        readableString(image.src);
      if (source && source.indexOf("data:image") !== 0) {
        cover = source;
        break;
      }
    }

    const durationText = firstText(["#main-player time.all", ".m-player-fm time.all", ".m-player time.all"]);
    return {
      title: title,
      artist: artists.join(" / "),
      cover: cover,
      duration: parseClock(durationText) || 0
    };
  }

  function readPlaying() {
    const button = findControl(playSelectors);
    if (button) {
      if (hasClass(button, "btnp-pause")) return true;
      if (hasClass(button, "btnp-play")) return false;
      if (button.getAttribute) {
        const title = attribute(button, "title");
        if (title.indexOf("暂停") >= 0) return true;
        if (title.indexOf("播放") >= 0) return false;
      }
    }
    const state = root.player && root.player.playState;
    if (state === "play" || state === "playing") return true;
    if (state === "stop" || state === "pause" || state === "paused") return false;
    return false;
  }

  function progressBar() {
    return findControl(progressSelectors);
  }

  function barRatio() {
    const bar = progressBar();
    if (!bar) return null;
    const filled = within(bar, ".has") || within(bar, ".ctrl");
    const styleWidth = filled && filled.style ? filled.style.width : "";
    if (typeof styleWidth === "string" && styleWidth.charAt(styleWidth.length - 1) === "%") {
      const ratio = asNumber(styleWidth.slice(0, -1));
      if (ratio !== null && ratio >= 0 && ratio <= 100) return ratio / 100;
    }
    return null;
  }

  function readElapsed(playing, duration) {
    let projected = null;
    if (progress.seconds !== null) {
      const age = Math.max(0, (clock() - progress.sampledAt) / 1000);
      projected = progress.seconds + (playing ? age : 0);
      if (duration > 0) projected = Math.min(duration, projected);
    }
    const shown = parseClock(firstText(["#main-player time.now", ".m-player-fm time.now", ".m-player time.now"]));
    let elapsed = null;
    if (projected !== null) {
      elapsed = shown !== null && (!playing || Math.abs(projected - shown) > 2.5) ? shown : projected;
    } else if (shown !== null) {
      elapsed = shown;
    } else {
      const ratio = barRatio();
      elapsed = ratio !== null && duration > 0 ? ratio * duration : 0;
    }
    if (duration > 0) elapsed = Math.min(duration, elapsed);
    return Math.max(0, elapsed);
  }

  function parseRawLyricTime(value) {
    const number = asNumber(value);
    if (number !== null) return number;
    if (typeof value === "string") {
      const trimmed = value.trim();
      if (trimmed.indexOf(":") >= 0) return parseClock(trimmed);
    }
    return null;
  }

  function textContentValue(value) {
    if (typeof value === "string") return value;
    if (typeof value === "number") return String(value);
    if (Array.isArray(value)) {
      const parts = [];
      for (let index = 0; index < value.length; index += 1) {
        const part = textContentValue(value[index]);
        if (part) parts.push(part);
      }
      return parts.join("");
    }
    if (!value || typeof value !== "object") return "";
    const fields = ["originalLyric", "lyric", "text", "content", "line", "word"];
    for (let index = 0; index < fields.length; index += 1) {
      if (typeof value[fields[index]] === "string") return value[fields[index]];
    }
    if (Array.isArray(value.words)) {
      const words = [];
      for (let index = 0; index < value.words.length; index += 1) {
        const word = textContentValue(value.words[index]);
        if (word) words.push(word);
      }
      return words.join("");
    }
    return "";
  }

  function lyricText(entry) {
    let original = typeof entry === "string" ? entry : textContentValue(entry);
    if (!original && entry && typeof entry === "object" && Array.isArray(entry.dynamicLyric)) {
      const words = [];
      for (let index = 0; index < entry.dynamicLyric.length; index += 1) {
        const word = entry.dynamicLyric[index];
        const value = typeof word === "string" ? word : word && (word.word || word.text);
        if (typeof value === "string") words.push(value);
      }
      original = words.join("");
    }
    original = String(original || "").replace(/\r\n?/g, "\n").trim();
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return original;
    const translation = entry.translatedLyric || entry.translation || entry.translated || entry.tlrc;
    let translated = typeof translation === "string" ? translation.trim() : "";
    if (translated && translated !== original) return original ? original + "\n" + translated : translated;
    return original;
  }

  function parseLyricArray(entries, elapsed, duration) {
    if (!Array.isArray(entries) || !entries.length) return null;
    const records = [];
    let maxTime = 0;
    for (let index = 0; index < entries.length; index += 1) {
      const entry = entries[index];
      const text = lyricText(entry);
      if (!text) continue;
      let time = null;
      if (entry && typeof entry === "object" && !Array.isArray(entry)) {
        const rawTime = entry.time !== undefined ? entry.time
          : entry.startTime !== undefined ? entry.startTime
          : entry.start !== undefined ? entry.start
          : entry.t;
        time = parseRawLyricTime(rawTime);
      }
      if (time !== null && time > maxTime) maxTime = time;
      const original = entry && typeof entry === "object" && !Array.isArray(entry)
        ? textContentValue(entry.originalLyric || entry.text || entry.lyric || entry.line || entry)
        : text;
      const translation = entry && typeof entry === "object" && !Array.isArray(entry)
        ? cleanInline(entry.translatedLyric || entry.translation || entry.translated || entry.tlrc || "")
        : "";
      const romanization = entry && typeof entry === "object" && !Array.isArray(entry)
        ? cleanInline(entry.romanLyric || entry.romanization || entry.romalrc || "")
        : "";
      records.push({ time: time, text: text, original: cleanInline(original) || text, translation: translation, romanization: romanization, entry: entry });
    }
    if (!records.length) return null;
    const likelyMilliseconds = maxTime > 0 && ((duration > 0 && maxTime > duration * 1.2) || (duration <= 0 && maxTime > 1500));
    const divisor = likelyMilliseconds ? 1000 : 1;
    const lines = [];
    const lyricLines = [];
    let activeIndex = -1;
    let hasSyncedTimes = false;
    for (let index = 0; index < records.length; index += 1) {
      const record = records[index];
      lines.push(record.text);
      let words;
      const dynamic = record.entry && typeof record.entry === "object" && Array.isArray(record.entry.dynamicLyric)
        ? record.entry.dynamicLyric : null;
      if (dynamic && dynamic.length) {
        words = [];
        for (let wordIndex = 0; wordIndex < dynamic.length; wordIndex += 1) {
          const piece = dynamic[wordIndex];
          if (!piece) continue;
          const word = cleanInline(piece.word || piece.text || piece.originalLyric || "");
          const start = asNumber(piece.time);
          const length = asNumber(piece.duration);
          if (!word || start === null) continue;
          words.push({
            text: word,
            time: start / 1000,
            endTime: (start + (length === null ? 0 : length)) / 1000
          });
        }
        if (!words.length || words[words.length - 1].endTime <= words[0].time) words = undefined;
      }
      let lineTime = null;
      if (record.time !== null) lineTime = record.time / divisor;
      lyricLines.push({
        time: lineTime,
        text: record.original,
        translation: record.translation,
        romanization: record.romanization,
        words: words,
        unsynced: lineTime === null
      });
      if (records[index].time !== null) {
        hasSyncedTimes = true;
        if (records[index].time / divisor <= elapsed + 0.035) activeIndex = index;
      }
    }
    return { lyrics: lines, lyricLines: lyricLines, activeIndex: hasSyncedTimes ? activeIndex : -1 };
  }

  function readWindowLyrics(elapsed, duration) {
    const source = root.currentLyrics;
    if (!source) return null;
    if (Array.isArray(source)) return parseLyricArray(source, elapsed, duration);
    if (source.detail) return readWindowLyricsDetail(source.detail, elapsed, duration);
    return readWindowLyricsDetail(source, elapsed, duration);
  }

  function readWindowLyricsDetail(source, elapsed, duration) {
    if (!source) return null;
    if (Array.isArray(source)) return parseLyricArray(source, elapsed, duration);
    if (Array.isArray(source.lyrics)) return parseLyricArray(source.lyrics, elapsed, duration);
    if (source.lrc && Array.isArray(source.lrc.lyrics)) return parseLyricArray(source.lrc.lyrics, elapsed, duration);
    if (source.lrc && typeof source.lrc === "object" && Array.isArray(source.lrc.lines)) return parseLyricArray(source.lrc.lines, elapsed, duration);
    return null;
  }

  function readRnpDomLyrics() {
    const nodes = queryAll(".rnp-lyrics .rnp-lyrics-line");
    if (!nodes.length) return null;
    const lines = [];
    const indexes = [];
    let active = -1;
    for (let index = 0; index < nodes.length; index += 1) {
      const node = nodes[index];
      let original = elementText(within(node, ".rnp-lyrics-line-original"));
      if (!original) {
        const words = withinAll(node, ".rnp-karaoke-word");
        const parts = [];
        for (let wordIndex = 0; wordIndex < words.length; wordIndex += 1) {
          const word = elementText(words[wordIndex]);
          if (word) parts.push(word);
        }
        original = parts.join("");
      }
      const translated = elementText(within(node, ".rnp-lyrics-line-translated"));
      const text = original && translated && translated !== original ? original + "\n" + translated : (original || translated);
      if (!text) continue;
      const lineIndex = lines.length;
      lines.push(text);
      indexes.push(node);
      if (attribute(node, "offset") === "0" || hasClass(node, "current") || hasClass(node, "active")) active = lineIndex;
    }
    return lines.length ? {
      lyrics: lines,
      lyricLines: lines.map((text, index) => ({ time: index, text: text, unsynced: true })),
      activeIndex: active
    } : null;
  }

  function readDetailDomLyrics() {
    const nodes = queryAll(".j-line");
    if (!nodes.length) return null;
    const lines = [];
    for (let index = 0; index < nodes.length; index += 1) {
      const node = nodes[index];
      const paragraph = within(node, "p:not(.translated)") || within(node, "p") || node;
      const text = elementText(paragraph);
      if (text) lines.push(text);
    }
    return lines.length ? {
      lyrics: lines,
      lyricLines: lines.map(text => ({ time: null, text: text, unsynced: true })),
      activeIndex: -1
    } : null;
  }

  function readCurrentDomLyrics() {
    const node = findFirst([".m-lyric:not(.f-dn) > p", ".m-lyric.z-open > p", ".m-lyric > p"], true)
      || findFirst([".m-lyric > p"], false);
    const text = elementText(node);
    return text
      ? { lyrics: [text], lyricLines: [{ time: null, text: text, unsynced: true }], activeIndex: 0 }
      : { lyrics: [], lyricLines: [], activeIndex: -1 };
  }

  function readLyrics(elapsed, duration) {
    return readWindowLyrics(elapsed, duration)
      || readRnpDomLyrics()
      || readDetailDomLyrics()
      || readCurrentDomLyrics();
  }

  function read() {
    registerNative();
    const meta = normalizeSong(readPlayingSong());
    const dom = readDomMeta();
    const playing = readPlaying();
    const duration = dom.duration > 0 ? dom.duration : (meta.duration > 0 ? meta.duration : 0);
    const elapsed = readElapsed(playing, duration);
    const lyric = readLyrics(elapsed, duration);
    return {
      id: meta.id,
      title: dom.title || meta.title,
      artist: dom.artist || meta.artist,
      artists: meta.artists,
      album: meta.album,
      // BetterNCM's player payload normally carries the original artwork URL.
      // The legacy footer image is only a small thumbnail, so use it only when
      // the metadata source has no artwork at all.
      cover: meta.cover || dom.cover,
      playing: playing,
      elapsed: elapsed,
      duration: duration,
      lyrics: lyric.lyrics,
      lyricLines: lyric.lyricLines || [],
      activeIndex: lyric.activeIndex
    };
  }

  function dispatchMouse(element, type, x, y) {
    let event = null;
    try {
      if (typeof root.MouseEvent === "function") {
        event = new root.MouseEvent(type, {
          bubbles: true,
          cancelable: true,
          view: root,
          clientX: x,
          clientY: y,
          button: 0
        });
      } else if (doc && typeof doc.createEvent === "function") {
        event = doc.createEvent("MouseEvents");
        event.initMouseEvent(type, true, true, root, 0, 0, 0, x, y, false, false, false, false, 0, null);
      }
    } catch (error) {
      event = null;
    }
    if (!event || typeof element.dispatchEvent !== "function") return false;
    element.dispatchEvent(event);
    return true;
  }

  function clickElement(element) {
    if (!element) return false;
    try {
      if (typeof element.click === "function") {
        element.click();
        return true;
      }
      if (typeof element.dispatchEvent === "function") {
        let event = null;
        if (typeof root.MouseEvent === "function") {
          event = new root.MouseEvent("click", { bubbles: true, cancelable: true, view: root });
        } else if (doc && typeof doc.createEvent === "function") {
          event = doc.createEvent("MouseEvents");
          event.initMouseEvent("click", true, true, root, 0, 0, 0, 0, 0, false, false, false, false, 0, null);
        }
        if (event) {
          element.dispatchEvent(event);
          return true;
        }
      }
    } catch (error) {
      return false;
    }
    return false;
  }

  function action(command) {
    const name = String(command || "").toLowerCase();
    if (name === "prev" || name === "previous") return clickElement(findControl(previousSelectors));
    if (name === "next") return clickElement(findControl(nextSelectors));
    if (name === "toggle" || name === "play-pause") return clickElement(findControl(playSelectors));
    return false;
  }

  function canSeek() {
    registerNative();
    if (progress.playId !== null && root.channel && typeof root.channel.call === "function") return true;
    return progressBar() !== null;
  }

  function seek(seconds) {
    registerNative();
    const requested = asNumber(seconds);
    if (requested === null || requested < 0) return false;
    const snapshot = read();
    const duration = snapshot.duration;
    const target = duration > 0 ? Math.min(duration, requested) : requested;
    const channel = root.channel;
    if (progress.playId !== null && channel && typeof channel.call === "function") {
      const playId = progress.playId;
      const seekId = String(playId) + "|seek|" + Math.random().toString(36).slice(2);
      try {
        channel.call("audioplayer.seek", function () {}, [playId, seekId, target]);
        progress.seconds = target;
        progress.sampledAt = clock();
        return true;
      } catch (error) {
        void error;
      }
    }
    const bar = progressBar();
    if (!bar || !(duration > 0) || typeof bar.getBoundingClientRect !== "function") return false;
    const bounds = bar.getBoundingClientRect();
    if (!bounds || !(bounds.width > 0)) return false;
    const ratio = Math.max(0, Math.min(1, target / duration));
    const x = bounds.left + bounds.width * ratio;
    const y = bounds.top + (bounds.height || 0) / 2;
    if (!dispatchMouse(bar, "mousedown", x, y)) return false;
    dispatchMouse(bar, "mouseup", x, y);
    dispatchMouse(bar, "click", x, y);
    progress.seconds = target;
    progress.sampledAt = clock();
    return true;
  }

  function legacyTrackObject(song) {
    if (!song || typeof song !== "object") return null;
    const snapshot = normalizeSong(song);
    if (!snapshot.id) return null;
    const artistList = Array.isArray(song.ar) ? song.ar
      : Array.isArray(song.artists) ? song.artists
      : snapshot.artists && snapshot.artists.length
        ? snapshot.artists
        : snapshot.artist.split(/\s+\/\s+/).filter(Boolean).map(function (name) {
          return {id: 0, name: name};
        });
    const legacyArtists = artistList.map(function (artist) {
      if (typeof artist === "string") return {id: 0, name: artist};
      return {
        id: artist && artist.id != null ? artist.id : 0,
        name: cleanInline(artist && (artist.name || artist.nickname || artist.artistName))
      };
    }).filter(function (artist) { return artist.name; });
    const albumSource = song.al && typeof song.al === "object" ? song.al
      : song.album && typeof song.album === "object" ? song.album
      : {id: 0, name: snapshot.album, picUrl: snapshot.cover};
    const album = {
      id: albumSource.id != null ? albumSource.id : 0,
      name: cleanInline(albumSource.name || snapshot.album),
      picUrl: coverValue(albumSource.picUrl || albumSource.cover || snapshot.cover)
    };
    const rawDuration = asNumber(song.dt);
    const durationMs = rawDuration !== null && rawDuration > 0
      ? rawDuration
      : Math.max(0, Math.round(snapshot.duration * 1000));
    return Object.assign({}, song, {
      id: song.id != null ? song.id : snapshot.id,
      name: snapshot.title || song.name || "",
      ar: legacyArtists,
      artists: legacyArtists,
      al: album,
      album: album,
      dt: durationMs,
      // CloudMusic 2.x and InfLink-rs expect the native track duration in milliseconds.
      duration: durationMs,
      picUrl: snapshot.cover || song.picUrl || ""
    });
  }

  function primeTrackObjects(track, values) {
    if (!track || typeof track.K !== "function") return;
    for (let index = 0; index < values.length; index += 1) {
      try {
        track.K(values[index]);
      } catch (error) {
        void error;
      }
    }
  }

  function queue() {
    const track = root.dc && root.dc.track;
    if (!track || typeof track.V !== "function") return null;
    let items;
    try {
      items = track.V("track_queue");
    } catch (error) {
      return null;
    }
    if (!Array.isArray(items)) return null;
    const result = [];
    for (let index = 0; index < items.length; index += 1) {
      const item = items[index];
      const source = item && typeof item === "object"
        ? item.track || item.song || item.currentSong || item.data || item
        : item;
      const snapshot = normalizeSong(source);
      if (!snapshot.id && !snapshot.title) continue;
      snapshot.id = snapshot.id || String(source && source.tid || ("queue-" + index));
      result.push(snapshot);
    }
    return result;
  }

  function play(song, options) {
    const track = root.dc && root.dc.track;
    if (!track || typeof track.Xn !== "function") return false;
    const settings = options && typeof options === "object" ? options : {};
    const queueItems = Array.isArray(settings.queue) && settings.queue.length
      ? settings.queue
      : [song];
    const playable = [];
    for (let index = 0; index < queueItems.length; index += 1) {
      const item = legacyTrackObject(queueItems[index]);
      if (item) playable.push(item);
    }
    if (!playable.length) return false;
    const targetId = String((legacyTrackObject(song) || playable[0]).id);
    const target = playable.find(function (item) { return String(item.id) === targetId; }) || playable[0];
    try {
      primeTrackObjects(track, playable);
      track.Xn(playable, {fid: -9999}, {
        play: true,
        clear: true,
        playId: target.id
      });
      progress.seconds = 0;
      progress.sampledAt = clock();
      return true;
    } catch (error) {
      return false;
    }
  }

  function append(songs, options) {
    const track = root.dc && root.dc.track;
    if (!track || typeof track.Xn !== "function") return false;
    const values = (Array.isArray(songs) ? songs : [songs]).map(legacyTrackObject).filter(Boolean);
    if (!values.length) return false;
    const settings = options && typeof options === "object" ? options : {};
    let offset;
    if (settings.insertNext === true) offset = undefined;
    else {
      try { offset = track.V("track_queue").length; } catch (error) { offset = undefined; }
    }
    try {
      primeTrackObjects(track, values);
      const request = {play: false, clear: false};
      if (offset !== undefined) request.offset = offset;
      track.Xn(values, {fid: -9999}, request);
      return true;
    } catch (error) {
      return false;
    }
  }

  function moveQueue(from, to) {
    const track = root.dc && root.dc.track;
    if (!track || typeof track.V !== "function") return false;
    let items;
    try {
      items = track.V("track_queue");
    } catch (error) {
      return false;
    }
    if (!Array.isArray(items)) return false;
    const source = Number(from), target = Number(to);
    if (!Number.isInteger(source) || !Number.isInteger(target) ||
        source < 0 || target < 0 || source >= items.length || target >= items.length ||
        source === target) return false;
    const reordered = items.slice();
    const moved = reordered.splice(source, 1)[0];
    reordered.splice(target, 0, moved);
    try {
      if (typeof track.PT === "function") track.PT(reordered);
      else if (typeof track.H === "function") track.H("track_queue", reordered);
      else return false;
      return true;
    } catch (error) {
      return false;
    }
  }

  function dispose() {
    disposed = true;
    if (registeredBus && typeof registeredBus.removeRegisterCall === "function") {
      try {
        registeredBus.removeRegisterCall("PlayProgress", "audioplayer", rememberProgress);
      } catch (error) {
        void error;
      }
      try {
        registeredBus.removeRegisterCall("PlayState", "audioplayer", rememberPlayState);
      } catch (error) {
        void error;
      }
    }
    registeredBus = null;
    endHandler = null;
    cachedSong = null;
  }

  registerNative();

  return {
    read: read,
    action: action,
    seek: seek,
    canSeek: canSeek,
    queue: queue,
    play: play,
    append: append,
    moveQueue: moveQueue,
    onEnd(handler) {
      endHandler = typeof handler === "function" ? handler : null;
      registerNative();
      return function () {
        if (endHandler === handler) endHandler = null;
      };
    },
    dispose: dispose
  };
}
