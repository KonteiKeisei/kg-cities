# Work log

Shared between Claude Code and Codex. Newest entry at the top.
Read this before you edit. Add an entry before you start, and update it when you finish.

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

