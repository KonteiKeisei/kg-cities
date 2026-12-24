# Work log

Shared between Claude Code and Codex. Newest entry at the top.
Read this before you edit. Add an entry before you start, and update it when you finish.

## 2026-12-24 08:58 | Claude | done
Task: Commit, push and release 0.18.12 (the user asked).
Files: WORKLOG.md, git and GitHub only
Result: One commit with everything in the 0.18.12 zip since 0.18.10 (0.18.11 was never released), released as v0.18.12 with KG Transit v4.11.0.
Left: Not run in Foundry. Not committed: tools/console/, tools/mockups/comms-icons.html, tools/mockups/device-tab.html, .claude/, unsleeping-pagers/. The live server still needs the update.

## 2026-12-24 08:54 | Claude | done
Task: With KG Cities, sheet coins are US money: pp $1, gp $0.25, ep $0.10, sp $0.05, cp $0.01 (KG Cities, KG Transit and KG Refuge together).
Files: scripts/money.mjs, scripts/travel.mjs, scripts/currency-expressions.mjs (comment), tests/, README.md, CHANGELOG.md, module.json, dist/
Result: Built dist/kg-cities-0.18.12.zip. 175/175 tests pass. dollarRate setting removed, a dollar is 1000 in money.mjs. Must match the US table in KG Transit's fare.mjs.
Left: Not run in Foundry, installed, committed, pushed or released. Also still uncommitted: 0.18.11's comms changes. Release together with KG Transit 4.11.0.

## 2026-12-24 08:50 | Claude | done
Task: Build 0.18.11: comms badges drawn above the group's portraits and ring.
Files: scripts/comms.mjs, scripts/ui-party.mjs, tests/comms.test.mjs, CHANGELOG.md, module.json, dist/, installed kg-cities
Result: Built dist/kg-cities-0.18.11.zip and installed it locally. 175/175 tests pass.
Left: Not checked on screen (local Foundry was closed). Not committed, pushed or released.

## 2026-12-24 07:41 | Claude | done
Task: Commit, push and release 0.18.10 (the user asked).
Files: WORKLOG.md, git and GitHub only
Result: One commit with everything in the 0.18.10 zip since 0.18.9, released as v0.18.10.
Left: Not committed: tools/console/, tools/mockups/comms-icons.html, tools/mockups/device-tab.html, .claude/, unsleeping-pagers/. The live server still needs the update.

## 2026-12-24 04:58 | Claude | done
Task: Build 0.18.10: comms badges on tokens and groups, Is light source and Is communication device in Power Config, pagers on a battery. Night vision goggles gave no vision.
Files: scripts/comms.mjs (new), scripts/power.mjs, scripts/power-config.mjs, scripts/main.mjs, scripts/ui-party.mjs, styles/cities.css, tests/, CHANGELOG.md, README.md, module.json, tools/console/nvg-fix.js and nvg-check.js (new), dist/, installed kg-cities
Result: Built dist/kg-cities-0.18.10.zip and installed it locally. 174/174 tests pass, checked in local Foundry. Goggles: a powered device linked to an activity skipped the activity's own effects; it now applies them while on.
Left: Not committed, pushed or released. Not checked from a player's own client. Pages still reach a pager without a battery.

## 2026-12-24 04:36 | Claude | done
Task: Mock up comms icons on tokens (short range radios, long range pagers, group totals). No module code.
Files: tools/mockups/comms-icons.html (new)
Result: Interactive mockup: effect icons or badges, group totals, and Is light source / Is communication device in Power Config.
Left: The user picks a look. Pagers have no battery settings yet. Nothing built in the module, not committed.

## 2026-12-24 04:18 | Claude | done
Task: Commit, push and release 0.18.9 (the user asked).
Files: WORKLOG.md, git and GitHub only
Result: One commit with everything in the 0.18.9 zip since 0.18.8, released as v0.18.9.
Left: Not committed: tools/console/, tools/mockups/device-tab.html, .claude/, unsleeping-pagers/. The live server still needs the update.

## 2026-12-24 04:08 | Claude | done
Task: Build 0.18.9: Radio Shack stock from the Salty-Custom compendium, linked for CAT; CAT updates keep shop sections and power; Devices panel as tall as its handle. Console scripts.
Files: scripts/radioshack.mjs, scripts/device-tab.mjs, scripts/power.mjs, scripts/power-config.mjs, tests/power.test.mjs, tests/radioshack.test.mjs, CHANGELOG.md, module.json, tools/console/, dist/, installed kg-cities
Result: Built dist/kg-cities-0.18.9.zip and installed it locally. 168/168 tests pass. tools/console/shop-link.js (new) gives pharmacy and Radio Shack items a CAT source and a low version. compendium-fix.js now raises the version of every item it changes. CAT's mass apply checked locally on a temporary shop.
Left: Not committed, pushed or released. The user runs both scripts on the live server.

## 2026-12-24 04:05 | Claude | done
Task: More corrections in the shared-ddb.salty-custom script (the user asked).
Files: tools/console/compendium-fix.js
Result: Also sets missing CAT sources, MX-991 to 2 D cells and 20 ft bright, searchlight to 3 cells, boombox on D cells, and deletes two duplicates. Tested on all 429 exported items in a temporary compendium: 423 changed, 2 deleted.
Left: The user runs it on the live server. scripts/radioshack.mjs still says C batteries for the boombox, and power.mjs does not know the six new devices by name. Not committed.

## 2026-12-24 03:59 | Claude | done
Task: Review the user's export of shared-ddb.salty-custom and write a correction script.
Files: tools/console/compendium-fix.js (new; not shipped)
Result: Fills missing CAT versions (49 in the export) and power settings for five battery devices. Preview unless APPLY is true. Tested in a temporary compendium.
Left: The user checks the cell counts, then runs it on the live server. Not committed, nor is this entry.

## 2026-12-24 03:57 | Claude | done
Task: Commit, push and release 0.18.8 (the user asked).
Files: WORKLOG.md, git and GitHub only
Result: One commit with everything in the 0.18.8 zip since 0.18.1, including Codex's battery power (0.18.2, 0.18.4), released as v0.18.8.
Left: Not committed: tools/mockups/device-tab.html (has a sheet screenshot), tools/console/, .claude/, unsleeping-pagers/. The live server still needs the update.

## 2026-12-24 03:52 | Claude | done
Task: Build 0.18.8: Devices tab on the side of the Tidy sheet replaces the header box.
Files: scripts/device-tab.mjs (new), scripts/power.mjs, styles/cities.css, tests/device-tab.test.mjs (new), CHANGELOG.md, README.md, module.json, dist/, installed kg-cities
Result: Tab hangs off the sheet, opens and closes with a slide, drags along either side when unlocked, spot saved per user, flips or shifts at screen edges. Classes are kgc-gear-* (kgc-device is the phones). 166/166 tests pass, checked in local Foundry as a GM. Built dist/kg-cities-0.18.8.zip and installed it locally.
Left: Not tried as a player. The local server on 30001 has run since 0.18.4 and needs a restart to report the new version. Not committed, pushed or released (0.18.2 to 0.18.8).

## 2026-12-24 03:39 | Claude | done
Task: Build 0.18.7: Power Config keeps unsaved edits when the item sheet redraws (a CAT version save reset the light).
Files: scripts/power-config.mjs, scripts/power.mjs, tests/power.test.mjs, CHANGELOG.md, module.json, dist/, installed kg-cities
Result: Unsaved Power Config edits survive a sheet redraw. CAT source changes and updates keep power settings and loaded batteries (preUpdateItem guard). Turning token light off saves. 164/164 tests pass, checked through CAT's window locally. Built dist/kg-cities-0.18.7.zip and installed it locally.
Left: Not committed, pushed or released (0.18.2 to 0.18.7).

## 2026-12-24 03:33 | Claude | done
Task: Mockup of a Devices tab on the side of the Tidy sheet, to replace the header box.
Files: tools/mockups/device-tab.html (new)
Result: Closed: light and device count. Open: devices beside the sheet. No module code yet.
Left: The user approves it, then build it in the module. Not committed.

## 2026-12-24 03:31 | Claude | done
Task: Build 0.18.6: the Devices box must never cover the ability scores.
Files: styles/cities.css, CHANGELOG.md, module.json, dist/, installed kg-cities
Result: The box no longer floats on wide sheets; no overlap from 700 to 1750 px in local Foundry. Built dist/kg-cities-0.18.6.zip and installed it locally.
Left: Not committed, pushed or released (0.18.2 to 0.18.6).

## 2026-12-24 03:30 | Claude | done
Task: Console report on the power, activity, light and CAT setup of a compendium's items.
Files: tools/console/power-report.js (new; not shipped)
Result: Read-only script for shared-ddb.salty-custom. Tried on the local copy (433 items).
Left: The user runs it on the live server and sends the JSON; then write the correction script. Not committed.

## 2026-12-24 03:06 | Claude | done
Task: Build 0.18.5: battery power fixes and additions the user asked for.
Files: scripts/power.mjs, scripts/power-config.mjs, styles/cities.css, tests/power.test.mjs (new), README.md, CHANGELOG.md, module.json, dist/, installed kg-cities
Result: Power on by default, three flashlights recognised, per-use devices spend item costs, pack uses count down and an empty last pack is removed, battery % and up to five devices in the header box, light color in Power Config. Built dist/kg-cities-0.18.5.zip and installed it locally. 162 tests pass; checked in the local Boston world with a temporary character, since deleted.
Left: Not committed, pushed or released (0.18.2 to 0.18.5 are all uncommitted). Not checked: a player without GM rights, and the header box on very wide sheets. Port 30001 server needs a restart to load the 0.18.5 stylesheet. CAT marks powered Salty-Custom items as outdated (hash but no source); the user chose to leave that.

## 2026-12-24 02:37 | Codex | done
Task: Item Power Config, Tidy header controls, activities, token lights and depletion.
Files: scripts/power.mjs, scripts/power-config.mjs, styles/cities.css, CHANGELOG.md, module.json, dist/ and local installation.
Result: Checked upstream, local 0.18.3 and existing work log. Preserving Claude's sheet price changes.
Result: Built and installed 0.18.4, verified the ZIP notes and 151 tests. In local Boston V14.371 verified empty opt-in state, configuring two battery packs and a 3-D flashlight, header, Use toggle, token light, active ejection, depletion, and a single 15-minute per-use debit. Temporary test documents cleaned up. No commit or push; previous uncommitted Claude price files left in place.

## 2026-12-24 02:29 | Claude | done
Task: Install 0.18.3 into the local Foundry (the user asked), once Codex's battery migration script has ended.
Files: installed kg-cities only
Result: Installed 0.18.3 after boston-run-battery-migration.mjs ended; files match the build. Copied over 0.18.2 with nothing deleted, so the old cities-*.css files are still there for the running server.
Left: For Codex: 0.18.3 is taken, so the next build is 0.18.4 or later. 0.18.3 is your 0.18.2 plus dollar prices on Tidy sheets (scripts/sheet-prices.mjs, registered after registerPower() in main.mjs, two rules at the end of cities.css). Do not reinstall 0.18.2 over it. The port 30001 server was not restarted: restart it to load 0.18.3. Dollar prices are still to be checked on a real Tidy sheet. Nothing committed.

## 2026-12-24 02:14 | Claude | done
Task: Item prices on Tidy sheets read as dollars and cents.
Files: scripts/sheet-prices.mjs (new), tests/sheet-prices.test.mjs (new), scripts/main.mjs, styles/cities.css, CHANGELOG.md, module.json, dist/, installed kg-cities
Result: New scripts/sheet-prices.mjs shows Tidy's item prices as dollars, from the world's own coin conversions. 151 tests pass; checked in a browser page with Tidy's price markup. Built dist/kg-cities-0.18.3.zip, which includes Codex's 0.18.2 battery power.
Left: Installed later, see above. Not tried on a real Tidy sheet. No commit or push. The 0.18.2 and 0.18.3 changes are both uncommitted.

## 2026-12-24 01:52 | Codex | done
Task: Battery power and passive device controls for the local V14 Boston test.
Files: scripts/power.mjs, scripts/main.mjs, styles/cities.css, CHANGELOG.md, module.json, dist/, installed kg-cities.
Result: Updated from origin before editing. Local installed runtime matches 0.18.1.
Result: Built and installed 0.18.2 in local Boston. Verified release notes, 148 existing tests, Bo-derived Tidy controls, mixed packs, splitting, steady drain math and ejection. Foundry V14 verified ID-preserving Loot-to-Consumable update on a temporary Item. No commit or push.
Left: Two-player browser check timed out loading Boston. Battery migration supplied separately and not run on existing world items. Untracked .claude/ and unsleeping-pagers/ left alone.

## 2026-12-24 00:20 | Claude | done
Task: Fix the unstyled Finances tab on the live sheet, cap the pay stub's width, and test in the local V14 world (unsleeping-city-boston).
Files: styles/cities.css, scripts/payroll.mjs, scripts/ui-finances.mjs, tools/release.mjs, module.json, CHANGELOG.md, README.md, tests/, dist/, and the local install's kg-cities folder
Result: The stylesheet ships as styles/cities-<version>.css, so a cached one cannot be reused after an update. Finances fits the sheet width (three, two or one column); pay stubs keep a maximum width. Paydays post one chat card for everyone paid; players see only their own characters on it (hidden when drawn, the message data still holds every stub). 148 tests pass. Checked in the local V14 world with Tidy: payday, cashing, overdue bills, stories, losing a job, All players, Changelogger. Built dist/kg-cities-0.18.1.zip.
Left: Committed as "KG Cities 0.18.1 (beta)" and released as v0.18.1. The live server still needs the update. The local worlds are copies of live ones: LiveKit was uninstalled locally because it joined the live LiveKit room.

## 2026-12-24 00:08 | Claude | done
Task: Make KG Cities work with Changelogger (in 3DS:ATLAS), and set releases to Foundry V14.
Files: scripts/main.mjs, tools/release.mjs, tools/release-notes.mjs (new), tests/release-notes.test.mjs (new), README.md, CHANGELOG.md, module.json, dist/
Result: The module registers with ATLAS at setup; the release tool writes release_notes.txt from CHANGELOG.md and stops if the version has no entry. Minimum Foundry is 14. 148 tests pass. Rebuilt dist/kg-cities-0.18.0.zip (0.18.0 was never released). The rules for all mods are in Claude's global CLAUDE.md.
Left: Committed as "KG Cities 0.18.0 (beta): works with Changelogger, needs Foundry 14" and released as v0.18.0. Not tried in Foundry. The same rules are now in Codex's global AGENTS.md too.

## 2026-12-23 23:57 | Claude | done
Task: Build the Finances sheet tab for Tidy, bills out of each paycheck, overdue bills, story rolls, and the GM's All players panel.
Files: scripts/payroll-core.mjs, payroll.mjs, ui-payroll.mjs, ui-finances.mjs (new), bank-core.mjs, bank.mjs, ui-bank.mjs, main.mjs, styles/cities.css, tests/payroll-core, bank-bills and bank tests, tools/payroll-harness.html, README.md, CHANGELOG.md, module.json, dist/
Result: Players get a Finances tab on Tidy (a window without it). Bills come out of one job's paychecks; what is not covered is overdue and paid from the wallet. Stories replace a week's base pay. Payroll opens on All players. 146 tests pass; checked in tools/payroll-harness.html. Built dist/kg-cities-0.18.0.zip. Committed as "KG Cities 0.18.0 (beta)", not pushed or released.
Left: Untested in live Foundry with Tidy. Push and release when the user says. .claude/ and unsleeping-pagers/ are untracked and were left out.

## 2026-12-23 23:53 | Claude | done
Task: Finances tab mockup, second pass: bills come out of each paycheck, story rolls replace base pay, GM side added.
Files: tools/mockups/pay-tab.html
Result: The tab name is Finances (the user's choice). A month is four weeks for bills: weekly pay takes a quarter, biweekly half. What a paycheck cannot cover becomes overdue, paid from the wallet by the player. The GM Payroll opens on All players. Not committed.
Left: The user approves the rules and layout. Then build it in the module.

## 2026-12-23 23:43 | Claude | done
Task: Mockup of a Tidy sheet tab for pay and bills, to replace the players' Your pay button. No module code yet.
Files: tools/mockups/pay-tab.html (new)
Result: One page with next payday, next bills due, bills by due date, last pay stub and pay history. Figures come from payroll-core.mjs. Not committed.
Left: The user picks the tab name and approves the layout. Then build it in the module.

## 2026-12-21 13:11 | Claude | done
Task: Only the GM opens shops: for every connected player, each as their own character; right-click for view as a player and settings.
Files: scripts/shops.mjs, scripts/main.mjs, scripts/ui-card.mjs, scripts/place-card.mjs, styles/cities.css, tests/shops.test.mjs, README.md, CHANGELOG.md
Result: The GM's Shop button or Shift+click opens the shop for the players of the selected party or characters, else every connected player, else for the GM as a player character. Peddler takes no buyer, so each client sets game.user.character locally (updateSource, not saved) before openShop. Right-click menu: open, view as a character, settings, sheet. 138 tests pass. Built dist/kg-cities-0.17.17.zip.
Released as v0.17.17, a beta (the commit tagged v0.17.17).
Left: Untested in live Foundry with Peddler. tools/bank-harness.html lacks a game.settings stub, so its Chain stores window no longer draws.

## 2026-12-21 13:02 | Claude | done
Task: Shop buttons open Peddler or Item Piles, whichever the shop uses; Shift+click a store on the map opens its shop.
Files: scripts/shops.mjs (new), scripts/main.mjs, scripts/ui-card.mjs, scripts/ui-chains.mjs (hint text), tests/shops.test.mjs (new), README.md, CHANGELOG.md
Result: scripts/shops.mjs picks Peddler (api.getShopConfig / openShop) or Item Piles per shop actor, Peddler when both. Shift+click on a store opens its shop, ahead of the GM's Shift+click to a linked scene. 131 tests pass. Built dist/kg-cities-0.17.16.zip.
Released as v0.17.16, a beta (the commit tagged v0.17.16).
Left: Untested in a live Foundry world. Make / repair the Radio Shack still makes an Item Piles shop.

## 2026-12-20 21:58 | Claude | done
Task: The travel window sits on Finding the way for ever.
Files: scripts/ui-travel.mjs, tests/travel-window.test.mjs, module.json, CHANGELOG.md, dist/
Result: The window skipped its redraw when the way was found while it was still opening (streets already loaded). It now waits until it is open; streets and addresses have time limits and faults are shown. 126 tests pass. Built dist/kg-cities-0.17.15.zip.
Released as v0.17.15 (the commit tagged v0.17.15).
Left: Untested in a live Foundry world.
