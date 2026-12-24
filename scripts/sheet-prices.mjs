// Item prices on Tidy 5e's sheets, in dollars and cents: "10 Quarters" reads "$2.50".
// The world's coins say what they are worth (CONFIG.DND5E.currencies, set by Custom D&D 5e): one
// of them has to be a dollar, or prices are left as they are. Only the display changes.
//
// Tidy draws its prices with Svelte, which keeps hold of its text nodes and redraws them without
// a hook. So its text is left alone: the dollars go in an attribute that cities.css shows in
// its place, and an observer on each sheet keeps them right.

import { formatDollars } from "./money.mjs";

/** The coin that is a dollar, by its name; null when the world has none. */
export function dollarCoin(currencies = {}) {
  const isDollar = (s) => /^(us )?dollars?$/i.test(String(s ?? "").trim());
  return Object.values(currencies).find((c) => (isDollar(c?.label) || isDollar(c?.abbreviation)) && Number(c.conversion) > 0) ?? null;
}

/** An item's price ({ value, denomination }) as "$2.50", or null when it cannot be told in dollars. */
export function priceInDollars(price, currencies = {}) {
  const dollar = dollarCoin(currencies), perUnit = Number(currencies[price?.denomination]?.conversion);
  const value = Number(price?.value ?? 0);
  if (!dollar || !(perUnit > 0) || !Number.isFinite(value)) return null;
  // Conversions are coins to the same amount: 1 dollar, 4 quarters, 100 pennies.
  return formatDollars(Math.round(value * Number(dollar.conversion) / perUnit * 100 + 1e-6) / 100);
}

/** The item a price on this sheet belongs to: its row's, else the sheet's own. */
function itemAt(el, doc) {
  const id = el.closest("[data-item-id]")?.dataset.itemId;
  if (doc.documentName === "Actor") return doc.items.get(id);
  if (!id || id === doc.id) return doc;
  return doc.type === "container" ? doc.system.getContainedItem?.(id) : null;
}

function draw(root, doc) {
  for (const number of root.querySelectorAll(".item-price > .item-price-number")) {
    // Tidy shows "?" for an unidentified item's price: it stays secret.
    const secret = number.firstElementChild?.textContent.trim() === "?";
    const text = secret ? null : priceInDollars(itemAt(number, doc)?.system?.price, CONFIG.DND5E.currencies);
    if (!text) { delete number.dataset.kgcPrice; continue; }
    if (number.dataset.kgcPrice !== text) number.dataset.kgcPrice = text;
    const box = number.parentElement;
    if (box.dataset.tooltip && box.dataset.tooltip !== text) box.dataset.tooltip = text;
  }
}

/** Call once, before any sheet opens. */
export function registerSheetPrices() {
  const watched = new WeakSet();
  Hooks.on("renderApplicationV2", (app) => {
    const doc = app?.document, root = app?.element;
    if (!(root instanceof HTMLElement) || !["Actor", "Item"].includes(doc?.documentName)) return;
    if (!game.modules.get("tidy5e-sheet")?.active || !dollarCoin(CONFIG.DND5E?.currencies)) return;
    draw(root, doc);
    if (watched.has(root)) return;
    watched.add(root);
    new MutationObserver(() => draw(root, app.document)).observe(root, { childList: true, characterData: true, subtree: true });
  });
}