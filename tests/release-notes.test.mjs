import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { releaseNotes } from "../tools/release-notes.mjs";

const LOG = "# Log\r\n\r\n## 1.2.10 (beta)\r\n\r\n- Ten.\r\n\r\n## 1.2.1\r\n\r\n- One.\r\n";

test("release notes are that version's entry only, without its heading", () => {
  assert.equal(releaseNotes(LOG, "1.2.10"), "- Ten.");
  assert.equal(releaseNotes(LOG, "1.2.1"), "- One.");
  assert.equal(releaseNotes(LOG, "1.2"), "");
});

test("the current version has notes for Changelogger", () => {
  const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
  assert.ok(releaseNotes(read("CHANGELOG.md"), JSON.parse(read("module.json")).version));
});
