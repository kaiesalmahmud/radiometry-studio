import { DEG, clamp, gaussian, range, seeded } from './core';
import { captureIq, classIq, detectBins } from './rfi';
import { gaussianBeam } from './antenna';
import type { RecordingRow } from './calibration';

export interface Flight {
  height: number;
  beamwidth: number;
  shoreline: number;
  land: number;
  sourceAt: number;
  peakExcess: number;
  sourceWidth: number;
  detector: number;
  threshold: number;
  seed: number;
}

export const footprint = (height: number, beamwidth: number) => 2 * height * Math.tan((beamwidth * DEG) / 2);

/** Straight pass over a shoreline with a transmitter on the way. One short I/Q capture per point. */
export function flyShoreline(f: Flight, knownFloor = false) {
  const width = footprint(f.height, f.beamwidth);
  return range(61, (i) => {
    const x = i * 15 - 450;
    const landShare = 0.5 + 0.5 * Math.tanh((1.7 * (x - f.shoreline)) / width);
    const truth = 122 + (f.land - 122) * landShare;
    const rfi = f.peakExcess * Math.exp(-0.5 * ((x - f.sourceAt) / f.sourceWidth) ** 2);
    const excess = rfi > 1e-5 ? rfi : 0;
    const s = { ...classIq, scene: truth, signal: excess ? 0 : -1, excess };
    const d = detectBins(s, captureIq(s, f.seed + i), f.detector, f.threshold, knownFloor);
    return { x, truth, excess, raw: d.raw, corrected: d.estimate, kept: d.kept };
  });
}

export const GROUNDS = ['Grass', 'Shoreline', 'Marsh'] as const;

export interface Route {
  distance: number;
  heading: number;
  beamwidth: number;
  excessAt100: number;
  dutyPercent: number;
  recalibrateMin: number;
  ground: number;
  fading: boolean;
  receiverNoise: number;
}

/** A 600 m ground route driven over 12 hours past a fixed transmitter, with gain drift between calibrations. */
export function driveRoute(o: Route) {
  const r = seeded(946);
  const warmUp = (j: number) => 12 * Math.sin((Math.PI * j) / 120) + 4 * (1 - Math.exp(-j / 9));
  return range(121, (i) => {
    const x = (i - 60) * 5;
    const distance = Math.hypot(x, o.distance);
    const angle = Math.atan2(-x, o.distance) / DEG - o.heading;
    const truth = [246, 130 + 115 / (1 + Math.exp(-x / 16)), 202][o.ground];
    const beam = 0.005 + 0.995 * gaussianBeam(angle, o.beamwidth);
    const fade = o.fading ? 1 + 0.32 * Math.cos(distance * 0.29) : 1;
    const active = r() < o.dutyPercent / 100;
    const excess = active ? o.excessAt100 * (100 / distance) ** 2 * fade * beam : 0;
    const last = (Math.floor((i * 6) / o.recalibrateMin) * o.recalibrateMin) / 6;
    const drift = 0.001 * (warmUp(i) - warmUp(last));
    const driftError = (truth - 290) * drift;
    const noise =
      (gaussian(r) * Math.hypot(truth + excess + o.receiverNoise, 290 + o.receiverNoise)) / Math.sqrt(40e6 * 0.05);
    return {
      minutes: 6 * i, x, distance, truth, active, excess, drift, driftError,
      air: 290 + warmUp(i),
      measured: truth + driftError + excess * (1 + drift) + noise,
    };
  });
}

export interface SourceGuess {
  east: number;
  north: number;
  excessAt100: number;
  background: number;
  pointing: number;
  beamwidth: number;
  always: boolean;
}

/** Local east/north position in metres, measured from a first point. */
export function localXY(row: { lat: number; lon: number }, origin: { lat: number; lon: number }): [number, number] {
  return [
    ((((row.lon - origin.lon + 540) % 360) - 180) * DEG) * 6371000 * Math.cos(origin.lat * DEG),
    (row.lat - origin.lat) * DEG * 6371000,
  ];
}

/** What a guessed transmitter would add at one point of a recording. */
export function predictSource(row: RecordingRow, origin: RecordingRow, g: SourceGuess) {
  const [x, y] = localXY(row, origin);
  const dx = g.east - x;
  const dy = g.north - y;
  const distance = Math.hypot(dx, dy, 10);
  const angle = Math.abs(((Math.atan2(dx, dy) / DEG - g.pointing + 540) % 360) - 180);
  const excess = (g.always || row.flagged ? 1 : 0) * g.excessAt100 * (100 / distance) ** 2 * gaussianBeam(clamp(angle, 0, 180), g.beamwidth);
  const predicted = g.background + excess;
  return { x, y, distance, excess, predicted, residual: row.kelvin - predicted };
}
