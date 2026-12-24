// Money in the sheets' coins, which are US coins: pp a dollar, gp a quarter, ep a dime, sp a nickel,
// cp a penny. Values are in thousandths of a dollar (called copper in this code), as KG Transit
// counts them when KG Cities runs (its fare.mjs), so cab and train fares agree. Pure: no Foundry.

export const COINS = [
  { key: "pp", value: 1000, label: "pp" },
  { key: "gp", value: 250, label: "gp" },
  { key: "ep", value: 100, label: "ep" },
  { key: "sp", value: 50, label: "sp" },
  { key: "cp", value: 10, label: "cp" }
];

export function walletValue(currency = {}) {
  return COINS.reduce((sum, coin) => sum + Math.max(0, Math.floor(Number(currency[coin.key]) || 0)) * coin.value, 0);
}

/** "$7.22", with thousands separated. */
export const formatDollars = (d) => `$${Math.max(0, Number(d) || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** An amount in copper, always shown in dollars at `rate` copper per dollar (1000 by default). */
export const formatMoney = (copper, rate = 1000) => formatDollars((Number(copper) || 0) / (Number(rate) || 1000));

function makeChange(copper) {
  const coins = {};
  let left = copper;
  for (const coin of COINS) { coins[coin.key] = Math.floor(left / coin.value); left -= coins[coin.key] * coin.value; }
  return coins;
}

/** A wallet with `copper` more in it, in the fewest coins (a paycheck cashed). */
export function addCopper(currency, copper) {
  const add = makeChange(Math.max(0, Math.round(Number(copper) || 0)));
  return Object.fromEntries(COINS.map((c) => [c.key, Math.max(0, Math.floor(Number(currency?.[c.key]) || 0)) + add[c.key]]));
}

/**
 * Pay `price` (copper) from a wallet: exactly when the coins allow, else overpaying as little as
 * possible and taking change; among equal amounts, the fewest coins. { paid, change, after } or
 * null when the wallet is short.
 */
export function pay(currency, price) {
  price = Math.round(price / 10) * 10; // A penny is the smallest coin.
  const have = Object.fromEntries(COINS.map((c) => [c.key, Math.max(0, Math.floor(Number(currency?.[c.key]) || 0))]));
  if (price <= 0) return { paid: makeChange(0), change: makeChange(0), after: have };
  if (walletValue(have) < price) return null;
  const limit = price + COINS[0].value - 1;
  let best = new Array(limit + 1).fill(null);
  best[0] = { count: 0, used: makeChange(0) };
  for (const coin of COINS) {
    const next = best.slice();
    const most = Math.min(have[coin.key], Math.ceil(limit / coin.value));
    for (let amount = 0; amount <= limit; amount++) {
      if (!best[amount]) continue;
      for (let n = 1; n <= most; n++) {
        const total = amount + n * coin.value;
        if (total > limit) break;
        const count = best[amount].count + n;
        if (!next[total] || count < next[total].count) next[total] = { count, used: { ...best[amount].used, [coin.key]: n } };
      }
    }
    best = next;
  }
  let amount = price;
  while (!best[amount]) amount++;
  const paid = best[amount].used, change = makeChange(amount - price);
  return { paid, change, after: Object.fromEntries(COINS.map((c) => [c.key, have[c.key] - paid[c.key] + change[c.key]])) };
}
