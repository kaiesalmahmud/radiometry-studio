import { BOLTZMANN, DEG, INSTRUMENT, PLANCK, fromDb, transmission } from '../physics/core';

/** The equation explorer: inputs, the steps in between and the answer. */
export interface EquationInfo {
  id: string;
  name: string;
  math: string;
  unit: string;
  how: string;
  limits: string;
  inputs: { name: string; value: number; min: number; max: number; step: number; unit: string }[];
  /** Two intermediate results and the answer. */
  steps: [string, string];
  solve: (...v: number[]) => [number, number, number];
}

const i = (name: string, value: number, min: number, max: number, step: number, unit: string) => ({ name, value, min, max, step, unit });

/** Counts of the class radiometer when it looks at this temperature. */
const classCounts = (kelvin: number) => INSTRUMENT.gain * (kelvin + INSTRUMENT.receiverNoise);

export const equations: EquationInfo[] = [
  {
    id: 'sensitivity', name: 'Radiometer sensitivity', math: tex`\Delta T = \frac{T_A + T_{rec}}{\sqrt{B\,\tau}}`, unit: 'K',
    how: 'Add the antenna and receiver noise. Bandwidth in MHz times dwell in milliseconds times 1000 gives the number of independent samples. Divide the total temperature by its square root.',
    limits: 'White noise, total power, one polarization. Switching and gain instability add terms.',
    inputs: [i('Antenna', 180, 20, 330, 1, 'K'), i('Receiver', INSTRUMENT.receiverNoise, 0, 500, 5, 'K'), i('Bandwidth', INSTRUMENT.bandwidthMHz, 1, 100, 1, 'MHz'), i('Dwell', 50, 1, 500, 1, 'ms')],
    steps: ['System temperature (K)', 'Independent samples'],
    solve: (a, r, b, t) => [a + r, b * t * 1000, (a + r) / Math.sqrt(b * t * 1000)],
  },
  {
    id: 'two-point', name: 'Two-point calibration', math: tex`T = T_c + (T_h - T_c)\,\frac{C - C_c}{C_h - C_c}`, unit: 'K',
    how: 'Subtract the cold reading. Divide by the count span to get the fractional position. Scale by the temperature span and add the cold load.',
    limits: 'Linear, stable response. Values outside the reference interval are extrapolations.',
    inputs: [i('Cold load', INSTRUMENT.cold, 3, 150, 1, 'K'), i('Hot load', INSTRUMENT.warm, 220, 340, 1, 'K'), i('Cold reading', classCounts(INSTRUMENT.cold), 1000, 2800, 10, 'ct'), i('Hot reading', classCounts(INSTRUMENT.warm), 2900, 6000, 10, 'ct'), i('Observation', classCounts(202), 0, 7000, 10, 'ct')],
    steps: ['Temperature span (K)', 'Position between the loads'],
    solve: (c, h, u, v, d) => [h - c, (d - u) / (v - u), c + ((h - c) * (d - u)) / (v - u)],
  },
  {
    id: 'cascade', name: 'Noise of a chain', math: tex`T_{rec} = T_1 + \frac{T_2}{10^{G_1/10}}`, unit: 'K',
    how: 'Convert the first gain from dB to a ratio. Divide the noise of the next stage by that ratio and add it to the first.',
    limits: 'Independent, matched stages. This is the first two terms of the Friis formula.',
    inputs: [i('First stage', 65, 0, 350, 1, 'K'), i('Gain', 22, 0, 40, 0.5, 'dB'), i('Second stage', 1350, 0, 2500, 10, 'K')],
    steps: ['Gain as a ratio', 'Second stage at the input (K)'],
    solve: (t, g, r) => [fromDb(g), r / fromDb(g), t + r / fromDb(g)],
  },
  {
    id: 'emission', name: 'Thermal emission', math: tex`J = \frac{h f / k}{e^{\,h f / k T} - 1}`, unit: 'K',
    how: 'Convert the photon energy to kelvin with h/k. Divide by T to obtain the exponent. The result is the brightness temperature of blackbody radiation.',
    limits: 'Thermal equilibrium. J approaches the physical temperature only when hf is much smaller than kT.',
    inputs: [i('Frequency', INSTRUMENT.freqMHz / 1000, 0.1, 300, 0.1, 'GHz'), i('Physical temperature', 290, 2, 350, 1, 'K')],
    steps: ['h f / k (K)', 'h f / k T'],
    solve: (f, t) => {
      const a = (PLANCK * f * 1e9) / BOLTZMANN;
      return [a, a / t, a / Math.expm1(a / t)];
    },
  },
  {
    id: 'loss', name: 'Loss and emission', math: tex`T_{out} = \eta\,T_{in} + (1-\eta)\,T_p, \quad \eta = 10^{-L/10}`, unit: 'K',
    how: 'Convert the loss to a transmission η. The line passes that share of the signal and fills the rest with its own thermal emission.',
    limits: 'A matched line at one temperature.',
    inputs: [i('Input', 130, 1, 330, 1, 'K'), i('Line temperature', 300, 10, 350, 1, 'K'), i('Insertion loss', 1.5, 0, 6, 0.05, 'dB')],
    steps: ['Passed on (K)', 'Added by the line (K)'],
    solve: (t, p, l) => [transmission(l) * t, (1 - transmission(l)) * p, transmission(l) * t + (1 - transmission(l)) * p],
  },
  {
    id: 'layer', name: 'Looking through a layer', math: tex`T = \gamma\,T_s + (1-\gamma)\,T_m, \quad \gamma = e^{-\tau/\cos\theta}`, unit: 'K',
    how: 'Divide the opacity by cos θ for the slanted path. The share that gets through is e to the minus that. Add the emission of the layer.',
    limits: 'One layer that does not scatter, over a black surface. No reflected sky.',
    inputs: [i('Surface', 265, 50, 330, 1, 'K'), i('Layer', 285, 100, 330, 1, 'K'), i('Opacity', 0.3, 0, 2, 0.01, ''), i('Incidence angle', 45, 0, 85, 1, '°')],
    steps: ['Opacity along the path', 'Share that gets through'],
    solve: (s, m, d, a) => {
      const x = d / Math.cos(a * DEG);
      const g = Math.exp(-x);
      return [x, g, g * s + (1 - g) * m];
    },
  },
  {
    id: 'errors', name: 'Correlated errors', math: tex`u = \sqrt{a^2 + b^2 + 2\rho\,a\,b}`, unit: 'K',
    how: 'Square each contribution. Add twice the covariance for the sum. Take the square root to get back to kelvin.',
    limits: 'For a difference the covariance changes sign. Correlation can matter more than either error alone.',
    inputs: [i('Contribution A', 0.4, 0, 2, 0.01, 'K'), i('Contribution B', 0.3, 0, 2, 0.01, 'K'), i('Correlation', 0, -1, 1, 0.01, '')],
    steps: ['Sum of squares (K²)', 'Shared part (K²)'],
    solve: (a, b, r) => [a * a + b * b, 2 * r * a * b, Math.sqrt(Math.max(0, a * a + b * b + 2 * r * a * b))],
  },
  {
    id: 'kurtosis', name: 'Spectral kurtosis', math: tex`SK = \frac{M+1}{M-1}\left(\frac{M\sum P^2}{\left(\sum P\right)^2} - 1\right)`, unit: '',
    how: 'The bracket is the spread of the block powers divided by their mean, squared. The factor in front corrects for a finite number of blocks. Plain noise gives one.',
    limits: 'Independent powers that have not been averaged. The input here is the relative spread, not a detection threshold.',
    inputs: [i('Blocks', 64, 4, 256, 1, ''), i('Relative spread of power', 1, 0, 1.7, 0.01, '')],
    steps: ['Correction factor', 'Spread squared'],
    solve: (m, c) => [(m + 1) / (m - 1), c * c, ((m + 1) / (m - 1)) * c * c],
  },
];

/** Sixteen short calculations to check yourself on, one for each lesson. */
export interface Problem {
  id: string;
  name: string;
  idea: string;
  input: string;
  min: number;
  max: number;
  step: number;
  unit: string;
  math: string;
  solve: (x: number) => number;
  answerUnit: string;
  caution: string;
  further: string;
}

const q = (id: string, name: string, idea: string, input: string, min: number, max: number, step: number, unit: string, math: string, solve: (x: number) => number, answerUnit: string, caution: string, further: string): Problem =>
  ({ id, name, idea, input, min, max, step, unit, math, solve, answerUnit, caution, further });

export const problems: Problem[] = [
  q('two-point', 'Two-point calibration', 'Two known loads turn a count difference into a kelvin scale.', 'Scene counts', classCounts(INSTRUMENT.cold), classCounts(INSTRUMENT.warm), 10, ' ct', tex`T = 77 + (C - 1870)\times\frac{300 - 77}{4100 - 1870}`, (d) => INSTRUMENT.cold + (d - classCounts(INSTRUMENT.cold)) / INSTRUMENT.gain, 'K', 'An offset cancels only if it stays constant between readings.', 'Hold out a third load. Plot residuals versus temperature to check linearity.'),
  q('beam-weighting', 'Beam weighting', 'A beam mixes the scene with everything else it sees.', 'Spillover', 0, 20, 0.5, '%', tex`T_A = (1-f)\times 130 + f\times 290`, (x) => 130 + 1.6 * x, 'K', 'A small contribution from warm ground can dominate the error.', 'Estimate the maximum spillover for a 1 K bias limit.'),
  q('polarization', 'Polarization', 'The unintended polarization leaks into the measured channel.', 'Cross-polar power', 0, 20, 0.5, '%', tex`T = (1-f)\times 180 + f\times 240`, (x) => 180 + 0.6 * x, 'K', 'Power fractions are linear. Real antenna corrections can require a full polarization matrix.', 'Compare leakage over land and water for a fixed antenna.'),
  q('external-targets', 'External targets', 'A warm target reflects part of the surrounding scene.', 'Emissivity', 0.9, 1, 0.001, '', tex`T = \varepsilon\times 300 + (1-\varepsilon)\times 80`, (x) => 80 + 220 * x, 'K', 'This assumes an opaque isothermal target filling the beam.', 'Vary reflected brightness while holding the absorber temperature fixed.'),
  q('dicke-switching', 'Dicke switching', 'Subtract a reference so that common gain drift acts on a smaller difference.', 'Scene temperature', 80, 320, 1, ' K', tex`\text{bias} = 0.01\times(T - 290)`, (x) => 0.01 * (x - 290), 'K', 'Both states must share gain over a switching cycle.', 'Compare reference matching with longer dwell at the same total time.'),
  q('timing', 'Timing and stability', 'Independent samples average down with the square root of time.', 'Integration', 10, 1000, 10, ' ms', tex`\sigma = \frac{400}{\sqrt{40\,\text{MHz}\times\tau}}`, (x) => 400 / Math.sqrt(40000 * x), 'K', 'This is one total-power state with white noise. Drift breaks the scaling.', 'Find the integration range where Allan deviation turns upward.'),
  q('thermal-test', 'Thermal test', 'A component can change gain as it warms.', 'Temperature rise', 0, 30, 0.5, ' K', tex`\text{gain ratio} = 10^{\,0.015\,\Delta T/10}`, (x) => 10 ** (0.0015 * x), '×', 'A gain in decibels must be converted to a power ratio.', 'Compare heating and cooling cycles for hysteresis.'),
  q('linearity', 'Diode and linearity', 'A curved response bends the line between two calibration loads.', 'Input', 90, 300, 1, ' K', tex`\text{residual} = 0.0002\,(T-90)(T-300)`, (x) => 0.0002 * (x - 90) * (x - 300), 'K', 'A quadratic can fit both endpoints exactly and still miss the center.', 'Measure a third point to distinguish curvature from a constant offset.'),
  q('frequency-response', 'Frequency response', 'A narrow contaminated band shifts a wideband average.', 'Affected fraction', 0, 100, 1, '%', tex`\text{bias} = f\times 60\,\text{K}`, (x) => 0.6 * x, 'K', 'Uniform gain and a constant excess are assumed.', 'Compare power-weighted and unweighted masks using the same capture.'),
  q('antenna-range', 'Antenna range', 'A pointing offset moves a point source down the antenna pattern.', 'Off-axis angle', 0, 30, 0.5, '°', tex`\frac{P}{P_0} = 2^{-4(\theta/20^\circ)^2}`, (x) => 2 ** (-4 * (x / 20) ** 2), '×', 'For a 20° full half-power beamwidth the half-power point is 10° off axis.', 'Compare a Gaussian fit with measured sidelobes.'),
  q('natural-targets', 'Natural targets', 'A reference scene helps reveal a calibration offset.', 'Observation', 110, 150, 0.5, ' K', tex`\text{residual} = T_{obs} - 130`, (x) => x - 130, 'K', 'A model error can look exactly like a receiver offset.', 'Repeat the comparison over multiple targets and seasons.'),
  q('matchups', 'Matchups and binning', 'Independent matchups reduce uncertainty in a mean difference.', 'Pairs', 1, 200, 1, '', tex`\text{standard error} = \frac{3}{\sqrt{N}}`, (x) => 3 / Math.sqrt(x), 'K', 'Repeated views of one scene may be correlated.', 'Compare spatial blocks to randomly shuffled matchups.'),
  q('coastal-pointing', 'Coastal pointing', 'A small pointing shift changes the land fraction in the beam.', 'Land fraction', 0, 100, 1, '%', tex`T = 125 + (255-125)\,f`, (x) => 125 + 1.3 * x, 'K', 'A 1 percentage point change creates a 1.3 K shift.', 'Repeat a transect with reversed travel direction to isolate timing errors.'),
  q('requirements', 'Requirements', 'Allocate a total standard uncertainty among independent contributions.', 'Known contribution', 0, 1, 0.01, ' K', tex`\text{remaining} = \sqrt{1^2 - u^2}`, (x) => Math.sqrt(Math.max(0, 1 - x * x)), 'K', 'This is a variance allocation. Common systematic errors require covariance terms.', 'Vary shared load errors and compare with independent budgets.'),
  q('loss-partition', 'Loss partition', 'A lossy line replaces some input brightness with its own thermal emission.', 'Loss', 0, 3, 0.05, ' dB', tex`T = 300 + (130-300)\times 10^{-L/10}`, (x) => 300 - 170 * transmission(x), 'K', 'Loss before the first amplifier cannot be undone without a noise penalty.', 'Move the same cable across the LNA and compare receiver temperature.'),
  q('footprint', 'Footprint from orbit', 'A beam projects a footprint on the Earth.', 'Altitude', 200, 900, 10, ' km', tex`\text{width} \approx 2h\,\tan 2.5^\circ`, (x) => 2 * x * Math.tan(2.5 * DEG), 'km', 'Flat ground, nadir viewing and a 5° full beamwidth are assumed.', 'Check how footprint mixing changes the required antenna correction.'),
];

/** The value asked about: 70% of the way through the range, on a step. */
export const askedValue = (p: Problem) => Number((p.min + Math.floor((0.7 * (p.max - p.min)) / p.step) * p.step).toFixed(5));

/** What to look at after a wrong answer. Only names a conversion the problem needs. */
export const wrongHint = (p: Problem) =>
  p.unit.trim() === '%' ? 'Write the percentage as a fraction, so 25% becomes 0.25.'
  : p.unit.trim() === 'ms' ? 'Put the time in seconds and the bandwidth in hertz.'
  : 'Put the value into the formula and work from the inside out.';

/** Right to two decimals, or within 0.2% for large answers. */
export const isRight = (p: Problem, answer: number) => {
  const truth = p.solve(askedValue(p));
  return Math.abs(answer - truth) <= Math.max(0.00501, Math.abs(truth) * 0.002);
};
