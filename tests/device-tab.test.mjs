import test from "node:test";
import assert from "node:assert/strict";
import { fit } from "../scripts/device-tab.mjs";

test("the tab takes the chosen side, and the other when only that has room", () => {
  assert.deepEqual(fit(false, { left: 300, right: 300 }, true), { edge: "right", shift: 0, covers: false });
  assert.deepEqual(fit(true, { left: 300, right: 300 }, true), { edge: "left", shift: 0, covers: false });
  assert.deepEqual(fit(false, { left: 300, right: 10 }, false), { edge: "left", shift: 0, covers: false });
  assert.deepEqual(fit(false, { left: 50, right: 10 }, false), { edge: "left", shift: 0, covers: false });
});

test("with no room, the tab slides over the sheet instead of off screen", () => {
  assert.deepEqual(fit(false, { left: 0, right: 0 }, false), { edge: "right", shift: 34, covers: true });
  assert.deepEqual(fit(false, { left: 0, right: 100 }, false), { edge: "right", shift: 0, covers: false });
  assert.deepEqual(fit(false, { left: 0, right: 100 }, true), { edge: "right", shift: 180, covers: false });
});
