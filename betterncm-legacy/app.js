// BetterNCM entry point. The two original theme mount functions render into the
// same isolated shadow host; switching disposes the previous one before mounting
// the next, so their document-level listeners and observers do not accumulate.
(function () {
  "use strict";

  const namespace = window.NiceNCM;
  const MODE_KEY = "nicencm.legacy.mode.v1";
  const LAST_THEME_KEY = "nicencm.legacy.last-theme.v1";
  const CUSTOM_CSS_KEY = "nicencm.legacy.custom-css.v1";
  const BETTERNCM_MODE_KEY = "themeMode";
  const THEME_LAYER = 100000;
  const PLUGIN_OVERLAY_LAYER = 2147483001;
  const MANAGER_BACKDROP_CLASS = "nicencm-legacy-manager";
  const MANAGER_CLOSE_CLASS = "nicencm-betterncm-close";
  let active = null;
  let mode = readMode();
  let configOverlay = null;
  let mounted = false;
  let observedBody = null;
  let bodyObserver = null;
  let documentObserver = null;
  let nativeMini = false;
  let nativeMiniMode = "original";
  let nativeMiniEnteredAt = 0;
  let miniObserver = null;
  let miniTimer = null;
  let bootGuard = null;
  let startupMountScheduled = false;

  const appleSettings = namespace._themeSettings.create("apple", appleMusicTheme.fields);
  const spotifySettings = namespace._themeSettings.create("spotify", typeof spotifySettingsFields === "object"
    ? spotifySettingsFields
    : {});
  const settings = {apple: appleSettings, spotify: spotifySettings};

  function readMode() {
    try {
      const configured = plugin.getConfig(BETTERNCM_MODE_KEY, "");
      if (configured === "apple" || configured === "spotify" || configured === "original") {
        return configured;
      }
    } catch (_) {}
    try {
      const saved = localStorage.getItem(MODE_KEY);
      if (saved === "apple" || saved === "spotify" || saved === "original") return saved;
    } catch (_) {}
    return "original";
  }

  function writeMode(next) {
    try {
      localStorage.setItem(MODE_KEY, next);
      if (next === "apple" || next === "spotify") localStorage.setItem(LAST_THEME_KEY, next);
    } catch (_) {}
    try {
      plugin.setConfig(BETTERNCM_MODE_KEY, next);
    } catch (_) {}
  }

  function readCustomCss() {
    try {
      return localStorage.getItem(CUSTOM_CSS_KEY) || "";
    } catch (_) {
      return "";
    }
  }

  function applyCustomCss(root) {
    if (!root) return;
    const css = readCustomCss();
    let style = root.querySelector("#nicencm-legacy-user-css");
    if (!css) {
      if (style) style.remove();
      return;
    }
    if (!style) {
      style = document.createElement("style");
      style.id = "nicencm-legacy-user-css";
      root.append(style);
    }
    style.textContent = css;
  }

  function announceMode(next) {
    try {
      document.dispatchEvent(new CustomEvent("nicencm-legacy-mode", {detail: {mode: next}}));
    } catch (_) {
      const event = document.createEvent("CustomEvent");
      event.initCustomEvent("nicencm-legacy-mode", false, false, {mode: next});
      document.dispatchEvent(event);
    }
  }

  function themeDefinition(id) {
    if (id === "apple") {
      return {id: "apple", name: "Apple Music", settings: appleSettings, mount: appleMusicTheme.mount};
    }
    const registered = namespace.themes && namespace.themes._registered && namespace.themes._registered.spotify;
    if (!registered || typeof registered.mount !== "function") {
      throw new Error("Spotify 原主题未注册");
    }
    return {
      id: "spotify",
      name: registered.name || "Spotify",
      settings: spotifySettings,
      mount: registered.mount
    };
  }

  function showMountError(root, error) {
    const box = root.querySelector("#nicencm-legacy-mount-error");
    if (!box) return;
    box.hidden = false;
    box.textContent = "主题挂载失败：" + (error && error.message || error);
    console.error("NiceNCM Legacy mount failed", error);
  }

  function openSettingsOverlay() {
    if (configOverlay && configOverlay.host.isConnected) return configOverlay;
    const host = document.createElement("div");
    host.id = "nicencm-legacy-settings-overlay";
    const shadow = host.attachShadow({mode: "open"});
    shadow.innerHTML = `<style>
      :host { position:fixed; inset:0; z-index:2147483647; display:grid; place-items:center;
        background:#0009; backdrop-filter:blur(7px); padding:24px; }
      .frame { width:min(820px,100%); max-height:min(86vh,760px); overflow:auto;
        border-radius:18px; box-shadow:0 24px 90px #000a; background:#17181b; padding:8px; }
      .close { position:sticky; top:4px; z-index:2; float:right; margin:4px; width:32px; height:32px;
        border:0; border-radius:9px; background:#2b2d33; color:#fff; cursor:pointer; font-size:18px; }
    </style><div class="frame"><button class="close" type="button" aria-label="关闭设置">×</button></div>`;
    const frame = shadow.querySelector(".frame");
    const panel = createNiceLegacySettingsPanel({
      settings,
      getMode: () => mode,
      setMode: next => setMode(next)
    });
    frame.append(panel);
    const close = () => {
      host.remove();
      configOverlay = null;
      document.removeEventListener("keydown", onEscape, true);
    };
    function onEscape(event) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      close();
    }
    shadow.querySelector(".close").onclick = close;
    host.addEventListener("click", event => {
      // A click inside the shadow root is retargeted to the host for listeners
      // on the host itself. Check the true origin so changing a setting does
      // not count as clicking the backdrop and dismiss the dialog.
      const origin = event.composedPath ? event.composedPath()[0] : event.target;
      if (origin === host) close();
    });
    document.addEventListener("keydown", onEscape, true);
    document.body.append(host);
    configOverlay = {host, close};
    return configOverlay;
  }

  const pluginLibraryIcon = '<svg class="nicencm-plugin-icon" viewBox="0 0 24 24" aria-hidden="true" ' +
    'fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
    '<rect x="3.5" y="3.5" width="7" height="7" rx="1.4"/>' +
    '<rect x="13.5" y="3.5" width="7" height="7" rx="1.4"/>' +
    '<rect x="3.5" y="13.5" width="7" height="7" rx="1.4"/>' +
    '<path d="M17 13.5v7M13.5 17h7"/>' +
    '</svg>';

  function betterNcmManager() {
    try {
      return document.querySelector(".better-ncm-manager");
    } catch (_) {
      return null;
    }
  }

  function isBetterNcmManagerOpen(manager) {
    if (!manager || !manager.classList || !manager.classList.contains("ncmm-show")) {
      return false;
    }
    try {
      return window.getComputedStyle(manager).display !== "none";
    } catch (_) {
      return true;
    }
  }

  function raiseBetterNcmManager(manager) {
    if (!manager) return;
    decorateBetterNcmManager(manager);
    if (manager.style.getPropertyValue("z-index") !== String(PLUGIN_OVERLAY_LAYER)) {
      manager.style.setProperty("z-index", String(PLUGIN_OVERLAY_LAYER), "important");
    }
  }

  function ensureBetterNcmManagerStyles() {
    if (document.getElementById("nicencm-legacy-manager-style")) return;
    const style = document.createElement("style");
    style.id = "nicencm-legacy-manager-style";
    style.textContent = `
      section.better-ncm-manager.${MANAGER_BACKDROP_CLASS} {
        background: rgba(17, 18, 21, 0.84) !important;
        -webkit-backdrop-filter: blur(18px) saturate(1.15);
        backdrop-filter: blur(18px) saturate(1.15);
        box-sizing: border-box;
        border: 1px solid rgba(255, 255, 255, 0.12);
        border-radius: 14px;
        box-shadow: 0 24px 70px rgba(0, 0, 0, 0.44);
      }
      section.better-ncm-manager.${MANAGER_BACKDROP_CLASS} > .${MANAGER_CLOSE_CLASS} {
        position: absolute;
        top: 8px;
        right: 10px;
        z-index: 2147483646;
        width: 34px;
        height: 34px;
        margin: 0;
        padding: 0;
        box-sizing: border-box;
        display: flex;
        align-items: center;
        justify-content: center;
        border: 1px solid rgba(255, 255, 255, 0.18);
        border-radius: 50%;
        background: rgba(34, 35, 40, 0.9);
        color: #fff;
        box-shadow: 0 4px 16px rgba(0, 0, 0, 0.28);
        cursor: pointer;
        font: inherit;
        transition: background 0.15s ease, transform 0.15s ease;
      }
      section.better-ncm-manager.${MANAGER_BACKDROP_CLASS} > .${MANAGER_CLOSE_CLASS} svg {
        display: block;
        width: 15px;
        height: 15px;
        pointer-events: none;
      }
      section.better-ncm-manager.${MANAGER_BACKDROP_CLASS} > .${MANAGER_CLOSE_CLASS}:hover {
        background: rgba(236, 65, 65, 0.94);
        transform: scale(1.04);
      }
      section.better-ncm-manager.${MANAGER_BACKDROP_CLASS} > .${MANAGER_CLOSE_CLASS}:focus-visible {
        outline: 2px solid #fff;
        outline-offset: 2px;
      }
    `;
    (document.head || document.documentElement).append(style);
  }

  function closeBetterNcmManager(manager) {
    const current = manager || betterNcmManager();
    const trigger = betterNcmManagerTrigger();
    if (trigger) {
      try { trigger.click(); } catch (_) {}
    }
    if (!current || !current.isConnected) return;
    if (isBetterNcmManagerOpen(current)) {
      current.classList.remove("ncmm-show");
      if (window.getComputedStyle(current).display !== "none") {
        current.style.display = "none";
      }
    }
  }

  function decorateBetterNcmManager(manager) {
    if (!manager) return;
    ensureBetterNcmManagerStyles();
    manager.classList.add(MANAGER_BACKDROP_CLASS);
    let closeButton = null;
    for (const child of Array.from(manager.children || [])) {
      if (child.classList && child.classList.contains(MANAGER_CLOSE_CLASS)) {
        closeButton = child;
        break;
      }
    }
    if (closeButton) return;
    closeButton = document.createElement("button");
    closeButton.type = "button";
    closeButton.className = MANAGER_CLOSE_CLASS;
    closeButton.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" ' +
      'fill="none" stroke="currentColor" stroke-width="2.2" ' +
      'stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    closeButton.title = "关闭 BetterNCM 设置";
    closeButton.setAttribute("aria-label", "关闭 BetterNCM 设置");
    closeButton.addEventListener("click", event => {
      event.preventDefault();
      event.stopImmediatePropagation();
      closeBetterNcmManager(manager);
    });
    manager.append(closeButton);
  }

  function findBetterNcmPluginEntry() {
    const manager = betterNcmManager();
    if (!isBetterNcmManagerOpen(manager)) return null;
    raiseBetterNcmManager(manager);
    try {
      return manager.querySelector(
        ".loaded-plugins-list .plugin-btn[data-plugin-slug='NiceNCMLegacy']"
      );
    } catch (_) {
      return null;
    }
  }

  function waitForPluginEntry(timeout) {
    return new Promise(resolve => {
      let settled = false;
      let observer = null;
      let interval = null;
      const timer = setTimeout(() => finish(null), timeout || 4500);
      function finish(value) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        clearInterval(interval);
        if (observer) observer.disconnect();
        resolve(value);
      }
      function find() {
        return findBetterNcmPluginEntry();
      }
      let found = find();
      if (found) {
        finish(found);
        return;
      }
      interval = setInterval(() => {
        found = find();
        if (found) finish(found);
      }, 120);
      if (typeof MutationObserver === "function" && document.documentElement) {
        observer = new MutationObserver(() => {
          found = find();
          if (found) finish(found);
        });
        observer.observe(document.documentElement, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ["class", "style"]
        });
      }
    });
  }

  function betterNcmManagerTrigger() {
    const selectors = [
      '[title="BetterNCM"]',
      'a[title="BetterNCM"]',
      '.better-ncm-manager-trigger',
      '.set[title="BetterNCM"]',
      '[title="BetterNCM"].set',
      '#g_top .set[title="BetterNCM"]'
    ];
    for (const selector of selectors) {
      try {
        const trigger = document.querySelector(selector);
        if (trigger) return trigger;
      } catch (_) {}
    }
    return null;
  }

  async function openBetterNcmPluginSettings() {
    let manager = betterNcmManager();
    let entry = findBetterNcmPluginEntry();
    if (!isBetterNcmManagerOpen(manager)) {
      const trigger = betterNcmManagerTrigger();
      if (trigger) {
        if (manager) manager.style.removeProperty("display");
        try { trigger.click(); } catch (_) {}
      }
      manager = betterNcmManager();
      raiseBetterNcmManager(manager);
    }
    if (!entry) entry = await waitForPluginEntry(5000);
    if (entry) {
      try {
        raiseBetterNcmManager(betterNcmManager());
        entry.click();
        return true;
      } catch (_) {}
    }
    // Older BetterNCM builds may not expose the plugin manager DOM to page
    // scripts. Keep the complete settings panel available as a fallback.
    openSettingsOverlay();
    return false;
  }

  function bindThemeSettingsEntry(host) {
    const entry = host.shadowRoot && host.shadowRoot.querySelector("#plugin-entry");
    if (!entry) return;
    entry.type = "button";
    entry.title = "打开 BetterNCM 插件管理";
    entry.setAttribute("aria-label", "打开 BetterNCM 插件管理");
    entry.setAttribute("aria-haspopup", "dialog");
    if (!entry.querySelector(".nicencm-plugin-icon")) entry.innerHTML = pluginLibraryIcon;
    entry.addEventListener("click", event => {
      event.preventDefault();
      event.stopImmediatePropagation();
      entry.setAttribute("aria-busy", "true");
      openBetterNcmPluginSettings().finally(() => {
        entry.removeAttribute("aria-busy");
      });
    }, true);
  }

  function enforceThemeLayer(host) {
    if (host.style.getPropertyValue("z-index") !== String(THEME_LAYER)) {
      host.style.setProperty("z-index", String(THEME_LAYER));
    }
  }

  function applyThemeFixes(host) {
    enforceThemeLayer(host);
    const root = host.shadowRoot;
    if (root && !root.querySelector("#nicencm-legacy-fixes")) {
      const style = document.createElement("style");
      style.id = "nicencm-legacy-fixes";
      style.textContent = `
        .tile-art .play-badge,
        .featured button:hover .play-badge,
        .grid button:hover .play-badge,
        .featured button:focus-visible .play-badge,
        .grid button:focus-visible .play-badge {
          transform: none !important;
        }
        .tile-art .play-badge {
          transition: opacity .2s ease !important;
        }
        @media (prefers-reduced-motion: reduce) {
          .tile-art .play-badge { transition: none !important; }
        }
        #plugin-entry .nicencm-plugin-icon {
          display: block;
          width: 16px;
          height: 16px;
          margin: auto;
        }
      `;
      root.append(style);
    }
    applyCustomCss(root);
    bindThemeSettingsEntry(host);
  }

  function looksLikeLegacySurface(node) {
    if (!node || node.nodeType !== 1) return true;
    if (/(?:^|\s)better-ncm-manager(?:\s|$)/.test(String(node.className || ""))) return false;
    const id = String(node.id || "");
    if (/^nicencm-legacy/.test(id)) return true;
    if (/^(?:g_|m-|music-163-com|template-box|portal_root)/i.test(id)) return true;
    const className = typeof node.className === "string" ? node.className : "";
    return /(?:^|\s)(?:m-|u-|g-|z-)/.test(className);
  }

  function createPluginOverlayBridge() {
    const raised = new Map();
    let disposed = false;
    let timer = null;
    let watchedBody = null;

    function raisePluginOverlay(node) {
      if (!node || node.nodeType !== 1 || !node.isConnected) return;
      if (looksLikeLegacySurface(node)) return;
      const style = window.getComputedStyle ? window.getComputedStyle(node) : null;
      if (!style) return;
      if (style.position !== "fixed" && style.position !== "absolute") return;
      if (/resize/i.test(style.cursor || "")) return;
      const zIndex = Number.parseInt(style.zIndex, 10);
      if (!Number.isFinite(zIndex) || zIndex <= 0 || zIndex >= THEME_LAYER) return;
      const rect = node.getBoundingClientRect();
      if (rect.width < 24 || rect.height < 24) return;
      if (!raised.has(node)) {
        raised.set(node, {
          value: node.style.getPropertyValue("z-index"),
          priority: node.style.getPropertyPriority("z-index")
        });
      }
      if (node.style.getPropertyValue("z-index") !== String(PLUGIN_OVERLAY_LAYER)) {
        node.style.setProperty("z-index", String(PLUGIN_OVERLAY_LAYER), "important");
      }
    }

    function scan() {
      if (disposed) return;
      const body = document.body;
      if (watchedBody !== body) {
        if (overlayBodyObserver) overlayBodyObserver.disconnect();
        watchedBody = body;
        if (watchedBody) overlayBodyObserver.observe(watchedBody, {childList: true});
      }
      if (!body) return;
      const children = Array.from(body.children);
      for (const child of children) raisePluginOverlay(child);
      for (const [node, previous] of Array.from(raised)) {
        if (node.isConnected) continue;
        if (node.style.getPropertyValue("z-index") === String(PLUGIN_OVERLAY_LAYER)) {
          if (previous.value) node.style.setProperty("z-index", previous.value, previous.priority);
          else node.style.removeProperty("z-index");
        }
        raised.delete(node);
      }
    }

    const documentObserverBridge = new MutationObserver(scan);
    const overlayBodyObserver = new MutationObserver(scan);
    if (document.documentElement) {
      documentObserverBridge.observe(document.documentElement, {childList: true});
    }
    timer = setInterval(scan, 500);
    scan();

    return function disposeOverlayBridge() {
      if (disposed) return;
      disposed = true;
      documentObserverBridge.disconnect();
      overlayBodyObserver.disconnect();
      clearInterval(timer);
      for (const [node, previous] of raised) {
        if (!node.isConnected) continue;
        if (node.style.getPropertyValue("z-index") !== String(PLUGIN_OVERLAY_LAYER)) continue;
        if (previous.value) node.style.setProperty("z-index", previous.value, previous.priority);
        else node.style.removeProperty("z-index");
      }
      raised.clear();
    };
  }

  function attachThemeHost(host) {
    if (!host || !document.body) return false;
    if (host.parentNode !== document.body) document.body.append(host);
    enforceThemeLayer(host);
    return true;
  }

  function ensureActiveHostAttached() {
    if (!active || !active.host || !document.body) return;
    if (active.host.parentNode !== document.body) {
      document.body.append(active.host);
      enforceThemeLayer(active.host);
    }
  }

  function syncBodyObserver() {
    const body = document.body;
    if (body === observedBody) return;
    if (bodyObserver) bodyObserver.disconnect();
    observedBody = body;
    if (body) bodyObserver.observe(body, {childList: true});
    ensureActiveHostAttached();
  }

  function watchDocumentBody() {
    if (documentObserver || !document.documentElement) return;
    documentObserver = new MutationObserver(() => {
      syncBodyObserver();
      ensureActiveHostAttached();
    });
    // Observing only the root catches body replacement without paying for a
    // subtree observer on the entire CloudMusic document.
    documentObserver.observe(document.documentElement, {childList: true});
    bodyObserver = new MutationObserver(ensureActiveHostAttached);
    syncBodyObserver();
  }

  function showBootGuard(next) {
    if (!document.body) return;
    if (!bootGuard || !bootGuard.isConnected) {
      bootGuard = document.createElement("div");
      bootGuard.id = "nicencm-legacy-boot-guard";
      bootGuard.style.cssText = "position:fixed;inset:0;z-index:" + (THEME_LAYER - 1) +
        ";pointer-events:none;display:block;";
      document.body.append(bootGuard);
    }
    bootGuard.style.background = next === "spotify" ? "#121212" : "#f5f5f7";
  }

  function hideBootGuard() {
    const guard = bootGuard;
    bootGuard = null;
    if (!guard) return;
    const remove = () => {
      if (guard.isConnected) guard.remove();
    };
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => requestAnimationFrame(remove));
    } else {
      setTimeout(remove, 32);
    }
  }

  function legacyMiniControl() {
    const selectors = [
      ".m-winctrl .icn.fix",
      ".m-winctrl .fix[title]",
      ".m-winctrl [title='mini模式']"
    ];
    for (const selector of selectors) {
      try {
        const control = document.querySelector(selector);
        if (control) return control;
      } catch (_) {}
    }
    return null;
  }

  function stopNativeMiniWatch() {
    if (miniObserver) miniObserver.disconnect();
    miniObserver = null;
    if (miniTimer) clearInterval(miniTimer);
    miniTimer = null;
    try { window.removeEventListener("resize", checkNativeMiniExit); } catch (_) {}
  }

  function restoreThemeAfterNativeMini() {
    if (!nativeMini) return;
    const restoreMode = nativeMiniMode;
    stopNativeMiniWatch();
    nativeMini = false;
    nativeMiniMode = "original";
    if (restoreMode !== "original" && restoreMode === mode && !active) {
      mountTheme(restoreMode);
    }
  }

  function checkNativeMiniExit() {
    if (!nativeMini || Date.now() - nativeMiniEnteredAt < 450) return;
    const body = document.body;
    if (!body || !body.classList) return;
    // 2.10.x adds mq-hide while the native mini window is active and removes
    // it when the user returns through its own "完整模式" control.
    if (!body.classList.contains("mq-hide")) restoreThemeAfterNativeMini();
  }

  function watchNativeMini() {
    stopNativeMiniWatch();
    if (typeof MutationObserver === "function" && document.body) {
      miniObserver = new MutationObserver(checkNativeMiniExit);
      miniObserver.observe(document.body, {attributes: true, attributeFilter: ["class"]});
    }
    window.addEventListener("resize", checkNativeMiniExit);
    miniTimer = setInterval(checkNativeMiniExit, 500);
  }

  function requestLegacyMiniRestore() {
    // CloudMusic's WindowMode listens for a window "hotkey" event whose
    // action is minimax and toggles back to the full window in mini state.
    for (const target of [window, document]) {
      try {
        const event = new Event("hotkey", {cancelable: true});
        event.action = "minimax";
        event.detail = {action: "minimax"};
        target.dispatchEvent(event);
      } catch (_) {}
    }
  }

  async function enterNativeMini() {
    const control = legacyMiniControl();
    if (!control) throw new Error("未找到 2.10.x 客户端自带的迷你模式入口");
    const previousMode = mode;
    if (previousMode !== "original") disposeActive();
    nativeMini = true;
    nativeMiniMode = previousMode;
    nativeMiniEnteredAt = Date.now();
    watchNativeMini();
    try {
      control.click();
    } catch (error) {
      stopNativeMiniWatch();
      nativeMini = false;
      nativeMiniMode = "original";
      if (previousMode !== "original" && !active) mountTheme(previousMode);
      throw error;
    }
    setTimeout(checkNativeMiniExit, 700);
    return true;
  }

  async function leaveNativeMini() {
    if (!nativeMini) return true;
    requestLegacyMiniRestore();
    await new Promise(resolve => setTimeout(resolve, 260));
    checkNativeMiniExit();
    return !nativeMini;
  }

  async function toggleNativeMini() {
    return nativeMini ? leaveNativeMini() : enterNativeMini();
  }

  function disposeActive() {
    if (!active) return;
    const current = active;
    active = null;
    try {
      if (typeof current.cleanup === "function") current.cleanup();
    } catch (error) {
      console.warn("NiceNCM Legacy theme cleanup failed", error);
    }
    try { current.bridge.dispose(); } catch (error) { console.warn("NiceNCM Legacy bridge cleanup failed", error); }
    try { if (current.layerObserver) current.layerObserver.disconnect(); } catch (_) {}
    try { if (current.overlayBridge) current.overlayBridge(); } catch (_) {}
    try { current.host.remove(); } catch (_) {}
  }

  function mountTheme(next) {
    const definition = themeDefinition(next);
    const staleHost = document.getElementById("nicencm-legacy-theme-host");
    if (staleHost) staleHost.remove();
    const host = document.createElement("div");
    host.id = "nicencm-legacy-theme-host";
    host.dataset.nicencmTheme = next;
    host.style.cssText = "position:fixed;inset:0;z-index:" + THEME_LAYER + ";display:block;";
    const root = host.attachShadow({mode: "open"});
    // CloudMusic sees the shadow host as a div and cancels Backspace on document.
    root.addEventListener("keydown", event => {
      if (event.key === "Backspace" && event.target.matches('input[type="search"]')) {
        event.stopPropagation();
      }
    });
    root.innerHTML = '<div id="nicencm-legacy-mount-error" role="alert" hidden ' +
      'style="position:fixed;left:16px;right:16px;bottom:16px;z-index:99;padding:12px;border-radius:10px;' +
      'background:#8b1e2d;color:white;font:13px Microsoft YaHei UI,sans-serif"></div>';
    attachThemeHost(host);
    const adapter = createLegacyAdapter();
    let bridge;
    try {
      bridge = createLegacyPlatform.create({
        adapter,
        setMode: value => setMode(value),
        getMode: () => mode,
        getCloseBehavior: () => {
          const current = settings[next];
          return current && current.get ? current.get().closeBehavior : "tray";
        },
        openConfig: () => openSettingsOverlay(),
        notify: () => {}
      });
      namespace._themeSettings = namespace._themeSettings || {};
      const theme = {
        id: next,
        name: definition.name,
        settings: definition.settings,
        setMiniAppearance() {}
      };
      const cleanup = definition.mount({
        root: root,
        sdk: bridge.sdk,
        music: bridge.music,
        theme: theme
      });
      applyThemeFixes(host);
      const layerObserver = new MutationObserver(() => enforceThemeLayer(host));
      layerObserver.observe(host, {attributes: true, attributeFilter: ["style"]});
      const overlayBridge = createPluginOverlayBridge();
      active = {mode: next, host, root, adapter, bridge, cleanup, layerObserver, overlayBridge};
      hideBootGuard();
      if (cleanup && typeof cleanup.catch === "function") {
        cleanup.catch(error => showMountError(root, error));
      }
    } catch (error) {
      if (bridge) {
        try { bridge.dispose(); } catch (_) {}
      } else {
        try { adapter.dispose(); } catch (_) {}
      }
      showMountError(root, error);
      host.dataset.nicencmError = String(error && error.message || error);
      hideBootGuard();
    }
  }

  function setMode(next) {
    if (next !== "original" && next !== "apple" && next !== "spotify") {
      throw new TypeError("未知主题模式：" + String(next));
    }
    if (nativeMini) {
      stopNativeMiniWatch();
      nativeMini = false;
      nativeMiniMode = "original";
      requestLegacyMiniRestore();
    }
    if (next === mode && ((next === "original" && !active) || (active && active.mode === next))) {
      announceMode(mode);
      return;
    }
    disposeActive();
    mode = next;
    writeMode(mode);
    if (mode !== "original") mountTheme(mode);
    announceMode(mode);
  }

  function mountPlugin() {
    if (!document.body) {
      if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", mountPlugin, {once: true});
      }
      setTimeout(mountPlugin, 80);
      return;
    }
    if (mounted) {
      syncBodyObserver();
      ensureActiveHostAttached();
      if (mode !== "original" && !active) {
        showBootGuard(mode);
        mountTheme(mode);
      }
      return;
    }
    mounted = true;
    watchDocumentBody();
    if (mode !== "original") {
      showBootGuard(mode);
      mountTheme(mode);
    }
    document.addEventListener("nicencm-legacy-custom-css", () => {
      if (active) applyCustomCss(active.root);
    });
    window.addEventListener("keydown", event => {
      if (event.repeat || event.isComposing) return;
      if (event.key === "Escape" &&
          !(configOverlay && configOverlay.host && configOverlay.host.isConnected)) {
        const manager = betterNcmManager();
        if (isBetterNcmManagerOpen(manager)) {
          event.preventDefault();
          event.stopImmediatePropagation();
          closeBetterNcmManager(manager);
          return;
        }
      }
      const shortcuts = namespace._appShortcuts;
      if (shortcuts && shortcuts.isCapturing && shortcuts.isCapturing()) return;
      const path = typeof event.composedPath === "function" ? event.composedPath() : [event.target];
      const target = path && path[0];
      const editable = target && (
        /^(?:INPUT|TEXTAREA|SELECT)$/.test(String(target.tagName || "")) ||
        target.isContentEditable
      );
      const refreshKey = event.key === "F5" || (event.ctrlKey && event.code === "KeyR");
      if (active && refreshKey && !event.altKey && !event.shiftKey && !event.metaKey && !editable &&
          !isBetterNcmManagerOpen(betterNcmManager())) {
        const button = active.root.querySelector(active.mode === "spotify" ? "#refresh" : "[data-refresh=recommended]");
        if (button && button.getClientRects().length) {
          event.preventDefault();
          event.stopImmediatePropagation();
          button.click();
          return;
        }
      }
      const toggle = shortcuts && typeof shortcuts.matches === "function"
        ? shortcuts.matches("toggleTheme", event)
        : (event.altKey && event.shiftKey && event.code === "KeyN");
      if (toggle && !editable) {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (mode === "original") {
          let last = "apple";
          try { last = localStorage.getItem(LAST_THEME_KEY) || "apple"; } catch (_) {}
          if (last !== "apple" && last !== "spotify") last = "apple";
          setMode(last);
        } else {
          setMode("original");
        }
        return;
      }
      if (shortcuts && typeof shortcuts.matches === "function" &&
          shortcuts.matches("miniPlayer", event) && !editable) {
        event.preventDefault();
        event.stopImmediatePropagation();
        toggleNativeMini().catch(error => {
          console.warn("NiceNCM Legacy native mini unavailable", error);
        });
      }
    }, true);
    announceMode(mode);
  }

  function scheduleStartupMount() {
    if (startupMountScheduled) return;
    startupMountScheduled = true;
    if (document.readyState !== "complete") {
      window.addEventListener("load", mountPlugin, {once: true});
    }
    for (const delay of [0, 180, 650, 1600, 3200]) {
      setTimeout(mountPlugin, delay);
    }
  }

  window.__niceNcmLegacy = {
    getMode: () => mode,
    setMode,
    openSettings: () => openSettingsOverlay(),
    openPluginSettings: () => openBetterNcmPluginSettings(),
    toggleMini: () => toggleNativeMini(),
    get activeTheme() { return active && active.mode; },
    get nativeMini() { return nativeMini; },
    get cache() { return namespace._libraryCache; },
    getStartup: () => ({
      mode,
      mounted,
      activeTheme: active && active.mode,
      hasBody: !!document.body,
      hostConnected: !!(active && active.host && active.host.isConnected)
    }),
    settings
  };

  plugin.onLoad(scheduleStartupMount);
  if (typeof plugin.onAllPluginsLoaded === "function") {
    plugin.onAllPluginsLoaded(() => {
      mountPlugin();
      setTimeout(mountPlugin, 160);
    });
  }
  plugin.onConfig(() => createNiceLegacySettingsPanel({
    settings,
    getMode: () => mode,
    setMode: next => setMode(next),
    persistent: true
  }));
})();
