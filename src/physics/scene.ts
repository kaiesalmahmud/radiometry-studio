import { COSMIC_BACKGROUND, DEG, gaussian, range, seeded, sum } from './core';

export const HORIZONTAL = 0;
export const VERTICAL = 1;

export interface Scene {
  soil: number;
  permittivity: number;
  canopy: number;
  /** Canopy optical depth at nadir. */
  opacity: number;
  albedo: number;
  airDepth: number;
  air: number;
}

export const defaultScene: Scene = {
  soil: 294,
  permittivity: 12,
  canopy: 286,
  opacity: 0.25,
  albedo: 0.05,
  airDepth: 0.015,
  air: 265,
};

/** Fresnel power reflectivity of a smooth surface. */
export function reflectivity(permittivity: number, angle: number, pol: number): number {
  const mu = Math.cos(angle * DEG);
  const root = Math.sqrt(permittivity - Math.sin(angle * DEG) ** 2);
  const x = mu * (pol === VERTICAL ? permittivity : 1);
  return ((x - root) / (x + root)) ** 2;
}

/** Brightness at the sensor: smooth soil under a scattering canopy and a thin air layer (tau-omega model). */
export function brightness(s: Scene, angle: number, pol: number) {
  const mu = Math.cos(angle * DEG);
  const r = reflectivity(s.permittivity, angle, pol);
  const g = Math.exp(-s.opacity / mu);
  const a = Math.exp(-s.airDepth / mu);
  const down = (1 - a) * s.air + a * COSMIC_BACKGROUND;
  const leaves = (1 - s.albedo) * (1 - g) * s.canopy;
  const terms = {
    soil: a * g * (1 - r) * s.soil,
    canopyUp: a * leaves,
    canopyReflected: a * r * g * leaves,
    skyReflected: a * g * g * r * down,
    airUp: (1 - a) * s.air,
  };
  return { total: sum(Object.values(terms)), terms, reflectivity: r, canopyTransmission: g };
}

/** Teaching law that links water to permittivity. Not a calibrated soil model. */
export const soilPermittivity = (moisture: number) => 3 + 50 * moisture;

/** The field used in the canopy and soil moisture trips (40 degrees, class settings). */
export const farmScene = (moisture: number, opacity: number): Scene => ({
  soil: 295,
  permittivity: soilPermittivity(moisture),
  canopy: 290,
  opacity,
  albedo: 0.05,
  airDepth: 0.02,
  air: 275,
});

export interface RetrievalInput {
  scene: Scene;
  angle: number;
  soil: number;
  noise: number;
  /** Fixed canopy opacity, or null to search for it too. */
  fixedOpacity: number | null;
}

export const dualPol = (i: RetrievalInput, moisture: number, opacity: number): [h: number, v: number] => {
  const s = { ...i.scene, soil: i.soil, opacity, permittivity: soilPermittivity(moisture) };
  return [brightness(s, i.angle, HORIZONTAL).total, brightness(s, i.angle, VERTICAL).total];
};

export const simulatePair = (i: RetrievalInput, moisture: number, opacity: number, bias: number, seed: number) => {
  const r = seeded(seed);
  return dualPol(i, moisture, opacity).map((v) => v + bias + i.noise * gaussian(r)) as [number, number];
};

/** Grid search over moisture (0 to 0.5) and canopy opacity (0 to 1). */
export function retrieveMoisture(i: RetrievalInput, observed: readonly [number, number]) {
  const opacities = i.fixedOpacity === null ? range(51, (j) => j * 0.02) : [i.fixedOpacity];
  const grid = opacities.flatMap((opacity) =>
    range(101, (k) => {
      const moisture = k * 0.005;
      const fit = dualPol(i, moisture, opacity);
      return { moisture, opacity, fit, cost: sum(fit.map((x, j) => ((x - observed[j]) / i.noise) ** 2)) };
    }),
  );
  const best = grid.reduce((a, b) => (b.cost < a.cost ? b : a));
  return { grid, best, near: grid.filter((c) => c.cost <= best.cost + 1) };
}

/** Tripod view of a dry and a wet field, both at 295 K under a 10 K sky. */
export function twoFields(dryPercent: number, gain: number, receiverNoise: number, extra = 0) {
  const dry = 0.9 * 295 + 0.1 * 10;
  const wet = 0.65 * 295 + 0.35 * 10;
  const antenna = wet + ((dry - wet) * dryPercent) / 100;
  const counts = gain * (antenna + receiverNoise + extra);
  const cold = gain * (77 + receiverNoise);
  const warm = gain * (300 + receiverNoise);
  return { dry, wet, antenna, counts, cold, warm, calibrated: 77 + ((counts - cold) * 223) / (warm - cold) };
}

/** Circular footprint 40 km inland of a straight coast, seen from 520 km. */
export function coastFootprint(fullAngle: number) {
  const width = 2 * 520 * Math.tan((fullAngle * DEG) / 2);
  const z = Math.min(1, 80 / width);
  const land = 0.5 + (Math.asin(z) + z * Math.sqrt(1 - z * z)) / Math.PI;
  return { width, land, brightness: 120 + 150 * land };
}
