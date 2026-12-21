// A store's shop: its actor, run by Peddler or by Item Piles, whichever that actor is set up in.
// With both, Peddler's opens (a world moving its shops over keeps the old Item Piles data on them).
//
// Peddler's documented API (wiki.3deathsaves.com/peddler/api-and-hooks): getShopConfig(actor) is
// null when the actor is not a shop; openShop({ shopUuid }) opens it for this user, null when
// entry is refused. Peddler picks the buyer itself: the player's assigned character first.

import { isMerchant, itemPiles } from "./bank.mjs";

/** Peddler's API, or null when it is off or not ready yet. */
export function peddler() {
  const mod = game.modules.get("peddler");
  const api = mod?.active ? mod.api ?? globalThis.Peddler : null;
  return typeof api?.openShop === "function" && typeof api.getShopConfig === "function" ? api : null;
}

/** What runs this actor's shop: "peddler", "item-piles", or null when it is no shop here. */
export function shopKind(actor) {
  if (actor?.documentName !== "Actor") return null;
  try { if (peddler()?.getShopConfig(actor)) return "peddler"; } catch (err) { console.warn("kg-cities | Peddler shop", err); }
  return itemPiles() && isMerchant(actor) ? "item-piles" : null;
}

/** A point of interest's shop actor, or null when it has none that opens. */
export function shopActorOf(lm) {
  if (!lm?.chainActor) return null;
  const actor = fromUuidSync(lm.chainActor, { strict: false });
  return shopKind(actor) ? actor : null;
}

/** Open a shop for this user; buyer: their character there (Item Piles; Peddler picks its own). */
export async function openShop(actor, buyer = null) {
  if (shopKind(actor) === "peddler") return peddler().openShop({ shopUuid: actor.uuid });
  return itemPiles().renderItemPileInterface(actor, buyer ? { inspectingTarget: buyer } : {});
}
