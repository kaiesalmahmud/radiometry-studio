# Radiometry Studio

[![Open Radiometry Studio](https://img.shields.io/badge/open-Radiometry%20Studio-3e6b45)](https://kaiesalmahmud.github.io/radiometry-studio/) [![tests](https://github.com/kaiesalmahmud/radiometry-studio/actions/workflows/test.yml/badge.svg)](https://github.com/kaiesalmahmud/radiometry-studio/actions/workflows/test.yml)

Learn how a microwave radiometer works, how to build one and how to calibrate it. The app has 18 short field trips, 16 lessons and 13 Studio tools in one offline file.

## Open it

Go to **https://kaiesalmahmud.github.io/radiometry-studio/**. To use it offline, download [index.html](https://raw.githubusercontent.com/kaiesalmahmud/radiometry-studio/main/index.html) and open it in a browser. There is nothing to install.

- **Journey**: 18 trips in four chapters: see the signal, build a receiver, calibrate it, use it in the field. Each trip asks one question and gives you one thing to move. Reach the goal to unlock a question about what you saw.
- **Lessons**: 16 deeper experiments on calibration. **Show all controls** opens every setting and preset of the model.
- **Studio**: full tools for your own questions. Start with the **Virtual radiometer**: take readings of warm, cold and sky targets, turn counts into kelvin, and find out what is wrong with the instrument.
- **Notebook**: results you saved from the tools, with your notes. Export them as JSON or as a Jupyter notebook.

Press Ctrl+K (or the magnifier) to search every page and 45 definitions. Every page has its own address, and a tool keeps its settings in the address, so a copied link opens the same view.

## Data and assumptions

Everything is simulated unless you open a file. Most examples use one "class radiometer": 3.4 GHz, 40 MHz wide, 110 K receiver noise. Lessons 6 and 9 use a 400 MHz band on purpose. Every tool lists what its model leaves out.

Files you open are read in the browser and never uploaded. Progress and the notebook are saved in that browser only, so export anything you want to keep.

## Work on the code

You need Node 22 or newer.

```bash
npm ci
npm run dev            # live preview
npm test               # physics, lessons, content and saved data
npm run build          # type check, then write index.html
npm run test:browser   # use the built page in Chromium (needs Playwright)
```

**`index.html` is generated.** Edit the files in `src/`, run `npm run build` and commit the new `index.html` with them, because GitHub Pages serves that file. The automatic checks fail if the two do not match.

| Folder | What is in it |
| --- | --- |
| `src/physics/` | The models. Plain functions with no page code. |
| `src/content/` | The text of trips, lessons, tools, glossary and equations, and the 16 lesson models (`labs.ts`). |
| `src/pages/` | Journey, trips, lessons, Studio index and notebook. |
| `src/studio/` | One file per Studio tool. `Tool.tsx` is the frame they share. |
| `src/ui/` | Charts, sliders, dialogs and other shared parts. |
| `src/lib/` | Addresses, saved state, files and the notebook. |
| `tests/` | `golden.json` holds numbers recorded from version 59, before the rewrite. The physics must keep matching them. |

The stack is TypeScript, Preact and Vite. Equations are written as ``tex`...` `` and become MathML during the build, so the app ships no math library.
