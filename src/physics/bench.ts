import { INSTRUMENT, gaussian, mean, median, range, seeded } from './core';
import { skyBrightness } from './calibration';

/** A simulated radiometer you calibrate by hand. Every case hides a field temperature and at most one fault. */

export type FaultId = 'none' | 'cold-load' | 'drift' | 'compression' | 'rfi';

export const FAULTS: Record<FaultId, { name: string; clue: string; fix: string }> = {
  none: {
    name: 'Nothing, it is healthy',
    clue: 'The sky check lands on the expected value, repeated loads agree and the field trace is steady.',
    fix: 'Calibrate on the two absorbers and read the field.',
  },
  'cold-load': {
    name: 'The cold absorber is warmer than 77 K',
    clue: 'The sky reads several kelvin too low, yet repeated loads agree and the noise diode adds the same step everywhere.',
    fix: 'Use the sky as the cold load instead of the nitrogen absorber.',
  },
  drift: {
    name: 'The gain is drifting',
    clue: 'The same absorber gives different counts a few minutes later.',
    fix: 'Read both loads again right next to the field reading and calibrate with those.',
  },
  compression: {
    name: 'The detector is not linear',
    clue: 'The noise diode adds fewer counts on the warm absorber than on the sky.',
    fix: 'Keep the field between two loads close to it. The two absorbers leave about 1 K of error here.',
  },
  rfi: {
    name: 'A transmitter is in the field view',
    clue: 'The field trace has bursts that never show up on the loads or the sky.',
    fix: 'Turn on burst rejection for the field reading.',
  },
};
export const FAULT_IDS = Object.keys(FAULTS) as FaultId[];

export type TargetId = 'warm' | 'cold' | 'sky' | 'field';
export const TARGETS: Record<TargetId, { name: string; hint: string; kelvin: number | null }> = {
  warm: { name: 'Warm absorber', hint: 'Thermometer reads 300 K', kelvin: INSTRUMENT.warm },
  cold: { name: 'Cold absorber', hint: 'Soaked in liquid nitrogen, 77 K', kelvin: INSTRUMENT.cold },
  sky: { name: 'Clear sky', hint: 'Straight up, 4.9 K expected', kelvin: skyBrightness(0).kelvin },
  field: { name: 'The field', hint: 'Unknown. This is your measurement', kelvin: null },
};

export const DIODE_KELVIN = 150;
/** Time to turn the horn to a new target, in seconds. */
export const POINTING_TIME = 30;
const SAMPLES = 120;

/** The guided cases. Later ones are random. */
export const FIRST_CASES: FaultId[] = ['none', 'cold-load', 'rfi', 'drift', 'compression'];

export function benchCase(number: number) {
  const r = seeded(number * 7919 + 13);
  range(5, () => r());
  // The first five cases cover every fault once. Case 1 is healthy, so the first try teaches the routine.
  const draw = FAULT_IDS[Math.floor(r() * FAULT_IDS.length)];
  const fault = FIRST_CASES[number - 1] ?? draw;
  return {
    number,
    fault,
    truth: Math.round((205 + 60 * r()) * 10) / 10,
    receiverNoise: Math.round(95 + 35 * r()),
    gain: 8 + 4 * r(),
    /** Fractional gain change per minute. */
    drift: fault === 'drift' ? (r() < 0.5 ? -1 : 1) * 0.004 : 0,
    compression: fault === 'compression' ? 0.05 : 0,
    coldExtra: fault === 'cold-load' ? 7 : 0,
  };
}
export type BenchCase = ReturnType<typeof benchCase>;

export interface BenchReading {
  id: number;
  target: TargetId;
  diode: boolean;
  ms: number;
  /** Seconds since the start of the session. */
  time: number;
  trace: number[];
}

export function takeReading(c: BenchCase, target: TargetId, diode: boolean, ms: number, time: number, id: number): BenchReading {
  const r = seeded(c.number * 1009 + id * 7907);
  range(3, () => r());
  const scene = target === 'field' ? c.truth : TARGETS[target].kelvin! + (target === 'cold' ? c.coldExtra : 0);
  const gain = c.gain * (1 + (c.drift * time) / 60);
  const full = INSTRUMENT.warm + c.receiverNoise;
  const samplesPerPoint = (INSTRUMENT.bandwidthMHz * 1000 * ms) / SAMPLES;
  const trace = range(SAMPLES, () => {
    const burst = c.fault === 'rfi' && target === 'field' && r() < 0.16 ? 70 : 0;
    const power = scene + burst + (diode ? DIODE_KELVIN : 0) + c.receiverNoise;
    return gain * power * (1 - (c.compression * power) / full) * (1 + gaussian(r) / Math.sqrt(samplesPerPoint));
  });
  return { id, target, diode, ms, time, trace };
}

/** Mean counts, with bursts above five robust sigmas left out if asked. */
export function readingCounts(b: BenchReading, rejectBursts: boolean) {
  if (!rejectBursts) return { counts: mean(b.trace), rejected: 0 };
  const m = median(b.trace);
  const spread = 1.4826 * median(b.trace.map((x) => Math.abs(x - m)));
  const kept = b.trace.filter((x) => Math.abs(x - m) <= 5 * spread);
  return { counts: mean(kept), rejected: b.trace.length - kept.length };
}
