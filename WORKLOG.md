# Work log

Shared between Claude Code and Codex. Newest entry at the top.
Read this before you edit. Add an entry before you start, and update it when you finish.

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

