import { DEG, clamp, range, sum } from './core';

/** Very rough coastlines as [lon, lat, lon, lat, ...] outlines. Teaching geography only. */
export const COASTLINES: readonly (readonly number[])[] = [
  [-166, 65, -144, 70, -112, 72, -83, 70, -55, 51, -76, 43, -82, 25, -98, 17, -81, 8, -102, 15, -117, 31, -127, 48, -151, 59, -166, 55],
  [-81, 10, -61, 10, -35, -7, -48, -26, -68, -55, -76, -17, -82, -5],
  [-18, 35, 9, 37, 32, 31, 43, 12, 52, 10, 35, -21, 19, -35, 10, -15, 8, 5, -14, 5],
  [-9, 36, -12, 55, 28, 71, 82, 73, 142, 70, 177, 62, 151, 48, 124, 39, 106, 5, 98, 15, 80, 7, 65, 26, 50, 17, 33, 39, 10, 44],
  [112, -12, 140, -10, 154, -26, 146, -39, 113, -32],
  [-72, 62, -50, 81, -20, 80, -31, 61],
  [44, -13, 50, -16, 45, -26],
  [129, 32, 144, 45, 141, 35],
];

export const SURFACES = ['Ocean', 'Ice', 'Land', 'Forest', 'Sky'] as const;
export const SURFACE_KELVIN = [122, 232, 267, 286, 3] as const;

/** Index into SURFACES for a point on the globe. */
export function surfaceAt(lat: number, lon: number): number {
  const x = ((lon + 540) % 360) - 180;
  if (Math.abs(lat) > 72 || lat < -66) return 1;
  for (const a of COASTLINES) {
    let inside = false;
    for (let i = 0, j = a.length - 2; i < a.length; j = i, i += 2) {
      const crosses = a[i + 1] > lat !== a[j + 1] > lat;
      if (crosses && x < ((a[j] - a[i]) * (lat - a[i + 1])) / (a[j + 1] - a[i + 1]) + a[i]) inside = !inside;
    }
    if (inside) return Math.abs(lat) < 13 ? 3 : 2;
  }
  return 0;
}

export interface Orbit {
  /** Longitude of the ascending node, degrees. */
  node: number;
  inclination: number;
  altitude: number;
}

export function groundPoint(o: Orbit, phase: number): [lat: number, lon: number] {
  const a = phase * DEG;
  const i = o.inclination * DEG;
  const lat = Math.asin(Math.sin(i) * Math.sin(a)) / DEG;
  const lon = ((o.node + Math.atan2(Math.cos(i) * Math.sin(a), Math.cos(a)) / DEG + 540) % 360) - 180;
  return [lat, lon];
}

const EARTH_RADIUS = 6371;

/** Antenna temperature for a nadir beam: rings of 0.5 degree, 24 bearings each. */
export function footprintMix(o: Orbit, phase: number, gain: (angle: number) => number) {
  const [lat, lon] = groundPoint(o, phase);
  const a = lat * DEG;
  const r = EARTH_RADIUS;
  const h = o.altitude;
  const horizon = Math.asin(r / (r + h));
  const bins = [0, 0, 0, 0, 0];
  let total = 0;
  for (let j = 0; j < 360; j++) {
    const t = ((j + 0.5) * Math.PI) / 360;
    const w = Math.sin(t) * gain(t / DEG);
    if (w < 1e-13) continue;
    total += w;
    if (t >= horizon) {
      bins[4] += w;
      continue;
    }
    const d = Math.asin(((r + h) * Math.sin(t)) / r) - t;
    for (let k = 0; k < 24; k++) {
      const q = (Math.PI * k) / 12;
      const l = Math.asin(clamp(Math.sin(a) * Math.cos(d) + Math.cos(a) * Math.sin(d) * Math.cos(q), -1, 1));
      const m =
        lon + Math.atan2(Math.sin(q) * Math.sin(d) * Math.cos(a), Math.cos(d) - Math.sin(a) * Math.sin(l)) / DEG;
      bins[surfaceAt(l / DEG, m)] += w / 24;
    }
  }
  const shares = bins.map((x) => x / total);
  return { lat, lon, shares, kelvin: sum(shares.map((s, i) => s * SURFACE_KELVIN[i])) };
}

export const orbitTrack = (o: Orbit, gain: (angle: number) => number) =>
  range(73, (i) => footprintMix(o, i * 5, gain).kelvin);
