import { useMemo, useState } from 'preact/hooks';
import { num, percent, signed } from '../lib/format';
import { download } from '../lib/files';
import { demoRecording, parseRecording, RECORDING_COLUMNS, type RecordingRow } from '../physics/calibration';
import { mean, range } from '../physics/core';
import { robustCut } from '../physics/stats';
import { localXY, predictSource } from '../physics/survey';
import { Chart, useWidth } from '../ui/Chart';
import { FileButton, type Stat } from '../ui/controls';
import { choice, flag, slider } from './settings';
import { FileStatus, Tool, useSettings } from './Tool';

export const schema = {
  show: choice('Show over time', 0, ['Brightness', 'Gain', 'Receiver temperature']),
  screen: choice('Leave out', 0, ['Nothing', 'Samples flagged in the file', 'Samples far above the median', '10-second blocks far above the median']),
  factor: slider('Far above means', 4, 1, 10, 0.5, ' σ', 'σ is estimated from the data themselves, with the median.'),
  source: flag('Test a transmitter position', false, 'Draws what a transmitter at a place you choose would add.'),
  east: slider('East of the start', 250, -600, 600, 10, ' m'),
  north: slider('North of the start', 60, -600, 600, 10, ' m'),
  strength: slider('Strength at 100 m', 18, 0, 80, 1, ' K'),
  background: slider('Quiet ground', 195, 80, 320, 1, ' K'),
};

/** Track on local metres, coloured by brightness. */
function TrackMap(p: { rows: readonly RecordingRow[]; cut: readonly boolean[]; picked: number | null; source: [number, number] | null; onPick: (i: number) => void }) {
  const [box, width] = useWidth<HTMLDivElement>();
  const height = 280;
  const origin = p.rows[0];
  const xy = useMemo(() => p.rows.map((r) => localXY(r, origin)), [p.rows]);
  const all = p.source ? [...xy, p.source] : xy;
  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const [x, y] of all) {
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  let [lo, hi] = [Infinity, -Infinity];
  for (const r of p.rows) {
    lo = Math.min(lo, r.kelvin); hi = Math.max(hi, r.kelvin);
  }
  const pad = 24;
  const scale = Math.min((width - 2 * pad) / Math.max(1, x1 - x0), (height - 2 * pad) / Math.max(1, y1 - y0));
  const at = ([x, y]: readonly [number, number]) => [width / 2 + (x - (x0 + x1) / 2) * scale, height / 2 - (y - (y0 + y1) / 2) * scale];
  // A long recording is thinned for drawing only.
  const every = Math.ceil(p.rows.length / 1500);
  const shown = range(Math.ceil(p.rows.length / every), (i) => i * every);
  const bar = 10 ** Math.floor(Math.log10(Math.max(1, (x1 - x0) / 2)));
  return (
    <div class="chart">
      <div class="chart-head"><h3>The track, seen from above</h3><div class="heat-scale"><span>{num(lo, 0)}</span><i /><span>{num(hi, 0)} K</span></div></div>
      <div class="map" ref={box} style={{ height: `${height}px` }}>
        {width > 0 && (
          <svg width={width} height={height} role="img" aria-label="Map of the recording. Colour shows brightness."
            onPointerDown={(e) => {
              const b = e.currentTarget.getBoundingClientRect();
              let best = 0;
              let d = Infinity;
              for (const i of shown) {
                const [x, y] = at(xy[i]);
                const k = (x - e.clientX + b.left) ** 2 + (y - e.clientY + b.top) ** 2;
                if (k < d) [best, d] = [i, k];
              }
              p.onPick(best);
            }}>
            {shown.map((i) => {
              const [x, y] = at(xy[i]);
              const heat = Math.round(((p.rows[i].kelvin - lo) / (hi - lo || 1)) * 100);
              return p.cut[i]
                ? <path key={i} class="cut-mark" d={`M${x - 3} ${y - 3}l6 6m0 -6l-6 6`} />
                : <circle key={i} cx={x} cy={y} r={4} style={{ fill: `color-mix(in srgb, var(--heat-1) ${heat}%, var(--heat-0))` }} />;
            })}
            {p.source && (() => { const [x, y] = at(p.source); return <g><path class="source-mark" d={`M${x} ${y - 9}l8 15h-16Z`} /><text x={x + 12} y={y + 4}>transmitter?</text></g>; })()}
            {p.picked !== null && xy[p.picked] && (() => { const [x, y] = at(xy[p.picked]); return <circle class="picked" cx={x} cy={y} r={8} />; })()}
            <path class="axis" d={`M${pad} ${height - 14}h${bar * scale}`} /><text x={pad} y={height - 20}>{num(bar, 0)} m</text>
          </svg>
        )}
      </div>
    </div>
  );
}

export function Recording() {
  const t = useSettings(schema);
  const [file, setFile] = useState<{ name: string; rows: RecordingRow[] } | null>(null);
  const [error, setError] = useState('');
  const [picked, setPicked] = useState<number | null>(null);
  const rows = useMemo(() => file?.rows ?? demoRecording(), [file]);
  const screen = useMemo(() => {
    const k = rows.map((r) => r.kelvin);
    if (t.v.screen === 1) {
      const cut = rows.map((r) => r.flagged);
      const kept = k.filter((_, i) => !cut[i]);
      return { cut, limit: null, mean: kept.length ? mean(kept) : NaN, kept: kept.length / k.length };
    }
    if (t.v.screen >= 2) return robustCut(k, t.v.factor, t.v.screen === 3 ? (i) => Math.floor(rows[i].time / 10) : undefined);
    return { cut: k.map(() => false), limit: null, mean: mean(k), kept: 1 };
  }, [rows, t.v.screen, t.v.factor]);
  const guess = { east: t.v.east, north: t.v.north, excessAt100: t.v.strength, background: t.v.background, pointing: 0, beamwidth: 360, always: false };
  const model = useMemo(() => (t.v.source ? rows.map((r) => predictSource(r, rows[0], guess)) : null), [rows, t.v]);
  const raw = mean(rows.map((r) => r.kelvin));
  const value = (r: RecordingRow) => [r.kelvin, r.gain, r.sensor][t.v.show];
  const names = ['Brightness (K)', 'Gain (counts per K)', 'Receiver temperature (K)'];
  const one = picked === null ? null : rows[picked];
  const nearest = (time: number) => rows.reduce((a, r, i) => (Math.abs(r.time - time) < Math.abs(rows[a].time - time) ? i : a), 0);
  const stats: Stat[] = [
    { label: 'Average, everything', value: num(raw, 2) + ' K', note: `${num(rows.length, 0)} samples` },
    { label: 'Average, after screening', value: num(screen.mean, 2) + ' K', note: signed(screen.mean - raw) + ' K' },
    { label: 'Samples kept', value: percent(screen.kept, 1) },
    { label: 'Outside the loads', value: String(rows.filter((r) => r.extrapolated).length), note: 'samples colder or warmer than both loads' },
  ];
  return (
    <Tool id="recording" stats={stats} query={t.query} hasFile={!!file}
      onReset={() => { t.reset(); setFile(null); setError(''); setPicked(null); }}
      table={() => ({ columns: [...RECORDING_COLUMNS.split(','), 'gain_ct_per_K', 'scene_K', 'left_out'], rows: rows.map((r, i) => [...r.raw, r.gain, r.kelvin, screen.cut[i] ? 1 : 0]) })}
      limits={<p>Each sample is calibrated with the two loads in its own row, so slow gain drift is removed but load errors are not. Screening by the median also throws away real warm patches: compare the map before you believe the cut.</p>}
      controls={
        <>
          <p>{file ? 'Your recording.' : 'A made-up drive with a stretch of interference.'}</p>
          {t.fields('show', 'screen')}
          {t.v.screen >= 2 && t.field('factor')}
          {t.field('source')}
          {t.v.source && t.fields('east', 'north', 'strength', 'background')}
          <FileButton label="Open a recording (CSV)" accept=".csv,.txt" onError={setError} onFile={async (f) => { setFile({ name: f.name, rows: parseRecording(await f.text()) }); setError(''); setPicked(null); }} />
          <button type="button" class="link" onClick={() => download('recording-example.csv', RECORDING_COLUMNS + '\n' + demoRecording().map((r) => r.raw.join(',')).join('\n') + '\n', 'text/csv')}>Download an example file</button>
          <FileStatus name={file?.name ?? null} error={error} onClear={() => { setFile(null); setPicked(null); }} />
        </>
      }>
      <Chart title={names[t.v.show].replace(/ \(.*/, '') + ' over time'} alt={`${names[t.v.show]} against time.`} x={{ label: 'Time (s)' }} y={{ label: names[t.v.show] }} digits={t.v.show === 1 ? 4 : 2}
        marks={t.v.show === 0 && screen.limit !== null && Number.isFinite(screen.limit) ? [{ y: screen.limit, label: t.v.screen === 3 ? 'cut blocks above' : 'cut above' }] : undefined}
        series={[
          { name: 'Kept', points: rows.map((r, i) => [r.time, screen.cut[i] ? null : value(r)]), color: 1 },
          ...(t.v.screen ? [{ name: 'Left out', points: rows.flatMap((r, i): [number, number][] => (screen.cut[i] ? [[r.time, value(r)]] : [])), color: 'muted' as const, kind: 'dots' as const }] : []),
          ...(model && t.v.show === 0 ? [{ name: 'Transmitter model', points: rows.map((r, i): [number, number] => [r.time, model[i].predicted]), color: 2 as const }] : []),
          ...(one ? [{ name: 'Picked', kind: 'dots' as const, points: [[one.time, value(one)] as [number, number]] }] : []),
        ]}
        onPick={(time) => setPicked(nearest(time))} />
      <TrackMap rows={rows} cut={screen.cut} picked={picked} source={t.v.source ? [t.v.east, t.v.north] : null} onPick={setPicked} />
      <p role="status">{one
        ? <>At {num(one.time)} s: <b>{num(one.kelvin, 2)} K</b>, gain {num(one.gain, 3)} counts per K, receiver at {num(one.sensor)} K{one.flagged ? ', flagged as interference' : ''}{one.extrapolated ? ', outside the two loads' : ''}. Raw counts: scene {num(one.raw[3], 0)}, cold {num(one.raw[4], 0)}, hot {num(one.raw[5], 0)}.</>
        : 'Tap the chart or the map to inspect a sample. The same sample is marked on both.'}</p>
    </Tool>
  );
}
