import test from "node:test";
import assert from "node:assert/strict";
import { dollarCoin, priceInDollars } from "../scripts/sheet-prices.mjs";

// The Boston world's coins (Custom D&D 5e).
const BOSTON = {
  pp: { label: "Dollar", abbreviation: "Dollars", conversion: 1 }, gp: { label: "Quarter", abbreviation: "Quarters", conversion: 4 },
  ep: { label: "Dime", abbreviation: "Dimes", conversion: 10 }, sp: { label: "Nickle", abbreviation: "Nickles", conversion: 20 },
  cp: { label: "Penny", abbreviation: "Pennies", conversion: 100 }
};
const is = (value, denomination, text, coins = BOSTON) => assert.equal(priceInDollars({ value, denomination }, coins), text);

test("coins read as dollars and cents", () => {
  is(10, "gp", "$2.50");
  is(8, "pp", "$8.00");
  is(5, "sp", "$0.25");
  is(1999, "sp", "$99.95");
  is(4399, "sp", "$219.95");
  is(299, "cp", "$2.99");
  is(7, "ep", "$0.70");
  is(0, "gp", "$0.00");
  is(30000, "sp", "$1,500.00");
});

test("the dollar need not be the coin the others are counted from", () => {
  const byQuarter = { pp: { label: "Dollar", conversion: 0.25 }, gp: { label: "Quarter", conversion: 1 }, cp: { label: "Penny", conversion: 25 } };
  is(10, "gp", "$2.50", byQuarter);
  is(299, "cp", "$2.99", byQuarter);
});

test("no dollar coin, an unknown coin or no price: left alone", () => {
  const fantasy = { gp: { label: "Gold", abbreviation: "gp", conversion: 1 }, cp: { label: "Copper", abbreviation: "cp", conversion: 100 } };
  assert.equal(dollarCoin(fantasy), null);
  is(5, "gp", null, fantasy);
  is(5, "xx", null);
  assert.equal(priceInDollars(undefined, BOSTON), null);
});