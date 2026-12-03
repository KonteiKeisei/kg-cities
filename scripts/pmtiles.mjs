// PMTiles v3: one file holding every map tile of a city, read by byte ranges.
// https://github.com/protomaps/PMTiles/blob/main/spec/v3/spec.md
// Pure: browser or Node 18+ (CompressionStream, fetch).

const HEADER_BYTES = 127;
const ROOT_MAX = 16384 - HEADER_BYTES;
const COMPRESSION = { none: 1, gzip: 2 };
const TILE_TYPE_MVT = 1;

/* ---------------------------------------- */
/*  Tile ids: zoom levels in order, Hilbert  */
/*  curve within a level                     */
/* ---------------------------------------- */

export function zxyToTileId(z, x, y) {
  let acc = 0;
  for (let i = 0; i < z; i++) acc += 4 ** i;
  const n = 2 ** z;
  let d = 0;
  for (let s = n / 2; s >= 1; s /= 2) {
    const rx = (x & s) > 0 ? 1 : 0, ry = (y & s) > 0 ? 1 : 0;
    d += s * s * ((3 * rx) ^ ry);
    if (ry === 0) {
      if (rx === 1) { x = s - 1 - x; y = s - 1 - y; }
      [x, y] = [y, x];
    }
  }
  return acc + d;
}

/* ---------------------------------------- */
/*  Bytes                                    */
/* ---------------------------------------- */

async function pipe(bytes, stream) {
  const out = new Response(new Blob([bytes]).stream().pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
}
export const gzip = (bytes) => pipe(bytes, new CompressionStream("gzip"));
export const gunzip = (bytes) => pipe(bytes, new DecompressionStream("gzip"));
/** Gzip data starts 1f 8b. */
export const isGzip = (b) => b.length > 2 && b[0] === 0x1f && b[1] === 0x8b;

function writeVarint(out, v) {
  while (v >= 0x80) { out.push((v % 0x80) | 0x80); v = Math.floor(v / 0x80); }
  out.push(v);
}

function readVarint(buf, pos) {
  let v = 0, mul = 1, b;
  do { b = buf[pos.i++]; v += (b & 0x7f) * mul; mul *= 0x80; } while (b & 0x80);
  return v;
}

/** Entries { tileId, offset, length, runLength } sorted by tileId, as directory bytes (uncompressed). */
function encodeDirectory(entries) {
  const out = [];
  writeVarint(out, entries.length);
  let last = 0;
  for (const e of entries) { writeVarint(out, e.tileId - last); last = e.tileId; }
  for (const e of entries) writeVarint(out, e.runLength);
  for (const e of entries) writeVarint(out, e.length);
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i], p = entries[i - 1];
    writeVarint(out, i > 0 && e.offset === p.offset + p.length ? 0 : e.offset + 1);
  }
  return new Uint8Array(out);
}

function decodeDirectory(buf) {
  const pos = { i: 0 };
  const n = readVarint(buf, pos);
  const entries = Array.from({ length: n }, () => ({ tileId: 0, offset: 0, length: 0, runLength: 0 }));
  let last = 0;
  for (const e of entries) { last += readVarint(buf, pos); e.tileId = last; }
  for (const e of entries) e.runLength = readVarint(buf, pos);
  for (const e of entries) e.length = readVarint(buf, pos);
  for (let i = 0; i < n; i++) {
    const v = readVarint(buf, pos);
    entries[i].offset = v === 0 && i > 0 ? entries[i - 1].offset + entries[i - 1].length : v - 1;
  }
  return entries;
}

/* ---------------------------------------- */
/*  Writing                                  */
/* ---------------------------------------- */

const hex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");

/**
 * An archive from tiles [{ z, x, y, data }] (data: gzipped MVT bytes). Identical tiles (open
 * water, empty land) are stored once. Returns the file's bytes.
 * meta: { bounds: { north, south, west, east }, minZoom, maxZoom, center: [lon, lat, zoom], metadata }
 */
export async function writeArchive(tiles, meta) {
  const sorted = tiles.map((t) => ({ ...t, tileId: zxyToTileId(t.z, t.x, t.y) })).sort((a, b) => a.tileId - b.tileId);
  const byHash = new Map();
  const chunks = [];
  const entries = [];
  let offset = 0;
  for (const t of sorted) {
    const h = hex(await crypto.subtle.digest("SHA-1", t.data));
    let at = byHash.get(h);
    if (at === undefined) {
      at = { offset, length: t.data.length };
      byHash.set(h, at);
      chunks.push(t.data);
      offset += t.data.length;
    }
    const prev = entries.at(-1);
    // Runs of the same tile at consecutive ids share one entry.
    if (prev && prev.offset === at.offset && prev.tileId + prev.runLength === t.tileId) prev.runLength++;
    else entries.push({ tileId: t.tileId, offset: at.offset, length: at.length, runLength: 1 });
  }

  // A root directory, with leaf directories when it would not fit in the first 16 KiB.
  let root = await gzip(encodeDirectory(entries));
  let leaves = new Uint8Array(0);
  for (let leafSize = 4096; root.length > ROOT_MAX; leafSize *= 2) {
    const leafBytes = [], rootEntries = [];
    let leafOffset = 0;
    for (let i = 0; i < entries.length; i += leafSize) {
      const leaf = await gzip(encodeDirectory(entries.slice(i, i + leafSize)));
      rootEntries.push({ tileId: entries[i].tileId, offset: leafOffset, length: leaf.length, runLength: 0 });
      leafBytes.push(leaf);
      leafOffset += leaf.length;
    }
    root = await gzip(encodeDirectory(rootEntries));
    leaves = concat(leafBytes);
  }
  const metadata = await gzip(new TextEncoder().encode(JSON.stringify(meta.metadata ?? {})));
  const data = concat(chunks);

  const header = new ArrayBuffer(HEADER_BYTES);
  const v = new DataView(header);
  new Uint8Array(header).set(new TextEncoder().encode("PMTiles"), 0);
  v.setUint8(7, 3);
  const u64 = (at, n) => v.setBigUint64(at, BigInt(n), true);
  const rootOffset = HEADER_BYTES;
  const metaOffset = rootOffset + root.length;
  const leafOffset = metaOffset + metadata.length;
  const dataOffset = leafOffset + leaves.length;
  u64(8, rootOffset); u64(16, root.length);
  u64(24, metaOffset); u64(32, metadata.length);
  u64(40, leafOffset); u64(48, leaves.length);
  u64(56, dataOffset); u64(64, data.length);
  u64(72, sorted.length); u64(80, entries.length); u64(88, byHash.size);
  v.setUint8(96, 1); // clustered
  v.setUint8(97, COMPRESSION.gzip);
  v.setUint8(98, COMPRESSION.gzip);
  v.setUint8(99, TILE_TYPE_MVT);
  v.setUint8(100, meta.minZoom);
  v.setUint8(101, meta.maxZoom);
  const e7 = (d) => Math.round(d * 1e7);
  const b = meta.bounds;
  v.setInt32(102, e7(b.west), true); v.setInt32(106, e7(b.south), true);
  v.setInt32(110, e7(b.east), true); v.setInt32(114, e7(b.north), true);
  const [clon, clat, cz] = meta.center ?? [(b.west + b.east) / 2, (b.south + b.north) / 2, meta.minZoom];
  v.setUint8(118, cz); v.setInt32(119, e7(clon), true); v.setInt32(123, e7(clat), true);
  return concat([new Uint8Array(header), root, metadata, leaves, data]);
}

function concat(parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

/* ---------------------------------------- */
/*  Reading                                  */
/* ---------------------------------------- */

/**
 * Reads tiles from an archive by byte ranges. source: a URL (fetched with Range requests, or
 * whole when the server ignores them) or the archive's bytes. cache (map-cache.mjs): where pieces
 * of a URL's file are kept between page loads.
 *
 * The file can be replaced under the same address at any time (the city downloaded again), so all
 * reads go through one opened version of it: its start (header and root directory, always from the
 * server), its leaf directories, and a fingerprint its kept pieces are stored under. A piece the
 * server sends from another version is never used: the file is opened again and the read repeated.
 */
export class Archive {
  constructor(source, { cache = null } = {}) {
    this.source = source;
    this.cache = typeof source === "string" ? cache : null;
    // Kept pieces are filed under the full address.
    this.address = typeof source === "string" && globalThis.location?.href ? new URL(source, location.href).href : source;
    this.version = null;
    this.failures = 0;
    this.wholeFile = null;
    this.flips = 0;
    this.unsteady = false;
    /** Bytes and reads so far, from the server and from this computer. */
    this.stats = { server: { reads: 0, bytes: 0 }, disk: { reads: 0, bytes: 0 } };
  }

  get header() { return this.version?.header ?? null; }

  /** One request. { buf, status, marks: what the server says identifies the file } */
  async #fetch(offset, length) {
    // Past the browser cache: Chromium fails a part request that meets a part-cached copy of the
    // same file (ERR_CACHE_OPERATION_NOT_SUPPORTED). Our own cache (map-cache.mjs) keeps the pieces.
    const res = await fetch(this.source, { cache: "no-store", ...(length ? { headers: { Range: `bytes=${offset}-${offset + length - 1}` } } : {}) });
    if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
    const buf = new Uint8Array(await res.arrayBuffer());
    this.stats.server.reads++;
    this.stats.server.bytes += buf.length;
    return { buf, res, status: res.status, marks: marksOf(res, buf.length) };
  }

  /** A part from the server, or the whole file when it sends that. Retries, then reads it whole. */
  async #fromServer(offset, length, v = null) {
    let lastErr;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const got = await this.#fetch(offset, length);
        this.failures = 0;
        // A server that ignores Range sends the whole file: it is kept and read from memory.
        return { ...got, whole: got.status === 200 && got.buf.length > length };
      } catch (err) {
        lastErr = err;
        // Past the end of the file: it may have been replaced by a shorter one.
        if (err.status === 416 && v && await this.#recheck(v).catch(() => false)) throw new Replaced();
        await new Promise((r) => setTimeout(r, 300 * (attempt + 1)));
      }
    }
    // Part requests keep failing (some proxies drop them): read the whole file once instead.
    if (++this.failures >= 3) return this.#loadWhole();
    throw new Error(`could not read the city map at ${this.source} (${lastErr?.message ?? "no answer"})`);
  }

  #loadWhole() {
    this.wholeFile ??= this.#fetch(0, 0)
      .then((got) => ({ ...got, whole: true }))
      .catch((err) => { throw new Error(`could not read the city map at ${this.source} (${err.message})`); })
      .finally(() => { this.wholeFile = null; });
    return this.wholeFile;
  }

  /** Bytes of an opened version, through decode. From memory, this computer or the server. */
  async #piece(v, offset, length, decode) {
    if (v.bytes) return decode(v.bytes.subarray(offset, offset + length));
    const keep = this.cache && !this.unsteady;
    if (keep) {
      const kept = await this.cache.get(this.address, v.fingerprint, offset, length);
      if (kept) {
        try {
          const out = await decode(kept);
          this.stats.disk.reads++;
          this.stats.disk.bytes += kept.length;
          return out;
        } catch {
          // Damaged on disk: forget it and ask the server.
          void this.cache.drop(this.address, v.fingerprint, offset, length);
        }
      }
    }
    const got = await this.#fromServer(offset, length, v);
    if (got.whole) {
      // The whole file, from now on in memory: only as this version if it starts the same.
      if (!sameBytes(got.buf.subarray(0, v.start.length), v.start)) {
        this.#use(await this.#version(got.buf.subarray(0, START), got.marks, got.buf));
        throw new Replaced();
      }
      v.bytes = got.buf;
      return decode(got.buf.subarray(offset, offset + length));
    }
    if (!this.unsteady && differ(v.marks, got.marks) && await this.#recheck(v)) throw new Replaced();
    const out = await decode(got.buf);
    // Kept only when it is the exact part asked for and the server says which file it is from.
    if (keep && !this.unsteady && got.status === 206 && got.buf.length === length && known(v.marks, got.marks) && !differ(v.marks, got.marks)) {
      this.cache.put(this.address, v.fingerprint, offset, got.buf);
    }
    return out;
  }

  /** Read through the version open now; again from the start when the file turns out replaced. */
  async #read(job) {
    await this.init();
    for (let tries = 0; ; tries++) {
      const v = this.version;
      try {
        return await job(v);
      } catch (err) {
        if (!(err instanceof Replaced) || tries >= 4) throw err;
      }
    }
  }

  /** Read the header and root directory, once: concurrent callers share the same read. */
  init() {
    this.opening ??= this.#open().catch((err) => { this.opening = null; throw err; });
    return this.opening.then(() => this.version.header);
  }

  /**
   * Open the file, or check an open one is still the file on the server. For each time a scene is
   * drawn: the address stays the same when a city is downloaded again.
   */
  async refresh() {
    const open = this.version;
    await this.init();
    if (!open || open !== this.version || typeof this.source !== "string") return this.version.header;
    // Unreachable just now: carry on with what is open, as if it had not been asked.
    await this.#recheck(open).catch((err) => console.debug("kg-cities | could not check the city map for changes:", err.message));
    return this.version.header;
  }

  /** Read the file's start again. True when v is no longer the open version. Callers share it. */
  async #recheck(v) {
    if (this.version !== v) return true;
    this.rechecking ??= (async () => {
      const got = await this.#fetch(0, START);
      const whole = got.status === 200 && got.buf.length > START;
      const start = got.buf.subarray(0, START);
      const same = sameBytes(start, v.start);
      if (same && !differ(v.marks, got.marks)) return;
      // The same file under changing marks, over and over (several servers behind one address):
      // stop going by the marks, and keep nothing more.
      if (same && ++this.flips >= 3) { this.unsteady = true; return; }
      this.#use(await this.#version(start, got.marks, whole ? got.buf : null));
    })().finally(() => { this.rechecking = null; });
    await this.rechecking;
    return this.version !== v;
  }

  #use(v) {
    this.version = v;
    // Pieces of the file this one replaced are no use to anyone.
    if (this.cache && !v.bytes) void this.cache.keepOnly(this.address, v.fingerprint);
  }

  async #open() {
    if (typeof this.source !== "string") {
      if (!isArchive(this.source)) throw new Error(NOT_ARCHIVE);
      this.version = await this.#version(this.source.subarray(0, START), {}, this.source);
      return;
    }
    let { buf, whole, marks } = await this.#fromServer(0, START);
    if (!isArchive(buf) && !whole) {
      // Some hosts (proxies, CDNs) answer a part request with something else: take the whole file.
      const got = await this.#fetch(0, 0).catch((err) => { throw new Error(`could not reach the city map at ${this.source} (${err.message})`); });
      if (!isArchive(got.buf)) {
        const head = new TextDecoder().decode(got.buf.subarray(0, 60)).replace(/\s+/g, " ").trim();
        throw new Error(`the city map file did not load (HTTP ${got.status}, ${got.res.headers.get("content-type") ?? "no type"}, ${got.buf.length} bytes, starts "${head}"). Generate the city again with "Download again" ticked; if this repeats, the server may limit upload size or rewrite the file.`);
      }
      ({ buf, marks } = got);
      whole = true;
    }
    if (!isArchive(buf)) throw new Error(NOT_ARCHIVE);
    this.#use(await this.#version(buf.subarray(0, START), marks, whole ? buf : null));
  }

  /** One version of the file, from its first bytes (and all of them, when at hand). */
  async #version(start, marks, bytes = null) {
    if (!isArchive(start)) throw new Error(NOT_ARCHIVE);
    const v = new DataView(start.buffer, start.byteOffset, start.byteLength);
    const u64 = (at) => Number(v.getBigUint64(at, true));
    const e7 = (at) => v.getInt32(at, true) / 1e7;
    const header = {
      rootOffset: u64(8), rootLength: u64(16), metaOffset: u64(24), metaLength: u64(32),
      leafOffset: u64(40), dataOffset: u64(56),
      internalCompression: v.getUint8(97), tileCompression: v.getUint8(98),
      minZoom: v.getUint8(100), maxZoom: v.getUint8(101),
      bounds: { west: e7(102), south: e7(106), east: e7(110), north: e7(114) }
    };
    // The spec puts the root directory inside the first 16 KiB.
    const rootEnd = header.rootOffset + header.rootLength;
    if (rootEnd > start.length) throw new Error(NOT_ARCHIVE);
    const root = decodeDirectory(await inflate(header, start.subarray(header.rootOffset, rootEnd)));
    return { start, marks, bytes, header, root, leaves: new Map(), fingerprint: `${hash(start)}|${marks.etag ?? ""}|${marks.modified ?? ""}|${marks.total ?? ""}` };
  }

  metadata() {
    return this.#read((v) => this.#piece(v, v.header.metaOffset, v.header.metaLength,
      async (b) => JSON.parse(new TextDecoder().decode(await inflate(v.header, b)))));
  }

  /** The tile's MVT bytes (uncompressed), or null where the archive has none. */
  tile(z, x, y) {
    const id = zxyToTileId(z, x, y);
    return this.#read(async (v) => {
      let dir = v.root;
      for (let depth = 0; depth < 4; depth++) {
        const e = find(dir, id);
        if (!e) return null;
        if (e.runLength > 0) {
          return this.#piece(v, v.header.dataOffset + e.offset, e.length,
            async (b) => (v.header.tileCompression === COMPRESSION.gzip || isGzip(b) ? gunzip(b) : b));
        }
        const key = e.offset;
        if (!v.leaves.has(key)) {
          const leaf = this.#piece(v, v.header.leafOffset + e.offset, e.length, async (b) => decodeDirectory(await inflate(v.header, b)));
          v.leaves.set(key, leaf);
          leaf.catch(() => v.leaves.delete(key)); // a failed read is tried again next time
        }
        dir = await v.leaves.get(key);
      }
      return null;
    });
  }
}

const START = 16384;
const NOT_ARCHIVE = "the city map file is not a map archive; generate the city again with \"Download again\" ticked";
/** The server's file is no longer the version a read began on. */
class Replaced extends Error {
  constructor() { super("the city map file keeps changing on the server"); }
}

const isArchive = (b) => b.length >= HEADER_BYTES && new TextDecoder().decode(b.subarray(0, 7)) === "PMTiles" && b[7] === 3;
const inflate = async (header, b) => (header.internalCompression === COMPRESSION.gzip ? gunzip(b) : b);
const sameBytes = (a, b) => a.length === b.length && a.every((n, i) => n === b[i]);

/** What an answer says identifies the file: those a server sends (or, from another site, lets us see). */
function marksOf(res, received) {
  const total = /\/(\d+)\s*$/.exec(res.headers.get("content-range") ?? "")?.[1];
  return {
    etag: res.headers.get("etag")?.replace(/^W\//, "") || null,
    modified: res.headers.get("last-modified") || null,
    total: total ? Number(total) : res.status === 200 ? received : null
  };
}
const MARKS = ["etag", "modified", "total"];
const differ = (a, b) => MARKS.some((k) => a[k] != null && b[k] != null && a[k] !== b[k]);
/** Both answers name the file's version. (A size alone does not: a new map can be as large.) */
const known = (a, b) => ["etag", "modified"].some((k) => a[k] != null && b[k] != null);

/** A 64-bit hash of some bytes. Not crypto.subtle: browsers leave that out on plain http. */
function hash(bytes) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (const n of bytes) {
    a = Math.imul(a ^ n, 2654435761);
    b = Math.imul(b ^ n, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return [a, b].map((n) => (n >>> 0).toString(16).padStart(8, "0")).join("");
}

/** The entry covering a tile id: an exact or run match, or the leaf directory it falls in. */
function find(entries, id) {
  let lo = 0, hi = entries.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const c = id - entries[mid].tileId;
    if (c > 0) lo = mid + 1;
    else if (c < 0) hi = mid - 1;
    else return entries[mid];
  }
  if (hi >= 0) {
    const e = entries[hi];
    if (e.runLength === 0) return e;
    if (id - e.tileId < e.runLength) return e;
  }
  return null;
}
