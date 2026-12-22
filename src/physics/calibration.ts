import { COSMIC_BACKGROUND, DEG, INSTRUMENT, fromDb, gaussian, mean, range, seeded, toDb, transmission } from './core';
import { cascade, classChain } from './receiver';

const { cold: COLD, warm: WARM, receiverNoise: TRX, bandwidthMHz: BW } = INSTRUMENT;

/** Straight line through two loads. */
export function twoPoint(tCold: number, cCold: number, tWarm: number, cWarm: number) {
  const gain = (cWarm - cCold) / (tWarm - tCold);
  return { gain, receiverNoise: cCold / gain - tCold, toKelvin: (counts: number) => tCold + (counts - cCold) / gain };
}

/** Y-factor of a receiver with this noise, and what a 0.1 dB power error would do to the answer. */
export function yFactor(trx: number, warm: number = WARM, cold: number = COLD) {
  const y = (warm + trx) / (cold + trx);
  const solve = (r: number) => (warm - r * cold) / (r - 1);
  return { y, db: toDb(y), trx: solve(y), noiseFigure: noiseFigure(trx), errorPer01dB: Math.abs(solve(y * fromDb(0.1)) - trx) };
}

export const noiseFigure = (kelvin: number) => toDb(1 + kelvin / 290);

/** Calibration error when the cold load is really warmer than we assume. */
export const coldLoadError = (extra: number, scene: number, warm: number = WARM, cold: number = COLD) =>
  cold + ((scene - cold - extra) * (warm - cold)) / (warm - cold - extra) - scene;

/** Calibration error for a detector that compresses by `percent` at the warm load. */
export function compressionError(percent: number, scene: number): number {
  const counts = (t: number) => (t + TRX) * (1 - ((percent / 100) * (t + TRX)) / (WARM + TRX));
  return twoPoint(COLD, counts(COLD), WARM, counts(WARM)).toKelvin(counts(scene)) - scene;
}

/** Receiver noise when a lossy line at `physical` kelvin sits before the amplifier. */
export function lossBeforeAmplifier(lossDb: number, physical = 300, trx: number = TRX) {
  const l = fromDb(lossDb);
  const kelvin = physical * (l - 1) + l * trx;
  return { kelvin, noiseFigure: noiseFigure(kelvin) };
}

/** The radiometer equation, for one reading. */
export const sensitivity = (ms: number, system = 200 + TRX, bandwidthMHz: number = BW) =>
  system / Math.sqrt((bandwidthMHz * 1e6 * ms) / 1000);

const noiseAtOneSecond = sensitivity(1000);

/** White noise plus a linear drift in mK/s. */
export const allanModel = (tau: number, drift: number, white = noiseAtOneSecond) =>
  Math.sqrt((white * white) / tau + ((drift / 1000) ** 2 * tau * tau) / 2);
export const bestAveragingTime = (drift: number, white = noiseAtOneSecond) =>
  drift > 0 ? Math.cbrt((white * white) / (drift / 1000) ** 2) : Infinity;

/** Clear sky at S band against angle from the zenith. */
export function skyBrightness(zenith: number, opacity = 0.008, air = 275) {
  const airMass = 1 / Math.cos(zenith * DEG);
  const t = Math.exp(-opacity * airMass);
  return { airMass, kelvin: COSMIC_BACKGROUND * t + air * (1 - t) };
}

/** Total-power and Dicke estimates of a 180 K field when the gain drifts. */
export function gainDrift(percent: number) {
  const g = 10 * (1 + percent / 100);
  const field = g * (180 + TRX);
  const reference = g * (200 + TRX);
  return { field, reference, direct: field / 10 - TRX, switched: 200 + (field - reference) / 10 };
}

/** State of the class chain after stage 0 (horn) to 4 (SDR), for a given scene. */
export function chainAfter(stage: number) {
  const parts = classChain().slice(0, stage);
  return stage === 0 ? { gain: 1, noise: 0 } : cascade(parts);
}

// Four-state receiver: Input 1, cold reference C, Input 2, warm reference H.

export const FOUR_STATE_COLUMNS = [
  'time_s', 'frequency_MHz', 'input1_ct', 'C_ct', 'input2_ct', 'H_ct',
  'C_K', 'H_K', 'front_K', 'loss1_dB', 'loss2_dB', 'check2_K',
] as const;
export type FourStateRow = number[];

export interface FourStateOffsets {
  loss1: number;
  loss2: number;
  cold: number;
}

export function demoFourState(channel: number, plate: number, seed: number): FourStateRow[] {
  const r = seeded(seed);
  const f = 3300 + 100 * channel;
  const setpoint = 311.15 + 2 * plate;
  return range(120, (i) => {
    const t = setpoint + 0.82 * Math.sin(i * 0.09);
    const g = 10 * (1 + 0.003 * (t - 313.15) + 0.0001 * i);
    const c = 90 + 0.012 * (f - 3400) + 0.2 * (t - 313.15);
    const rx = 110 + 0.5 * (t - 313.15);
    const scene = 170 + 11 * Math.sin(0.16 * i);
    const check = 195;
    const l1 = 0.42 + 0.00015 * (f - 3400);
    const l2 = 0.37;
    const count = (x: number) => g * (x + rx) * (1 + gaussian(r) / Math.sqrt(30e6 * 0.25));
    const path = (x: number, l: number) => t + (x - t) * transmission(l);
    return [i * 1.1, f, count(path(scene, l1)), count(c), count(path(check, l2)), count(t), c, t, t, l1, l2, check];
  });
}

export function parseFourState(text: string): FourStateRow[] {
  const lines = text.trim().split(/\r?\n/);
  if (lines.length < 3 || lines.length > 10001) throw Error('The file needs between 2 and 10,000 cycles.');
  const split = (l: string) => l.split(',').map((v) => v.trim().replace(/^"(.*)"$/, '$1'));
  const head = split(lines.shift()!);
  const index = FOUR_STATE_COLUMNS.map((c) => head.indexOf(c));
  const missing = FOUR_STATE_COLUMNS.filter((_, i) => index[i] < 0);
  if (missing.length) throw Error(`Missing columns: ${missing.join(', ')}. Download the example to see the format.`);
  let last = -Infinity;
  return lines.map((l, i) => {
    const cells = split(l);
    const row = index.map((j) => (cells[j] ? Number(cells[j]) : NaN));
    const [t, f, a, c, b, h, ck, hk, front, l1, l2, check] = row;
    const fail = (why: string) => {
      throw Error(`Row ${i + 2}: ${why}`);
    };
    if (cells.length !== head.length || !row.every(Number.isFinite)) fail('a value is missing or not a number.');
    if (t <= last) fail('times must increase.');
    if (f <= 0 || Math.min(a, b, c, h) <= 0) fail('frequency and counts must be positive.');
    if (h <= c || hk <= ck + 5) fail('the warm reference must be above the cold one by more than 5 K.');
    if (ck <= 0 || front <= 0 || check < 0) fail('temperatures must be positive.');
    if (Math.min(l1, l2) < 0 || Math.max(l1, l2) > 20) fail('losses must be between 0 and 20 dB.');
    last = t;
    return row;
  });
}

export function fitFourState(rows: readonly FourStateRow[], o: FourStateOffsets) {
  return rows.map(([time, frequency, a, c, b, h, ck, hk, front, l1, l2, check]) => {
    const line = twoPoint(ck + o.cold, c, hk, h);
    const undoLoss = (counts: number, loss: number) => front + (line.toKelvin(counts) - front) / transmission(loss);
    const input1 = undoLoss(a, l1 + o.loss1);
    const input2 = undoLoss(b, l2 + o.loss2);
    return { time, frequency, gain: line.gain, receiverNoise: line.receiverNoise, input1, input2, check, residual: input2 - check };
  });
}

/** Freeze the average calibration of the first 60% of cycles and test it on the rest. */
export function holdOut(rows: readonly FourStateRow[], o: FourStateOffsets) {
  const training = Math.max(1, Math.floor(0.6 * rows.length));
  const fits = fitFourState(rows, o);
  const channels = new Map<number, { gain: number[]; offset: number[] }>();
  fits.slice(0, training).forEach((f) => {
    const c = channels.get(f.frequency) ?? { gain: [], offset: [] };
    c.gain.push(f.gain);
    c.offset.push(f.receiverNoise * f.gain);
    channels.set(f.frequency, c);
  });
  const test = fits.slice(training).flatMap((f, i) => {
    const c = channels.get(f.frequency);
    if (!c) return [];
    const [, , , , b, , , , front, , l2, check] = rows[training + i];
    const switchT = (b - mean(c.offset)) / mean(c.gain);
    const frozen = front + (switchT - front) / transmission(l2 + o.loss2) - check;
    return [{ time: f.time, frequency: f.frequency, frozen, live: f.residual }];
  });
  return { training, test };
}

// Field recordings with a cold and a warm load in every cycle.

export const RECORDING_COLUMNS =
  'time_s,lat_deg,lon_deg,scene_ct,cold_ct,hot_ct,cold_K,hot_K,receiver_K,rfi_flag';

export interface RecordingRow {
  raw: number[];
  time: number;
  lat: number;
  lon: number;
  kelvin: number;
  gain: number;
  sensor: number;
  flagged: boolean;
  /** The scene lies outside the two loads. */
  extrapolated: boolean;
}

export function calibrateRecordingRow(raw: number[], line = 0): RecordingRow {
  const [time, lat, lon, scene, c, h, ck, hk, sensor, flag] = raw;
  const ok =
    raw.length === 10 &&
    raw.every(Number.isFinite) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lon) <= 180 &&
    time >= 0 &&
    h > c &&
    hk > ck &&
    ck > 0 &&
    sensor > 0 &&
    (flag === 0 || flag === 1);
  if (!ok) throw Error(`Row ${line + 2}: check the numbers, the coordinates, the load order and the flag (0 or 1).`);
  const cal = twoPoint(ck, c, hk, h);
  return {
    raw, time, lat, lon, sensor,
    kelvin: cal.toKelvin(scene),
    gain: cal.gain,
    flagged: flag === 1,
    extrapolated: scene < c || scene > h,
  };
}

export function parseRecording(text: string): RecordingRow[] {
  const lines = text.trim().split(/\r?\n/);
  if (lines.shift()?.trim() !== RECORDING_COLUMNS) throw Error(`The first line must be "${RECORDING_COLUMNS}".`);
  if (lines.length < 2 || lines.length > 50000) throw Error('The file needs between 2 and 50,000 rows.');
  let last = -1;
  return lines.map((l, i) => {
    const row = calibrateRecordingRow(l.split(',').map((v) => (v.trim() ? Number(v) : NaN)), i);
    if (row.time <= last) throw Error(`Row ${i + 2}: times must increase.`);
    last = row.time;
    return row;
  });
}

export function demoRecording(): RecordingRow[] {
  const g = seeded(522);
  return range(241, (i) => {
    const rx = 289 + 6 * Math.sin(i / 63);
    const k = 10 + 0.04 * (rx - 289);
    const flag = +(i > 90 && i < 120 && i % 4 !== 0);
    const t = 195 + 12 * Math.sin(i / 57) + flag * 18 + gaussian(g) * 0.28;
    const lat = 35.728 + 0.0006 * Math.sin(i / 37);
    return calibrateRecordingRow([i * 0.5, lat, -78.703 + i * 0.000026, k * (t + 90), k * 180, k * 390, 90, 300, rx, flag], i);
  });
}
