# Credits

KG Cities is © 2026 Konte, under the PolyForm Noncommercial License 1.0.0 (LICENSE): free to
use, copy, share and change for noncommercial purposes, not to be sold. It is built on:

| What | From | License |
|---|---|---|
| Map data (streets, buildings, places, transit, landmark footprints) | © OpenStreetMap contributors, https://www.openstreetmap.org/copyright | ODbL 1.0 (DATA-LICENSE.md) |
| Map tiles, downloaded by each GM when a city is generated | OpenFreeMap, https://openfreemap.org, in the OpenMapTiles schema, https://openmaptiles.org | Tiles: ODbL (OpenStreetMap); OpenMapTiles schema: CC-BY 4.0 |
| MapLibre GL JS (`lib/maplibre`) | https://maplibre.org | BSD 3-Clause (`lib/maplibre/LICENSE.txt`) |
| pbf, vector-tile, point-geometry (`lib/mvt`) | Mapbox, https://github.com/mapbox | BSD 3-Clause / ISC (`lib/mvt/LICENSE-*.txt`) |
| Noto Sans font glyphs (`data/fonts`) | The Noto Project Authors, https://notofonts.github.io | SIL Open Font License 1.1 (`data/fonts/OFL.txt`) |
| Phone and pager sounds (`assets/sounds/phone`: ring, dial tone, ringback, keypad tones, pager beep and vibrate) and the payphone and desk phone pictures (`assets/phones/payphone.webp`, `desk-phone.webp`) | Unsleeping Pagers (Unsleeping City Campaign), folded into this module | As that module's |
| Just Another Hand font, the handwriting in the black books and Rolodexes (`assets/fonts/JustAnotherHand-Regular.ttf`) | Astigmatic (Brian J. Bonislawsky), via Google Fonts, https://fonts.google.com/specimen/Just+Another+Hand | Apache License 2.0 (`assets/fonts/JustAnotherHand-LICENSE.txt`) |
| PMTiles format (the saved map's file format; the reader and writer here are this module's own) | Protomaps, https://github.com/protomaps/PMTiles | Specification: BSD 3-Clause |

The build tools (`tools/`, not shipped) also used, to make the data:

- **Overpass API** public servers (overpass-api.de, overpass.private.coffee, maps.mail.ru): OpenStreetMap queries for towers built since 1986, cleared sites and transit lines.
- **Nominatim** (nominatim.openstreetmap.org): finding the landmarks, at one request a second as its usage policy asks.

Fenway Park's shape (`scripts/models/fenway-park.mjs`) is adapted from "Fenway Park" by ZEKEROBERTSON,
https://www.thingiverse.com/thing:2498812, licensed under Creative Commons - Attribution: rebuilt as a
few hundred flat faces, fitted to OpenStreetMap positions and set back to the 1980s.

Twelve Boston landmarks (`scripts/models/boston.mjs`) are made from the City of Boston's 3D building
models, which are in the public domain (PDDL):
https://www.bostonplans.org/3d-data-maps/3d-smart-model/3d-data-download

The Empire State Building's tiers (`scripts/models/empire-state.mjs`) are heights and setback
outlines measured from a 3D model of the building; the landmark texts were written for this module.
