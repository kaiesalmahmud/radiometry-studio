import { INSTRUMENT, clamp, gaussian, mean, median, range, rms, seeded, sum, transmission } from './core';
import { fft, spectralKurtosis } from './signal';

// Part 1. Time-frequency screening: 64 cycles of 32 channels, with a transmitter in some of them.

export const POLICIES = ['Keep everything', 'Cut hot cells', 'Cut hot channels', 'Cut hot cycles', 'Use the quieter half-band'] as const;
export const CHANNELS = 32;
export const CYCLES = 64;

export interface SharedBand {
  scene: number;
  receiverNoise: number;
  bandwidthMHz: number;
  dwellMs: number;
  reference: number;
  /** Extra kelvin per affected channel, as seen by the antenna. */
  excess: number;
  dutyPercent: number;
  occupied: number;
  firstChannel: number;
  seed: number;
}

export const classBand: SharedBand = {
  scene: 180, receiverNoise: INSTRUMENT.receiverNoise, bandwidthMHz: 40, dwellMs: 250, reference: 290,
  excess: 20, dutyPercent: 30, occupied: 8, firstChannel: 12, seed: 72,
};

export interface Cell {
  cycle: number;
  channel: number;
  extra: number;
  kelvin: number;
}

export function observeBand(b: SharedBand) {
  const r = seeded(b.seed);
  const samples = ((b.bandwidthMHz * 1e6) / CHANNELS) * b.dwellMs * 0.001;
  const spread = (t: number) => Math.hypot(t + b.receiverNoise, b.reference + b.receiverNoise) / Math.sqrt(samples);
  const left = Math.min(b.firstChannel, CHANNELS - b.occupied);
  const rows = range(CYCLES, (cycle) => {
    const on = r() < b.dutyPercent / 100;
    return range(CHANNELS, (channel): Cell => {
      const extra = on && channel >= left && channel < left + b.occupied ? b.excess : 0;
      return { cycle, channel, extra, kelvin: b.scene + extra + spread(b.scene + extra) * gaussian(r) };
    });
  });
  const channels = range(CHANNELS, (j) => mean(rows.map((row) => row[j].kelvin)));
  const half = (k: number) => sum(channels.slice(k, k + 16));
  let quiet = 0;
  for (let k = 1; k <= 16; k++) if (half(k) < half(quiet)) quiet = k;
  return {
    truth: b.scene, sigma: spread(b.scene), cells: rows.flat(), channels,
    cycles: rows.map((row) => mean(row.map((c) => c.kelvin))), quiet, left,
  };
}

export type BandObservation = ReturnType<typeof observeBand>;

export function screenBand(q: BandObservation, policy: number, threshold: number) {
  const group = policy === 2 ? CYCLES : policy === 3 ? CHANNELS : 1;
  const limit = q.truth + (threshold * q.sigma) / Math.sqrt(group);
  const cut = q.cells.map((c) =>
    policy === 0
      ? false
      : policy === 4
        ? c.channel < q.quiet || c.channel >= q.quiet + 16
        : (policy === 2 ? q.channels[c.channel] : policy === 3 ? q.cycles[c.cycle] : c.kelvin) > limit,
  );
  const kept = q.cells.filter((_, i) => !cut[i]);
  const bad = q.cells.filter((c) => c.extra > 0).length;
  const clean = q.cells.length - bad;
  const caught = q.cells.filter((c, i) => cut[i] && c.extra > 0).length;
  const lost = q.cells.filter((c, i) => cut[i] && c.extra === 0).length;
  const estimate = kept.length ? mean(kept.map((c) => c.kelvin)) : null;
  return {
    cut, estimate,
    error: estimate === null ? null : estimate - q.truth,
    noise: kept.length ? q.sigma / Math.sqrt(kept.length) : null,
    residual: kept.length ? mean(kept.map((c) => c.extra)) : null,
    kept: kept.length / q.cells.length,
    caught: bad ? caught / bad : null,
    falseCuts: clean ? lost / clean : null,
  };
}

/** Rank rules on practice captures, then score the winner once on captures it has not seen. */
export function searchPolicies(b: SharedBand, lossPenalty: number, captures: number) {
  const options = [{ policy: 0, threshold: 3 }, ...[1, 2, 3].flatMap((policy) => [2, 3, 5, 8].map((threshold) => ({ policy, threshold }))), { policy: 4, threshold: 3 }];
  const make = (offset: number) => range(captures, (i) => observeBand({ ...b, seed: b.seed + offset + 7919 * (i + 1) }));
  const score = (set: BandObservation[], o: { policy: number; threshold: number }) => {
    const runs = set.map((q) => screenBand(q, o.policy, o.threshold));
    const errors = runs.filter((r) => r.error !== null).map((r) => r.error!);
    const kept = mean(runs.map((r) => r.kept));
    const error = errors.length ? rms(errors) : Infinity;
    return { ...o, error, kept, score: error + lossPenalty * (1 - kept) };
  };
  const practice = make(0);
  const fresh = make(500009);
  const ranking = options.map((o) => score(practice, o)).sort((x, y) => x.score - y.score);
  return { ranking, winner: score(fresh, ranking[0]), baseline: score(fresh, options[0]) };
}

// Part 2. Detectors on raw I/Q: power against spectral kurtosis.

export const SIGNALS = ['Steady tone', 'Pulsed tone', 'Wideband (OFDM-like)'] as const;
export const DETECTORS = ['None', 'Power', 'Kurtosis', 'Either'] as const;
const N = 128;

export interface IqScene {
  scene: number;
  receiverNoise: number;
  lossDb: number;
  hardware: number;
  /** -1 for no signal, else an index into SIGNALS. */
  signal: number;
  excess: number;
  dutyPercent: number;
  offsetPercent: number;
}

export const classIq: IqScene = {
  scene: 180, receiverNoise: 110, lossDb: 0.8, hardware: 300, signal: 1, excess: 8, dutyPercent: 20, offsetPercent: 15,
};

/** 128 blocks of 128 I/Q samples, reduced to mean power and spectral kurtosis per frequency bin. */
export function captureIq(s: IqScene, seed: number) {
  const frames = 128;
  const u = transmission(s.lossDb);
  const base = u * s.scene + (1 - u) * s.hardware + s.receiverNoise;
  const rnd = seeded(seed);
  const src = seeded(seed + 51);
  const noise = Math.sqrt(base / 2);
  const power = s.excess * u;
  const centre = clamp(Math.round((s.offsetPercent * N) / 100), -63, 63);
  const start = clamp(centre - 19, -64, 26);
  const hot = Math.round((frames * s.dutyPercent) / 100);
  const s1 = new Array<number>(N).fill(0);
  const s2 = new Array<number>(N).fill(0);
  for (let b = 0; b < frames; b++) {
    const x = new Array<number>(N).fill(0);
    const y = new Array<number>(N).fill(0);
    if (s.signal === 0 || s.signal === 2 || (s.signal === 1 && (b * 37) % frames < hot)) {
      if (s.signal === 2) {
        const scale = N * Math.sqrt(power / 76);
        for (let k = start; k < start + 38; k++) {
          const i = (k + N) % N;
          x[i] = src() < 0.5 ? -scale : scale;
          y[i] = src() < 0.5 ? -scale : scale;
        }
        fft(x, y, true);
      } else
        for (let i = 0; i < N; i++) {
          const a = (2 * Math.PI * centre * i) / N;
          x[i] = Math.sqrt(power) * Math.cos(a);
          y[i] = Math.sqrt(power) * Math.sin(a);
        }
    }
    for (let i = 0; i < N; i++) {
      x[i] += noise * gaussian(rnd);
      y[i] += noise * gaussian(rnd);
    }
    fft(x, y);
    for (let i = 0; i < N; i++) {
      const j = (i + 64) % N;
      const p = (x[j] ** 2 + y[j] ** 2) / N;
      s1[i] += p;
      s2[i] += p * p;
    }
  }
  const means = s1.map((v) => v / frames);
  const kurtosis = s1.map((v, i) => spectralKurtosis(frames, v, s2[i])!);
  const truth = range(N, (i) =>
    s.signal === 2 ? i - 64 >= start && i - 64 < start + 38 : s.signal >= 0 && i === 64 + centre,
  );
  return { means, kurtosis, truth, base, frames };
}

export type IqCapture = ReturnType<typeof captureIq>;

export function detectBins(s: IqScene, d: IqCapture, method: number, threshold: number, knownFloor = false) {
  // The old app used the known thermal level by default; the median works without knowing the truth.
  const floor = knownFloor ? d.base : median(d.means);
  const root = Math.sqrt(d.frames);
  let hits = 0;
  let falseAlarms = 0;
  const kept: number[] = [];
  d.means.forEach((v, i) => {
    const p = (v / floor - 1) * root;
    const k = (Math.abs(d.kurtosis[i] - 1) * root) / 2;
    const bad = method === 1 ? p > threshold : method === 2 ? k > threshold : method === 3 ? Math.max(p, k) > threshold : false;
    if (!bad) kept.push(v);
    else if (d.truth[i]) hits++;
    else falseAlarms++;
  });
  const u = transmission(s.lossDb);
  const recover = (t: number) => s.hardware + (t - s.receiverNoise - s.hardware) / u;
  const signalBins = d.truth.filter(Boolean).length;
  return {
    hits, falseAlarms, signalBins, cleanBins: N - signalBins, kept: kept.length,
    estimate: kept.length ? recover(mean(kept)) : null,
    raw: recover(mean(d.means)),
  };
}

export function scoreDetector(s: IqScene, captures: IqCapture[], method: number, threshold: number, knownFloor = false) {
  const a = captures.map((c) => detectBins(s, c, method, threshold, knownFloor));
  const errors = a.filter((r) => r.estimate !== null).map((r) => r.estimate! - s.scene);
  return {
    method, threshold,
    caught: sum(a.map((r) => r.hits)) / sum(a.map((r) => r.signalBins)),
    falseAlarms: sum(a.map((r) => r.falseAlarms)) / sum(a.map((r) => r.cleanBins)),
    kept: mean(a.map((r) => r.kept)) / N,
    bias: errors.length ? mean(errors) : null,
    error: errors.length ? rms(errors) : null,
  };
}

export const captureSet = (s: IqScene, seed: number, n = 12) => range(n, (i) => captureIq(s, seed + i));

/** The 40-channel band of the spectrum sharing trip, cut symmetrically by n channels each side of 3399 MHz. */
export function notchBand(n: number) {
  const values = range(40, (i) => 180 + ([120, 210, 160, 70][i - 19] || 0));
  const left = values.filter((_, i) => i < 19 - n || i >= 19 + n);
  return { values, average: mean(left), keptMHz: left.length, noiseFactor: Math.sqrt(40 / left.length) };
}
