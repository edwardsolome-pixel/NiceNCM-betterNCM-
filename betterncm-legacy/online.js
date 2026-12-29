// Transport and host shims for the original NiceNCM SDK modules running
// inside the 32-bit CloudMusic 2.10.x renderer.
(function () {
  "use strict";

  const namespace = window.NiceNCM;
  if (namespace._transport) return;

  function sdkError(message, code, path) {
    const error = new Error(message);
    error.name = "NiceNCMError";
    error.code = code;
    if (path) error.path = path;
    return error;
  }

  function cleanValues(data) {
    const result = {};
    Object.keys(data || {}).forEach(function (key) {
      const value = data[key];
      if (value === undefined || value === null) return;
      result[key] = value && typeof value === "object" ? JSON.stringify(value) : value;
    });
    return result;
  }

  function request(path, data) {
    if (typeof path !== "string" || !/^\/api\/[a-zA-Z0-9/_-]+$/.test(path)) {
      return Promise.reject(new TypeError("request path must be an /api/ path"));
    }

    return new Promise(function (resolve, reject) {
      let javaScript;
      try {
        javaScript = window.NEJ && window.NEJ.P && window.NEJ.P("nej.j");
      } catch (_) {}
      const root = window.APP_CONF && window.APP_CONF.domain;
      if (!javaScript || typeof javaScript.Kh !== "function" || !root) {
        reject(sdkError("老版网易云请求层不可用", "BRIDGE_UNAVAILABLE", path));
        return;
      }

      let settled = false;
      const timer = setTimeout(function () {
        if (settled) return;
        settled = true;
        reject(sdkError("网易云接口请求超时", "TIMEOUT", path));
      }, 45000);

      function finish(callback, value) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        callback(value);
      }

      try {
        javaScript.Kh(root + path, {
          type: "json",
          query: cleanValues(data || {}),
          cookie: true,
          onload: function (response) {
            finish(resolve, response);
          },
          onerror: function (error) {
            const code = error && (error.code || error.message);
            finish(reject, sdkError(
              "网易云接口请求失败" + (code ? " (" + String(code) + ")" : ""),
              error && error.code != null ? error.code : "NETWORK_ERROR",
              path
            ));
          }
        });
      } catch (error) {
        finish(reject, sdkError(
          String(error && error.message || error),
          "NETWORK_ERROR",
          path
        ));
      }
    }).then(function (response) {
      if (!response || typeof response !== "object") {
        throw sdkError("网易云接口返回格式异常", "INVALID_RESPONSE", path);
      }
      if (Number(response.code) !== 200) {
        const error = sdkError(
          response.message || response.msg || ("网易云接口返回 " + String(response.code)),
          response.code != null ? response.code : "API_ERROR",
          path
        );
        if (response.message) error.apiMessage = String(response.message);
        throw error;
      }
      return response;
    });
  }

  Object.defineProperty(namespace, "_transport", {
    value: Object.freeze({request: request}),
    configurable: false
  });

  // The original modules only use native storage when their standalone entry
  // is active. In the legacy renderer the old client owns all persistence.
  namespace._entry = {active: false};
  namespace._native = {
    ready: function () { return false; },
    call: function () {
      return Promise.reject(sdkError("本机原生桥接不可用", "BRIDGE_UNAVAILABLE"));
    },
    callArgs: function () {
      return Promise.reject(sdkError("本机原生桥接不可用", "BRIDGE_UNAVAILABLE"));
    },
    subscribe: function () { return function () {}; }
  };
  namespace._localMusic = Object.freeze({
    isLocal: function (song) {
      return !!(song && (song.localPath || String(song.id || "").startsWith("local:")));
    },
    getLyrics: async function () {
      return {lines: [], synced: false, source: "本地文件"};
    }
  });
  namespace._audioSource = Object.freeze({
    getState: function () { return {}; },
    clearMemory: function () {}
  });
  namespace._globalHotkeys = Object.freeze({
    controls: Object.freeze({}),
    stop: async function () {}
  });
  namespace._shell = Object.freeze({
    window: Object.freeze({}),
    artwork: Object.freeze({}),
    systemMedia: Object.freeze({})
  });
  namespace._settings = Object.freeze({
    playback: function () { return {previousVolume: 0.7}; },
    updatePlayback: async function () {},
    nowPlaying: function () { return {webApi: false, fileOutput: false, port: 9863}; },
    updateNowPlaying: async function () {}
  });
})();
