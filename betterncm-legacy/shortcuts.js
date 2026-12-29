// Application-local keyboard shortcuts used by both themes and BetterNCM
// settings. Unlike the upstream module this file does not register global
// Windows hotkeys, which require a native bridge unavailable in 2.10.x.
(function (root) {
  "use strict";

  var namespace = root.NiceNCM;
  var storageKey = "NiceNCM.shortcuts.v1";
  var listeners = new Set();
  var capturing = false;
  var definitions = [
    {
      id: "toggleTheme",
      label: "切换主题",
      description: "在 Apple Music、Spotify 和网易云原版之间按上次主题切换",
      defaultBinding: {ctrl: false, alt: true, shift: true, meta: false, code: "KeyN"}
    },
    {
      id: "returnOriginal",
      label: "切回网易云原版",
      description: "从当前主题界面快速切回原版客户端",
      defaultBinding: {ctrl: true, alt: false, shift: true, meta: false, code: "KeyO"}
    },
    {
      id: "prevTrack",
      label: "上一首",
      description: "在主题界面内切到上一首歌曲",
      defaultBinding: {ctrl: true, alt: false, shift: false, meta: false, code: "ArrowLeft"}
    },
    {
      id: "nextTrack",
      label: "下一首",
      description: "在主题界面内切到下一首歌曲",
      defaultBinding: {ctrl: true, alt: false, shift: false, meta: false, code: "ArrowRight"}
    },
    {
      id: "miniPlayer",
      label: "原版迷你播放器",
      description: "暂时收起主题并切换到 2.10.x 客户端自带迷你模式",
      defaultBinding: {ctrl: true, alt: false, shift: true, meta: false, code: "KeyM"}
    }
  ];
  var byId = new Map(definitions.map(function (item) { return [item.id, item]; }));
  var codeLabels = {
    ArrowLeft: "←", ArrowRight: "→", ArrowUp: "↑", ArrowDown: "↓",
    Space: "Space", Backspace: "Backspace", Delete: "Delete", Enter: "Enter",
    Tab: "Tab", Escape: "Esc", Home: "Home", End: "End",
    PageUp: "PageUp", PageDown: "PageDown", Minus: "-", Equal: "=",
    BracketLeft: "[", BracketRight: "]", Backslash: "\\", Semicolon: ";",
    Quote: "'", Comma: ",", Period: ".", Slash: "/", Backquote: "`"
  };

  function normalizeBinding(value) {
    if (value === null) return null;
    if (!value || typeof value !== "object") return undefined;
    var code = typeof value.code === "string" ? value.code.trim() : "";
    if (!code || /^(Control|Shift|Alt|Meta)(Left|Right)$/.test(code) ||
        code === "OSLeft" || code === "OSRight") return undefined;
    var binding = {
      ctrl: !!value.ctrl,
      alt: !!value.alt,
      shift: !!value.shift,
      meta: !!value.meta,
      code: code
    };
    var isFunctionKey = /^F([1-9]|1[0-2])$/.test(code);
    if (!binding.ctrl && !binding.alt && !binding.meta && !isFunctionKey) return undefined;
    return Object.freeze(binding);
  }

  function signature(binding) {
    if (!binding) return "";
    return [
      binding.ctrl ? 1 : 0,
      binding.alt ? 1 : 0,
      binding.shift ? 1 : 0,
      binding.meta ? 1 : 0,
      binding.code
    ].join(":");
  }

  function formatBinding(binding) {
    if (!binding) return "未设置";
    var parts = [];
    if (binding.ctrl) parts.push("Ctrl");
    if (binding.alt) parts.push("Alt");
    if (binding.shift) parts.push("Shift");
    if (binding.meta) parts.push("Win");
    var key = binding.code;
    if (/^Key[A-Z]$/.test(key)) key = key.slice(3);
    else if (/^Digit[0-9]$/.test(key)) key = key.slice(5);
    else if (codeLabels[key]) key = codeLabels[key];
    parts.push(key);
    return parts.join(" + ");
  }

  function readOverrides() {
    var result = Object.create(null);
    try {
      var raw = JSON.parse(root.localStorage.getItem(storageKey) || "{}");
      if (raw && typeof raw === "object" && !Array.isArray(raw)) {
        Object.keys(raw).forEach(function (id) {
          if (!byId.has(id)) return;
          var parsed = normalizeBinding(raw[id]);
          if (parsed !== undefined) result[id] = parsed;
        });
      }
    } catch (_) {}
    return result;
  }

  function publish() {
    var snapshot = list();
    listeners.forEach(function (listener) {
      try { listener(snapshot); } catch (_) {}
    });
  }

  function writeOverrides(overrides) {
    try {
      var keys = Object.keys(overrides);
      if (keys.length) root.localStorage.setItem(storageKey, JSON.stringify(overrides));
      else root.localStorage.removeItem(storageKey);
    } catch (_) {
      throw new Error("无法保存快捷键设置，请检查本机存储");
    }
    publish();
  }

  function get(id) {
    var definition = byId.get(id);
    if (!definition) return null;
    var overrides = readOverrides();
    if (Object.prototype.hasOwnProperty.call(overrides, id)) return overrides[id];
    return Object.freeze(Object.assign({}, definition.defaultBinding));
  }

  function list() {
    var overrides = readOverrides();
    return Object.freeze(definitions.map(function (definition) {
      var customized = Object.prototype.hasOwnProperty.call(overrides, definition.id);
      var binding = customized ? overrides[definition.id] : definition.defaultBinding;
      return Object.freeze({
        id: definition.id,
        label: definition.label,
        description: definition.description,
        binding: binding,
        defaultBinding: Object.freeze(Object.assign({}, definition.defaultBinding)),
        formatted: formatBinding(binding),
        customized: customized
      });
    }));
  }

  function set(id, value) {
    var definition = byId.get(id);
    if (!definition) throw new RangeError("未知的快捷键动作：" + id);
    var normalized = normalizeBinding(value);
    if (normalized === undefined) {
      throw new TypeError("请按下带 Ctrl / Alt / Win 修饰键的组合键或功能键 F1–F12");
    }
    var overrides = readOverrides();
    var target = signature(normalized);
    if (target) {
      for (var i = 0; i < definitions.length; i += 1) {
        var other = definitions[i];
        if (other.id === id) continue;
        var otherBinding = Object.prototype.hasOwnProperty.call(overrides, other.id)
          ? overrides[other.id] : other.defaultBinding;
        if (signature(otherBinding) === target) {
          throw new Error("快捷键「" + formatBinding(normalized) + "」已被「" +
            other.label + "」使用");
        }
      }
    }
    if (target === signature(definition.defaultBinding)) delete overrides[id];
    else overrides[id] = normalized;
    writeOverrides(overrides);
    return get(id);
  }

  function reset(id) {
    var definition = byId.get(id);
    if (!definition) throw new RangeError("未知的快捷键动作：" + id);
    return set(id, definition.defaultBinding);
  }

  function resetAll() {
    writeOverrides(Object.create(null));
    return list();
  }

  function fromEvent(event) {
    if (!event || event.isComposing) return undefined;
    var code = event.code || "";
    if (!code && typeof event.key === "string") {
      if (event.key.length === 1 && /[a-z]/i.test(event.key)) {
        code = "Key" + event.key.toUpperCase();
      } else if (/^[0-9]$/.test(event.key)) {
        code = "Digit" + event.key;
      } else {
        code = event.key;
      }
    }
    return normalizeBinding({
      ctrl: !!event.ctrlKey,
      alt: !!event.altKey,
      shift: !!event.shiftKey,
      meta: !!event.metaKey,
      code: code
    });
  }

  function matches(id, event) {
    if (capturing || !event || event.isComposing) return false;
    var binding = get(id);
    if (!binding) return false;
    var code = event.code || "";
    if (!code && event.key) {
      code = event.key.length === 1 && /[a-z]/i.test(event.key)
        ? "Key" + event.key.toUpperCase() : event.key;
    }
    return !!event.ctrlKey === binding.ctrl &&
      !!event.altKey === binding.alt &&
      !!event.shiftKey === binding.shift &&
      !!event.metaKey === binding.meta &&
      code === binding.code;
  }

  var shortcuts = Object.freeze({
    list: list,
    get: get,
    set: set,
    reset: reset,
    resetAll: resetAll,
    matches: matches,
    fromEvent: fromEvent,
    formatBinding: formatBinding,
    isCapturing: function () { return capturing; },
    setCapturing: function (flag) { capturing = !!flag; },
    subscribe: function (listener) {
      if (typeof listener !== "function") throw new TypeError("listener must be a function");
      listeners.add(listener);
      return function () { listeners.delete(listener); };
    }
  });

  namespace._appShortcuts = shortcuts;
})(window);
