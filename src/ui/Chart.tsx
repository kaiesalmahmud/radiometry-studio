import type { ComponentChildren, RefObject } from 'preact';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { niceTicks, num, tickText } from '../lib/format';

export type Point = readonly [x: number, y: number | null];

export interface Series {
  name: string;
  points: readonly Point[];
  kind?: 'line' | 'dots' | 'bars';
  /** Fixed colour slot (1 to 4). Lines take the next free slot when it is left out. */
  color?: 1 | 2 | 3 | 4 | 'muted' | 'ink';
  dash?: boolean;
  /** Write the series name next to a dot. */
  label?: boolean;
}

export interface Axis {
  label: string;
  min?: number;
  max?: number;
  log?: boolean;
  /** Text of a value in ticks, for named categories. */
  format?: (v: number) => string;
  ticks?: number[];
}

export interface ChartProps {
  title?: string;
  /** One sentence that says what the picture shows, for screen readers. */
  alt: string;
  x: Axis;
  y: Axis;
  series: Series[];
  height?: number;
  digits?: number;
  /** Shaded stretch of the x axis. */
  band?: { from: number; to: number; label?: string };
  /** Horizontal or vertical reference lines. */
  marks?: { x?: number; y?: number; label: string }[];
  /** Called with the x value of the nearest sample. */
  onPick?: (x: number) => void;
}

/** Width of an element, kept up to date. */
export function useWidth<T extends Element>(): [RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setWidth(Math.round(el.getBoundingClientRect().width));
    measure();
    const o = new ResizeObserver(measure);
    o.observe(el);
    return () => o.disconnect();
  }, []);
  return [ref, width];
}

const finite = (v: number | null): v is number => v !== null && Number.isFinite(v);

function extent(axis: Axis, values: number[], includeZero: boolean): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of values) {
    if (axis.log && v <= 0) continue;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  if (!Number.isFinite(lo)) [lo, hi] = [0, 1];
  if (axis.log) return [axis.min ?? 10 ** Math.floor(Math.log10(lo)), axis.max ?? 10 ** Math.ceil(Math.log10(hi) + 1e-9)];
  if (includeZero) [lo, hi] = [Math.min(0, lo), Math.max(0, hi)];
  if (hi - lo < 1e-9 * Math.max(1, Math.abs(hi))) {
    const pad = Math.abs(hi) * 0.05 || 1;
    [lo, hi] = [lo - pad, hi + pad];
  }
  return [axis.min ?? lo, axis.max ?? hi];
}

/** Colour class for each series: lines and bars take slots in order, dots use ink. */
export function seriesColors(series: readonly Series[]): string[] {
  let next = 1;
  return series.map((s) => 'c-' + (s.color ?? (s.kind === 'dots' ? 'ink' : next <= 4 ? next++ : 'muted')));
}

export function Chart(p: ChartProps) {
  const [box, width] = useWidth<HTMLDivElement>();
  const clip = useId();
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const height = p.height ?? 300;
  const digits = p.digits ?? 2;

  const bars = p.series.some((s) => s.kind === 'bars');
  const [x0, x1] = extent(p.x, p.series.flatMap((s) => s.points.map((q) => q[0])), false);
  const yAuto = extent(p.y, [...p.series.flatMap((s) => s.points.map((q) => q[1]).filter(finite)), ...(p.marks ?? []).flatMap((m) => (m.y === undefined ? [] : [m.y]))], bars);
  const pad = p.y.log ? 0 : (yAuto[1] - yAuto[0]) * 0.06;
  const y0 = p.y.min ?? (bars && yAuto[0] === 0 ? 0 : yAuto[0] - pad);
  const y1 = p.y.max ?? yAuto[1] + pad;

  const logTicks = (lo: number, hi: number) => {
    const out: number[] = [];
    for (let e = Math.ceil(Math.log10(lo) - 1e-9); e <= Math.log10(hi) + 1e-9; e++) out.push(10 ** e);
    return out;
  };
  const yTicks = p.y.ticks ?? (p.y.log ? logTicks(y0, y1) : niceTicks(y0, y1, height < 220 ? 3 : 5));
  const yText = yTicks.map(p.y.format ?? tickText);
  const left = 14 + 7.2 * Math.max(...yText.map((t) => t.length), 1);
  const [top, right, bottom] = [28, 14, 42];
  const w = Math.max(40, width - left - right);
  const h = height - top - bottom;
  const xTicks = p.x.ticks ?? (p.x.log ? logTicks(x0, x1) : niceTicks(x0, x1, Math.max(2, Math.floor(w / 80))));

  const fx = (v: number) => left + (w * (p.x.log ? Math.log(v / x0) / Math.log(x1 / x0) : (v - x0) / (x1 - x0)));
  const fy = (v: number) => top + h - (h * (p.y.log ? Math.log(Math.max(v, 1e-300) / y0) / Math.log(y1 / y0) : (v - y0) / (y1 - y0)));
  const colors = seriesColors(p.series);

  // The readout follows the samples of the densest series.
  const main = p.series.reduce<Series | null>((a, s) => (s.kind === 'dots' && p.series.length > 1 ? a : !a || s.points.length > a.points.length ? s : a), null) ?? p.series[0];
  const samples = main?.points ?? [];
  const nearest = (value: number, points: readonly Point[]) => {
    let best = 0;
    points.forEach((q, i) => {
      if (Math.abs(fx(q[0]) - fx(value)) < Math.abs(fx(points[best][0]) - fx(value))) best = i;
    });
    return best;
  };
  const fromPointer = (clientX: number) => {
    const px = clientX - box.current!.getBoundingClientRect().left;
    const t = Math.min(1, Math.max(0, (px - left) / w));
    return nearest(p.x.log ? x0 * (x1 / x0) ** t : x0 + (x1 - x0) * t, samples);
  };
  const at = hover !== null && samples[hover] ? samples[hover][0] : null;
  const readout = at === null ? [] : p.series.flatMap((s, i) => {
    if (!s.points.length) return [];
    const q = s.points[nearest(at, s.points)];
    if (s.kind === 'dots' ? Math.abs(fx(q[0]) - fx(at)) > 12 : Math.abs(fx(q[0]) - fx(at)) > Math.max(3, w / 40)) return [];
    return finite(q[1]) ? [{ name: s.name, color: colors[i], x: q[0], y: q[1] }] : [];
  });

  const key = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 10 : 1;
    const i = hover ?? Math.floor(samples.length / 2);
    if (e.key === 'ArrowRight') setHover(Math.min(samples.length - 1, i + step));
    else if (e.key === 'ArrowLeft') setHover(Math.max(0, i - step));
    else if (e.key === 'Escape') setHover(null);
    else if ((e.key === 'Enter' || e.key === ' ') && p.onPick && samples[i]) p.onPick(samples[i][0]);
    else return;
    e.preventDefault();
  };

  const path = (s: Series) => {
    let d = '';
    let pen = false;
    for (const [x, y] of s.points) {
      if (!finite(y) || (p.y.log && y <= 0)) {
        pen = false;
        continue;
      }
      d += (pen ? 'L' : 'M') + fx(x).toFixed(1) + ' ' + Math.min(1e5, Math.max(-1e5, fy(y))).toFixed(1);
      pen = true;
    }
    return d;
  };
  const xText = p.x.format ?? tickText;
  const barWidth = bars ? Math.max(1, Math.min(48, w / Math.max(...p.series.map((s) => s.points.length)) - 2)) : 0;
  const legend = p.series.filter((s) => !(s.kind === 'dots' && (s.label || p.series.length > 1)));
  const showLegend = legend.length > 1;

  return (
    <div class="chart">
      {(p.title || showLegend) && (
        <div class="chart-head">
          {p.title && <h3>{p.title}</h3>}
          {showLegend && (
            <ul class="legend">
              {p.series.map((s, i) => legend.includes(s) && (
                <li key={s.name}><i class={`${colors[i]}${s.dash ? ' dashed' : ''}${s.kind === 'bars' ? ' block' : ''}`} />{s.name}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      <div
        class={'chart-box' + (p.onPick ? ' pickable' : '')}
        ref={box}
        tabIndex={0}
        role="img"
        aria-label={`${p.alt} Use the left and right arrow keys to read values.`}
        onKeyDown={key}
        onPointerMove={(e) => setHover(fromPointer(e.clientX))}
        onPointerDown={(e) => {
          const i = fromPointer(e.clientX);
          setHover(i);
          if (p.onPick && samples[i]) p.onPick(samples[i][0]);
        }}
        onPointerLeave={() => setHover(null)}
        onBlur={() => setHover(null)}
        style={{ height: `${height}px` }}
      >
        {width > 0 && (
          <svg width={width} height={height} aria-hidden="true">
            <defs><clipPath id={clip}><rect x={left} y={top - 6} width={w} height={h + 12} /></clipPath></defs>
            {p.band && (
              <>
                <rect class="band" x={fx(p.band.from)} y={top} width={Math.max(0, fx(p.band.to) - fx(p.band.from))} height={h} />
                {p.band.label && <text class="note" x={(fx(p.band.from) + fx(p.band.to)) / 2} y={top + 14} text-anchor="middle">{p.band.label}</text>}
              </>
            )}
            {yTicks.map((t, i) => (
              <g key={t}>
                <line class="grid" x1={left} x2={left + w} y1={fy(t)} y2={fy(t)} />
                <text x={left - 7} y={fy(t) + 4} text-anchor="end">{yText[i]}</text>
              </g>
            ))}
            {xTicks.map((t) => (
              <g key={t}>
                <line class="tick" x1={fx(t)} x2={fx(t)} y1={top + h} y2={top + h + 4} />
                <text x={fx(t)} y={top + h + 18} text-anchor="middle">{xText(t)}</text>
              </g>
            ))}
            <line class="axis" x1={left} x2={left + w} y1={y0 < 0 && y1 > 0 && !p.y.log ? fy(0) : top + h} y2={y0 < 0 && y1 > 0 && !p.y.log ? fy(0) : top + h} />
            <text class="axis-name" x={2} y={14}>{p.y.label}</text>
            <text class="axis-name" x={left + w} y={height - 6} text-anchor="end">{p.x.label}</text>
            <g clip-path={`url(#${clip})`}>
              {p.marks?.map((m) => (
                <g key={m.label}>
                  {m.y !== undefined && <line class="mark" x1={left} x2={left + w} y1={fy(m.y)} y2={fy(m.y)} />}
                  {m.x !== undefined && <line class="mark" x1={fx(m.x)} x2={fx(m.x)} y1={top} y2={top + h} />}
                </g>
              ))}
              {p.series.map((s, i) => s.kind === 'bars'
                ? s.points.map(([x, y]) => finite(y) && (
                    <rect key={x} class={'bar ' + colors[i]} x={fx(x) - barWidth / 2} width={barWidth} rx={Math.min(3, barWidth / 3)}
                      y={Math.min(fy(y), fy(Math.max(y0, 0)))} height={Math.abs(fy(y) - fy(Math.max(y0, 0)))} />
                  ))
                : s.kind !== 'dots' && <path key={s.name} class={`line ${colors[i]}${s.dash ? ' dashed' : ''}`} d={path(s)} />)}
              {at !== null && <line class="cursor" x1={fx(at)} x2={fx(at)} y1={top} y2={top + h} />}
            </g>
            {p.marks?.map((m) => (
              <text key={m.label} class="note" x={m.x !== undefined ? Math.min(fx(m.x) + 6, left + w - 4) : left + w - 4} y={m.y !== undefined ? fy(m.y) - 6 : top + 12} text-anchor={m.x !== undefined && fx(m.x) < left + w * 0.7 ? 'start' : 'end'}>{m.label}</text>
            ))}
            {p.series.map((s, i) => s.kind === 'dots' && (
              <g key={s.name}>
                {s.points.map(([x, y], k) => finite(y) && fx(x) >= left - 1 && fx(x) <= left + w + 1 && (
                  <circle key={k} class={'dot ' + colors[i]} cx={fx(x)} cy={Math.min(top + h, Math.max(top, fy(y)))} r={s.points.length > 60 ? 2.5 : 5} />
                ))}
                {s.label && s.points.length === 1 && finite(s.points[0][1]) && (
                  <text class="dot-label" x={fx(s.points[0][0]) + (fx(s.points[0][0]) > left + w * 0.6 ? -10 : 10)} y={Math.min(top + h - 4, Math.max(top + 10, fy(s.points[0][1]) + 20))} text-anchor={fx(s.points[0][0]) > left + w * 0.6 ? 'end' : 'start'}>{s.name}</text>
                )}
              </g>
            ))}
            {readout.map((r) => <circle key={r.name} class={'dot ' + r.color} cx={fx(r.x)} cy={Math.min(top + h, Math.max(top, fy(r.y)))} r={4} />)}
          </svg>
        )}
        {at !== null && readout.length > 0 && (
          <div class="tooltip" style={fx(at) > width / 2 ? { right: `${width - fx(at) + 12}px`, top: `${top}px` } : { left: `${fx(at) + 12}px`, top: `${top}px` }}>
            <b>{p.x.format ? p.x.format(at) : num(at, 3)}</b> <span>{p.x.format ? '' : p.x.label}</span>
            {readout.map((r) => <div key={r.name}><i class={r.color} />{r.name} <b>{num(r.y, digits)}</b></div>)}
          </div>
        )}
      </div>
      <button type="button" class="table-button" aria-expanded={table} onClick={() => setTable(!table)}>{table ? 'Hide values' : 'Show values'}</button>
      {table && <SeriesTable {...p} digits={digits} />}
    </div>
  );
}

function SeriesTable(p: ChartProps & { digits: number }) {
  return (
    <div class="table-wrap" tabIndex={0} role="region" aria-label="Chart values">
      <table>
        <thead><tr><th>Series</th><th>{p.x.label}</th><th>{p.y.label}</th></tr></thead>
        <tbody>
          {p.series.flatMap((s) => {
            const every = Math.max(1, Math.ceil(s.points.length / 40));
            return s.points.filter((_, i) => i % every === 0).map((q, i) => (
              <tr key={s.name + i}><td>{s.name}</td><td>{p.x.format ? p.x.format(q[0]) : num(q[0], 3)}</td><td>{num(q[1], p.digits)}</td></tr>
            ));
          })}
        </tbody>
      </table>
    </div>
  );
}

/** A grid of cells drawn as one picture, for spectra over time and other two-way data. */
export function Heatmap(p: {
  title: string;
  alt: string;
  rows: number;
  columns: number;
  value: (row: number, column: number) => number | null;
  x: string;
  y: string;
  xAt: (column: number) => string;
  yAt: (row: number) => string;
  unit: string;
  range?: [number, number];
  height?: number;
  digits?: number;
  legend?: ComponentChildren;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [hover, setHover] = useState<[number, number] | null>(null);
  const [scheme, setScheme] = useState(0);
  let [lo, hi] = p.range ?? [Infinity, -Infinity];
  if (!p.range)
    for (let r = 0; r < p.rows; r++)
      for (let c = 0; c < p.columns; c++) {
        const v = p.value(r, c);
        if (v === null) continue;
        lo = Math.min(lo, v);
        hi = Math.max(hi, v);
      }
  useEffect(() => {
    const f = () => setScheme((n) => n + 1);
    const m = matchMedia('(prefers-color-scheme: dark)');
    m.addEventListener('change', f);
    const o = new MutationObserver(f);
    o.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => {
      m.removeEventListener('change', f);
      o.disconnect();
    };
  }, []);
  useEffect(() => {
    const c = canvas.current!;
    const ctx = c.getContext('2d')!;
    const style = getComputedStyle(c);
    const from = rgb(style.getPropertyValue('--heat-0'));
    const to = rgb(style.getPropertyValue('--heat-1'));
    const cut = rgb(style.getPropertyValue('--heat-cut'));
    const image = ctx.createImageData(p.columns, p.rows);
    for (let r = 0; r < p.rows; r++)
      for (let k = 0; k < p.columns; k++) {
        const v = p.value(r, k);
        const t = v === null ? 0 : Math.min(1, Math.max(0, (v - lo) / (hi - lo || 1)));
        for (let j = 0; j < 3; j++) image.data[4 * (r * p.columns + k) + j] = v === null ? cut[j] : from[j] + (to[j] - from[j]) * t;
        image.data[4 * (r * p.columns + k) + 3] = 255;
      }
    ctx.putImageData(image, 0, 0);
  }, [p.value, p.rows, p.columns, lo, hi, scheme]);
  const v = hover && p.value(...hover);
  return (
    <div class="chart heatmap">
      <div class="chart-head">
        <h3>{p.title}</h3>
        <div class="heat-scale"><span>{num(lo, 1)}</span><i /><span>{num(hi, 1)} {p.unit}</span>{p.legend}</div>
      </div>
      <div class="heat-box" style={{ height: `${p.height ?? 260}px` }}>
        <canvas
          ref={canvas}
          width={p.columns}
          height={p.rows}
          role="img"
          aria-label={p.alt}
          onPointerMove={(e) => {
            const b = e.currentTarget.getBoundingClientRect();
            const c = Math.floor(((e.clientX - b.left) / b.width) * p.columns);
            const r = Math.floor(((e.clientY - b.top) / b.height) * p.rows);
            setHover(r >= 0 && r < p.rows && c >= 0 && c < p.columns ? [r, c] : null);
          }}
          onPointerLeave={() => setHover(null)}
        />
      </div>
      <div class="heat-axes"><span>{p.y} ↓</span><span>{p.x} →</span></div>
      <p class="heat-readout">{hover ? <>{p.yAt(hover[0])} · {p.xAt(hover[1])} · <b>{v === null ? 'left out' : `${num(v, p.digits ?? 2)} ${p.unit}`}</b></> : 'Point at a cell to read it.'}</p>
    </div>
  );
}

function rgb(text: string): number[] {
  const h = text.trim().replace('#', '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}
