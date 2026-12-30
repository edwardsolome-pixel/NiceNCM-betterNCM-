import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";

const source = fs.readFileSync(new URL("./adapter.js", import.meta.url), "utf8");

function createAdapter(options = {}) {
  const callbacks = new Map();
  const bus = options.bus === null ? null : {
    appendRegisterCall(event, owner, callback) {
      callbacks.set(event + ":" + owner, callback);
    },
    removeRegisterCall(event, owner) {
      callbacks.delete(event + ":" + owner);
    }
  };
  const gameWindow = {
    performance: {now: () => 1000},
    legacyNativeCmder: bus,
    dc: options.dc,
    betterncm: options.betterncm,
    document: options.document
  };
  const context = vm.createContext({window: gameWindow});
  vm.runInContext(source + "\nglobalThis.createAdapterForTest = createLegacyAdapter;", context);
  return {
    adapter: context.createAdapterForTest(),
    callbacks
  };
}

const song = (id, name, artist = "歌手") => ({
  id,
  name,
  ar: [{id: id * 10, name: artist}],
  al: {id: id * 100, name: "专辑", picUrl: "https://example.test/" + id + ".jpg"},
  dt: 180000
});

test("queue normalizes wrapper entries, direct songs and missing ids", () => {
  const raw = [
    {tid: 7, track: song(7, "包装歌曲")},
    song(8, "直接歌曲"),
    {name: "没有 ID 的歌曲", artist: "歌手"}
  ];
  const {adapter} = createAdapter({dc: {track: {V: () => raw}}});
  const result = adapter.queue();
  assert.equal(result.length, 3);
  assert.equal(result[0].id, "7");
  assert.equal(result[0].title, "包装歌曲");
  assert.equal(result[1].title, "直接歌曲");
  assert.equal(result[2].id, "queue-2");
  assert.equal(result[2].title, "没有 ID 的歌曲");
});

test("play sends a complete queue and targets the selected song", () => {
  let invocation;
  const cached = [];
  const dc = {
    track: {
      K(value) {
        cached.push(value.id);
      },
      Xn(playable, origin, action) {
        invocation = {playable, origin, action};
      }
    }
  };
  const {adapter} = createAdapter({dc});
  const queue = [song(1, "第一首"), song(2, "第二首")];
  assert.equal(adapter.play(queue[1], {queue}), true);
  assert.equal(invocation.playable.length, 2);
  assert.equal(invocation.playable[1].name, "第二首");
  assert.equal(invocation.playable[1].ar[0].name, "歌手");
  assert.equal(invocation.origin.fid, -9999);
  assert.deepEqual({...invocation.action}, {play: true, clear: true, playId: 2});
  assert.deepEqual(cached, [1, 2]);
});

test("append uses the queue tail and insertNext omits offset", () => {
  const requests = [];
  const cached = [];
  const dc = {
    track: {
      V: () => [song(1, "第一首"), song(2, "第二首")],
      K(value) {
        cached.push(value.id);
      },
      Xn(_playable, _origin, action) {
        requests.push(action);
      }
    }
  };
  const {adapter} = createAdapter({dc});
  assert.equal(adapter.append([song(3, "第三首")]), true);
  assert.equal(adapter.append([song(4, "第四首")], {insertNext: true}), true);
  assert.deepEqual({...requests[0]}, {play: false, clear: false, offset: 2});
  assert.deepEqual({...requests[1]}, {play: false, clear: false});
  assert.deepEqual(cached, [3, 4]);
});

test("moveQueue reorders native queue entries and rejects invalid indexes", () => {
  const items = [{id: "a"}, {id: "b"}, {id: "c"}];
  let reordered;
  const dc = {
    track: {
      V: () => items,
      PT(value) {
        reordered = value;
      }
    }
  };
  const {adapter} = createAdapter({dc});
  assert.equal(adapter.moveQueue(0, 2), true);
  assert.deepEqual(reordered.map(item => item.id), ["b", "c", "a"]);
  reordered = null;
  assert.equal(adapter.moveQueue(-1, 1), false);
  assert.equal(adapter.moveQueue(0, 9), false);
  assert.equal(reordered, null);
});

test("missing legacy track service returns failures without throwing", () => {
  const {adapter} = createAdapter();
  assert.equal(adapter.queue(), null);
  assert.equal(adapter.play(song(1, "测试")), false);
  assert.equal(adapter.append([song(1, "测试")]), false);
  assert.equal(adapter.moveQueue(0, 1), false);
});

test("native PlayState end events reach the continuation handler", () => {
  let ended = 0;
  const {adapter, callbacks} = createAdapter({
    dc: {track: {V: () => []}}
  });
  const stop = adapter.onEnd(() => {
    ended += 1;
  });
  const playState = callbacks.get("PlayState:audioplayer");
  assert.equal(typeof playState, "function");
  playState(11, 11, 2);
  assert.equal(ended, 0);
  playState(11, 11, 4);
  assert.equal(ended, 1);
  stop();
  playState(12, 12, 4);
  assert.equal(ended, 1);
  adapter.dispose();
  assert.equal(callbacks.size, 0);
});

test("playing metadata prefers the original artwork over a small DOM thumbnail", () => {
  const document = {
    querySelectorAll() { return []; },
    querySelector() { return null; }
  };
  const {adapter} = createAdapter({
    document,
    betterncm: {
      ncm: {
        getPlaying() {
          return {
            id: 42,
            name: "清晰封面",
            artists: [{id: 1, name: "歌手"}],
            album: {
              name: "专辑",
              picUrl: "https://p1.music.126.net/cover.jpg?param=100y100",
              originUrl: "https://p1.music.126.net/cover.jpg?param=1200y1200"
            },
            durationMs: 180000
          };
        }
      }
    }
  });
  const snapshot = adapter.read();
  assert.equal(snapshot.title, "清晰封面");
  assert.equal(snapshot.cover, "https://p1.music.126.net/cover.jpg?param=1200y1200");
});

test("SMTC gets milliseconds for playback and queued tracks while the UI reads seconds", () => {
  const cached = [];
  const queued = [];
  const {adapter} = createAdapter({dc: {track: {
    K(track) { cached.push(track.duration); },
    Xn(tracks) { queued.push(...tracks); },
    V() { return queued; }
  }}});
  const original = song(1, "Original");
  assert.equal(adapter.play(original), true);
  assert.equal(adapter.append([{id: 2, name: "Seconds", duration: 183.25}]), true);
  assert.equal(adapter.append([{id: 3, name: "Milliseconds", duration: 192300}]), true);
  assert.deepEqual(queued.map(track => track.duration), [180000, 183250, 192300]);
  assert.deepEqual(cached, [180000, 183250, 192300]);
  assert.deepEqual(Array.from(adapter.queue(), track => track.duration), [180, 183.25, 192.3]);
  assert.equal(original.duration, undefined);
});
