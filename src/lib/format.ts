/** Numbers as text. Uses a true minus sign so tables and equations line up. */
export function num(x: number | null | undefined, digits = 1): string {
  if (x === null || x === undefined || Number.isNaN(x)) return '–';
  if (!Number.isFinite(x)) return x > 0 ? '∞' : '−∞';
  const s = x.toLocaleString('en-US', { maximumFractionDigits: digits });
  return s === '-0' ? '0' : s.replace('-', '−');
}

export const signed = (x: number, digits = 2) => (x > 0 && num(x, digits) !== '0' ? '+' : '') + num(x, digits);
export const percent = (fraction: number | null, digits = 0) => (fraction === null ? '–' : num(fraction * 100, digits) + '%');

/** Round tick positions that cover a range. */
export function niceTicks(lo: number, hi: number, target = 5): number[] {
  if (!(hi > lo)) return [lo];
  const raw = (hi - lo) / Math.max(1, target);
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = power * ([1, 2, 2.5, 5, 10].find((m) => m * power >= raw * 0.999) ?? 10);
  const out: number[] = [];
  for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-9; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : v);
  return out;
}

export function tickText(v: number): string {
  const a = Math.abs(v);
  if (a >= 1e5 || (a > 0 && a < 1e-3)) {
    const e = Math.floor(Math.log10(a));
    const m = v / 10 ** e;
    const sup = String(e).replace(/[-\d]/g, (c) => '⁻⁰¹²³⁴⁵⁶⁷⁸⁹'['-0123456789'.indexOf(c)]);
    return (Math.abs(m - 1) < 1e-9 ? '' : num(m, 1) + '×') + '10' + sup;
  }
  return num(v, a < 0.1 ? 4 : a < 1 ? 3 : 2);
}
