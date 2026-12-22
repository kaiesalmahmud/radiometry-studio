import { useMemo, useState } from 'preact/hooks';
import { num } from '../lib/format';
import { arrayCut, arrayDirectivity, arrayPower, cutGain, gratingLobes, parsePattern, type PatternCut } from '../physics/antenna';
import { DEG, range, sum, toDb } from '../physics/core';
import { Chart } from '../ui/Chart';
import { FileButton, type Stat } from '../ui/controls';
import { flag, slider } from './settings';
import { FileStatus, Tool, useSettings } from './Tool';

export const schema = {
  elements: slider('Elements', 8, 2, 32, 1),
  spacing: slider('Spacing', 0.5, 0.1, 2, 0.05, ' λ', 'In wavelengths. Half a wavelength is the usual choice.'),
  steer: slider('Point the beam at', 90, 0, 180, 1, '°', '90° is straight out from the line of elements.'),
  taper: flag('Taper the edges', false, 'Feeds the outer elements less power. Sidelobes drop and the beam widens.'),
};

/** Width between the half-power points around the peak, and the highest lobe beyond the first nulls. */
export function beamShape(power: (angle: number) => number, peak: number) {
  const step = 0.1;
  const edge = (dir: number) => {
    for (let a = peak; a >= 0 && a <= 180; a += dir * step) if (power(a) < 0.5) return a;
    return null;
  };
  const [lo, hi] = [edge(-1), edge(1)];
  const pastNull = (dir: number) => {
    let a = peak;
    while (a >= 0 && a <= 180 && power(a + dir * step) <= power(a) + 1e-12) a += dir * step;
    return a;
  };
  const [left, right] = [pastNull(-1), pastNull(1)];
  let side = 0;
  for (let a = 0; a <= 180; a += step) if (a < left || a > right) side = Math.max(side, power(a));
  return { width: lo !== null && hi !== null ? hi - lo : null, sidelobeDb: side > 1e-9 ? toDb(side) : null };
}

export function Antenna() {
  const t = useSettings(schema);
  const [file, setFile] = useState<{ name: string; cut: PatternCut } | null>(null);
  const [error, setError] = useState('');
  const array = { elements: t.v.elements, spacing: t.v.spacing, steer: t.v.steer, tapered: t.v.taper };
  const q = useMemo(() => {
    if (file) {
      const power = (a: number) => cutGain(file.cut, a);
      const top = file.cut.reduce((a, b) => (b[1] > a[1] ? b : a));
      const total = sum(range(720, (i) => power((i + 0.5) / 4) * Math.sin(((i + 0.5) / 4) * DEG))) * 0.25 * DEG;
      return { cut: file.cut, ...beamShape(power, top[0]), directivity: 2 / total, extra: [] as number[] };
    }
    const fine = range(721, (i): [number, number] => [i / 4, Math.max(-100, toDb(Math.max(1e-10, arrayPower(array, i / 4))))]);
    return { cut: fine, ...beamShape((a) => arrayPower(array, a), array.steer), directivity: arrayDirectivity(array), extra: gratingLobes(array) };
  }, [t.v, file]);
  const stats: Stat[] = [
    { label: 'Beam width', value: q.width === null ? '–' : num(q.width) + '°', note: 'between half-power points' },
    { label: 'Directivity', value: num(toDb(q.directivity)) + ' dBi', note: file ? 'assumes the cut is the same all round' : 'power focused compared with no antenna' },
    { label: 'Highest sidelobe', value: q.sidelobeDb === null ? 'none' : num(q.sidelobeDb) + ' dB', note: 'below the peak' },
    { label: 'Extra full-strength lobes', value: file ? '–' : String(q.extra.length), tone: q.extra.length ? 'bad' : undefined, note: q.extra.length ? 'at ' + q.extra.map((a) => num(a, 0) + '°').join(', ') : undefined },
  ];
  return (
    <Tool
      id="antenna" stats={stats} query={t.query} hasFile={!!file}
      onReset={() => { t.reset(); setFile(null); setError(''); }}
      table={() => ({ columns: ['angle_deg', 'relative_dB'], rows: file ? file.cut.map((r) => [...r]) : arrayCut(array).map((r) => [...r]) })}
      limits={<p>Ideal elements in a straight line that do not disturb each other. A horn or dish has a different pattern: open a measured or simulated cut to use yours. The Earth from orbit tool uses a smooth beam instead of this one.</p>}
      controls={
        <>
          {file ? <p>The sliders are for the built-in array. You are looking at your own cut.</p> : t.fields('elements', 'spacing', 'steer', 'taper')}
          <FileButton label="Open a pattern cut (CSV)" accept=".csv,.txt" onError={setError} onFile={async (f) => { setFile({ name: f.name, cut: parsePattern(await f.text()) }); setError(''); }} />
          <p class="hint">Two columns, <code>angle_deg,relative_dB</code>, from 0 to 180 degrees with the peak at 0 dB. Download the CSV here for an example.</p>
          <FileStatus name={file?.name ?? null} error={error} onClear={() => setFile(null)} />
        </>
      }
    >
      <Chart title="Power received from each direction" alt="Antenna pattern in decibels against angle." height={360}
        x={{ label: 'Angle (°)', min: 0, max: 180, ticks: [0, 30, 60, 90, 120, 150, 180] }} y={{ label: 'Relative to the peak (dB)', min: -50, max: 2, ticks: [-50, -40, -30, -20, -10, 0] }}
        marks={[{ y: -3, label: 'half power' }]}
        series={[{ name: 'Pattern', points: q.cut }]} />
      <p>Everything outside the main beam is energy from somewhere you did not aim at. Over cold ground near warm buildings, even a −20 dB sidelobe can matter.</p>
    </Tool>
  );
}
