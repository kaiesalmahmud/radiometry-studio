# Radiometry Studio

Offline teaching app about microwave radiometers. TypeScript, Preact, Vite, one output file. `README.md` has the folder map and commands.

- `index.html` in the root is build output. Never edit it. Change `src/`, run `npm run build`, and commit both. CI compares them.
- Run `npm test` after a change, and `npm run build && npm run test:browser` after a change to pages or styles.
- Physics lives in `src/physics/` with no page code. `tests/golden.json` was recorded from version 59. If a number changes on purpose, say why in the commit and change that check, not the whole file.
- One class radiometer (`INSTRUMENT` in `src/physics/core.ts`) feeds every default. Do not type 3.4 GHz, 40 MHz or 110 K elsewhere.
- A Studio setting goes in the tool's `schema`. That gives it a control, limits and a place in the address.
- `tex` templates are rendered during the build, so they cannot contain `${}`.
- The app must work from a file with no network: no web fonts, no CDN, no fetch.
- Trip ids and lesson ids are keys in people's saved progress. Do not rename them.
- Text is plain and short: full sentences, no jargon without a glossary entry, kelvin with a space.
- It must fit a 320 px wide screen, work with the keyboard, and read well in light and dark.
