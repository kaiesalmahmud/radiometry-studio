import { mean, fromDb, noisePowerDbm, range, sum, toDb, transmission } from './core';

export type PartKind = 'lna' | 'filter' | 'cable' | 'amp' | 'sdr';

/** `db` is a gain for active parts and a loss for passive ones. `kelvin` is the noise
 *  temperature of an active part and the physical temperature of a passive one. */
export interface Part {
  kind: PartKind;
  db: number;
  kelvin: number;
}

export const PART_NAMES: Record<PartKind, string> = {
  lna: 'Low-noise amplifier',
  filter: 'Bandpass filter',
  cable: 'Cable',
  amp: 'Gain stage',
  sdr: 'SDR input',
};
export const NEW_PART: Record<Exclude<PartKind, 'sdr'>, Part> = {
  lna: { kind: 'lna', db: 22, kelvin: 65 },
  amp: { kind: 'amp', db: 12, kelvin: 220 },
  cable: { kind: 'cable', db: 0.6, kelvin: 300 },
  filter: { kind: 'filter', db: 1.5, kelvin: 295 },
};
/** Example prices (USD) and power draw (W) per part. */
export const PART_COST: Record<PartKind, [usd: number, watts: number]> = {
  filter: [350, 0],
  cable: [70, 0],
  lna: [480, 1.8],
  amp: [290, 2.2],
  sdr: [1450, 12],
};

export const isPassive = (p: Part) => p.kind === 'filter' || p.kind === 'cable';

/** The class radiometer's chain: 110 K in total, referred to the horn. */
export const classChain = (): Part[] => [
  { kind: 'lna', db: 22, kelvin: 95 },
  { kind: 'filter', db: 1.5, kelvin: 295 },
  { kind: 'cable', db: 0.6, kelvin: 300 },
  { kind: 'sdr', db: 0, kelvin: 1350 },
];

export interface CascadePart extends Part {
  /** Noise the part adds at its own input. */
  local: number;
  /** The same noise referred to the input of the chain. */
  added: number;
  /** Gain from the input up to and including this part, as a ratio. */
  gainSoFar: number;
  noiseSoFar: number;
}

/** Friis cascade of matched parts. */
export function cascade(parts: readonly Part[]) {
  let gain = 1;
  let noise = 0;
  const out: CascadePart[] = parts.map((p) => {
    const g = isPassive(p) ? transmission(p.db) : fromDb(p.db);
    const local = isPassive(p) ? p.kelvin * (1 / g - 1) : p.kelvin;
    const added = local / gain;
    noise += added;
    gain *= g;
    return { ...p, local, added, gainSoFar: gain, noiseSoFar: noise };
  });
  return { gain, gainDb: toDb(gain), noise, parts: out };
}

export function isValidChain(parts: readonly Part[]): boolean {
  return (
    parts.length >= 1 &&
    parts.length <= 8 &&
    parts.every(
      (p, i) =>
        p.kind in PART_NAMES &&
        (i === parts.length - 1) === (p.kind === 'sdr') &&
        p.db >= 0 &&
        p.db <= (p.kind === 'sdr' ? 0 : isPassive(p) ? 6 : 35) &&
        p.kelvin >= 1 &&
        p.kelvin <= 3500,
    )
  );
}

export const ARCHITECTURES = ['Total power', 'Dicke, half the time on a load', 'Time shared, half on the scene'] as const;
const ARCH_COST = [0, 320, 550];
const ARCH_WATTS = [0, 1, 2];

export interface ReceiverSettings {
  scene: number;
  bandwidthMHz: number;
  dwellMs: number;
  architecture: number;
  vswr: number;
}

/** Sensitivity, cost and power of a complete receiver. */
export function solveReceiver(parts: readonly Part[], s: ReceiverSettings) {
  const chain = cascade(parts);
  const reflected = ((s.vswr - 1) / (s.vswr + 1)) ** 2;
  const coupled = 1 - reflected;
  const system = s.scene * coupled + chain.noise;
  const reference = 290 * coupled + chain.noise;
  const samples = s.bandwidthMHz * 1000 * s.dwellMs;
  const spread =
    s.architecture === 0
      ? system
      : s.architecture === 1
        ? Math.SQRT2 * Math.hypot(system, reference)
        : Math.SQRT2 * system;
  return {
    chain,
    reflected,
    sensitivity: spread / (coupled * Math.sqrt(samples)),
    cost: sum(parts.map((p) => PART_COST[p.kind][0])) + ARCH_COST[s.architecture],
    watts: sum(parts.map((p) => PART_COST[p.kind][1])) + ARCH_WATTS[s.architecture],
    outputDbm: noisePowerDbm(system, s.bandwidthMHz) + chain.gainDb,
  };
}

/** Rows of [MHz, S11 dB, S21 dB]. */
export type FilterResponse = [mhz: number, s11: number, s21: number][];

export const demoFilter: FilterResponse = range(81, (i) => [
  3200 + i * 5,
  -18 + 2 * Math.cos(i / 6),
  -1.1 - 6 * ((i - 40) / 40) ** 6 + 0.12 * Math.sin(i / 4),
]);

export function assertIncreasing(rows: readonly (readonly number[])[]) {
  if (rows.length < 2 || rows.length > 30000) throw Error('The file needs between 2 and 30,000 rows.');
  rows.forEach((r, i) => {
    if (!r.every(Number.isFinite)) throw Error(`Row ${i + 1} has a value that is not a number.`);
    if (i && r[0] <= rows[i - 1][0]) throw Error('The first column must increase from row to row.');
  });
}

/** Two-port Touchstone (.s2p) file, 50 ohm, in DB, MA or RI format. */
export function parseS2p(text: string): FilterResponse {
  let header: RegExpMatchArray | null = null;
  const rows: FilterResponse = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.split('!')[0].trim().toLowerCase();
    if (!line) continue;
    if (line.startsWith('#')) {
      const m = line.match(/^#\s*(hz|khz|mhz|ghz)\s+s\s+(db|ma|ri)\s+r\s+50(?:\.0+)?$/);
      if (!m || header || rows.length) throw Error('The file needs one option line such as "# MHz S DB R 50".');
      header = m;
      continue;
    }
    const a = line.split(/\s+/).map(Number);
    if (!header || a.length !== 9 || !a.every(Number.isFinite))
      throw Error('Each line needs a frequency and four S-parameter pairs.');
    const format = header[2];
    const db = (j: number) => {
      if (format === 'db') return a[j];
      const size = format === 'ri' ? Math.hypot(a[j], a[j + 1]) : a[j];
      if (size < 0) throw Error('A magnitude is negative.');
      return 20 * Math.log10(Math.max(size, 1e-15));
    };
    const unit = { hz: 1e-6, khz: 1e-3, mhz: 1, ghz: 1000 }[header[1]]!;
    const row: FilterResponse[number] = [a[0] * unit, db(1), db(3)];
    if (row[0] <= 0 || row[1] > 1e-8 || row[2] > 1e-8 || fromDb(row[1]) + fromDb(row[2]) > 1.0001)
      throw Error('A filter cannot pass or reflect more power than it receives. Check the units.');
    rows.push(row);
  }
  assertIncreasing(rows);
  return rows;
}

/** Linear interpolation in a table sorted by its first column. Null outside the table. */
export function interpolate(rows: readonly (readonly number[])[], x: number, column: number): number | null {
  if (x < rows[0][0] || x > rows[rows.length - 1][0]) return null;
  let lo = 0;
  let hi = rows.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (rows[m][0] <= x) lo = m;
    else hi = m;
  }
  const [a, b] = [rows[lo], rows[hi]];
  return a[column] + ((x - a[0]) / (b[0] - a[0])) * (b[column] - a[column]);
}

/** Band-averaged loss of a measured filter, from its forward power. Null if the band leaves the table. */
export function filterLoss(response: FilterResponse, centreMHz: number, bandwidthMHz: number): number | null {
  const db = range(101, (i) => interpolate(response, centreMHz - bandwidthMHz / 2 + (bandwidthMHz * i) / 100, 2));
  if (db.some((v) => v === null)) return null;
  const g = db.map((v) => fromDb(v!));
  return -toDb((mean(g) * 101 - 0.5 * (g[0] + g[100])) / 100);
}
