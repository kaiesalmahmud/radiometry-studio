import { DEG, clamp, range, sum, toDb } from './core';
import { assertIncreasing, interpolate } from './receiver';

/** Rows of [angle from the beam centre in degrees, gain relative to the peak in dB]. */
export type PatternCut = [angle: number, db: number][];

/** Gaussian beam: relative power at an angle, for a full half-power width. */
export const gaussianBeam = (angle: number, width: number) => 2 ** (-4 * (angle / width) ** 2);

export const cutGain = (cut: PatternCut, angle: number) =>
  10 ** (interpolate(cut, clamp(Math.abs(angle), 0, 180), 1)! / 10);

export interface LinearArray {
  elements: number;
  /** Element spacing in wavelengths. */
  spacing: number;
  /** Direction of the peak from +z, degrees. */
  steer: number;
  tapered: boolean;
}

/** Relative power of a uniform or Hamming-weighted line of ideal elements along z. */
export function arrayPower(a: LinearArray, angle: number): number {
  const phase = 2 * Math.PI * a.spacing * (Math.cos(angle * DEG) - Math.cos(a.steer * DEG));
  let x = 0;
  let y = 0;
  let w = 0;
  for (let j = 0; j < a.elements; j++) {
    const b = a.tapered ? 0.54 - 0.46 * Math.cos((2 * Math.PI * j) / (a.elements - 1)) : 1;
    w += b;
    x += b * Math.cos(phase * j);
    y += b * Math.sin(phase * j);
  }
  return clamp((x * x + y * y) / (w * w), 0, 1);
}

export const arrayCut = (a: LinearArray): PatternCut =>
  range(181, (i) => [i, Math.max(-100, toDb(Math.max(1e-10, arrayPower(a, i))))]);

/** Peak directivity as a ratio, integrated over the sphere. */
export function arrayDirectivity(a: LinearArray): number {
  const step = 0.25;
  const total = sum(range(720, (i) => arrayPower(a, (i + 0.5) * step) * Math.sin((i + 0.5) * step * DEG)));
  return 2 / (total * step * DEG);
}

/** Directions of extra full-strength peaks, which appear when elements sit too far apart. */
export function gratingLobes(a: LinearArray): number[] {
  return range(7, (i) => i - 3)
    .filter((j) => j !== 0)
    .map((j) => Math.cos(a.steer * DEG) + j / a.spacing)
    .filter((c) => Math.abs(c) <= 1 + 1e-10)
    .map((c) => Math.acos(clamp(c, -1, 1)) / DEG);
}

/** CSV with the header angle_deg,relative_dB, from 0 to 180 degrees and a 0 dB peak. */
export function parsePattern(text: string): PatternCut {
  const lines = text.trim().split(/\r?\n/);
  if (lines.shift()?.trim() !== 'angle_deg,relative_dB') throw Error('The first line must be "angle_deg,relative_dB".');
  const cut = lines.map((l) => l.split(',').map((v) => (v.trim() ? Number(v) : NaN))) as PatternCut;
  if (cut.some((r) => r.length !== 2)) throw Error('Each line needs an angle and a gain.');
  assertIncreasing(cut);
  const peak = Math.max(...cut.map((r) => r[1]));
  if (peak > 0 || peak < -0.01 || cut[0][0] !== 0 || cut[cut.length - 1][0] !== 180)
    throw Error('Use angles from 0 to 180 degrees and gains relative to a 0 dB peak.');
  return cut;
}
