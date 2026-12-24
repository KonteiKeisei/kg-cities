// Payroll in the world: each character's jobs (actor flags), paydays on the world clock, pay to the
// wallet or as a paper check (an item, cashed later), and a pay stub in the chat for the
// character's owners and the GM. The bills come out of the paycheck, as taxes do; what it cannot
// cover is overdue, and the player pays that from the wallet. Paydays are run by the GM in charge's client, so a time skip pays
// once, however many GMs are on.

import { accountOf, boxBills, takeFromWallet, walletDollars } from "./bank-core.mjs";
import { DAY, billJob, billShares, cents, computePay, dollars, dueTimes, inSeason, makeHome, makeJob, makeStory, MONTHS, storyPay, storyWeeks, weeksSincePay } from "./payroll-core.mjs";
import { addCopper } from "./money.mjs";

const ID = "kg-cities";
const SOCKET = `module.${ID}`;
const STUBS_KEPT = 30;
export const CHECK_ICON = `modules/${ID}/assets/payroll/check.svg`;
const isPrimaryGM = () => !!game.user?.isGM && game.users.activeGM?.id === game.user.id;
const esc = (s) => foundry.utils.escapeHTML(String(s ?? ""));

/** A character's jobs, each with every field. */
export const jobsOf = (actor) => (actor?.flags?.[ID]?.payroll?.jobs ?? []).map((j) => makeJob(j));
/** A character's pay stubs, newest first. */
export const stubsOf = (actor) => [...(actor?.flags?.[ID]?.payroll?.stubs ?? [])].sort((a, b) => (b.time ?? 0) - (a.time ?? 0));
/** The paper checks a character holds, not yet cashed. */
export const checksOf = (actor) => actor?.items?.filter((i) => i.flags?.[ID]?.check) ?? [];
const byName = (a, b) => a.name.localeCompare(b.name);
/** Player characters: a "character" a player owns (not their vehicles, companions or summons). */
export const isPlayerCharacter = (a) => a.type === "character" && a.hasPlayerOwner;
/** Actors the GM put on the payroll by hand (dragged in): NPCs, a vehicle that earns, anyone. */
export const isListed = (a) => a.flags?.[ID]?.payroll?.listed === true || (a.flags?.[ID]?.payroll?.listed !== false && (a.flags?.[ID]?.payroll?.jobs?.length ?? 0) > 0);
export const playerCharacters = () => game.actors.filter(isPlayerCharacter).sort(byName);
export const otherPayroll = () => game.actors.filter((a) => !isPlayerCharacter(a) && isListed(a)).sort(byName);
/** Everyone paid or billed on the clock: the player characters, and anyone put on the payroll. */
export const payrollActors = () => [...playerCharacters(), ...otherPayroll()];

/** Put an actor on the payroll by hand, or take it off (its jobs and bills stop with it). */
export async function setListed(actor, listed) {
  await actor.update({ [`flags.${ID}.payroll.listed`]: !!listed });
}

export async function saveJobs(actor, jobs) {
  await actor.update({ [`flags.${ID}.payroll.jobs`]: jobs.map((j) => makeJob(j)) });
}

/** A character's household: where they live, what they drive, what they eat, what they owe. */
export const homeOf = (actor) => makeHome(actor?.flags?.[ID]?.payroll?.home ?? {});
export async function saveHome(actor, home) {
  await actor.update({ [`flags.${ID}.payroll.home`]: makeHome(home) });
}
/** What the bills take out of one of a job's paychecks: the household's when they are on, and any deposit box's rent. */
export function billsOf(actor, job, opts = {}) {
  const home = homeOf(actor);
  return billShares(home.on ? home : null, job, { monthly: boxBills(accountOf(actor)), ...opts });
}
/** Does this job's payday at `time` pay the bills? */
export const paysBills = (actor, job, time = game.time.worldTime) => billJob(jobsOf(actor), homeOf(actor), monthAt(time))?.id === job.id;
/** A job's next paycheck as it stands: its stories so far, no payday roll, no chance bonuses. */
export function nextPay(actor, job) {
  const bills = paysBills(actor, job, job.next ?? undefined) ? billsOf(actor, job) : [];
  return computePay(job, { chance: () => false, stories: job.written, bills });
}
/** What a stub left to take home (older stubs had no bills on them). */
export const takeOf = (stub) => stub.take ?? stub.net;
/** The weeks of a job's pay period: [{ week, from, to, story }], from and to as world times. */
export function storyPeriod(job) {
  const n = storyWeeks(job), end = job.every > 0 && Number.isFinite(job.next) ? job.next : null;
  return Array.from({ length: n }, (_, week) => ({ week, from: end == null ? null : end - (n - week) * 7 * DAY + DAY, to: end == null ? null : end - (n - week - 1) * 7 * DAY, story: job.written.find((s) => s.week === week) ?? null }));
}

/** The world clock's month (0 to 11, or the calendar's), for seasons. */
export function monthAt(t) {
  const c = game.time.calendar?.timeToComponents?.(t);
  return Number.isInteger(c?.month) ? c.month : null;
}
const monthNames = () => {
  const c = game.time.calendar, list = c?.monthsArray ?? (Array.isArray(c?.months?.values) ? c.months.values : Object.values(c?.months?.values ?? {}));
  return list.length ? list.map((m, i) => game.i18n.localize(m?.name ?? MONTHS[i] ?? `Month ${i + 1}`)) : MONTHS;
};
export const monthList = () => monthNames();

/** "Friday, October 17" (or as much of it as the calendar knows) for a world time; short: "Oct 17". */
export function dateLabel(t, { short = false } = {}) {
  const c = game.time.calendar?.timeToComponents?.(t);
  if (!c) return `Day ${Math.floor(t / DAY) + 1}`;
  const cal = game.time.calendar;
  const days = cal?.weekdaysArray ?? (Array.isArray(cal?.days?.values) ? cal.days.values : Object.values(cal?.days?.values ?? {}));
  const wd = Number.isInteger(c.dayOfWeek) && days[c.dayOfWeek] ? `${game.i18n.localize(days[c.dayOfWeek].name ?? "")}, ` : "";
  const m = monthNames()[c.month] ?? "";
  if (short) return `${m.slice(0, 3)} ${(c.dayOfMonth ?? 0) + 1}`.trim();
  return `${wd}${m} ${(c.dayOfMonth ?? 0) + 1}`.trim();
}

/** The skill (dnd5e's "inv") or ability ("int") bonus a payday roll adds, or 0. */
export function skillBonus(actor, key) {
  if (!key) return 0;
  const s = actor?.system?.skills?.[key];
  if (s) return Number(s.total ?? s.mod) || 0;
  return Number(actor?.system?.abilities?.[key]?.mod) || 0;
}
/** The skills and abilities a payday roll can add (dnd5e's names). */
export function skillChoices() {
  const out = [["", "No skill"]];
  for (const [k, v] of Object.entries(CONFIG.DND5E?.skills ?? {})) out.push([k, game.i18n.localize(v.label ?? k)]);
  for (const [k, v] of Object.entries(CONFIG.DND5E?.abilities ?? {})) out.push([k, game.i18n.localize(v.label ?? k)]);
  return out;
}

/**
 * The payroll. deps: dollarRate() (copper a dollar), onChange() (redraw the windows).
 */
export class Payroll {
  constructor(deps) {
    this.deps = deps;
    this.running = null;
  }

  install() {
    game.socket.on(SOCKET, (msg) => {
      if (msg?.action !== "payroll") return;
      if (msg.op === "cash" && isPrimaryGM()) this.#askToCash(msg).catch((err) => console.error(`${ID} | payroll`, err));
      if (msg.op === "notice" && msg.userId === game.user.id) ui.notifications.info(msg.text);
    });
    Hooks.on("updateWorldTime", () => {
      this.runDue();
      // A new day: "In 3 days" moves on, though nobody was paid.
      const day = Math.floor(game.time.worldTime / DAY);
      if (day !== this.day) { this.day = day; this.deps.onChange?.(); }
    });
    // The payday card: a player sees their own characters on it, and no one else's pay.
    Hooks.on("renderChatMessageHTML", (message, html) => {
      if (!message.flags?.[ID]?.payday) return;
      if (!game.user.isGM) for (const el of html.querySelectorAll(".kgc-pay-who")) if (!game.actors.get(el.dataset.actor)?.isOwner) el.remove();
      const left = html.querySelectorAll(".kgc-pay-who");
      if (left.length === 1) left[0].open = true;
    });
    // The windows follow a character's jobs, stubs, checks and wallet.
    const changed = (doc) => { if (doc?.flags?.[ID]?.check || doc?.documentName === "Actor") this.deps.onChange?.(); };
    Hooks.on("updateActor", (actor, changes) => { if (foundry.utils.hasProperty(changes, `flags.${ID}.payroll`) || foundry.utils.hasProperty(changes, "system.currency")) this.deps.onChange?.(); });
    Hooks.on("createItem", changed);
    Hooks.on("deleteItem", changed);
  }

  get rate() { return Number(this.deps.dollarRate?.()) || 1000; }
  get cashMode() { try { return game.settings.get(ID, "payCheckCashing"); } catch { return "anywhere"; } }

  /** Pay every payday that has come (the GM in charge). Called on every tick of the clock. */
  async runDue() {
    if (!isPrimaryGM()) return;
    if (this.running) { this.again = true; return this.running; }
    this.running = (async () => {
      const paid = [];
      try {
        do {
          this.again = false;
          const now = game.time.worldTime;
          for (const actor of payrollActors()) {
            const jobs = jobsOf(actor);
            if (jobs.some((j) => dueTimes(j, now).times.length)) paid.push(await this.#pay(actor, jobs, (j) => dueTimes(j, now)));
          }
        } while (this.again);
      } finally {
        await this.#tell(paid.filter((p) => p.stubs.length));
      }
    })().catch((err) => console.error(`${ID} | payroll`, err)).finally(() => { this.running = null; });
    return this.running;
  }

  /** Pay one job now, outside its schedule (its next payday stays where it is). */
  async payNow(actor, jobId) {
    if (!game.user.isGM) return;
    const jobs = jobsOf(actor);
    const job = jobs.find((j) => j.id === jobId);
    if (!job) return;
    const paid = await this.#pay(actor, jobs, (j) => (j.id === jobId ? { times: [game.time.worldTime], next: j.next, manual: true } : { times: [], next: j.next }));
    if (paid.stubs.length) await this.#tell([paid]);
  }

  /**
   * The paydays `due(job)` gives, for every job of one character: rolled, deposited, stubbed and
   * written in one go.
   */
  async #pay(actor, jobs, due) {
    const stubs = [], checks = [], home = homeOf(actor);
    let wallet = 0, owed = home.owed;
    for (const job of jobs) {
      const { times, next, manual } = due(job);
      for (const time of times) {
        if (!manual && !inSeason(job, monthAt(time))) continue;
        if (job.left === 0) break;
        // Paid out of turn, a job with paydays of its own leaves the bills and the stories to its next one.
        const extra = manual && job.every > 0;
        const bills = !extra && billJob(jobs, home, monthAt(time))?.id === job.id ? billsOf(actor, job) : [];
        const stub = await this.#payday(actor, job, time, { bills, stories: extra ? [] : job.written });
        if (!extra) job.written = [];
        owed = cents(owed + stub.overdue);
        stubs.push(stub);
        if (stub.paid === "check" && stub.take > 0) checks.push(this.#check(actor, stub));
        wallet += stub.paid === "check" ? stub.cashTotal : stub.total;
        // A "once" bonus is spent; a job with paydays left counts one down.
        job.bonuses = job.bonuses.filter((b) => !stub.used.includes(b.id));
        if (job.left != null) job.left = Math.max(0, job.left - 1);
      }
      if (!manual) job.next = next;
    }
    const update = { [`flags.${ID}.payroll.jobs`]: jobs, [`flags.${ID}.payroll.stubs`]: [...stubs, ...stubsOf(actor)].slice(0, STUBS_KEPT) };
    if (owed !== home.owed) update[`flags.${ID}.payroll.home.owed`] = owed;
    const cur = actor.system?.currency;
    if (wallet > 0 && cur) update["system.currency"] = { ...cur, ...addCopper(cur, Math.round(wallet * this.rate)) };
    await actor.update(update);
    if (checks.length) await actor.createEmbeddedDocuments("Item", checks);
    return { actor, stubs, wallet, noWallet: wallet > 0 && !cur };
  }

  /** The users who hear of a character's money: its owners and the GMs. */
  #whisper(actor) { return game.users.filter((u) => u.isGM || actor.testUserPermission(u, "OWNER")).map((u) => u.id); }

  /** Pay overdue bills from the wallet, all or part. Gives what was paid. */
  async payOverdue(actor, amount) {
    const { owed } = homeOf(actor), cur = actor.system?.currency;
    const paid = cents(Math.min(Number(amount) || 0, owed, cur ? walletDollars(cur, this.rate) : 0));
    if (!(paid > 0)) { ui.notifications.warn("There is no money in the wallet to pay with."); return 0; }
    const wallet = takeFromWallet(cur, paid, this.rate);
    if (!wallet) return 0;
    const left = cents(owed - paid);
    await actor.update({ "system.currency": wallet, [`flags.${ID}.payroll.home.owed`]: left });
    await ChatMessage.create({ content: `<p>${esc(actor.name)} paid ${dollars(paid)} of overdue bills.${left > 0 ? ` ${dollars(left)} is still overdue.` : ""}</p>`, whisper: this.#whisper(actor), speaker: { alias: `Bills: ${actor.name}` } });
    return paid;
  }

  /** What becomes overdue when a job goes: its share of the bills since its last payday, unless another job pays them. */
  overdueIfRemoved(actor, jobId) {
    const jobs = jobsOf(actor), home = homeOf(actor), month = monthAt(game.time.worldTime), job = billJob(jobs, home, month);
    if (job?.id !== jobId || billJob(jobs.filter((j) => j.id !== jobId), home, month)) return 0;
    return cents(billsOf(actor, job, { weeks: weeksSincePay(job, game.time.worldTime) }).reduce((s, b) => s + b.amount, 0));
  }
  async removeJob(actor, jobId) {
    const over = this.overdueIfRemoved(actor, jobId), update = { [`flags.${ID}.payroll.jobs`]: jobsOf(actor).filter((j) => j.id !== jobId) };
    if (over > 0) update[`flags.${ID}.payroll.home.owed`] = cents(homeOf(actor).owed + over);
    await actor.update(update);
  }

  /** Roll a week's story: how long it ran, and what it pays a word. It takes that week's base pay's place. */
  async writeStory(actor, jobId, week) {
    const jobs = jobsOf(actor), job = jobs.find((j) => j.id === jobId);
    if (!job?.stories || !(week >= 0 && week < storyWeeks(job)) || job.written.some((s) => s.week === week)) return null;
    const roll = (key) => { const b = skillBonus(actor, key); return new Roll(`1d20${b ? ` ${b < 0 ? "-" : "+"} ${Math.abs(b)}` : ""}`).evaluate(); };
    const words = await roll(job.stories.wordSkill), rate = await roll(job.stories.paySkill);
    const story = makeStory(job.stories, week, words.total, rate.total);
    job.written.push(story);
    await saveJobs(actor, jobs);
    const names = Object.fromEntries(skillChoices());
    await ChatMessage.create({
      content: `<p>${esc(job.employer || job.title)}: a story of ${story.words.toLocaleString("en-US")} words at ${Math.round(story.rate * 100)}¢ a word pays <b>${dollars(storyPay(story))}</b>.</p>
        <p>Word count${job.stories.wordSkill ? ` (${esc(names[job.stories.wordSkill] ?? job.stories.wordSkill)})` : ""}: ${words.total}. Pay${job.stories.paySkill ? ` (${esc(names[job.stories.paySkill] ?? job.stories.paySkill)})` : ""}: ${rate.total}.</p>`,
      rolls: [words, rate], whisper: this.#whisper(actor), speaker: { alias: actor.name }
    });
    return story;
  }
  async removeStory(actor, jobId, week) {
    const jobs = jobsOf(actor), job = jobs.find((j) => j.id === jobId);
    if (!job) return;
    job.written = job.written.filter((s) => s.week !== week);
    await saveJobs(actor, jobs);
  }

  async #payday(actor, job, time, { bills = [], stories = [] } = {}) {
    let roll = null, rollText = "";
    // A period that is all stories has no base pay to roll for.
    if (job.roll && !(job.stories && stories.length >= storyWeeks(job))) {
      const bonus = skillBonus(actor, job.roll.skill);
      const formula = `${job.roll.formula}${bonus ? ` ${bonus < 0 ? "-" : "+"} ${Math.abs(bonus)}` : ""}`;
      try {
        const r = await new Roll(formula).evaluate();
        roll = r.total;
        rollText = `${job.roll.label || "Payday roll"}: ${formula} = ${r.total}`;
      } catch (err) { console.warn(`${ID} | payroll roll ${formula}`, err); }
    }
    const p = computePay(job, { roll, bills, stories });
    return {
      id: foundry.utils.randomID(), jobId: job.id, title: job.title, employer: job.employer, time, paid: job.paid,
      rollText, band: p.band?.text ?? "", lines: p.lines, taxes: p.taxes, cash: p.cash,
      gross: p.gross, withheld: p.withheld, net: p.net, bills: p.bills.map((b) => ({ label: b.label, amount: b.amount })), billed: p.billed, overdue: p.overdue, take: p.take, cashTotal: p.cashTotal, total: p.total, used: p.used
    };
  }

  /** A paper check for what a stub leaves to take home: an item the character holds until it is cashed. */
  #check(actor, stub) {
    const type = game.system.id === "dnd5e" ? "loot" : (game.documentTypes?.Item ?? []).find((t) => t !== "base") ?? "base";
    const from = stub.employer || stub.title;
    return {
      name: `Paycheck: ${from}, ${dollars(stub.take)}`, type, img: CHECK_ICON,
      system: game.system.id === "dnd5e" ? { description: { value: `<p>Pay to the order of ${esc(actor.name)}: <b>${dollars(stub.take)}</b>, from ${esc(from)}, ${esc(dateLabel(stub.time))}. Cash it from the <b>Finances</b> tab.</p>` }, quantity: 1, weight: { value: 0 } } : {},
      flags: { [ID]: { check: { amount: stub.take, from, stub: stub.id, time: stub.time, payee: actor.id } } }
    };
  }

  /**
   * One card for everyone paid: a line a character, opening to their pay stubs. A later payday on the
   * same game day joins the card while it is still near the end of the chat.
   */
  async #tell(paid) {
    if (!paid.length) return;
    const html = paid.map(({ actor, stubs, wallet, noWallet }) => `<details class="kgc-pay-who" data-actor="${esc(actor.id)}"><summary><span>${esc(actor.name)}</span><b>${dollars(stubs.reduce((s, x) => s + takeOf(x) + (x.cashTotal ?? 0), 0))}</b></summary>${stubs.map((s) => stubHtml(s)).join("")}
      ${wallet > 0 ? `<p class="kgc-stub-note"><i class="fa-solid fa-wallet"></i> ${dollars(wallet)} ${noWallet ? "in cash (this system has no wallet: note it down)" : "into the wallet"}</p>` : ""}</details>`).join("");
    const whisper = [...new Set(paid.flatMap(({ actor }) => this.#whisper(actor)))], day = Math.floor(game.time.worldTime / DAY);
    const card = game.messages?.contents?.slice(-10).findLast((m) => m.isAuthor && m.flags?.[ID]?.payday?.day === day);
    if (card) return card.update({ content: card.content + html, whisper: [...new Set([...card.whisper, ...whisper])] });
    await ChatMessage.create({ content: html, whisper, speaker: { alias: `Payday, ${dateLabel(game.time.worldTime)}` }, flags: { [ID]: { payday: { day } } } });
  }

  /* -------- Cashing checks -------- */

  /** Cash a check this user holds: at once, or asking the GM, by the setting. */
  async cash(item) {
    const check = item?.flags?.[ID]?.check;
    if (!check) return;
    if (this.cashMode === "gm" && !game.user.isGM) {
      if (!game.users.activeGM) return ui.notifications.warn("A GM has to be here to cash a check.");
      game.socket.emit(SOCKET, { action: "payroll", op: "cash", userId: game.user.id, uuid: item.uuid });
      return ui.notifications.info(`You hand over the ${dollars(check.amount)} check. The GM decides.`);
    }
    return this.#deposit(item);
  }

  async #deposit(item) {
    const actor = item.parent, check = item.flags[ID].check, cur = actor?.system?.currency;
    if (!actor) return;
    if (cur) await actor.update({ "system.currency": { ...cur, ...addCopper(cur, Math.round(cents(check.amount) * this.rate)) } });
    await item.delete();
    ui.notifications.info(`${actor.name} cashed ${dollars(check.amount)}${cur ? "" : " (no wallet in this system: note it down)"}.`);
    return true;
  }

  async #askToCash(msg) {
    const item = await fromUuid(msg.uuid), user = game.users.get(msg.userId);
    const check = item?.flags?.[ID]?.check;
    if (!check) return;
    const ok = await foundry.applications.api.DialogV2.confirm({
      window: { title: "Cash a check" },
      content: `<p><b>${esc(user?.name)}</b> wants to cash <b>${esc(item.parent?.name)}</b>'s check from ${esc(check.from)} for <b>${dollars(check.amount)}</b>.</p><p>At a bank, with ID? A check casher takes a cut; a bar might not take it at all.</p>`,
      yes: { label: "Cash it" }, no: { label: "Not here" }
    });
    if (ok) await this.#deposit(item);
    game.socket.emit(SOCKET, { action: "payroll", op: "notice", userId: msg.userId, text: ok ? `Your ${dollars(check.amount)} check was cashed.` : "They won't cash your check here." });
  }
}

/** One pay stub, as the chat and the windows show it. */
export function stubHtml(s) {
  const row = (l, a, cls = "") => `<tr class="${cls}"><td>${esc(l)}</td><td>${dollars(a)}</td></tr>`;
  const bills = s.bills ?? [];
  return `<div class="kgc-stub"><header><b>${esc(s.employer || s.title)}</b><span>${esc(dateLabel(s.time))}</span></header>
    ${s.employer ? `<div class="kgc-stub-job">${esc(s.title)}</div>` : ""}
    ${s.rollText ? `<div class="kgc-stub-roll"><i class="fa-solid fa-dice"></i> ${esc(s.rollText)}</div>` : ""}
    <table>${s.lines.map((l) => row(l.label, l.amount)).join("")}
      ${s.taxes.length || bills.length ? row("Gross pay", s.gross, "sum") : ""}${s.taxes.map((t) => row(t.label, t.amount, "tax")).join("")}${bills.map((b) => row(b.label, -b.amount, "tax")).join("")}
      ${s.overdue > 0 ? row("Not covered, now overdue", s.overdue, "tax") : ""}
      ${row(`Take-home, ${s.paid === "check" ? "by check" : "in cash"}`, takeOf(s), "net")}
      ${s.cash.map((c) => row(`${c.label} (cash, on the side)`, c.amount, "side")).join("")}</table></div>`;
}
