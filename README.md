# Radiometry Studio

[![Open Radiometry Studio](https://img.shields.io/badge/open-Radiometry%20Studio-007b70)](https://kaiesalmahmud.github.io/radiometry-studio/) [![tests](https://github.com/kaiesalmahmud/radiometry-studio/actions/workflows/test.yml/badge.svg)](https://github.com/kaiesalmahmud/radiometry-studio/actions/workflows/test.yml)

An interactive microwave radiometry course and virtual S-band laboratory. Follow 18 short field trips, then go further with 16 guided lessons and the Studio tools, all in one offline application.

## Quick start

Open the live site at **https://kaiesalmahmud.github.io/radiometry-studio/**. Nothing to install; it runs in the browser.

To use it offline, download [index.html](https://raw.githubusercontent.com/kaiesalmahmud/radiometry-studio/main/index.html) and open the saved file in a browser with JavaScript enabled. It runs without installation or a server.

Start with **What is a radiometer?** A farmer wants to know which field is wetter. Both fields are equally warm. Compare their microwave brightness, follow the signal through the receiver and decide how much you can trust the reading.

The **Journey map** lists the 18 trips in four chapters, with a **Continue** button for where you stopped:

1. **See the signal**: the first field trip, thermal emission, microwave wavelength.
2. **Build a receiver**: units and decibels, thermal noise (kTB), the parts of a radiometer, loss before the amplifier, the radiometer equation, spectrum sharing.
3. **Calibrate it**: the Y-factor test, an imperfect liquid-nitrogen cold load, detector linearity, gain stability (Allan deviation), Dicke switching, the sky as a cold load (tipping curve).
4. **Use it in the field**: satellite footprints, vegetation, soil moisture.

Every trip uses one class radiometer (3.4 GHz, 40 MHz band, 110 K receiver noise); expand **Class radiometer** on the journey map to see its numbers. Each trip has one **Next** button and a **Go deeper** panel with the equations, the assumptions and links to a matching lesson and Studio tool. A tool opened from a trip shows a **Back to trip** button that returns you to your place.

The app has three pages, switched from the top bar: **Journey map** (a trail of the 18 trips and the four chapters), **Lessons** (the 16 lessons, in their course groups) and **Studio** (26 tools in five steps that follow the journey: start with the equations, build a receiver, take it to the field, analyze the data, save and share). The Studio page shows one step's tools at a time, and the tools in **Analyze the data** are tagged Intro, Intermediate or Advanced. Each tool shows which step it belongs to and has Back and Next buttons at the bottom. Lessons and tools open under the same bar. Inside a Studio tool, expand **What am I looking at?** for a suggested experiment. The top bar has **Glossary** on every page, with 45 short definitions (brightness temperature, dB, Y-factor, Allan deviation, tipping curve and more), a notation key and a line of kelvin and Celsius anchors. Next to it, **Guide** explains how the app works and holds **Pause animation**. On wide screens Pause animation also sits in the bar. The look is a field notebook: paper colours and serif headings, with no web fonts so it still works offline.

## Data and assumptions

The teaching models use simulated data unless you import measurements. The farm is an illustrative example. The studio does not connect to live hardware.

Progress is saved in the browser when local storage is available. Each field trip and lesson asks you to do the experiment yourself: move the slider to the goal to unlock the check. Letting go of the slider close to the goal lands on it, and the arrow keys reach every value. Every check has three answers, with its own feedback for each wrong one. Field trips and lesson checks track progress separately. **Start again** at the bottom of the journey map clears trip, lesson and Studio progress after a second click; notebook entries and saved reports stay. Export important projects and keep original measurements separately.

## Tests

58 tests check the physics, the 16 guided-lesson worked examples, the field trips, the checks (goal unlock, three answers with feedback) and the page layout. They run with Node 22 or newer, no install needed:

```bash
npm test
```

The tests read the functions straight out of `index.html`, so they always check the file you ship. They run on every push and pull request.
