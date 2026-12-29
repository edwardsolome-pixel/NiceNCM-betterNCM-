import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";

const source = fs.readFileSync(new URL("./compat.js", import.meta.url), "utf8");

function loadPlatform() {
  const gameWindow = {
    NiceNCM: {sdk: {}}
  };
  const context = vm.createContext({window: gameWindow, console});
  vm.runInContext(source + "\nglobalThis.platformForTest = createLegacyPlatform;", context);
  return context.platformForTest;
}

test("artwork URLs replace an existing low-resolution CDN parameter", () => {
  const platform = loadPlatform();
  assert.equal(
    platform.normalizeUrl("http://p1.music.126.net/cover.jpg?param=100y100&foo=bar#x", 800),
    "https://p1.music.126.net/cover.jpg?foo=bar&param=800y800#x"
  );
  assert.equal(
    platform.normalizeUrl("https://p1.music.126.net/cover.jpg?imageView&thumbnail=120y120&quality=90", 640),
    "https://p1.music.126.net/cover.jpg?quality=90&param=640y640"
  );
  assert.equal(
    platform.normalizeUrl("https://nos.netease.com/cloudmusic/cover.jpg?param=60y60", 500),
    "https://nos.netease.com/cloudmusic/cover.jpg?param=500y500"
  );
  assert.equal(
    platform.normalizeUrl(
      "orpheus://cache/?https://p4.music.126.net/cover.jpg?imageView&enlarge=1&thumbnail=48y48",
      1024
    ),
    "https://p4.music.126.net/cover.jpg?param=1024y1024"
  );
});

test("recommended playlist bridge keeps enough cards for a two-row home grid", () => {
  const platform = loadPlatform();
  const result = Array.from({length: 15}, (_, index) => ({
    id: 1000 + index,
    name: "推荐歌单 " + (index + 1),
    picUrl: "http://p1.music.126.net/cover" + index + ".jpg?param=100y100",
    playCount: 12345 + index,
    copywriter: "根据你的口味推荐"
  }));
  result.push({id: 0, name: "缺少 ID"});
  const items = platform.normalizeRecommendedPlaylists({result});
  assert.equal(items.length, 15);
  assert.equal(items[0].id, 1000);
  assert.equal(items[0].name, "推荐歌单 1");
  assert.equal(items[0].playCount, 12345);
  assert.equal(items[0].creator.nickname, "根据你的口味推荐");
  assert.match(items[0].coverImgUrl, /param=640y640/);
});

test("home refresh cycles distinct recommendations from an identical response and cached page", () => {
  const {recommendationPage} = loadPlatform();
  const pool = Array.from({length: 45}, (_, i) => ({id: i + 1}));
  const cached = pool.slice(0, 15).map(({id}) => ({id: String(id)}));
  const second = recommendationPage(pool, cached);
  const third = recommendationPage(pool, second);
  assert.deepEqual([...second, ...third], pool.slice(15));
  assert.deepEqual([...recommendationPage(pool, third)], pool.slice(0, 15));
  const short = pool.slice(0, 17);
  const next = recommendationPage([...short, short[16]], cached);
  assert.equal(new Set(next.map(item => item.id)).size, 15);
  assert.deepEqual([...next.slice(0, 2)], short.slice(15));
  assert.deepEqual([...recommendationPage(pool, [])], pool.slice(0, 15));
});
