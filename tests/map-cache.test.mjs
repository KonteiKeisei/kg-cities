import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { Archive, gzip, writeArchive } from "../scripts/pmtiles.mjs";
import { MapCache } from "../scripts/map-cache.mjs";

const URL_ = "https://foundry.test/kg-cities/austin/map.pdf";
const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

/** A map whose every z7 tile holds [x, y, tag, ...noise]; noise keeps the file well over 16 KiB. */
async function city(tag, pad = 60) {
  const tiles = [];
  for (let x = 0; x < 32; x++) for (let y = 0; y < 32; y++) {
    const noise = Array.from({ length: pad }, (_, i) => (x * 31 + y * 17 + i * i * 7 + tag * 13) % 251);
    tiles.push({ z: 7, x, y, data: await gzip(new Uint8Array([x, y, tag, ...noise])) });
  }
  return writeArchive(tiles, { bounds: { north: 1, south: -1, west: -1, east: 1 }, minZoom: 7, maxZoom: 7, metadata: { tag } });
}
const ONE = await city(1), TWO = await city(2, 70);
const tagOf = (bytes) => bytes[2];

/** A server holding one file. file: { bytes, etag, modified }; ranges: false ignores Range. */
function serve(file, { ranges = true, marks = true } = {}) {
  const server = { file, ranges, marks, log: [], down: false };
  globalThis.fetch = async (url, { headers = {}, cache } = {}) => {
    assert.equal(cache, "no-store");
    const m = /^bytes=(\d+)-(\d+)$/.exec(headers.Range ?? "");
    server.log.push(headers.Range ?? "whole");
    if (server.down) throw new TypeError("Failed to fetch");
    const { bytes, etag, modified } = server.file;
    const h = server.marks ? { etag, "last-modified": modified } : {};
    if (!m || !server.ranges) return new Response(bytes, { status: 200, headers: h });
    const a = +m[1], b = Math.min(+m[2], bytes.length - 1);
    if (a > b) return new Response(null, { status: 416 });
    if (server.marks) h["content-range"] = `bytes ${a}-${b}/${bytes.length}`;
    return new Response(bytes.slice(a, b + 1), { status: 206, headers: h });
  };
  return server;
}
const fileOne = { bytes: ONE, etag: 'W/"one"', modified: "Mon, 05 Oct 2026 10:00:00 GMT" };
const fileTwo = { bytes: TWO, etag: 'W/"two"', modified: "Tue, 06 Oct 2026 10:00:00 GMT" };

/** A disk in memory, kept between "page loads" (new MapCache, same store). */
function memoryStore() {
  const info = new Map(), data = new Map();
  return {
    info, data,
    async list() { return [...info.values()].map((i) => ({ ...i })); },
    async read(key) { return data.get(key); },
    async write({ put, used, remove }) {
      for (const i of used) if (info.has(i.key)) info.set(i.key, i);
      for (const p of put) { info.set(p.info.key, p.info); data.set(p.info.key, p.data); }
      for (const key of remove) { info.delete(key); data.delete(key); }
    },
    async clear() { info.clear(); data.clear(); }
  };
}
const page = (store, options) => { const cache = new MapCache(store, options); return { cache, map: new Archive(URL_, { cache }) }; };

test("after a reload only the file's start comes from the server", async () => {
  const server = serve(fileOne), store = memoryStore();
  const first = page(store);
  for (const [x, y] of [[0, 0], [5, 9], [31, 31]]) assert.deepEqual([...(await first.map.tile(7, x, y))].slice(0, 3), [x, y, 1]);
  await first.cache.flush();
  assert.equal(store.info.size, server.log.length - 1);

  server.log.length = 0;
  const second = page(store);
  for (const [x, y] of [[0, 0], [5, 9], [31, 31]]) assert.deepEqual([...(await second.map.tile(7, x, y))].slice(0, 3), [x, y, 1]);
  assert.deepEqual(server.log, ["bytes=0-16383"]);
  assert.equal(second.map.stats.disk.reads, 3);
});

test("a file replaced between loads: its old pieces are deleted and never read", async () => {
  const server = serve(fileOne), store = memoryStore();
  const first = page(store);
  await first.map.tile(7, 5, 9);
  await first.cache.flush();
  first.cache.put("https://foundry.test/other.pdf", "v", 0, new Uint8Array(10));
  await first.cache.flush();

  server.file = fileTwo;
  const second = page(store);
  assert.equal(tagOf(await second.map.tile(7, 5, 9)), 2);
  await second.cache.flush();
  assert.equal(second.map.stats.disk.reads, 0);
  // Another map's pieces stay.
  assert.deepEqual([...store.info.values()].map((i) => i.map).sort(), [URL_, "https://foundry.test/other.pdf"].sort());
});

test("a file replaced while a scene is open: every tile is from one version, kept ones too", async () => {
  const server = serve(fileOne), store = memoryStore();
  const { map, cache } = page(store);
  assert.equal(tagOf(await map.tile(7, 1, 1)), 1);
  server.file = fileTwo;
  const many = await Promise.all(Array.from({ length: 24 }, (_, i) => map.tile(7, i, 30 - i)));
  many.forEach((t, i) => assert.deepEqual([...t].slice(0, 3), [i, 30 - i, 2]));
  assert.equal(tagOf(await map.tile(7, 1, 1)), 2);
  await cache.flush();
  assert.equal(new Set([...store.info.values()].map((i) => i.version)).size, 1);

  // And back to a shorter file, where the old places are past its end.
  server.file = { bytes: ONE, etag: '"three"', modified: "Wed, 07 Oct 2026 10:00:00 GMT" };
  assert.equal(tagOf(await map.tile(7, 31, 0)), 1);
});

test("drawing a scene again checks the file, and carries on when the server is away", async () => {
  const server = serve(fileOne);
  const { map } = page(memoryStore());
  await map.refresh();
  await map.tile(7, 2, 2);
  server.log.length = 0;
  await map.refresh();
  assert.deepEqual(server.log, ["bytes=0-16383"]);
  server.down = true;
  await map.refresh();
  server.down = false;
  assert.equal(tagOf(await map.tile(7, 2, 2)), 1);
  server.file = fileTwo;
  await map.refresh();
  assert.equal(tagOf(await map.tile(7, 2, 2)), 2);
});

test("a server that names no version: nothing is kept, and a changed file is seen on the next draw", async () => {
  const server = serve(fileOne, { marks: false }), store = memoryStore();
  const { map, cache } = page(store);
  assert.equal(tagOf(await map.tile(7, 3, 3)), 1);
  await cache.flush();
  assert.equal(store.info.size, 0);
  server.file = fileTwo;
  await map.refresh();
  assert.equal(tagOf(await map.tile(7, 3, 3)), 2);
});

test("several servers with different marks for one file: tiles still read", async () => {
  const server = serve(fileOne);
  const plain = globalThis.fetch;
  let n = 0;
  globalThis.fetch = (...a) => { server.file = { ...fileOne, etag: `"node${n++ % 2}"` }; return plain(...a); };
  const { map } = page(memoryStore());
  for (let x = 0; x < 12; x++) assert.deepEqual([...(await map.tile(7, x, 4))].slice(0, 3), [x, 4, 1]);
});

test("a server that ignores Range is read whole, once, and nothing goes to disk", async () => {
  const server = serve(fileOne, { ranges: false }), store = memoryStore();
  const { map, cache } = page(store);
  assert.equal(tagOf(await map.tile(7, 5, 9)), 1);
  assert.equal(tagOf(await map.tile(7, 6, 9)), 1);
  await cache.flush();
  assert.equal(server.log.length, 1);
  assert.equal(store.info.size, 0);
});

test("a server that answers parts with something else is read whole", async () => {
  const server = serve(fileOne);
  const plain = globalThis.fetch;
  globalThis.fetch = (url, o) => (o.headers?.Range ? Promise.resolve(new Response("<html>sign in</html>", { status: 206 })) : plain(url, o));
  const { map } = page(memoryStore());
  assert.equal(tagOf(await map.tile(7, 5, 9)), 1);
  assert.deepEqual(server.log, ["whole"]);
});

test("storage that is missing, broken or stuck: every tile comes from the server", async () => {
  const boom = async () => { throw new Error("no storage"); };
  const stuck = () => new Promise(() => {});
  const keep = setInterval(() => {}, 1000); // the stuck store alone would not keep Node running
  const ok = memoryStore();
  const seeded = page(ok);
  serve(fileOne);
  await seeded.map.tile(7, 5, 9);
  await seeded.cache.flush();
  for (const store of [
    { list: boom, read: boom, write: boom },
    { list: () => { throw new Error("denied"); }, read: boom, write: boom },
    { ...ok, read: boom }
  ]) {
    const { map, cache } = page(store, { slowMs: 20 });
    assert.equal(tagOf(await map.tile(7, 5, 9)), 1);
    assert.equal(tagOf(await map.tile(7, 6, 9)), 1);
    assert.equal(map.stats.disk.reads, 0);
    assert.equal(cache.off, true);
  }
  for (const store of [{ list: stuck, read: stuck, write: stuck }, { ...ok, read: stuck }]) {
    const { map, cache } = page(store, { slowMs: 20 });
    for (let x = 5; x < 9; x++) assert.equal(tagOf(await map.tile(7, x, 9)), 1);
    assert.equal(map.stats.disk.reads, 0);
    if (store.list === stuck) { await cache.flush(); assert.equal(cache.pending.size, 0); }
  }
  clearInterval(keep);
});

test("storage that opens late is used once it does", async () => {
  serve(fileOne);
  const store = memoryStore();
  const first = page(store);
  await first.map.tile(7, 5, 9);
  await first.cache.flush();
  let open;
  const late = new Promise((r) => { open = r; });
  const { map } = page({ ...store, list: async () => { await late; return store.list(); } }, { slowMs: 20 });
  const alive = setInterval(() => {}, 1000);
  assert.equal(tagOf(await map.tile(7, 5, 9)), 1);
  assert.equal(map.stats.disk.reads, 0);
  open();
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(tagOf(await map.tile(7, 5, 9)), 1);
  assert.equal(map.stats.disk.reads, 1);
  clearInterval(alive);
});

test("a full disk: nothing more is stored, what is there still reads", async () => {
  serve(fileOne);
  const store = memoryStore();
  const first = page(store);
  await first.map.tile(7, 5, 9);
  await first.cache.flush();
  const { map, cache } = page({ ...store, write: async () => { throw new Error("QuotaExceededError"); } });
  for (let x = 10; x < 14; x++) {
    assert.equal(tagOf(await map.tile(7, x, 9)), 1);
    await cache.flush();
  }
  assert.equal(cache.full, true);
  assert.equal(cache.pending.size, 0);
  assert.equal(tagOf(await map.tile(7, 5, 9)), 1);
  assert.equal(map.stats.disk.reads, 1);
});

test("a piece damaged on disk is read from the server again", async () => {
  serve(fileOne);
  const store = memoryStore();
  const first = page(store);
  await first.map.tile(7, 5, 9);
  await first.cache.flush();
  for (const [key, d] of store.data) store.data.set(key, new ArrayBuffer(d.byteLength));
  const { map, cache } = page(store);
  assert.deepEqual([...(await map.tile(7, 5, 9))].slice(0, 3), [5, 9, 1]);
  await cache.flush();
  const again = page(store);
  assert.deepEqual([...(await again.map.tile(7, 5, 9))].slice(0, 3), [5, 9, 1]);
  assert.equal(again.map.stats.disk.reads, 1);
});

test("over the size cap the pieces used longest ago go first", async () => {
  let t = 0;
  const store = memoryStore();
  const cache = new MapCache(store, { cap: 1000, now: () => ++t });
  for (let i = 0; i < 9; i++) { cache.put("m", "v", i, new Uint8Array(100).fill(i)); await cache.flush(); }
  assert.deepEqual([...(await cache.get("m", "v", 0, 100))].slice(0, 1), [0]); // 0 is now the newest
  await cache.flush();
  for (let i = 9; i < 12; i++) { cache.put("m", "v", i, new Uint8Array(100).fill(i)); await cache.flush(); }
  const total = [...store.info.values()].reduce((n, i) => n + i.size, 0);
  assert.ok(total <= 1000, `${total}`);
  assert.equal(store.info.size, store.data.size);
  assert.ok(await cache.get("m", "v", 0, 100));
  assert.ok(await cache.get("m", "v", 11, 100));
  assert.equal(await cache.get("m", "v", 1, 100), null);
  assert.equal(await cache.get("m", "v", 2, 100), null);
  // One write larger than the cap stays under it too.
  for (let i = 100; i < 130; i++) cache.put("m", "v", i, new Uint8Array(100));
  await cache.flush();
  assert.ok([...store.info.values()].reduce((n, i) => n + i.size, 0) <= 1000);
});

test("size() after put, drop and clear, from one listing", async () => {
  const store = memoryStore();
  await new MapCache(store).flush();
  let lists = 0;
  const counted = { ...store, list: () => { lists++; return store.list(); } };
  const cache = new MapCache(counted);
  assert.deepEqual(await cache.size(), { bytes: 0, pieces: 0 });
  cache.put("m", "v", 0, new Uint8Array(100));
  cache.put("m", "v", 100, new Uint8Array(50));
  await cache.flush();
  assert.deepEqual(await cache.size(), { bytes: 150, pieces: 2 });
  await cache.drop("m", "v", 0, 100);
  assert.deepEqual(await cache.size(), { bytes: 50, pieces: 1 });
  assert.equal(lists, 1);
  // A new page that only asks.
  assert.deepEqual(await new MapCache(store).size(), { bytes: 50, pieces: 1 });
  assert.deepEqual(await cache.clear(), { bytes: 0, pieces: 0 });
  assert.equal(store.data.size, 0);
});

test("clear() with writes under way and waiting: nothing comes back, and storing goes on", async () => {
  const store = memoryStore();
  let release;
  const gate = new Promise((r) => { release = r; });
  const slow = { ...store, write: async (w) => { await gate; return store.write(w); } };
  const cache = new MapCache(slow);
  await cache.size();
  cache.put("m", "v", 0, new Uint8Array(100));
  const writing = cache.flush(); // under way, held at the gate
  await new Promise((r) => setTimeout(r, 5));
  cache.put("m", "v", 100, new Uint8Array(100)); // waiting
  const queued = cache.flush(); // queued behind it
  const cleared = cache.clear();
  release();
  await Promise.all([writing, queued]);
  assert.deepEqual(await cleared, { bytes: 0, pieces: 0 });
  await cache.flush();
  assert.equal(store.info.size, 0);
  assert.equal(store.data.size, 0);
  cache.put("m", "v", 200, new Uint8Array(30));
  await cache.flush();
  assert.deepEqual(await cache.size(), { bytes: 30, pieces: 1 });
  assert.equal(store.data.size, 1);
});

test("clearing with a city open: it keeps drawing and caching; after a full disk storing starts again", async () => {
  serve(fileOne);
  const store = memoryStore();
  let full = false;
  const { map, cache } = page({ ...store, write: async (w) => { if (full) throw new Error("QuotaExceededError"); return store.write(w); } });
  await map.tile(7, 5, 9);
  await cache.flush();
  full = true;
  for (let x = 10; x < 13; x++) { await map.tile(7, x, 9); await cache.flush(); }
  assert.equal(cache.full, true);
  full = false;
  await cache.clear();
  assert.equal(tagOf(await map.tile(7, 5, 9)), 1);
  await cache.flush();
  assert.equal((await cache.size()).pieces, 1);
  assert.equal(store.info.size, 1);
});

test("without working storage: size() is zero and changes nothing, clear() says why it failed", async () => {
  const boom = async () => { throw new Error("no storage"); };
  const broken = new MapCache({ list: boom, read: boom, write: boom, clear: boom });
  assert.deepEqual(await broken.size(), { bytes: 0, pieces: 0 });
  assert.deepEqual(await broken.size(), { bytes: 0, pieces: 0 });
  assert.equal(broken.off, false);
  await assert.rejects(broken.clear(), /could not be deleted: no storage/);
  const ok = memoryStore();
  const cache = new MapCache({ ...ok, clear: boom });
  cache.put("m", "v", 0, new Uint8Array(100));
  await cache.flush();
  await assert.rejects(cache.clear(), /no storage/);
  assert.deepEqual(await cache.size(), { bytes: 100, pieces: 1 });
});
