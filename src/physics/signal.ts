import { gaussian, mean, range, seeded, sum } from './core';

/** In-place radix-2 FFT. The forward transform is not scaled; the inverse divides by N. */
export function fft(re: number[], im: number[], inverse = false) {
  const n = re.length;
  if (!n || n & (n - 1) || n !== im.length) throw Error('FFT size must be a power of two');
  for (let i = 1, j = 0; i < n; i++) {
    let b = n >> 1;
    for (; j & b; b >>= 1) j ^= b;
    j ^= b;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let m = 2; m <= n; m *= 2) {
    const h = m / 2;
    for (let k = 0; k < h; k++) {
      const a = ((inverse ? 2 : -2) * Math.PI * k) / m;
      const c = Math.cos(a);
      const s = Math.sin(a);
      for (let i = k; i < n; i += m) {
        const j = i + h;
        const u = c * re[j] - s * im[j];
        const v = c * im[j] + s * re[j];
        re[j] = re[i] - u;
        im[j] = im[i] - v;
        re[i] += u;
        im[i] += v;
      }
    }
  }
  if (inverse)
    for (let i = 0; i < n; i++) {
      re[i] /= n;
      im[i] /= n;
    }
}

/** Spectral kurtosis from the sum of powers and of squared powers over m blocks. 1 for noise. */
export const spectralKurtosis = (m: number, s1: number, s2: number) =>
  s1 > 0 ? ((m + 1) / (m - 1)) * ((m * s2) / (s1 * s1) - 1) : null;

export type IqSample = [i: number, q: number];

/** Noise with a tone 5 MHz above centre that is on a quarter of the time. */
export function demoIq(): IqSample[] {
  const r = seeded(991);
  return range(16384, (i) => {
    const u = i % 4096 < 1024 ? 3 : 0;
    return [gaussian(r) + u * Math.cos((i * Math.PI) / 4), gaussian(r) + u * Math.sin((i * Math.PI) / 4)];
  });
}

export function spectrum(samples: readonly IqSample[], size: number, hann: boolean, rateMsps: number) {
  const blocks = Math.floor(samples.length / size);
  const window = range(size, (i) => (hann ? 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size) : 1));
  const scale = rateMsps * 1e6 * sum(window.map((x) => x * x));
  const s1 = new Array<number>(size).fill(0);
  const s2 = new Array<number>(size).fill(0);
  const power: number[] = [];
  const waterfall = range(blocks, (b) => {
    const re = range(size, (j) => samples[b * size + j][0] * window[j]);
    const im = range(size, (j) => samples[b * size + j][1] * window[j]);
    fft(re, im);
    const row = range(size, (j) => {
      const k = (j + size / 2) % size;
      const p = (re[k] ** 2 + im[k] ** 2) / scale;
      s1[j] += p;
      s2[j] += p * p;
      return p;
    });
    power.push((sum(row) * rateMsps * 1e6) / size);
    return row;
  });
  return {
    size, blocks, waterfall, power,
    kurtosis: s1.map((s, j) => spectralKurtosis(blocks, s, s2[j])),
    density: s1.map((x) => x / blocks),
    total: mean(power),
  };
}

export function parseIqBinary(buffer: ArrayBuffer, format: 'int16' | 'float32'): IqSample[] {
  const v = new DataView(buffer);
  const size = format === 'int16' ? 2 : 4;
  if (v.byteLength % (2 * size)) throw Error('The file ends in the middle of a sample. Check the format.');
  const at = (j: number) => (format === 'int16' ? v.getInt16(j, true) : v.getFloat32(j, true));
  return checkIq(range(v.byteLength / (2 * size), (i) => [at(i * size * 2), at((i * 2 + 1) * size)]));
}

export function parseIqCsv(text: string) {
  const rows = text.trim().split(/\r?\n/);
  const head = rows.shift()!.split(',').map((v) => v.trim());
  const pair = [['I', 'Q'], ['I_sqrtK', 'Q_sqrtK']].find(([a, b]) => head.includes(a) && head.includes(b));
  if (!pair) throw Error('The file needs columns named I and Q.');
  const [ii, iq] = pair.map((p) => head.indexOf(p));
  const meta: Record<string, number> = {};
  const samples = rows.map((l, i): IqSample => {
    const a = l.split(',');
    if (a.length !== head.length || !a[ii].trim() || !a[iq].trim()) throw Error(`Row ${i + 2} is incomplete.`);
    for (const k of ['center_MHz', 'rate_Msps'])
      if (head.includes(k)) {
        const x = Number(a[head.indexOf(k)]);
        if (!(x > 0) || (i && meta[k] !== x)) throw Error(`${k} must be positive and the same in every row.`);
        meta[k] = x;
      }
    return [Number(a[ii]), Number(a[iq])];
  });
  return { samples: checkIq(samples), centreMHz: meta.center_MHz, rateMsps: meta.rate_Msps };
}

function checkIq(s: IqSample[]) {
  if (s.length < 1024 || s.length > 262144) throw Error('Use between 1,024 and 262,144 I/Q pairs.');
  if (s.some((a) => !a.every((x) => Number.isFinite(x) && Math.abs(x) < 1e15))) throw Error('A sample is not a number.');
  return s;
}
