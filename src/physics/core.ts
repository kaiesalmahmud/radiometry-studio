/** Shared constants, statistics and random numbers. All temperatures are in kelvin. */

export const BOLTZMANN = 1.380649e-23;
export const PLANCK = 6.62607015e-34;
export const LIGHT_SPEED = 299792458;
export const COSMIC_BACKGROUND = 2.73;
export const DEG = Math.PI / 180;

/** The one instrument used across the field trips, Lesson 1 and the Studio defaults. */
export const INSTRUMENT = {
  name: 'Class radiometer',
  freqMHz: 3400,
  bandwidthMHz: 40,
  receiverNoise: 110,
  gain: 10,
  cold: 77,
  warm: 300,
  integrationMs: 250,
} as const;

export const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
export const sum = (a: readonly number[]) => a.reduce((x, y) => x + y, 0);
export const mean = (a: readonly number[]) => sum(a) / a.length;
export const rms = (a: readonly number[]) => Math.sqrt(mean(a.map((x) => x * x)));
export const range = <T>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i));

export function median(a: readonly number[]): number {
  const s = a.slice().sort((x, y) => x - y);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Power ratio of a gain in dB. */
export const fromDb = (db: number) => 10 ** (db / 10);
export const toDb = (ratio: number) => 10 * Math.log10(ratio);
/** Fraction of the power that a loss of this many dB lets through. */
export const transmission = (lossDb: number) => 10 ** (-lossDb / 10);

/** Thermal noise power kTB in dBm. */
export const noisePowerDbm = (kelvin: number, bandwidthMHz: number) =>
  toDb(BOLTZMANN * kelvin * bandwidthMHz * 1e6) + 30;

export type Random = () => number;

/** Small seeded generator, so every simulated run can be repeated exactly. */
export function seeded(seed: number): Random {
  let s = seed;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return (s + 0.5) / 4294967296;
  };
}

export const gaussian = (r: Random) => Math.sqrt(-2 * Math.log(r())) * Math.cos(2 * Math.PI * r());

/** Two-sample (Allan) deviation of a record for groups of n samples. */
export function allanDeviation(a: readonly number[], n: number): number {
  const m: number[] = [];
  for (let i = 0; i + n <= a.length; i += n) m.push(mean(a.slice(i, i + n)));
  return Math.sqrt(mean(m.slice(1).map((v, j) => (v - m[j]) ** 2)) / 2);
}
