import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";
import {applyThemePatches} from "./theme-patches.mjs";

const cacheSource = fs.readFileSync(new URL("./idb-cache.js", import.meta.url), "utf8");
const shortcutSource = fs.readFileSync(new URL("./shortcuts.js", import.meta.url), "utf8");

function loadCache() {
  const gameWindow = {NiceNCM: {}};
  const context = vm.createContext({window: gameWindow, console, setTimeout, clearTimeout});
  vm.runInContext(cacheSource, context);
  return gameWindow.NiceNCM._libraryCache;
}

function loadShortcuts() {
  const values = new Map();
  const storage = {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); }
  };
  const gameWindow = {NiceNCM: {}, localStorage: storage};
  const context = vm.createContext({window: gameWindow, console});
  vm.runInContext(shortcutSource, context);
  return gameWindow.NiceNCM._appShortcuts;
}

test("fallback cache deduplicates concurrent loads and isolates accounts", async () => {
  const cache = loadCache();
  let loads = 0;
  const loader = async () => {
    loads += 1;
    return {value: 7};
  };
  const [first, second, other] = await Promise.all([
    cache.load("100", "same", loader, {ttl: 60000}),
    cache.load("100", "same", loader, {ttl: 60000}),
    cache.load("200", "same", loader, {ttl: 60000})
  ]);
  assert.equal(loads, 2);
  assert.equal(first.value, 7);
  assert.equal(second.value, 7);
  assert.equal(other.value, 7);
  const before = loads;
  await cache.load("100", "same", loader, {ttl: 60000});
  assert.equal(loads, before);
  await cache.clear("100");
  await cache.load("100", "same", loader, {ttl: 60000});
  assert.equal(loads, before + 1);
});

test("account snapshots and pending playlists preserve upstream semantics", async () => {
  const cache = loadCache();
  await cache.snapshot.rememberAccount({userId: "42", profile: {nickname: "Test"}});
  await cache.snapshot.save("42", "playlist:7", {
    songs: [{id: "1"}], total: 2, complete: false
  });
  await cache.snapshot.save("42", "playlist:8", {
    songs: [{id: "2"}], total: 1, complete: true
  });
  assert.equal((await cache.snapshot.lastAccount()).userId, "42");
  assert.equal((await cache.snapshot.read("42", "playlist:7")).songs[0].id, "1");
  assert.deepEqual(Array.from(await cache.pendingPlaylists("42")), ["playlist:7"]);
  assert.deepEqual(
    Array.from(await cache.pendingPlaylists("42", new Map([["8", 2]]))),
    ["playlist:8"]
  );
});

test("application shortcuts persist, detect conflicts and stop matching while recording", () => {
  const shortcuts = loadShortcuts();
  assert.equal(shortcuts.formatBinding(shortcuts.get("prevTrack")), "Ctrl + ←");
  shortcuts.set("prevTrack", {ctrl: true, alt: true, shift: false, meta: false, code: "KeyP"});
  assert.equal(shortcuts.get("prevTrack").code, "KeyP");
  assert.equal(
    shortcuts.matches("prevTrack", {ctrlKey: true, altKey: true, code: "KeyP"}),
    true
  );
  assert.throws(
    () => shortcuts.set("nextTrack", {ctrl: true, alt: true, code: "KeyP"}),
    /已被「上一首」使用/
  );
  shortcuts.setCapturing(true);
  assert.equal(
    shortcuts.matches("prevTrack", {ctrlKey: true, altKey: true, code: "KeyP"}),
    false
  );
  shortcuts.setCapturing(false);
  shortcuts.reset("prevTrack");
  assert.equal(shortcuts.get("prevTrack").code, "ArrowLeft");
  shortcuts.resetAll();
  assert.equal(shortcuts.list().some(entry => entry.customized), false);
});

test("Spotify refresh stays inside the theme and forces fresh homepage data", () => {
  const shellSource = fs.readFileSync(new URL("../themes/Spotify/window-shell.js", import.meta.url), "utf8");
  const patchedShell = applyThemePatches("themes/Spotify/window-shell.js", shellSource);
  assert.doesNotMatch(patchedShell, /root\.location\.reload\s*\(/);
  assert.match(patchedShell, /async function refreshInterface\s*\(/);
  assert.match(patchedShell, /\$\("#refresh"\)\.onclick = refreshInterface/);

  const themeSource = fs.readFileSync(new URL("../themes/Spotify/theme.js", import.meta.url), "utf8");
  const patchedTheme = applyThemePatches("themes/Spotify/theme.js", themeSource);
  assert.match(patchedTheme, /refresh: refreshCurrentView/);
  assert.match(patchedTheme, /async function refreshCurrentView\s*\(/);
  assert.ok(patchedTheme.includes("const tasks = [loadHomePlaylists()];"));
});
