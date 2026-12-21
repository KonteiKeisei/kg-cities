import test from "node:test";
import assert from "node:assert/strict";

// Foundry's window, as far as opening it goes: the same awaits in the same order as
// ApplicationV2 (13 and 14), and a render without force before it is open does nothing.
class Window {
  #state = 0; #queue = Promise.resolve();
  constructor(options) { this.options = options; this.content = { innerHTML: "", addEventListener() {} }; }
  get rendered() { return this.#state === 2; }
  async render(options = {}) {
    const run = this.#queue.then(() => this.#render(options));
    this.#queue = run.catch(() => {});
    return run;
  }
  async #event() { await null; }
  async #render(options) {
    const first = this.#state <= 0;
    if (first && !options.force) return this;
    await this.#event();
    if (first) await this.#event();
    await this.#event();
    this.#state = 1;
    if (first) await this.#event();
    const html = await this._renderHTML({}, options);
    this._replaceHTML(html, this.content, options);
    this.draws = (this.draws ?? 0) + 1;
    if (first) await this.#event();
    this.#state = 2;
    if (first) await this.#event();
    await this.#event();
    return this;
  }
  async close() { this.#state = -1; }
}
const settings = { taxiMeters: {}, dollarRate: 1000 };
globalThis.foundry = { utils: { escapeHTML: (s) => String(s), deepClone: structuredClone }, applications: { api: { ApplicationV2: Window } } };
globalThis.game = { settings: { get: (_, key) => settings[key] }, time: { worldTime: 0 }, actors: new Map(), modules: new Map(), users: [] };
globalThis.ui = { notifications: { error() {}, warn() {}, info() {} } };
const { openTravel } = await import("../scripts/ui-travel.mjs");

const ticks = async (n) => { for (let i = 0; i < n; i++) await null; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const never = () => new Promise(() => {});
const way = (mode) => ({ mode, metres: 900, interstateMetres: 0, seconds: 670, points: [{ x: 0, y: 0 }, { x: 9, y: 9 }] });
const open = (route, describe = async () => "Somewhere", limits) => openTravel(
  { route, now: () => 0, dollarRate: () => 1000, transit: () => null },
  { token: { name: "The party", actor: { id: "a", name: "Leonard", type: "character", system: {} } }, scene: {}, from: { x: 0, y: 0 }, to: { x: 9, y: 9 }, destination: { x: 9, y: 9 } },
  { describe, city: "boston", ...(limits ? { limits } : {}) }
);

test("the travel window shows the way however soon or late it is found", async () => {
  const stuck = [];
  for (let n = 0; n < 60; n++) {
    const app = open(async (a, b, { mode }) => { await ticks(n); return way(mode); });
    await wait(1);
    if (!app.content.innerHTML.includes("Walk there")) stuck.push(n);
  }
  assert.deepEqual(stuck, [], `stuck on "Finding the way" when it is found after so many steps: ${stuck}`);
  const late = open(async (a, b, { mode }) => { await wait(20); return way(mode); });
  await wait(5);
  assert.match(late.content.innerHTML, /Finding the way/);
  await wait(60);
  assert.match(late.content.innerHTML, /Walk there/);
});

test("something that never answers does not hold the travel window up", async () => {
  const limits = { address: 10, route: 40 };
  // The addresses: only names; the way still shows.
  const nameless = open(async (a, b, { mode }) => way(mode), never, limits);
  await wait(60);
  assert.match(nameless.content.innerHTML, /Walk there/);
  // The streets: it says so, and the party can still be teleported.
  for (const [route, why] of [[never, /took too long/], [async () => { throw new Error("could not load roads.json (HTTP 404)"); }, /HTTP 404/]]) {
    const app = open(route, async () => "Somewhere", limits);
    await wait(120);
    assert.match(app.content.innerHTML, why);
    assert.match(app.content.innerHTML, /data-act="go" >Teleport/);
  }
});

test("a travel window closed before the way is found stays closed", async () => {
  const app = open(async (a, b, { mode }) => { await wait(20); return way(mode); });
  await wait(5);
  await app.close();
  const draws = app.draws;
  await wait(60);
  assert.equal(app.draws, draws);
});
