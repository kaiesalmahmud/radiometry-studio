import { transmission } from '../physics/core';

/** The models behind the 16 lessons: parameters, presets, equations and curves. */

export type Point = [x: number, y: number];
export interface LabSeries {
  name: string;
  points: Point[];
  dots?: boolean;
}
export interface LabResult {
  series: LabSeries[];
  metrics: [label: string, value: string][];
  note: string;
  /** Axis labels, when they differ from the lab's own. */
  axes?: [x: string, y: string];
}
export interface Param {
  name: string;
  min: number;
  max: number;
  step: number;
  value: number;
}
export interface Lab {
  params: Param[];
  presets: Record<string, number[]>;
  x: string;
  y: string;
  equations: string[];
  why: string;
  run: (...v: number[]) => LabResult;
}

const p = (name: string, min: number, max: number, step: number, value: number): Param => ({ name, min, max, step, value });
export const fmt = (x: number, digits = 2) =>
  Number(x.toFixed(digits)).toLocaleString('en-US', { maximumFractionDigits: digits });
const curve = (a: number, b: number, f: (x: number) => number, n = 160): Point[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const x = a + ((b - a) * i) / n;
    return [x, f(x)];
  });
const line = (name: string, points: Point[]): LabSeries => ({ name, points });
const dots = (name: string, ...points: Point[]): LabSeries => ({ name, points, dots: true });
const rss = Math.hypot;

export const labs: Lab[] = [
  {
    params: [p('Cold load (K)', 3, 180, 1, 77), p('Cold counts', 0, 2800, 10, 1870), p('Hot load (K)', 200, 400, 1, 300), p('Hot counts', 2900, 7000, 10, 4100), p('Scene counts', 0, 7500, 10, 3120)],
    presets: { 'Cold sky': [3, 1130, 300, 4100, 3120], Extrapolation: [77, 1870, 300, 4100, 4770] },
    x: 'Antenna temperature (K)', y: 'Counts',
    equations: [tex`G = \frac{C_h - C_c}{T_h - T_c}`, tex`T_A = T_c + \frac{C_A - C_c}{G}`, tex`T_{rec} = \frac{C_c}{G} - T_c`],
    why: 'The slope gives gain in counts per kelvin. The intercept equals gain times receiver noise if there is no separate detector offset. Change a load temperature to see how reference errors rotate the line.',
    run(tc, cc, th, ch, scene) {
      const gain = (ch - cc) / (th - tc);
      const t = tc + (scene - cc) / gain;
      const noise = cc / gain - tc;
      return {
        series: [line('Response', curve(Math.min(0, t), Math.max(350, t), (x) => gain * (x + noise))), dots('Cold load', [tc, cc]), dots('Hot load', [th, ch]), dots('Scene', [t, scene])],
        metrics: [['Antenna temp.', fmt(t) + ' K'], ['Gain', fmt(gain) + ' ct/K'], ['Receiver noise', fmt(noise) + ' K']],
        note: (t < tc || t > th ? 'The scene lies outside the loads, so load errors grow.' : 'The scene lies between the loads.') + (noise < 0 || t < 0 ? ' A negative temperature means these inputs do not fit together.' : ''),
      };
    },
  },
  {
    params: [p('Main beam (K)', 40, 320, 1, 250), p('Earth fraction (%)', 0, 30, 0.1, 6), p('Sky fraction (%)', 0, 30, 0.1, 4), p('Earth (K)', 60, 320, 1, 170), p('Sky (K)', 2, 100, 1, 3), p('Earth model bias (K)', -50, 50, 1, 0)],
    presets: { 'Clean beam': [250, 0, 0, 170, 3, 0], 'Coastal mismatch': [150, 12, 4, 270, 3, -30] },
    x: 'Main-beam input (K)', y: 'Temperature (K)',
    equations: [tex`T_A = \frac{\int P\,T_B\,d\Omega}{\int P\,d\Omega}`, tex`T_m = \frac{T_A - e\,T_e - s\,T_s}{1 - e - s}`],
    why: 'Beam fractions are integrated power, not peak levels. Divide the sphere into main beam, Earth spillover and sky. The sky part may include the Sun, the Moon and the Galaxy.',
    run(main, earth, sky, tEarth, tSky, bias) {
      const e = earth / 100;
      const s = sky / 100;
      const m = 1 - e - s;
      const collected = (x: number) => m * x + e * tEarth + s * tSky;
      const corrected = (x: number) => x - (e * bias) / m;
      return {
        series: [line('True', curve(40, 320, (x) => x)), line('Collected', curve(40, 320, collected)), line('Corrected', curve(40, 320, corrected)), dots('Observation', [main, collected(main)])],
        metrics: [['Collected', fmt(collected(main)) + ' K'], ['Corrected', fmt(corrected(main)) + ' K'], ['Residual', fmt(corrected(main) - main) + ' K']],
        note: `A ${bias} K error in the Earth model becomes ${fmt((-e * bias) / m)} K after correction. A smaller main-beam fraction amplifies errors.`,
      };
    },
  },
  {
    params: [p('H input (K)', 50, 310, 1, 140), p('V input (K)', 50, 310, 1, 245), p('Actual leakage (%)', 0, 49, 0.5, 5), p('Assumed leakage (%)', 0, 49, 0.5, 5)],
    presets: { 'Near singular': [130, 250, 48, 49] },
    x: 'Actual leakage (%)', y: 'Channel brightness (K)',
    equations: [tex`H' = (1-p)H + pV`, tex`V' = pH + (1-p)V`, tex`H - V = \frac{H' - V'}{1 - 2p}`],
    why: 'This symmetric two-channel example conserves total brightness. As leakage approaches 50%, the two channels become impossible to tell apart.',
    run(h, v, actual, assumed) {
      const hMix = (x: number) => h + ((v - h) * x) / 100;
      const vMix = (x: number) => v + h - hMix(x);
      const d = (hMix(actual) - vMix(actual)) / (1 - assumed / 50);
      return {
        series: [line('H measured', curve(0, 50, hMix)), line('V measured', curve(0, 50, vMix)), dots('Operating point', [actual, hMix(actual)], [actual, vMix(actual)])],
        metrics: [['Recovered H', fmt((h + v + d) / 2) + ' K'], ['Recovered V', fmt((h + v - d) / 2) + ' K'], ['Contrast gain', fmt(1 / (1 - assumed / 50)) + '×']],
        note: 'Change the assumed leakage by half a percentage point near 49% and watch the retrieval jump.',
      };
    },
  },
  {
    params: [p('Blackbody (K)', 250, 350, 1, 300), p('Emissivity', 0.85, 1, 0.001, 0.99), p('Reflected (K)', 3, 320, 1, 200), p('Sky (K)', 2, 60, 1, 3), p('Spillover (K)', 3, 330, 1, 270), p('Spillover (%)', 0, 20, 0.1, 2)],
    presets: { 'Ideal targets': [300, 1, 200, 3, 270, 0] },
    x: 'Spillover (%)', y: 'Bias from ideal (K)',
    equations: [tex`T_h = (1-\alpha)\left[\varepsilon T + (1-\varepsilon)T_r\right] + \alpha T_{sp}`, tex`T_c = (1-\alpha)T_{sky} + \alpha T_{sp}`],
    why: 'Free-space targets calibrate through the feed but need switching or scanning. Reflections and incomplete beam coverage change the effective reference. This sweep uses the same spillover for both views.',
    run(t, e, reflected, sky, around, spill) {
      const hot = (x: number) => (1 - x / 100) * (e * t + (1 - e) * reflected) + (x * around) / 100 - t;
      const cold = (x: number) => ((around - sky) * x) / 100;
      return {
        series: [line('Ambient load', curve(0, 20, hot)), line('Cold sky', curve(0, 20, cold)), dots('Selected', [spill, hot(spill)], [spill, cold(spill)])],
        metrics: [['Effective hot', fmt(t + hot(spill)) + ' K'], ['Effective cold', fmt(sky + cold(spill)) + ' K'], ['Cold bias', fmt(cold(spill)) + ' K']],
        note: `Even 1% Earth pickup adds ${fmt(cold(1))} K to this cold reference. Averaging longer reduces noise but leaves this bias.`,
      };
    },
  },
  {
    params: [p('Feed input (K)', 10, 330, 1, 180), p('Reference (K)', 200, 350, 1, 295), p('Diode step (K)', 20, 400, 5, 150), p('Loss (dB)', 0, 3, 0.01, 0.8), p('Front end (K)', 230, 360, 1, 290), p('Gain drift on noise diode (%)', -3, 3, 0.1, 0)],
    presets: { 'S-band example': [160, 295, 200, 0.5, 295, 0.2] },
    x: 'Time slot (R A A A N A A A R)', y: 'Counts',
    equations: [tex`\eta = 10^{-L/10}`, tex`G_{feed} = \frac{\eta\,(C_N - C_A)}{T_N}`, tex`T_A = \frac{C_A - C_R}{G_{feed}} + \frac{T_R - (1-\eta)T_{fe}}{\eta}`],
    why: 'The internal switch bypasses the feed. A sequence of reference (R), antenna (A) and antenna plus noise diode (N) estimates gain and offset. Receiver gain here is 10 counts/K and receiver noise 100 K.',
    run(scene, reference, diode, loss, front, drift) {
      const u = transmission(loss);
      const a = 10 * (u * scene + (1 - u) * front + 100);
      const r = 10 * (reference + 100);
      const n = (a + 10 * diode) * (1 + drift / 100);
      const gain = (u * (n - a)) / diode;
      const t = (a - r) / gain + (reference - (1 - u) * front) / u;
      const slots = [r, a, a, a, n, a, a, a, r];
      return {
        series: [line('Counts in each slot', curve(0, 9, (x) => slots[Math.min(8, Math.floor(x))], 360))],
        metrics: [['Feed gain', fmt(gain) + ' ct/K'], ['Retrieved', fmt(t) + ' K'], ['Error', fmt(t - scene) + ' K']],
        note: `Seen from the feed, the diode adds ${fmt(diode / u)} K. Try a small gain change during injection.`,
      };
    },
  },
  {
    params: [p('Bandwidth (MHz)', 10, 800, 10, 400), p('System temp. (K)', 100, 2000, 10, 600), p('Scene time (ms)', 1, 500, 1, 50), p('Reference duty (%)', 1, 80, 1, 10), p('Drift (mK/s)', 1, 100, 1, 15), p('Window (s)', 0.1, 60, 0.1, 5)],
    presets: { 'Fast drift': [400, 600, 50, 10, 80, 1], 'Stable receiver': [400, 600, 50, 10, 1, 10] },
    x: 'Averaging window (s)', y: 'Uncertainty (K)',
    equations: [tex`\sigma^2 = \frac{T_{sys}^2}{B\,\tau_a} + \frac{T_{sys}^2}{B\,d\,\tau} + (r\,\tau)^2`],
    why: 'Allan deviation compares neighbouring averages against their length. This drift law grows linearly with time and uses an effective reference duty d. A real optimum depends on switching overhead and measured stability.',
    run(bandwidth, tsys, sceneMs, duty, drift, window) {
      const floor = tsys / Math.sqrt(bandwidth * 1000 * sceneMs);
      const c = tsys / Math.sqrt(bandwidth * 1e4 * duty);
      const white = (x: number) => c / Math.sqrt(x);
      const ramp = (x: number) => (drift * x) / 1000;
      const total = (x: number) => rss(floor, white(x), ramp(x));
      const best = ((c * c * 5e5) / drift ** 2) ** (1 / 3);
      return {
        series: [line('Total', curve(0.1, 60, total, 600)), line('Reference noise', curve(0.1, 60, white, 600)), line('Drift', curve(0.1, 60, ramp)), dots('Selected', [window, total(window)])],
        metrics: [['Total', fmt(total(window), 3) + ' K'], ['Optimum', fmt(best) + ' s'], ['Scene floor', fmt(floor, 3) + ' K']],
        note: `At the best window the total is ${fmt(total(best), 3)} K. Calibrate faster when the gain is less stable.`,
      };
    },
  },
  {
    params: [p('Chamber (°C)', -20, 60, 1, 35), p('Scene (K)', 50, 320, 1, 180), p('Gain slope (dB/°C)', -0.05, 0.05, 0.001, -0.012), p('Noise slope (K/°C)', -2, 2, 0.1, 0.6), p('Loss slope (mdB/°C)', -5, 5, 0.1, 2), p('Compensation (%)', 0, 120, 1, 95)],
    presets: { 'Perfect model': [35, 180, -0.012, 0.6, 2, 100] },
    x: 'Chamber temperature (°C)', y: 'Scene error (K)',
    equations: [tex`C = G(T)\left[\eta(T)\,T_A + (1-\eta(T))\,T_{line} + T_{rec}(T)\right]`],
    why: 'Measure cable loss with a network analyzer. Use hot and cold loads at stable chamber temperatures to fit gain and noise. Repeat after integration, in thermal vacuum and after shipping. The 20 °C baseline here is 0.5 dB loss, 100 K noise and 10 counts/K.',
    run(chamber, scene, gainSlope, noiseSlope, lossSlope, compensation) {
      const u = (z: number) => transmission(0.5 + (lossSlope * z) / 1000);
      const g = (z: number) => 10 * transmission(-gainSlope * z);
      const error = (a: number, percent: number) => {
        const z = a - 20;
        const q = (z * percent) / 100;
        const line = a + 273.15;
        const seen = (g(z) / g(q)) * (u(z) * scene + (1 - u(z)) * line + 100 + noiseSlope * z);
        return (seen - 100 - noiseSlope * q - (1 - u(q)) * line) / u(q) - scene;
      };
      return {
        series: [line('Fixed coefficients', curve(-20, 60, (a) => error(a, 0))), line('Compensated', curve(-20, 60, (a) => error(a, compensation))), dots('Selected', [chamber, error(chamber, compensation)])],
        metrics: [['Residual', fmt(error(chamber, compensation)) + ' K'], ['Gain', fmt(g(chamber - 20)) + ' ct/K'], ['Receiver noise', fmt(100 + noiseSlope * (chamber - 20)) + ' K']],
        note: 'Compensation scales all three slopes. A 100% setting removes the error here because the test and the correction share the same model.',
      };
    },
  },
  {
    params: [p('Bias (mA)', 1, 20, 0.1, 10), p('Physical temp. (°C)', -20, 60, 1, 20), p('Diode slope (dB/°C)', -0.03, 0.03, 0.001, 0.005), p('Quadratic term (ppm/K)', -300, 300, 1, -80), p('Scene (K)', 10, 330, 1, 150), p('View (0 bias, 1 linearity)', 0, 1, 1, 1)],
    presets: { 'Bias sweep': [10, 20, 0.005, -80, 150, 0], 'Linear detector': [10, 20, 0.005, 0, 150, 1] },
    x: 'Scene (K)', y: 'Deflection ratio',
    equations: [tex`C = G\,(X + qX^2), \quad X = T_A + T_{rec}`, tex`R = \frac{\Delta C_{scene}}{\Delta C_{reference}}`],
    why: 'Pick a flat part of the measured diode curve for each frequency. Then step the input load. A linear receiver gives a ratio of one at every input. These curves assume a 100 K receiver and a 295 K reference.',
    run(bias, temp, slope, quadratic, scene, view) {
      const step = (x: number) => 200 * (1 - Math.exp(-x / 3)) * transmission(-slope * (temp - 20));
      const d = (x: number) => 1 + quadratic * 1e-6 * (2 * (x + 100) + step(bias));
      const ratio = (x: number) => d(x) / d(295);
      return {
        series: view
          ? [line('Ratio', curve(10, 330, ratio)), line('Ideal', curve(10, 330, () => 1)), dots('Selected', [scene, ratio(scene)])]
          : [line('Noise step', curve(1, 20, step)), dots('Selected', [bias, step(bias)])],
        metrics: [['Noise step', fmt(step(bias)) + ' K'], ['Slope', fmt((step(bias + 0.01) - step(bias - 0.01)) / 0.02) + ' K/mA'], ['Ratio', fmt(ratio(scene), 4)]],
        note: 'Set the quadratic term to zero and check the ratio. Switch the view to 0 to inspect the diode itself.',
        axes: view ? undefined : ['Bias current (mA)', 'Diode brightness (K)'],
      };
    },
  },
  {
    params: [p('Center (GHz)', 1, 40, 0.1, 3.4), p('Nominal width (MHz)', 50, 800, 10, 400), p('Offset (MHz)', -50, 50, 1, 0), p('Ripple (%)', 0, 20, 1, 4), p('Skew (%)', -30, 30, 1, 0)],
    presets: { 'S-band · 3.2–3.6 GHz': [3.4, 400, 0, 0, 0], 'Shifted channel': [18.7, 200, 15, 8, 20] },
    x: 'Frequency (GHz)', y: 'Relative power',
    equations: [tex`f_c = \frac{\sum f P}{\sum P}`, tex`B_{3dB} = f_2 - f_1 \text{ at } \bar P/2`, tex`\bar P = \text{mean of } P \text{ over } f_c \pm 0.35\,B_0`],
    why: 'Use linear power when weighting frequencies, and repeat the sweep at several temperatures. This synthetic response is a smooth filter with ripple and an adjustable tilt.',
    run(centre, width, offset, ripple, skew) {
      const w = width / 1000;
      const h = centre + offset / 1000;
      const f = (x: number) => {
        const z = (x - h) / w;
        return ((1 + (ripple / 100) * Math.sin(22 * z)) * (1 + (skew / 100) * z)) / (1 + (2 * z) ** 8);
      };
      const a = curve(centre - w, centre + w, f, 1200);
      const total = (g: (x: number, y: number) => number) => a.reduce((t, [x, y]) => t + g(x, y), 0);
      const fc = total((x, y) => x * y) / total((_, y) => y);
      const half = curve(fc - 0.35 * w, fc + 0.35 * w, f, 600).reduce((t, [, y]) => t + y, 0) / 1202;
      const inside = a.filter(([, y]) => y >= half);
      const lo = inside[0][0];
      const hi = inside[inside.length - 1][0];
      const clipped = lo <= centre - w || hi >= centre + w;
      return {
        series: [line('Passband', a), line('Half power', [[centre - w, half], [centre + w, half]]), dots('Edges', [lo, half], [hi, half])],
        metrics: [['Center', fmt(fc, 4) + ' GHz'], ['Bandwidth', clipped ? 'Clipped' : fmt((hi - lo) * 1000, 1) + ' MHz'], ['Threshold', fmt(half, 3)]],
        note: clipped ? 'An edge falls outside the sweep. Reduce the offset.' : `The edges are ${fmt(lo, 4)} and ${fmt(hi, 4)} GHz. The noise bandwidth is a different quantity.`,
      };
    },
  },
  {
    params: [p('Beam width (°)', 0.5, 6, 0.1, 2), p('Pointing (°)', -3, 3, 0.05, 0.45), p('Sidelobe (dB)', -45, -10, 1, -22), p('Cross-pol (dB)', -45, -10, 1, -28), p('Aperture (m)', 0.3, 8, 0.1, 2), p('Frequency (GHz)', 1, 40, 0.1, 3.4)],
    presets: { Aligned: [2, 0, -35, -35, 2, 3.4] },
    x: 'Angle (°)', y: 'Power (dB)',
    equations: [tex`P_{main} = \exp\left[-4\ln 2\,\left(\frac{\theta}{HPBW}\right)^2\right]`, tex`R_{far} \approx \frac{2D^2}{\lambda}`],
    why: 'A far-field range measures the pattern directly. Near-field scans transform complex fields to the far field. A compact range makes a plane wave with a reflector. Check pointing, beamwidth, cross-polarization and spillover.',
    run(width, pointing, sidelobe, cross, aperture, frequency) {
      const beam = (x: number) => Math.exp(-2.77259 * (x / width) ** 2);
      const built = (x: number) =>
        10 * Math.log10(Math.max(1e-6, beam(x - pointing) + transmission(-sidelobe) * Math.exp(-((Math.abs(x - pointing) - 2 * width) ** 2) / (0.3 * width * width))));
      return {
        series: [line('Design', curve(-15, 15, (x) => Math.max(-60, -12.0412 * (x / width) ** 2), 600)), line('As built', curve(-15, 15, built, 600)), line('Cross-pol', curve(-15, 15, (x) => Math.max(-60, cross + built(x)), 600))],
        metrics: [['Far field', fmt((2 * aperture * aperture * frequency) / 0.299792458) + ' m'], ['Offset', fmt((pointing / width) * 100) + '% HPBW'], ['Peak X-pol', cross + ' dB']],
        note: 'This is one cut through the pattern. Total spillover needs the pattern in both angles. Beam width and aperture are independent inputs here.',
      };
    },
  },
  {
    params: [p('Local hour', 0, 24, 0.25, 6), p('Day of year', 1, 365, 1, 180), p('Daily range (K)', 0, 12, 0.5, 8), p('Annual range (K)', 0, 3, 0.1, 1.5), p('Sensor bias (K)', -5, 5, 0.1, 1.2)],
    presets: { Afternoon: [15, 180, 8, 1.5, 1.2] },
    x: 'Local solar time (h)', y: 'Brightness (K)',
    equations: [tex`T_{forest} = \text{baseline} + \text{season} + \text{daytime warming}`, tex`\text{bias} = \text{observed} - \text{modeled}`],
    why: 'Stable regions help track drift after launch. Dense vegetation is most stable in the early morning. The cold-ocean reference applies to 6 to 40 GHz, so do not carry it over to S band without validation.',
    run(hour, day, daily, annual, bias) {
      const f = (x: number) =>
        282 + (annual / 2) * Math.cos((2 * Math.PI * day) / 365) + daily * ((1 + Math.cos((Math.PI * (x - 16)) / 12)) / 2) ** 2;
      return {
        series: [line('Forest model', curve(0, 24, f)), line('Observed', curve(0, 24, (x) => f(x) + bias)), dots('Overpass', [hour, f(hour) + bias])],
        metrics: [['Expected', fmt(f(hour)) + ' K'], ['Observed', fmt(f(hour) + bias) + ' K'], ['Bias', fmt(bias) + ' K']],
        note: `Against a fixed 282 K assumption the residual would be ${fmt(f(hour) + bias - 282)} K.`,
      };
    },
  },
  {
    params: [p('Bias A (K)', -4, 4, 0.1, 1), p('Bias B (K)', -4, 4, 0.1, 0.2), p('Common model error (K)', -4, 4, 0.1, 1.5), p('Correction (%)', 0, 150, 1, 75), p('Samples per bin', 1, 200, 1, 20), p('View (0 thermal, 1 coast)', 0, 1, 1, 0)],
    presets: { 'Coastal spillover': [1, 0.2, 1.5, 0, 50, 1], Tuned: [1, 0.2, 1.5, 100, 100, 0] },
    x: 'Instrument temperature (°C)', y: 'Residual (K)',
    equations: [tex`DD = (A - \text{model}_A) - (B - \text{model}_B)`],
    why: 'Match observations in space and time (this example uses under 25 km and 45 minutes). A modeling bias shared by both sensors cancels in the double difference. Keep fitted coefficients within physical uncertainty.',
    run(a, b, model, correction, n, coast) {
      const w = coast ? 300 : 50;
      const trend = (x: number) => (coast ? 1.5 * Math.exp(-x / 55) : 0.08 * (x - 25));
      const y = (x: number) => a + trend(x) + (1.8 * Math.sin(17 * x + 2)) / Math.sqrt(n);
      return {
        series: [line('A − model', curve(0, w, (x) => y(x) - model, 30)), line('Double difference', curve(0, w, (x) => y(x) - b, 30)), line('Corrected', curve(0, w, (x) => y(x) - b - (trend(x) * correction) / 100, 30))],
        metrics: [['Relative bias', fmt(a - b) + ' K'], ['Model B residual', fmt(b - model) + ' K'], ['Trend left', fmt((trend(w) - trend(0)) * (1 - correction / 100)) + ' K']],
        note: 'Change the common model error and see which traces move. The scatter shrinks as one over the square root of the samples.',
        axes: coast ? ['Distance to land (km)', 'Residual (K)'] : undefined,
      };
    },
  },
  {
    params: [p('Pointing shift (km)', -20, 20, 0.5, 4), p('Transition scale (km)', 1, 40, 1, 12), p('Ocean (K)', 60, 240, 1, 140), p('Land (K)', 200, 320, 1, 280)],
    presets: { 'Severe offset': [18, 6, 120, 290] },
    x: 'Distance from coast (km)', y: 'Brightness or difference (K)',
    equations: [tex`\Delta T(x) = T(x+\delta) - T(x-\delta) \approx 2\delta\,\frac{dT}{dx}`],
    why: 'Comparing ascending with descending passes, or fore with aft views, reveals a coastal halo. Working out roll, pitch or yaw needs the actual observation geometry.',
    run(shift, scale, ocean, land) {
      const f = (x: number) => ocean + (land - ocean) / (1 + Math.exp(-x / scale));
      const u = (x: number) => f(x + shift) - f(x - shift);
      return {
        series: [line('Forward', curve(-120, 120, (x) => f(x + shift))), line('Reverse', curve(-120, 120, (x) => f(x - shift))), line('Difference', curve(-120, 120, u))],
        metrics: [['Coastal ΔT', fmt(u(0)) + ' K'], ['Gradient', fmt((land - ocean) / 4 / scale) + ' K/km'], ['Linear estimate', fmt((shift * (land - ocean)) / 2 / scale) + ' K']],
        note: 'Widen the transition to blur the coastline. The same shift then makes a smaller difference.',
      };
    },
  },
  {
    params: [p('Requirement (K)', 0.1, 4, 0.01, 0.65), p('Measurement (K)', 0, 2, 0.01, 0.2), p('Antenna cal (K)', 0, 2, 0.01, 0.5), p('Pattern (K)', 0, 2, 0.01, 0.2), p('Reserve (K)', 0, 1, 0.01, 0.3), p('Correlation', 0, 1, 0.01, 0)],
    presets: { 'Fully correlated': [0.65, 0.2, 0.5, 0.2, 0.3, 1], 'LEO allocation': [2.5, 0.5, 1.6, 1.8, 0, 0] },
    x: 'Correlation between errors', y: 'Combined allocation (K)',
    equations: [tex`\sigma^2 = \sum_i \sigma_i^2 + 2\rho \sum_{i<j} \sigma_i \sigma_j + \text{reserve}^2`],
    why: 'The altimeter example flows from 3.2 cm of sea-surface height to 0.8 cm of wet delay, then to 0.65 K per channel at 1 Hz. The reserve stays independent here.',
    run(limit, a, b, c, reserve, rho) {
      const f = (x: number) => Math.sqrt(a * a + b * b + c * c + 2 * x * (a * b + b * c + a * c) + reserve * reserve);
      return {
        series: [line('Combined', curve(0, 1, f)), line('Requirement', curve(0, 1, () => limit)), dots('Selected', [rho, f(rho)])],
        metrics: [['Combined', fmt(f(rho), 4) + ' K'], ['Headroom', fmt(limit - f(rho), 4) + ' K'], ['Linear sum', fmt(a + b + c) + ' K']],
        note: (f(rho) > limit ? 'Over the allocation. ' : 'Within the allocation. ') + 'The linear sum leaves out the reserve.',
      };
    },
  },
  {
    params: [p('Scene (K)', 3, 320, 1, 120), p('Total loss (dB)', 0, 3, 0.01, 1), p('First section (% of dB)', 0, 100, 1, 60), p('Thermal gradient (K)', -60, 60, 1, 20), p('Temp. σ (K)', 0, 10, 0.1, 2), p('Loss σ (dB)', 0, 0.2, 0.001, 0.02)],
    presets: { Isothermal: [120, 1, 60, 0, 2, 0.02] },
    x: 'Scene (K)', y: 'Uncertainty (K)',
    equations: [tex`T' = \eta T_A + (1-\eta)T_{fe}`, tex`\sigma_{temp} = \left(\frac{1}{\eta} - 1\right)\sigma_T`, tex`\sigma_{loss} = |T_A - T_{fe}|\,\frac{\ln 10}{10}\,\sigma_{dB}`],
    why: 'Each section weakens the input and emits at its own temperature. Later loss weakens the emission of earlier sections. The two sections sit at 290 K plus or minus half the gradient. Mismatch and reflections need separate terms.',
    run(scene, loss, first, gradient, tempSigma, lossSigma) {
      const a = transmission((loss * first) / 100);
      const b = transmission(loss * (1 - first / 100));
      const eta = a * b;
      const effective = loss ? ((1 - a) * b * (290 - gradient / 2) + (1 - b) * (290 + gradient / 2)) / (1 - eta) : 290;
      const fromTemp = (1 / eta - 1) * tempSigma;
      const fromLoss = (x: number) => (Math.abs(x - effective) * Math.LN10 * lossSigma) / 10;
      const total = (x: number) => rss(fromTemp, fromLoss(x));
      return {
        series: [line('Combined', curve(0, 330, total)), line('From temperature', curve(0, 330, () => fromTemp)), line('From loss', curve(0, 330, fromLoss)), dots('Selected', [scene, total(scene)])],
        metrics: [['Combined', fmt(total(scene), 3) + ' K'], ['Effective temp.', loss ? fmt(effective) + ' K' : 'No loss'], ['Transmission', fmt(100 * eta) + '%']],
        note: `One 290 K thermometer instead of the weighted temperature would shift the scene by ${fmt((effective - 290) * (1 / eta - 1), 3)} K.`,
      };
    },
  },
  {
    params: [p('Main beam (K)', 50, 320, 1, 240), p('Earth beam (%)', 0, 30, 0.1, 7), p('Sky beam (%)', 0, 30, 0.1, 3), p('Earth σ (pp)', 0, 2, 0.01, 0.4), p('Sky σ (pp)', 0, 2, 0.01, 0.5), p('Earth TB σ (K)', 0, 40, 0.5, 10), p('Sky TB σ (K)', 0, 40, 0.5, 5)],
    presets: { 'Tight beam knowledge': [240, 7, 3, 0.1, 0.1, 10, 5], 'Missed requirement': [240, 7, 3, 0.8, 1, 20, 5] },
    x: 'Sky fraction uncertainty (percentage points)', y: 'Pattern error (K)',
    equations: [tex`\sigma_{APC} = \frac{\sqrt{\left[(T_m - T_e)\sigma_e\right]^2 + \left[(T_m - T_s)\sigma_s\right]^2 + (e\,\sigma_E)^2 + (s\,\sigma_S)^2}}{1 - e - s}`],
    why: 'At nadir from 500 km the edge of the Earth is about 68° off axis. The Earth fraction is the beam power between the main-beam edge and that limb, and the sky fraction is what lies beyond. Sidelobes here see 170 K Earth and 3 K sky.',
    run(main, earth, sky, earthSigma, skySigma, earthTb, skyTb) {
      const m = 100 - earth - sky;
      const available = Math.sqrt(2.5 ** 2 - 0.5 ** 2 - 1.6 ** 2);
      const apc = (x: number) => rss((main - 170) * earthSigma, (main - 3) * x, earth * earthTb, sky * skyTb) / m;
      const total = rss(0.5, 1.6, apc(skySigma));
      const room = (available * m) ** 2 - (apc(0) * m) ** 2;
      return {
        series: [line('Pattern error', curve(0, 2, apc)), line('Allowed', curve(0, 2, () => available)), dots('Design', [skySigma, apc(skySigma)])],
        metrics: [['APC available', fmt(available, 3) + ' K'], ['APC used', fmt(apc(skySigma), 3) + ' K'], ['Total', fmt(total, 3) + ' K']],
        note: (total < 2.5 ? 'Meets the target. ' : 'Misses the target. ') + (room > 0 ? `Keep the sky fraction uncertainty below ${fmt(Math.sqrt(room) / (main - 3), 3)} percentage points.` : 'Reduce the other terms first.'),
      };
    },
  },
];

export const defaults = (l: Lab) => l.params.map((q) => q.value);
