// The payroll on the clock: bills and a safe deposit box's rent out of the paycheck, what it cannot
// cover overdue and paid from the wallet, a job lost, and stories. Foundry is stood in for.
import test from "node:test";
import assert from "node:assert/strict";

const DAY = 86400;
const messages = [];
const setPath = (obj, path, v) => { const k = path.split("."); let o = obj; for (const p of k.slice(0, -1)) o = o[p] ??= {}; o[k.at(-1)] = v; };
const actors = [];
globalThis.game = {
  user: { id: "gm", isGM: true }, users: { activeGM: { id: "gm" }, filter: () => [] }, system: { id: "dnd5e" },
  time: { worldTime: 0 }, actors, settings: { get: () => { throw new Error("unset"); } }, i18n: { localize: (s) => s }
};
let dice = [];
globalThis.foundry = { utils: { escapeHTML: (s) => String(s), hasProperty: () => false, randomID: () => Math.random().toString(36).slice(2) } };
globalThis.ChatMessage = { create: async (m) => messages.push(m) };
globalThis.CONFIG = {};
globalThis.ui = { notifications: { info() {}, warn() {} } };
globalThis.Roll = class { constructor(f) { this.formula = f; } async evaluate() { this.total = dice.shift(); return this; } };

const { Payroll, homeOf, jobsOf, nextPay, stubsOf } = await import("../scripts/payroll.mjs");
const payroll = new Payroll({ dollarRate: () => 1000 });
const HOME = { on: true, housing: "rent", hood: "dorchester", food: "low" }; // $146.50 a week

function character({ home = HOME, jobs = [], gp = 0, box = false }) {
  const a = {
    id: "a", name: "Pierre", type: "character", hasPlayerOwner: true, checks: [],
    system: { currency: { pp: 0, gp, ep: 0, sp: 0, cp: 0 } },
    flags: { "kg-cities": {
      payroll: { jobs, home: structuredClone(home) },
      ...(box ? { bank: { bank: "BayBank", number: "1", balance: 0, log: [], boxes: [{ id: "b", number: "214", size: "medium", fee: 4, bank: "BayBank" }] } } : {})
    } },
    testUserPermission: () => true,
    async createEmbeddedDocuments(type, list) { this.checks.push(...list); },
    async update(changes) { for (const [k, v] of Object.entries(changes)) setPath(this, k, structuredClone(v)); }
  };
  actors.length = 0;
  actors.push(a);
  messages.length = 0;
  return a;
}
const run = async (t) => { game.time.worldTime = t; await payroll.runDue(); };
const wallet = (a) => a.system.currency.pp + a.system.currency.gp / 10 + a.system.currency.sp / 100 + a.system.currency.ep / 20 + a.system.currency.cp / 1000;
const job = (part) => ({ id: "j", title: "Laborer", type: "weekly", rate: 300, every: 7, paid: "cash", next: 7 * DAY, ...part });

test("the bills come out of the pay, and only on payday", async () => {
  const a = character({ jobs: [job()], gp: 500 }); // $50
  await run(6 * DAY);
  assert.equal(messages.length, 0);
  await run(7 * DAY);
  assert.equal(wallet(a), 203.5, "$50 and $300 less $146.50");
  assert.match(messages[0].content, /Rent, Dorchester/);
  assert.match(messages[0].content, /Take-home, in cash/);
  await run(28 * DAY);
  assert.equal(stubsOf(a).length, 4, "a time skip pays each payday");
  assert.equal(wallet(a), 50 + 4 * 153.5);
  assert.equal(homeOf(a).owed, 0);
});

test("a check is for what is left after the bills", async () => {
  const a = character({ jobs: [job({ paid: "check", every: 14, next: 14 * DAY })] });
  await run(14 * DAY);
  assert.equal(a.checks[0].flags["kg-cities"].check.amount, 600 - 293);
  assert.equal(nextPay(a, jobsOf(a)[0]).take, 307, "the preview says the same");
});

test("a deposit box's rent comes out too, a quarter a week, living costs on or off", async () => {
  const a = character({ jobs: [job()], home: { on: false }, box: true });
  await run(7 * DAY);
  assert.equal(wallet(a), 299);
  assert.match(stubsOf(a)[0].bills[0].label, /Safe deposit box 214/);
});

test("no job: no bills, the wallet is left alone", async () => {
  const a = character({ gp: 500, box: true });
  await run(90 * DAY);
  assert.equal(wallet(a), 50);
  assert.equal(homeOf(a).owed, 0);
  assert.equal(messages.length, 0);
});

test("a check too small leaves the rest overdue, paid from the wallet in parts", async () => {
  const a = character({ jobs: [job({ rate: 100 })], gp: 300 }); // $30
  await run(14 * DAY);
  assert.equal(homeOf(a).owed, 93, "$46.50 twice");
  assert.equal(wallet(a), 30, "never taken without asking");
  assert.equal(await payroll.payOverdue(a, 10), 10);
  assert.deepEqual([wallet(a), homeOf(a).owed], [20, 83]);
  assert.equal(await payroll.payOverdue(a, 500), 20, "no more than the wallet holds");
  assert.equal(await payroll.payOverdue(a, 5), 0);
  assert.equal(await payroll.payOverdue(a, -5), 0);
  assert.deepEqual([wallet(a), homeOf(a).owed], [0, 63]);
});

test("a job lost: the bills since its last payday are overdue, unless another job pays them", async () => {
  game.time.worldTime = 7 * DAY;
  const a = character({ jobs: [job({ every: 14, next: 14 * DAY })] });
  assert.equal(payroll.overdueIfRemoved(a, "j"), 146.5);
  await payroll.removeJob(a, "j");
  assert.deepEqual([jobsOf(a).length, homeOf(a).owed], [0, 146.5]);
  await run(60 * DAY);
  assert.equal(homeOf(a).owed, 146.5, "and nothing more comes due");
  game.time.worldTime = 7 * DAY;
  const two = character({ jobs: [job({ every: 14, next: 14 * DAY }), job({ id: "k", next: 14 * DAY })] });
  await payroll.removeJob(two, "j");
  assert.equal(homeOf(two).owed, 0);
});

test("two jobs: the bills come out of one", async () => {
  const a = character({ jobs: [job(), job({ id: "k", title: "Bartender" })] });
  await run(7 * DAY);
  assert.deepEqual(stubsOf(a).map((s) => s.billed).sort((x, y) => x - y), [0, 146.5]);
});

test("stories: one a week, paid with the next check and then cleared", async () => {
  game.time.worldTime = 0;
  const a = character({ home: { on: false }, jobs: [job({ type: "weekly", rate: 467.5, every: 14, next: 14 * DAY, stories: {} })] });
  dice = [17, 22];
  const s = await payroll.writeStory(a, "j", 0);
  assert.deepEqual([s.words, s.rate], [1500, 0.6]);
  assert.equal(await payroll.writeStory(a, "j", 0), null, "the week has its story");
  assert.equal(await payroll.writeStory(a, "j", 2), null, "not a week of this check");
  assert.equal(messages.length, 1);
  await payroll.payNow(a, "j");
  assert.equal(stubsOf(a)[0].gross, 935, "paid out of turn: base pay, the story waits");
  assert.equal(jobsOf(a)[0].written.length, 1);
  await run(28 * DAY);
  assert.deepEqual(stubsOf(a).filter((x) => x.time >= 14 * DAY).sort((x, y) => x.time - y.time).map((x) => x.gross), [1367.5, 935]);
  assert.equal(jobsOf(a)[0].written.length, 0);
});
