// City map pieces kept on the player's own disk, so a reload reads them from there instead of
// downloading them again. Used by Archive (pmtiles.mjs).
//
// - IndexedDB, not the Cache API: the Cache API is missing on plain http, as many self-hosted
//   Foundry servers are.
// - A piece is kept under its map's address, that file's fingerprint (pmtiles.mjs), offset and
//   length, so a piece of one version of a file is never read for another.
// - Over the size cap, the pieces used longest ago go first.
// - It never gets in the way: with storage missing, full, slow or failing, every read answers null
//   and the caller reads from the server.

const DB = "kg-cities-map";
/** Every built city fits several times over (Austin's whole map is 31 MB). */
const CAP_BYTES = 400 * 1024 * 1024;
/**
 * Storage slower than this is skipped: the server is asked instead. A page busy loading can look
 * like slow storage, so one slow answer does not switch it off.
 */
const SLOW_MS = 2000;
const MAX_SLOW_READS = 20;
const FLUSH_MS = 500;
/** Storing stops for this page after this many failed writes in a row (a full disk). */
const MAX_WRITE_FAILURES = 2;
/** No more than this many pieces wait in memory to be written. */
const MAX_PENDING = 200;
/** Emptying a full cache can take a while on a slow disk. */
const CLEAR_MS = 30000;

const pieceKey = (map, version, offset, length) => JSON.stringify([map, version, offset, length]);

function within(promise, ms, what) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => { timer = setTimeout(() => reject(Object.assign(new Error(`${what} took too long`), { slow: true })), ms); })
  ]).finally(() => clearTimeout(timer));
}

/**
 * The pieces and their size cap. store: { list() -> [{ key, map, version, size, used }], read(key)
 * -> ArrayBuffer or undefined, write({ put: [{ info, data }], used: [info], remove: [key] }) },
 * clear() empties it; all async; write and clear are all or nothing.
 */
export class MapCache {
  constructor(store, { cap = CAP_BYTES, now = Date.now, slowMs = SLOW_MS, flushMs = FLUSH_MS, clearMs = CLEAR_MS } = {}) {
    this.store = store;
    this.cap = cap;
    this.now = now;
    this.slowMs = slowMs;
    this.flushMs = flushMs;
    this.clearMs = clearMs;
    this.index = null; // key -> info, once listed
    this.off = false; // storage does not work at all
    this.full = false; // nothing more is stored; what is there still reads
    this.writeFailures = 0;
    this.slowReads = 0; // in a row
    this.pending = new Map(); // key -> { info, data }, waiting to be written
    this.touched = new Set(); // keys read since the last write
    this.timer = null;
    this.writing = Promise.resolve();
  }

  #fail(err) {
    if (this.off) return;
    this.off = true;
    this.pending.clear();
    this.touched.clear();
    console.info("kg-cities | city maps are not kept on this computer, reading them from the server:", err?.message ?? err);
  }

  /**
   * The list of what is stored, read once. False when storage does not work, or has not opened yet
   * (waited for once; it is used from whenever it does open).
   */
  async #ready() {
    if (this.off) return false;
    if (this.index) return true;
    this.opened ??= within(Promise.resolve().then(() => this.store.list())
      .then((all) => this.#listed(all))
      .catch((err) => this.#fail(err)), this.slowMs, "opening storage").catch(() => {});
    await this.opened;
    return !!this.index && !this.off;
  }

  /** The first listing counts: a later answer would undo what was written since. */
  #listed(all) { this.index ??= new Map(all.map((i) => [i.key, i])); }

  /**
   * What is stored for this server address: { bytes, pieces }, zeros when storage does not work.
   * From memory, so it can be asked often (KLC does); asking never switches the cache off.
   */
  async size() {
    if (!this.index && !this.off) {
      this.sizing ??= within(Promise.resolve().then(() => this.store.list()).then((all) => this.#listed(all)), this.slowMs, "opening storage").catch(() => {});
      await this.sizing;
    }
    return this.index && !this.off ? { bytes: this.#size(), pieces: this.index.size } : { bytes: 0, pieces: 0 };
  }

  /**
   * Delete everything stored, and what waits to be. Writes already under way finish first. Storing
   * starts again if it had stopped (a full disk). Returns size(); throws when it could not delete.
   */
  async clear() {
    this.pending.clear();
    this.touched.clear();
    const job = this.writing.then(() => within(Promise.resolve().then(() => this.store.clear()).then(() => {
      this.index = new Map();
      this.touched.clear();
      this.off = this.full = false;
      this.writeFailures = this.slowReads = 0;
    }), this.clearMs, "deleting"));
    this.writing = job.catch(() => {});
    try {
      await job;
    } catch (err) {
      throw new Error(`The city maps kept on this computer could not be deleted: ${err?.message || err}`);
    }
    if (this.pending.size) this.#schedule(); // put while this ran
    return this.size();
  }

  /** A stored piece's bytes, or null. */
  async get(map, version, offset, length) {
    const key = pieceKey(map, version, offset, length);
    if (!(await this.#ready())) return null;
    const waiting = this.pending.get(key);
    if (waiting) return new Uint8Array(waiting.data);
    if (!this.index.has(key)) return null;
    try {
      const data = await within(Promise.resolve(this.store.read(key)), this.slowMs, "reading storage");
      // Gone (another tab's clean-up, or the browser's), or not what was stored.
      this.slowReads = 0;
      if (!data || data.byteLength !== length) { this.index.delete(key); return null; }
      this.touched.add(key);
      this.#schedule();
      return new Uint8Array(data);
    } catch (err) {
      if (!err.slow || ++this.slowReads >= MAX_SLOW_READS) this.#fail(err);
      return null;
    }
  }

  /** Keep a piece. Returns at once; it is written shortly after, with others. */
  put(map, version, offset, bytes) {
    if (this.off || this.full || bytes.length > this.cap || this.pending.size >= MAX_PENDING) return;
    const key = pieceKey(map, version, offset, bytes.length);
    // A copy: the bytes may be a view of a larger buffer.
    this.pending.set(key, { info: { key, map, version, size: bytes.length, used: this.now() }, data: bytes.slice().buffer });
    this.#schedule();
  }

  /** Delete one piece (it did not decode). */
  async drop(map, version, offset, length) {
    const key = pieceKey(map, version, offset, length);
    this.pending.delete(key);
    await this.#remove((i) => i.key === key);
  }

  /** Delete a map's pieces of every version but this one. */
  async keepOnly(map, version) {
    for (const [key, p] of this.pending) if (p.info.map === map && p.info.version !== version) this.pending.delete(key);
    await this.#remove((i) => i.map === map && i.version !== version);
  }

  async #remove(match) {
    if (!(await this.#ready())) return;
    await this.#queue(async () => {
      const remove = [...this.index.values()].filter(match).map((i) => i.key);
      if (!remove.length) return;
      for (const key of remove) this.index.delete(key);
      await this.store.write({ put: [], used: [], remove });
    });
  }

  #schedule() {
    if (this.off || this.full || this.timer) return;
    this.timer = setTimeout(() => { this.timer = null; void this.flush(); }, this.flushMs);
    this.timer.unref?.(); // Node (tests): do not keep the process alive
  }

  /** One write at a time. A failure never reaches the caller. */
  #queue(job) {
    this.writing = this.writing.then(async () => {
      if (this.off) return;
      try {
        await job();
        this.writeFailures = 0;
      } catch (err) {
        if (++this.writeFailures < MAX_WRITE_FAILURES || this.full) return;
        this.full = true;
        this.pending.clear();
        this.touched.clear();
        console.info("kg-cities | no more of the city maps is kept on this computer:", err?.message ?? err);
      }
    });
    return this.writing;
  }

  /** Write what is waiting now, making room first. */
  async flush() {
    // Not open (yet): do not hold these in memory for it.
    if (!(await this.#ready())) { this.pending.clear(); return; }
    await this.#queue(async () => {
      const put = [...this.pending.values()];
      const used = [...this.touched].map((k) => this.index.get(k)).filter(Boolean).map((i) => ({ ...i, used: this.now() }));
      this.touched.clear();
      for (const i of used) this.index.set(i.key, i);
      if (!put.length && !used.length) return;
      let remove = [];
      if (this.#size(put) > this.cap) {
        // Other tabs write here too: count what is really stored before deleting.
        this.index = new Map((await this.store.list()).map((i) => [i.key, i]));
        for (const i of used) if (this.index.has(i.key)) this.index.set(i.key, i);
        remove = this.#oldest(put);
      }
      try {
        await this.store.write({ put, used: used.filter((i) => !remove.includes(i.key)), remove });
      } finally {
        // Written, or not worth a second try: either way no longer held in memory.
        for (const p of put) if (this.pending.get(p.info.key) === p) this.pending.delete(p.info.key);
      }
      for (const key of remove) this.index.delete(key);
      for (const p of put) if (!remove.includes(p.info.key)) this.index.set(p.info.key, p.info);
    });
  }

  #size(put = []) {
    const all = new Map(this.index);
    for (const p of put) all.set(p.info.key, p.info);
    let n = 0;
    for (const i of all.values()) n += i.size;
    return n;
  }

  /** What to delete, used longest ago first, to fit the new pieces with a tenth to spare. */
  #oldest(put) {
    const incoming = new Set(put.map((p) => p.info.key));
    let size = this.#size(put);
    const remove = [];
    const rows = [...this.index.values()].filter((i) => !incoming.has(i.key));
    for (const i of [...rows.sort((a, b) => a.used - b.used), ...put.map((p) => p.info)]) {
      if (size <= this.cap * 0.9) break;
      remove.push(i.key);
      size -= i.size;
    }
    return remove;
  }
}

/* ---------------------------------------- */
/*  IndexedDB                                */
/* ---------------------------------------- */

const asked = (request) => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

/** Two tables: "info" (small, listed at start) and "data" (the bytes), under the same keys. */
export class IndexedDbStore {
  constructor(name = DB) { this.name = name; }

  #db() {
    this.opening ??= new Promise((resolve, reject) => {
      if (!globalThis.indexedDB) throw new Error("this browser has no storage");
      const request = indexedDB.open(this.name, 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore("info", { keyPath: "key" });
        request.result.createObjectStore("data");
      };
      request.onsuccess = () => {
        // Closed by the browser, or so the database can be deleted: opened anew when next needed.
        request.result.onclose = () => { this.opening = null; };
        request.result.onversionchange = () => { request.result.close(); this.opening = null; };
        resolve(request.result);
      };
      request.onerror = () => reject(request.error);
    });
    return this.opening;
  }

  async list() { return asked((await this.#db()).transaction("info").objectStore("info").getAll()); }

  async read(key) { return asked((await this.#db()).transaction("data").objectStore("data").get(key)); }

  async write({ put, used, remove }) {
    const tx = (await this.#db()).transaction(["info", "data"], "readwrite");
    const done = new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error ?? new Error("storage stopped the write"));
    });
    const info = tx.objectStore("info"), data = tx.objectStore("data");
    // Only pieces still there: another tab may have deleted them.
    for (const i of used) info.getKey(i.key).onsuccess = (e) => { if (e.target.result !== undefined) info.put(i); };
    for (const p of put) { info.put(p.info); data.put(p.data, p.info.key); }
    for (const key of remove) { info.delete(key); data.delete(key); }
    return done;
  }

  async clear() {
    const tx = (await this.#db()).transaction(["info", "data"], "readwrite");
    const done = new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error ?? new Error("storage stopped the delete"));
    });
    tx.objectStore("info").clear();
    tx.objectStore("data").clear();
    return done;
  }
}

let shared = null;
/** The one cache of this page. */
export const mapCache = () => (shared ??= new MapCache(new IndexedDbStore()));
