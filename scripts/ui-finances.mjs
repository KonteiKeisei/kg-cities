// Finances: a character's next payday and how it adds up, their bills, overdue bills to pay, stories
// to roll, the last pay stub and the ones before it. A tab on Tidy 5e's character sheet, and the
// same panel in a window for tables without Tidy. The GM's Payroll borrows its parts.

import { DAY, billWeeks, dollars, inSeason, storyPay, weekly, weeksOf } from "./payroll-core.mjs";
import { billsOf, checksOf, dateLabel, homeOf, isListed, isPlayerCharacter, jobsOf, monthAt, monthList, nextPay, paysBills, storyPeriod, stubHtml, stubsOf, takeOf } from "./payroll.mjs";
import { walletDollars } from "./bank-core.mjs";

const ID = "kg-cities";
const TAB = "kgc-finances";
const esc = (s) => foundry.utils.escapeHTML(String(s ?? ""));
const row = (l, a, cls = "") => `<div class="kf-row ${cls}"><span>${esc(l)}</span><b>${dollars(a)}</b></div>`;
const card = (html) => `<div class="kf-card">${html}</div>`;
const none = (text) => card(`<p class="kf-none">${text}</p>`);
const section = (title, html) => `<section><h4 class="kf-title">${title}</h4>${html}</section>`;

/** "Today", "Tomorrow", "In 3 days", by the calendar's days. */
export function daysAway(t, now = game.time.worldTime) {
  const d = Math.floor(t / DAY) - Math.floor(now / DAY);
  return d <= 0 ? "Today" : d === 1 ? "Tomorrow" : `In ${d} days`;
}
const EVERY = { 7: "Weekly", 14: "Every two weeks", 30: "Monthly" };
export const everyLabel = (job) => (job.every > 0 ? EVERY[job.every] ?? `Every ${job.every} days` : "No set payday");
/** Why a job has no payday to show, or "" when it has one. */
export function noPayday(job) {
  if (!job.active) return "On hold.";
  if (job.left === 0) return "No paydays left.";
  if (!(job.every > 0)) return "No set payday. The GM pays this job.";
  if (!Number.isFinite(job.next)) return "No payday set.";
  return inSeason(job, monthAt(job.next)) ? "" : `Out of season until ${monthList()[job.season.from] ?? "next season"}.`;
}

/** How a paycheck adds up: pay, taxes, bills, take-home. p: what computePay gives. */
export function ledgerHtml(p, label = "Take-home") {
  const taxes = p.taxes.filter((t) => t.key !== "dues").reduce((s, t) => s + t.amount, 0), dues = p.taxes.find((t) => t.key === "dues");
  return `${p.lines.map((l) => row(l.label, l.amount)).join("")}${taxes ? row("Taxes", taxes) : ""}${dues ? row("Union dues", dues.amount) : ""}${p.billed ? row("Bills", -p.billed) : ""}${p.overdue ? row("Not covered, becomes overdue", p.overdue, "kf-bad") : ""}${row(label, p.take, "kf-total")}${p.cashTotal ? row("Cash on the side", p.cashTotal) : ""}`;
}
/** How much of a month's bills each of a job's paychecks pays. */
export function shareText(job) {
  const w = billWeeks(job), part = { 1: "a quarter", 2: "half", 4: "all" }[w];
  return part ? `Each paycheck pays ${part} of each monthly bill.` : `Each paycheck pays ${job.every} days of bills. A month of bills is 28 days.`;
}
export function billsTable(bills, job) {
  return `<table class="kf-table"><thead><tr><th>Bill</th><th class="kf-num">Full amount</th><th class="kf-num">Each paycheck</th></tr></thead><tbody>${bills.map((b) => `<tr><td>${esc(b.label)}</td><td class="kf-num">${dollars(b.full)} a ${b.per}</td><td class="kf-num">${dollars(b.amount)}</td></tr>`).join("")}
    <tr class="kf-sum"><td colspan="2">Total</td><td class="kf-num">${dollars(bills.reduce((s, b) => s + b.amount, 0))}</td></tr></tbody></table>${bills.some((b) => b.per === "month") ? `<p class="kf-dim">${shareText(job)}</p>` : ""}`;
}
/** A job's stories for the paycheck under way, a week to a line. gm: may take one back. */
export function storiesHtml(job, { gm = false } = {}) {
  if (!job.stories || !job.active || job.left === 0) return "";
  const base = (weekly(job) * weeksOf(job)) / Math.max(1, storyPeriod(job).length);
  return card(storyPeriod(job).map(({ week, from, to, story }) => `<div class="kf-week"><div><b>${from == null ? "This week" : `${esc(dateLabel(from, { short: true }))} to ${esc(dateLabel(to, { short: true }))}`}</b><br>${story
    ? `Word count roll ${story.wordRoll}: ${story.words.toLocaleString("en-US")} words. Pay roll ${story.payRoll}: ${Math.round(story.rate * 100)}¢ a word.<br>The story pays <b>${dollars(storyPay(story))}</b>. It replaces ${dollars(base)} base pay.`
    : `No story. Base pay is ${dollars(base)}.`}</div>${story ? (gm ? `<button type="button" class="kf-btn btn small" data-fin="story-remove" data-job="${esc(job.id)}" data-week="${week}">Remove</button>` : "")
    : `<button type="button" class="kf-btn btn small" data-fin="story" data-job="${esc(job.id)}" data-week="${week}">Roll story</button>`}</div>`).join(""));
}

/** The whole panel for one character. open: the history stub shown in full. */
export function financesHtml(actor, { rate = 1000, open = null } = {}) {
  const jobs = jobsOf(actor), stubs = stubsOf(actor), last = stubs[0], held = new Map(checksOf(actor).map((i) => [i.flags[ID].check.stub, i]));
  const cur = actor.system?.currency, wallet = cur ? walletDollars(cur, rate) : null, { owed } = homeOf(actor);
  // The jobs with a payday first, soonest first.
  const list = jobs.map((job) => ({ job, why: noPayday(job) })).sort((a, b) => !!a.why - !!b.why || (a.job.next ?? 0) - (b.job.next ?? 0));
  const cashBtn = (s) => (held.has(s.id) ? `<button type="button" class="kf-btn" data-fin="cash" data-uuid="${esc(held.get(s.id).uuid)}">Cash check</button>` : "");
  const paid = (s) => (s.paid !== "check" ? "Paid in cash" : !(takeOf(s) > 0) ? "Nothing left after bills" : held.has(s.id) ? "Check not cashed" : "Check cashed");

  const overdue = owed > 0 ? section("Overdue bills", card(`${row("You owe", owed, "kf-bad")}${wallet == null ? "" : `${row("In your wallet", wallet)}
    <div class="kf-pay"><label>Amount <input type="number" min="0.01" step="0.01" max="${Math.min(wallet, owed)}" value="${Math.min(wallet, owed).toFixed(2)}" data-keep="amount" data-was="${owed}/${wallet}"></label><button type="button" class="kf-btn" data-fin="pay" ${wallet > 0 ? "" : "disabled"}>Pay</button></div>`}`)) : "";
  const paydays = list.map(({ job, why }) => {
    const name = `<div class="kf-dim">${esc(job.title)}${job.employer ? `, ${esc(job.employer)}` : ""}</div>`;
    if (why) return `<div class="kf-job">${name}<div>${esc(why)}</div></div>`;
    const p = nextPay(actor, job);
    return `<div class="kf-job"><div class="kf-date">${esc(dateLabel(job.next))}</div><div>${daysAway(job.next)}</div><div class="kf-take">${job.roll ? "About " : ""}${dollars(p.take)}</div><div>Take-home, ${job.paid === "check" ? "by check" : "in cash"}</div>${name}${job.roll ? `<div class="kf-dim">A payday roll changes the amount.</div>` : ""}</div>`;
  }).join("");
  const adds = list.filter((x) => !x.why || (x.job.active && !(x.job.every > 0) && x.job.left !== 0)).map(({ job }) => `<div class="kf-job">${list.length > 1 ? `<div class="kf-dim">${esc(job.title)}</div>` : ""}${ledgerHtml(nextPay(actor, job))}</div>`).join("");
  const stories = jobs.map((j) => storiesHtml(j)).join("");
  const payer = jobs.find((j) => paysBills(actor, j)), bills = payer ? billsOf(actor, payer) : [];
  const billsPart = !payer ? none(`No job, so no ${owed > 0 ? "new " : ""}bills are due.`) : bills.length ? billsTable(bills, payer) : none("No bills.");
  const past = stubs.slice(1);
  // Three stacks, laid out by the panel's width: pay, the last stub, then stories, bills and history.
  return `<div class="kf-grid"><div class="kf-pays">${overdue}${section("Next payday", list.length ? card(paydays) : none("You have no job."))}${adds ? section("How it adds up", card(adds)) : ""}</div>
    ${last ? `<div class="kf-last">${section("Last pay stub", `${stubHtml(last)}<div class="kf-status"><span>${paid(last)}</span>${cashBtn(last)}</div>`)}</div>` : ""}
    <div class="kf-rest">${stories ? section("Stories for this paycheck", stories) : ""}${section("Bills", billsPart)}${past.length ? section("Pay history", `<table class="kf-table"><thead><tr><th>Date</th><th>From</th><th class="kf-num kf-opt">Gross</th><th class="kf-num kf-opt">Taxes</th><th class="kf-num kf-opt">Bills</th><th class="kf-num">Take-home</th></tr></thead><tbody>${past.map((s) => `<tr><td><button type="button" class="kf-link" data-fin="open" data-id="${esc(s.id)}" aria-expanded="${open === s.id}">${esc(dateLabel(s.time, { short: true }))}</button></td><td>${esc(s.employer || s.title)}</td><td class="kf-num kf-opt">${dollars(s.gross)}</td><td class="kf-num kf-opt">${dollars(s.withheld)}</td><td class="kf-num kf-opt">${dollars(-(s.billed ?? 0))}</td><td class="kf-num"><b>${dollars(takeOf(s))}</b>${cashBtn(s)}</td></tr>${open === s.id ? `<tr class="kf-open"><td colspan="6">${stubHtml(s)}</td></tr>` : ""}`).join("")}</tbody></table>`) : ""}</div></div>`;
}

/** Does this user get a Finances tab for the actor? */
const hasFinances = (actor) => !!actor?.isOwner && (isPlayerCharacter(actor) || isListed(actor));

export class Finances {
  /** deps: payroll, dollarRate() (copper a dollar). */
  constructor({ payroll, dollarRate }) {
    this.payroll = payroll;
    this.dollarRate = dollarRate;
    this.roots = new Map(); // element -> actor
    this.open = new Map(); // actor id -> the history stub shown
    this.tab = false; // Tidy has the tab: players need no button
  }

  /** Draw the panel into an element, and keep it up to date while it is on the page. */
  mount(root, actor) {
    if (!root.kgcBound) {
      root.kgcBound = true;
      root.addEventListener("click", (e) => this.#click(e, root));
      // What is typed here is not the sheet's: it must not save the actor, and Enter pays.
      for (const type of ["change", "input", "submit"]) root.addEventListener(type, (e) => e.stopPropagation());
      root.addEventListener("keydown", (e) => {
        if (e.key !== "Enter" || !e.target.matches("input")) return;
        e.preventDefault(); e.stopPropagation();
        root.querySelector('[data-fin="pay"]')?.click();
      });
    }
    this.roots.set(root, actor);
    this.#draw(root);
  }

  refresh() {
    for (const root of [...this.roots.keys()]) root.isConnected ? this.#draw(root) : this.roots.delete(root);
  }

  #draw(root) {
    const actor = this.roots.get(root), was = root.querySelector('[data-keep="amount"]');
    const kept = was && { value: was.value, was: was.dataset.was, focus: document.activeElement === was };
    root.innerHTML = financesHtml(actor, { rate: Number(this.dollarRate()) || 1000, open: this.open.get(actor.id) ?? null });
    // A half-typed amount stays, unless the wallet or the debt changed under it.
    const now = root.querySelector('[data-keep="amount"]');
    if (kept && now && kept.was === now.dataset.was) { now.value = kept.value; if (kept.focus) now.focus(); }
  }

  async #click(e, root) {
    const el = e.target.closest("[data-fin]"), actor = this.roots.get(root);
    if (!el || !actor || el.disabled) return;
    e.preventDefault(); e.stopPropagation();
    const act = el.dataset.fin;
    if (act === "open") {
      this.open.set(actor.id, this.open.get(actor.id) === el.dataset.id ? null : el.dataset.id);
      return this.#draw(root);
    }
    el.disabled = true;
    try {
      if (act === "cash") { const item = await fromUuid(el.dataset.uuid); if (item) await this.payroll.cash(item); }
      if (act === "pay") await this.payroll.payOverdue(actor, root.querySelector('[data-keep="amount"]')?.value);
      if (act === "story") await this.payroll.writeStory(actor, el.dataset.job, Number(el.dataset.week));
    } catch (err) {
      console.error(`${ID} | finances`, err);
      ui.notifications.error(err.message);
    }
    if (root.isConnected) this.#draw(root);
  }

  /** The tab on Tidy 5e's character sheets. Call before Tidy is ready (init). */
  registerTidy() {
    Hooks.once("tidy5e-sheet.ready", (api) => {
      try {
        api.registerCharacterTab(new api.models.HtmlTab({
          title: "Finances", tabId: TAB, iconClass: "fa-solid fa-money-check-dollar",
          html: '<div class="kgc-finances kgc-fin-tidy"></div>',
          enabled: (context) => hasFinances(context?.actor ?? context?.document),
          onRender: (params) => {
            const actor = params.app?.actor ?? params.app?.document ?? params.data?.actor;
            const root = params.tabContentsElement?.querySelector?.(".kgc-finances") ?? params.element?.querySelector?.(".kgc-fin-tidy");
            if (actor && root && hasFinances(actor)) this.mount(root, actor);
          }
        }), { layout: "all" });
        this.tab = true;
        // The players' button goes, now that the tab is there.
        if (!game.user?.isGM) globalThis.ui?.controls?.render?.({ reset: true });
      } catch (err) {
        console.error(`${ID} | the Finances tab could not be added to Tidy 5e`, err);
      }
    });
  }
}
