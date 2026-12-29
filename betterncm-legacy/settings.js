// Original theme fields, grouped and rendered as the BetterNCM plugin settings
// surface. The theme modules subscribe to the same stores, so every edit takes
// effect immediately without maintaining a second copy of the preferences.
const createNiceLegacySettingsPanel = (() => {
  const CUSTOM_CSS_KEY = "nicencm.legacy.custom-css.v1";
  const GROUPS = {
    apple: {
      visual: [
        "appearance", "accent", "typeface", "sidebarWidth", "radius", "closeBehavior"
      ],
      library: [
        "playlistOrder", "recordTime", "libraryFirst", "showFeatured", "showRecent",
        "showRecommended", "showCreated", "showSubscribed", "showQuick"
      ],
      lyrics: [
        "motion", "ambientBlur", "haze", "wordGlow", "lyricsDisplay", "lyricsSize", "autoScroll"
      ]
    },
    spotify: {
      visual: [
        "appearance", "accent", "typeface", "sidebarWidth", "radius", "tint", "closeBehavior"
      ],
      library: [
        "playlistOrder", "recordTime", "libraryFirst", "showQuick", "showRecommended",
        "showCreated", "showSubscribed"
      ],
      lyrics: [
        "motion", "haze", "wordGlow", "lyricsDisplay", "lyricsSize", "autoScroll"
      ]
    }
  };

  const GROUP_TITLES = {
    visual: "外观与窗口",
    library: "音乐库与主页",
    lyrics: "播放页与歌词"
  };

  const ACCENTS = {
    apple: {
      blue: "#0a84ff", rose: "#fa586a", green: "#30d158", violet: "#bf5af2", peach: "#ff7043"
    },
    spotify: {
      green: "#1ed760", blue: "#74caff", violet: "#c5a6ff", peach: "#ffa487"
    }
  };

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, char => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[char]));
  }

  function create(options) {
    const host = document.createElement("div");
    host.className = "nice-legacy-config-host";
    host.dataset.nicencmLegacyConfig = "true";
    const shadow = host.attachShadow({mode: "open"});
    shadow.innerHTML = `<style>
      :host { display:block; color:inherit; font:14px/1.5 "Microsoft YaHei UI","Segoe UI",sans-serif; }
      * { box-sizing:border-box; }
      [hidden] { display:none !important; }
      .wrap { --accent:#1ed760; --bg:#17181b; --panel:#202126; --soft:#292b31; --line:#ffffff16;
        --ink:#f5f5f7; --sub:#a5a8b3; --track:#111216; --off:#51545e;
        color:var(--ink); background:var(--bg); border:1px solid var(--line); border-radius:16px;
        padding:18px; max-width:780px; width:100%; }
      .top { display:flex; align-items:flex-start; gap:14px; flex-wrap:wrap; margin-bottom:16px; }
      .title { flex:1 1 240px; min-width:0; }
      h2,h3,p { margin:0; }
      h2 { font-size:19px; letter-spacing:.01em; }
      h3 { font-size:12px; color:var(--sub); letter-spacing:.06em; margin:19px 0 7px; }
      p { color:var(--sub); font-size:12.5px; margin-top:5px; }
      .modes { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:9px; }
      .mode { border:1px solid var(--line); border-radius:12px; background:var(--panel); padding:11px 12px;
        text-align:left; cursor:pointer; color:inherit; transition:border-color .15s,background .15s; }
      .mode:hover { background:var(--soft); }
      .mode[aria-pressed=true] { border-color:var(--accent); box-shadow:0 0 0 1px #ffffff0d; }
      .mode b { display:block; font-size:13px; }
      .mode small { display:block; color:var(--sub); margin-top:3px; font-size:11.5px; }
      .tabs { display:flex; gap:5px; padding:4px; background:var(--track); border-radius:10px; margin-top:16px; }
      .tabs button { flex:1; padding:7px 12px; border:0; border-radius:7px; color:var(--sub); cursor:pointer;
        background:transparent; font:inherit; font-size:13px; }
      .tabs button[aria-selected=true] { color:var(--ink); background:var(--soft); font-weight:700; }
      .panel { padding:2px 3px 3px; }
      .row { min-height:48px; display:flex; align-items:center; gap:14px; padding:7px 0; border-top:1px solid var(--line); }
      .row:first-of-type { border-top:0; }
      .label { flex:1; min-width:0; }
      .label b { display:block; font-weight:500; font-size:13px; }
      .label small { display:block; color:var(--sub); margin-top:2px; font-size:11.5px; }
      select,input[type=range],button,textarea { font:inherit; }
      select { width:min(170px,44%); padding:7px 9px; border-radius:8px; border:1px solid var(--line);
        background:var(--panel); color:var(--ink); }
      .segments { display:flex; gap:3px; padding:3px; border-radius:9px; background:var(--track); }
      .segments button { padding:5px 11px; border:0; border-radius:7px; background:transparent;
        color:var(--sub); cursor:pointer; font-size:12.5px; }
      .segments button[aria-pressed=true] { color:var(--ink); background:var(--soft); font-weight:650; }
      .swatches { display:flex; align-items:center; gap:10px; }
      .swatches button { width:22px; height:22px; border-radius:50%; border:0; cursor:pointer;
        background:var(--swatch); box-shadow:0 0 0 1px #ffffff28; }
      .swatches button[aria-pressed=true] { box-shadow:0 0 0 2px var(--bg),0 0 0 4px var(--swatch); }
      .swatch-name { color:var(--sub); font-size:12px; min-width:38px; }
      .range-wrap { display:flex; align-items:center; gap:9px; width:min(240px,48%); }
      input[type=range] { flex:1; min-width:90px; height:24px; appearance:none; -webkit-appearance:none;
        background:transparent; margin:0; }
      input[type=range]::-webkit-slider-runnable-track { height:4px; border-radius:3px;
        background:linear-gradient(to right,var(--accent) var(--fill),var(--off) var(--fill)); }
      input[type=range]::-webkit-slider-thumb { -webkit-appearance:none; width:13px; height:13px;
        margin-top:-4.5px; border-radius:50%; background:var(--ink); }
      output { min-width:42px; text-align:right; color:var(--sub); font-size:12px;
        font-variant-numeric:tabular-nums; }
      .switch { width:38px; height:22px; border:0; border-radius:12px; padding:0; cursor:pointer;
        appearance:none; -webkit-appearance:none; background:var(--off); position:relative; flex:none; }
      .switch::after { content:""; position:absolute; top:3px; left:3px; width:16px; height:16px;
        border-radius:50%; background:white; transition:transform .14s; }
      .switch[aria-checked=true] { background:var(--accent); }
      .switch[aria-checked=true]::after { transform:translateX(16px); }
      .error { min-height:18px; color:#ff7788; font-size:12px; margin-top:10px; }
      .note { padding:10px 12px; border-radius:9px; background:var(--panel); color:var(--sub);
        font-size:12px; line-height:1.65; margin-bottom:12px; }
      .section-actions { display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin-top:9px; }
      .action, .record-button { border:0; border-radius:8px; padding:7px 12px; cursor:pointer;
        color:var(--ink); background:var(--soft); font:inherit; font-size:12.5px; }
      .action:hover, .record-button:hover { filter:brightness(1.1); }
      .action.primary { color:#10141a; background:var(--accent); font-weight:700; }
      .action:disabled, .record-button:disabled { opacity:.38; cursor:default; filter:none; }
      .css-editor { width:100%; min-height:154px; resize:vertical; display:block; margin-top:9px;
        border:1px solid var(--line); border-radius:10px; padding:10px 11px; color:var(--ink);
        background:var(--track); font:12px/1.55 Consolas,"Cascadia Mono","Microsoft YaHei UI",monospace;
        tab-size:2; }
      .css-editor:focus { outline:2px solid var(--accent); outline-offset:-1px; }
      .inline-status { color:var(--sub); font-size:12px; margin-left:auto; }
      .shortcut-list { border-top:1px solid var(--line); margin-top:7px; }
      .shortcut-row { display:flex; align-items:center; gap:10px; min-height:54px; padding:8px 0;
        border-bottom:1px solid var(--line); }
      .shortcut-row.recording .binding { color:#10141a; background:var(--accent); border-color:transparent; }
      .shortcut-copy { flex:1; min-width:0; }
      .shortcut-copy b { display:block; font-size:13px; font-weight:500; }
      .shortcut-copy small { display:block; color:var(--sub); font-size:11.5px; margin-top:2px; }
      .binding { flex:none; min-width:120px; padding:6px 9px; border-radius:8px; text-align:center;
        border:1px solid var(--line); background:var(--track); color:var(--sub); font-size:12px;
        font-variant-numeric:tabular-nums; }
      .shortcut-buttons { display:flex; gap:5px; flex:none; }
      .shortcut-buttons button { padding:6px 10px; }
      .cache-metrics { margin-top:8px; color:var(--sub); font-size:12px; line-height:1.7; }
      @media (max-width:620px) {
        .wrap { padding:14px; }
        .modes { grid-template-columns:1fr; }
        .row { align-items:flex-start; flex-wrap:wrap; gap:8px; }
        .label { flex-basis:100%; }
        select, .range-wrap { width:100%; }
        .segments { max-width:100%; overflow:auto; }
        .shortcut-row { align-items:flex-start; flex-wrap:wrap; }
        .shortcut-copy { flex-basis:100%; }
        .binding { min-width:0; flex:1; }
      }
    </style>
    <div class="wrap">
      <div class="top">
        <div class="title">
          <h2>NiceNCM Legacy</h2>
          <p>Apple Music 与 Spotify 原主题设置。切换后立即覆盖到老版网易云窗口；选“原版”恢复客户端界面。</p>
        </div>
      </div>
      <div class="modes" role="group" aria-label="主题模式">
        <button class="mode" data-mode="original" type="button"><b>网易云原版</b><small>显示原客户端</small></button>
        <button class="mode" data-mode="apple" type="button"><b>Apple Music</b><small>原主题外壳与播放页</small></button>
        <button class="mode" data-mode="spotify" type="button"><b>Spotify</b><small>原主题外壳与播放页</small></button>
      </div>
      <div class="tabs" role="tablist" aria-label="主题设置">
        <button type="button" role="tab" data-tab="apple">Apple Music 设置</button>
        <button type="button" role="tab" data-tab="spotify">Spotify 设置</button>
        <button type="button" role="tab" data-tab="general">通用与高级</button>
      </div>
      <div class="panel" data-panel="apple" role="tabpanel"></div>
      <div class="panel" data-panel="spotify" role="tabpanel" hidden></div>
      <div class="panel" data-panel="general" role="tabpanel" hidden></div>
      <p class="note">账号、搜索、歌单、推荐、云盘、评论与喜欢等原版联网能力已接入当前登录态。可写操作沿用网易云账号权限；主题外观、歌词、播放、音量、队列与本机听歌统计均使用当前客户端数据。</p>
      <div class="error" role="alert"></div>
    </div>`;

    const wrap = shadow.querySelector(".wrap");
    const error = shadow.querySelector(".error");
    const modeButtons = Array.from(shadow.querySelectorAll("[data-mode]"));
    const tabs = Array.from(shadow.querySelectorAll("[data-tab]"));
    const panels = {
      apple: shadow.querySelector('[data-panel="apple"]'),
      spotify: shadow.querySelector('[data-panel="spotify"]'),
      general: shadow.querySelector('[data-panel="general"]')
    };
    let activeTab = options.getMode && options.getMode() === "spotify" ? "spotify" : "apple";
    const unsubscribers = [];

    function setMode(mode) {
      if (mode !== "original" && mode !== "apple" && mode !== "spotify") return;
      try {
        options.setMode(mode);
        error.textContent = "";
      } catch (cause) {
        error.textContent = cause && cause.message || "无法切换主题";
      }
      paintModes();
    }

    function paintModes() {
      const mode = options.getMode();
      for (const button of modeButtons) {
        button.setAttribute("aria-pressed", String(button.dataset.mode === mode));
      }
      const accent = mode === "apple" ? "#fa586a" : mode === "spotify" ? "#1ed760" : "#6b8afd";
      wrap.style.setProperty("--accent", accent);
    }

    function showTab(id) {
      activeTab = id;
      for (const tab of tabs) tab.setAttribute("aria-selected", String(tab.dataset.tab === id));
      for (const key of Object.keys(panels)) panels[key].hidden = key !== id;
    }

    function buildGeneralPanel() {
      const container = panels.general;
      const shortcuts = window.NiceNCM && window.NiceNCM._appShortcuts;
      const libraryCache = window.NiceNCM && window.NiceNCM._libraryCache;

      const miniTitle = document.createElement("h3");
      miniTitle.textContent = "2.10.x 原版迷你播放器";
      const miniNote = document.createElement("p");
      miniNote.textContent = "暂时收起主题并切换到老版客户端自带的迷你窗口；从它的“完整模式”返回后会自动恢复主题。";
      const miniActions = document.createElement("div");
      miniActions.className = "section-actions";
      const miniButton = document.createElement("button");
      miniButton.type = "button";
      miniButton.className = "action";
      miniButton.dataset.nativeMini = "true";
      miniButton.textContent = "切换到原版迷你模式";
      const miniStatus = document.createElement("span");
      miniStatus.className = "inline-status";
      miniStatus.setAttribute("role", "status");
      miniActions.append(miniButton, miniStatus);
      miniButton.onclick = async () => {
        const api = window.__niceNcmLegacy;
        if (!api || typeof api.toggleMini !== "function") {
          error.textContent = "原版迷你模式接口不可用";
          return;
        }
        miniButton.disabled = true;
        try {
          await api.toggleMini();
          miniStatus.textContent = api.nativeMini ? "已切换到客户端原版迷你模式" : "已切回主题界面";
          error.textContent = "";
        } catch (cause) {
          error.textContent = cause && cause.message || "无法切换原版迷你模式";
        } finally {
          miniButton.disabled = false;
        }
      };
      container.append(miniTitle, miniNote, miniActions);

      const cssTitle = document.createElement("h3");
      cssTitle.textContent = "自定义 CSS";
      const cssNote = document.createElement("p");
      cssNote.textContent = "样式会注入当前主题的独立界面层，主题重新挂载或刷新页面后仍会保留。";
      const cssEditor = document.createElement("textarea");
      cssEditor.className = "css-editor";
      cssEditor.spellcheck = false;
      cssEditor.setAttribute("aria-label", "自定义 CSS");
      cssEditor.placeholder = "例如：\n.app { font-family: \"Microsoft YaHei UI\", sans-serif; }";
      try {
        cssEditor.value = localStorage.getItem(CUSTOM_CSS_KEY) || "";
      } catch (_) {}
      const cssActions = document.createElement("div");
      cssActions.className = "section-actions";
      const cssApply = document.createElement("button");
      cssApply.type = "button";
      cssApply.className = "action primary";
      cssApply.dataset.cssApply = "true";
      cssApply.textContent = "应用 CSS";
      const cssClear = document.createElement("button");
      cssClear.type = "button";
      cssClear.className = "action";
      cssClear.dataset.cssClear = "true";
      cssClear.textContent = "清空自定义 CSS";
      const cssStatus = document.createElement("span");
      cssStatus.className = "inline-status";
      cssStatus.setAttribute("role", "status");
      cssActions.append(cssApply, cssClear, cssStatus);
      cssApply.onclick = () => {
        try {
          if (cssEditor.value) localStorage.setItem(CUSTOM_CSS_KEY, cssEditor.value);
          else localStorage.removeItem(CUSTOM_CSS_KEY);
          document.dispatchEvent(new CustomEvent("nicencm-legacy-custom-css"));
          error.textContent = "";
          cssStatus.textContent = cssEditor.value ? "已应用" : "已清空";
        } catch (cause) {
          cssStatus.textContent = "";
          error.textContent = cause && cause.message || "自定义 CSS 保存失败";
        }
      };
      cssClear.onclick = () => {
        cssEditor.value = "";
        try {
          localStorage.removeItem(CUSTOM_CSS_KEY);
          document.dispatchEvent(new CustomEvent("nicencm-legacy-custom-css"));
          error.textContent = "";
          cssStatus.textContent = "已清空";
        } catch (cause) {
          error.textContent = cause && cause.message || "自定义 CSS 保存失败";
        }
      };
      container.append(cssTitle, cssNote, cssEditor, cssActions);

      const shortcutsTitle = document.createElement("h3");
      shortcutsTitle.textContent = "应用内快捷键";
      const shortcutsNote = document.createElement("p");
      shortcutsNote.textContent = "点击录制后按下组合键。快捷键只在本应用窗口内生效，不会改动系统全局热键。";
      const shortcutList = document.createElement("div");
      shortcutList.className = "shortcut-list";
      const shortcutActions = document.createElement("div");
      shortcutActions.className = "section-actions";
      const resetAll = document.createElement("button");
      resetAll.type = "button";
      resetAll.className = "action";
      resetAll.dataset.shortcutsResetAll = "true";
      resetAll.textContent = "全部恢复默认";
      const shortcutStatus = document.createElement("span");
      shortcutStatus.className = "inline-status";
      shortcutStatus.setAttribute("role", "status");
      shortcutActions.append(resetAll, shortcutStatus);
      container.append(shortcutsTitle, shortcutsNote, shortcutList, shortcutActions);

      let recordingId = null;

      function finishCapture(message) {
        if (recordingId && shortcuts && shortcuts.setCapturing) shortcuts.setCapturing(false);
        if (recordingId) window.removeEventListener("keydown", captureKey, true);
        recordingId = null;
        if (message) shortcutStatus.textContent = message;
        renderShortcuts();
      }

      function captureKey(event) {
        if (!recordingId) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (event.key === "Escape") {
          finishCapture("已取消录制");
          return;
        }
        const binding = shortcuts && shortcuts.fromEvent ? shortcuts.fromEvent(event) : undefined;
        if (binding === undefined) {
          shortcutStatus.textContent = "请按下 Ctrl / Alt / Win 组合键或 F1–F12";
          return;
        }
        const id = recordingId;
        try {
          shortcuts.set(id, binding);
          finishCapture("已保存 " + shortcuts.formatBinding(binding));
          error.textContent = "";
        } catch (cause) {
          finishCapture("");
          error.textContent = cause && cause.message || "快捷键保存失败";
        }
      }

      function beginCapture(id) {
        if (!shortcuts) return;
        if (recordingId) finishCapture("");
        recordingId = id;
        if (shortcuts.setCapturing) shortcuts.setCapturing(true);
        shortcutStatus.textContent = "请按下快捷键…";
        window.addEventListener("keydown", captureKey, true);
        renderShortcuts();
      }

      function renderShortcuts() {
        shortcutList.textContent = "";
        if (!shortcuts) {
          const unavailable = document.createElement("p");
          unavailable.textContent = "当前环境未加载快捷键模块。";
          shortcutList.append(unavailable);
          return;
        }
        const entries = shortcuts.list();
        entries.forEach(entry => {
          const row = document.createElement("div");
          row.className = "shortcut-row" + (recordingId === entry.id ? " recording" : "");
          row.dataset.shortcut = entry.id;
          const copy = document.createElement("div");
          copy.className = "shortcut-copy";
          const label = document.createElement("b");
          label.textContent = entry.label;
          const description = document.createElement("small");
          description.textContent = entry.description;
          copy.append(label, description);
          const binding = document.createElement("span");
          binding.className = "binding";
          binding.textContent = recordingId === entry.id ? "请按键…" : entry.formatted;
          const buttons = document.createElement("div");
          buttons.className = "shortcut-buttons";
          const record = document.createElement("button");
          record.type = "button";
          record.className = "record-button";
          record.textContent = recordingId === entry.id ? "录制中" : "录制";
          record.onclick = () => beginCapture(entry.id);
          const reset = document.createElement("button");
          reset.type = "button";
          reset.className = "record-button";
          reset.textContent = "恢复默认";
          reset.disabled = !entry.customized;
          reset.onclick = () => {
            try {
              shortcuts.reset(entry.id);
              shortcutStatus.textContent = "已恢复默认";
              error.textContent = "";
            } catch (cause) {
              error.textContent = cause && cause.message || "快捷键恢复失败";
            }
          };
          buttons.append(record, reset);
          row.append(copy, binding, buttons);
          shortcutList.append(row);
        });
      }

      resetAll.onclick = () => {
        if (recordingId) finishCapture("");
        if (!shortcuts) return;
        try {
          shortcuts.resetAll();
          shortcutStatus.textContent = "已全部恢复默认";
          error.textContent = "";
        } catch (cause) {
          error.textContent = cause && cause.message || "快捷键恢复失败";
        }
      };
      if (shortcuts && shortcuts.subscribe) {
        unsubscribers.push(shortcuts.subscribe(renderShortcuts));
      }
      unsubscribers.push(() => finishCapture(""));
      renderShortcuts();

      const cacheTitle = document.createElement("h3");
      cacheTitle.textContent = "曲库缓存与账号快照";
      const cacheNote = document.createElement("p");
      cacheNote.textContent = "普通接口响应约保留 5 分钟，音乐库页面与账号快照保留 7 天；切换账号时数据按账号隔离。";
      const cacheActions = document.createElement("div");
      cacheActions.className = "section-actions";
      const refreshCache = document.createElement("button");
      refreshCache.type = "button";
      refreshCache.className = "action";
      refreshCache.dataset.cacheRefresh = "true";
      refreshCache.textContent = "刷新状态";
      const clearCache = document.createElement("button");
      clearCache.type = "button";
      clearCache.className = "action";
      clearCache.dataset.cacheClear = "true";
      clearCache.textContent = "清除本地缓存";
      const cacheStatus = document.createElement("span");
      cacheStatus.className = "inline-status";
      cacheStatus.setAttribute("role", "status");
      const cacheMetrics = document.createElement("div");
      cacheMetrics.className = "cache-metrics";
      cacheActions.append(refreshCache, clearCache, cacheStatus);
      container.append(cacheTitle, cacheNote, cacheActions, cacheMetrics);

      function refreshCacheStatus(message) {
        if (!libraryCache || typeof libraryCache.getState !== "function") {
          cacheMetrics.textContent = "曲库缓存模块不可用。";
          return;
        }
        const state = libraryCache.getState();
        const storageName = state.storage === "indexeddb" ? "IndexedDB" : "内存回退";
        cacheMetrics.textContent = "存储：" + storageName +
          " · 缓存命中 " + state.hits + " · 未命中 " + state.misses +
          " · 写入 " + state.writes + " · 内存记录 " + state.memoryEntries;
        if (message) cacheStatus.textContent = message;
      }
      refreshCache.onclick = () => refreshCacheStatus("已刷新");
      clearCache.onclick = async () => {
        if (!libraryCache || typeof libraryCache.clearAll !== "function") {
          error.textContent = "曲库缓存模块不可用";
          return;
        }
        clearCache.disabled = true;
        try {
          await libraryCache.clearAll();
          refreshCacheStatus("已清除");
          error.textContent = "";
        } catch (cause) {
          error.textContent = cause && cause.message || "缓存清理失败";
        } finally {
          clearCache.disabled = false;
        }
      };
      refreshCacheStatus("");
    }

    function buildThemePanel(themeId) {
      const container = panels[themeId];
      const settings = options.settings[themeId];
      const fields = settings.fields;
      const paint = [];
      const groups = GROUPS[themeId];
      const used = new Set();
      const command = {};
      const accents = ACCENTS[themeId];

      function update(id, value) {
        try {
          settings.set(id, value);
          error.textContent = "";
        } catch (cause) {
          error.textContent = cause && cause.message || "设置保存失败";
          paintAll(settings.get());
        }
      }
      command.update = update;
      command.paint = paintAll;

      function addRow(group, id, field) {
        const row = document.createElement("div");
        row.className = "row";
        row.dataset.field = id;
        const label = document.createElement("div");
        label.className = "label";
        const name = document.createElement("b");
        name.textContent = field.label;
        const description = document.createElement("small");
        description.textContent = field.description || "";
        label.append(name);
        if (field.description) label.append(description);
        row.append(label);

        if (id === "appearance") {
          row.classList.add("row-choice");
          const box = document.createElement("div");
          box.className = "segments";
          box.setAttribute("role", "group");
          box.setAttribute("aria-label", field.label);
          for (const [value, title] of Object.entries(field.options)) {
            const button = document.createElement("button");
            button.type = "button";
            button.textContent = title;
            button.onclick = () => update(id, value);
            box.append(button);
            paint.push(values => button.setAttribute("aria-pressed", String(values[id] === value)));
          }
          row.append(box);
        } else if (id === "accent") {
          const box = document.createElement("div");
          box.className = "swatches";
          box.setAttribute("role", "group");
          box.setAttribute("aria-label", field.label);
          const text = document.createElement("span");
          text.className = "swatch-name";
          box.append(text);
          for (const [value, title] of Object.entries(field.options)) {
            const button = document.createElement("button");
            button.type = "button";
            button.title = title;
            button.setAttribute("aria-label", title);
            button.style.setProperty("--swatch", accents[value] || "#888");
            button.onclick = () => update(id, value);
            box.append(button);
            paint.push(values => {
              button.setAttribute("aria-pressed", String(values[id] === value));
              if (values[id] === value) text.textContent = title;
            });
          }
          row.append(box);
        } else if (field.type === "select") {
          const select = document.createElement("select");
          select.setAttribute("aria-label", field.label);
          for (const [value, title] of Object.entries(field.options)) {
            const option = document.createElement("option");
            option.value = value;
            option.textContent = title;
            select.append(option);
          }
          select.onchange = () => update(id, select.value);
          row.append(select);
          paint.push(values => {
            select.value = values[id];
          });
        } else if (field.type === "range") {
          const range = document.createElement("div");
          range.className = "range-wrap";
          const input = document.createElement("input");
          input.type = "range";
          input.min = field.min;
          input.max = field.max;
          input.step = field.step;
          input.setAttribute("aria-label", field.label);
          const output = document.createElement("output");
          input.oninput = () => update(id, input.valueAsNumber);
          range.append(input, output);
          row.append(range);
          paint.push(values => {
            const current = Number(values[id]);
            input.value = current;
            output.textContent = current + (field.unit || "");
            const fill = (current - field.min) * 100 / Math.max(1, field.max - field.min);
            input.style.setProperty("--fill", Math.max(0, Math.min(100, fill)) + "%");
          });
        } else {
          const toggle = document.createElement("button");
          toggle.type = "button";
          toggle.className = "switch";
          toggle.setAttribute("role", "switch");
          toggle.setAttribute("aria-label", field.label);
          toggle.onclick = () => update(id, !settings.get()[id]);
          row.append(toggle);
          paint.push(values => toggle.setAttribute("aria-checked", String(!!values[id])));
        }
        container.append(row);
      }

      for (const [group, ids] of Object.entries(groups)) {
        const title = document.createElement("h3");
        title.textContent = GROUP_TITLES[group];
        container.append(title);
        for (const id of ids) {
          const field = fields[id];
          if (!field) continue;
          used.add(id);
          addRow(group, id, field);
        }
      }
      const leftovers = Object.keys(fields).filter(id => !used.has(id));
      if (leftovers.length) {
        const title = document.createElement("h3");
        title.textContent = "其他";
        container.append(title);
        for (const id of leftovers) addRow("other", id, fields[id]);
      }

      function paintAll(values) {
        for (const fn of paint) fn(values);
      }
      paintAll(settings.get());
      unsubscribers.push(settings.subscribe(paintAll));
    }

    buildThemePanel("apple");
    buildThemePanel("spotify");
    buildGeneralPanel();
    for (const button of modeButtons) button.onclick = () => setMode(button.dataset.mode);
    for (const tab of tabs) tab.onclick = () => showTab(tab.dataset.tab);
    showTab(activeTab);
    paintModes();

    function onMode(event) {
      paintModes();
      if (event && event.detail && event.detail.mode) {
        if (event.detail.mode === "spotify" || event.detail.mode === "apple") showTab(event.detail.mode);
      }
    }
    document.addEventListener("nicencm-legacy-mode", onMode);

    // BetterNCM caches the DOM returned by plugin.onConfig and may detach it
    // while switching pages, then attach the same node again. Only transient
    // overlay panels should release their subscriptions when removed.
    if (!options.persistent && typeof MutationObserver === "function") {
      const observer = new MutationObserver(() => {
        if (host.isConnected) return;
        observer.disconnect();
        document.removeEventListener("nicencm-legacy-mode", onMode);
        for (const unsubscribe of unsubscribers) {
          try { unsubscribe(); } catch (_) {}
        }
      });
      observer.observe(document.documentElement, {childList: true, subtree: true});
    }

    return host;
  }

  return create;
})();
