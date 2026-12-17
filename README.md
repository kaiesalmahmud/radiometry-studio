# Radiometry Studio

[![Open Radiometry Studio](https://img.shields.io/badge/open-Radiometry%20Studio-007b70)](https://kaiesalmahmud.github.io/radiometry-studio/) [![tests](https://github.com/kaiesalmahmud/radiometry-studio/actions/workflows/test.yml/badge.svg)](https://github.com/kaiesalmahmud/radiometry-studio/actions/workflows/test.yml)

An interactive microwave radiometry course and virtual S-band laboratory. Explore 18 field trips, 16 guided lessons and 38 workspaces in one offline application.

## Quick start

Open the live site at **https://kaiesalmahmud.github.io/radiometry-studio/**. Nothing to install; it runs in the browser.

To use it offline, download [index.html](https://raw.githubusercontent.com/kaiesalmahmud/radiometry-studio/main/index.html) and open the saved file in a browser with JavaScript enabled. Version 50 runs without installation or a server.

Start with **What is a radiometer?** A farmer wants to know which field is wetter. Both fields are equally warm. Compare their microwave brightness, follow the signal through the receiver and decide how much you can trust the reading.

- **Journey map** lets you revisit the farm or explore thermal emission, wavelength, satellite footprints, vegetation, Dicke switching, interference and soil moisture.
- **Build and calibrate** (field trips 9 to 18) follows one class radiometer (3.4 GHz, 40 MHz band, 110 K receiver noise) from decibels and thermal noise (kTB) through the parts of the receiver, loss before the amplifier and the radiometer equation, to measuring the receiver with the Y-factor test, an imperfect liquid-nitrogen cold load, detector linearity, gain stability (Allan deviation) and the sky as a cold load (tipping curve).
- The same class radiometer numbers are used by the first field trip, guided lesson 1 and the Studio defaults; expand **Class radiometer** on the journey map to see them.
- **Go deeper** explains the equations and assumptions behind an experiment.
- **Explore this idea in Studio** opens a related lesson or workspace with its own example.
- **Full Studio** opens the complete laboratory. Expand **What am I looking at?** inside a tool for a suggested experiment.

For a longer project, expand **Where do I go after the field trips?** on the journey map. Choose receiver design, satellite observations, interference analysis, recording analysis or reporting.

## Data and assumptions

The teaching models use simulated data unless you import measurements. The farm is an illustrative example. The studio does not connect to live hardware.

Progress is saved in the browser when local storage is available. Field trips and lesson checks track progress separately. Export important projects and keep original measurements separately.

## Tests

The physics and the 16 guided-lesson worked examples are checked with Node 22 or newer, no install needed:

```bash
npm test
```

The tests read the functions straight out of `index.html`, so they always check the file you ship. They run on every push and pull request.
