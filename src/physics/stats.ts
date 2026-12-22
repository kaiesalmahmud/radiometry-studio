import { gaussian, mean, median, range, seeded } from './core';

export type PairedRow = [group: number, reference: number, baseline: number, candidate: number];
export const PAIRED_COLUMNS = 'group,reference_K,baseline_K,candidate_K';

export function demoPairs(): PairedRow[] {
  const r = seeded(733);
  return range(96, (i) => {
    const g = Math.floor(i / 12);
    const t = 167 + 40 * Math.sin(i / 31);
    const noise = gaussian(r) * 0.4;
    return [g, t, t + noise + 1.4 * Math.sin(g) + 0.55, t + noise + 0.65 * Math.cos(g) + 0.08];
  });
}

export function parsePairs(text: string): PairedRow[] {
  const lines = text.trim().split(/\r?\n/);
  if (lines.shift()?.trim() !== PAIRED_COLUMNS) throw Error(`The first line must be "${PAIRED_COLUMNS}".`);
  if (lines.length < 2 || lines.length > 50000) throw Error('The file needs between 2 and 50,000 rows.');
  return lines.map((l, i) => {
    const v = l.split(',').map((x) => (x.trim() ? Number(x) : NaN));
    if (v.length !== 4 || !v.every(Number.isFinite) || !Number.isSafeInteger(v[0]))
      throw Error(`Row ${i + 2} needs a whole-number group and three temperatures.`);
    return v as PairedRow;
  });
}

/** Bootstrap interval for the improvement of one method over another, resampling rows or whole groups. */
export function comparePairs(rows: readonly PairedRow[], byGroup: boolean, absolute: boolean, seed: number) {
  const groups = new Map<number, [n: number, a: number, b: number]>();
  const loss = (x: number) => (absolute ? Math.abs(x) : x * x);
  const finish = (x: number) => (absolute ? x : Math.sqrt(Math.max(0, x)));
  rows.forEach(([g, truth, a, b], i) => {
    const k = byGroup ? g : i;
    const t = groups.get(k) ?? [0, 0, 0];
    groups.set(k, [t[0] + 1, t[1] + loss(a - truth), t[2] + loss(b - truth)]);
  });
  const units = [...groups.values()];
  const r = seeded(seed);
  const reduce = (draw: boolean) => {
    let [m, x, y] = [0, 0, 0];
    for (let j = 0; j < units.length; j++) {
      const v = units[draw ? Math.floor(r() * units.length) : j];
      m += v[0];
      x += v[1];
      y += v[2];
    }
    return [finish(x / m), finish(y / m)];
  };
  const [baseline, candidate] = reduce(false);
  const draws =
    units.length > 1
      ? range(1000, () => {
          const [x, y] = reduce(true);
          return x - y;
        }).sort((p, q) => p - q)
      : [];
  return { units: units.length, baseline, candidate, gain: baseline - candidate, low: draws[24], high: draws[974], draws };
}

/** Robust one-sided outlier cut: median + factor x scaled median absolute deviation. */
export function robustCut(values: readonly number[], factor: number, groupOf?: (i: number) => number) {
  const limitOf = (a: readonly number[]) => {
    const m = median(a);
    return m + factor * 1.4826 * median(a.map((x) => Math.abs(x - m)));
  };
  let limit: number;
  let cut: boolean[];
  if (groupOf) {
    const groups = new Map<number, number[]>();
    values.forEach((v, i) => {
      const k = groupOf(i);
      const g = groups.get(k);
      if (g) g.push(v);
      else groups.set(k, [v]);
    });
    const means = new Map([...groups].map(([k, v]) => [k, mean(v)]));
    limit = limitOf([...means.values()]);
    cut = values.map((_, i) => means.get(groupOf(i))! > limit);
  } else {
    limit = limitOf(values);
    cut = values.map((v) => v > limit);
  }
  const kept = values.filter((_, i) => !cut[i]);
  return { cut, limit, mean: mean(kept), kept: kept.length / values.length };
}
