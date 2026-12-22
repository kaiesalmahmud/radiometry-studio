import { useMemo, useState } from 'preact/hooks';
import { num, signed } from '../lib/format';
import { range } from '../physics/core';
import { comparePairs, demoPairs, PAIRED_COLUMNS, parsePairs, type PairedRow } from '../physics/stats';
import { Chart } from '../ui/Chart';
import { FileButton, type Stat } from '../ui/controls';
import { choice, slider } from './settings';
import { FileStatus, Tool, useSettings } from './Tool';

export const schema = {
  unit: choice('Resample', 1, ['Single rows', 'Whole groups'], 'Rows from one flight or one day share their errors, so resample them together.'),
  loss: choice('Measure of error', 0, ['Root mean square', 'Average size']),
  seed: slider('Random seed', 1, 1, 200, 1),
};

export function Compare() {
  const t = useSettings(schema);
  const [file, setFile] = useState<{ name: string; rows: PairedRow[] } | null>(null);
  const [error, setError] = useState('');
  const rows = useMemo(() => file?.rows ?? demoPairs(), [file]);
  const q = useMemo(() => comparePairs(rows, t.v.unit === 1, t.v.loss === 1, t.v.seed), [rows, t.v]);
  const [lo, hi] = [q.draws[0] ?? 0, q.draws.at(-1) ?? 1];
  const bins = 30;
  const step = (hi - lo) / bins || 1;
  const counts = range(bins, () => 0);
  q.draws.forEach((d) => counts[Math.min(bins - 1, Math.floor((d - lo) / step))]++);
  const clear = q.draws.length > 0 && (q.low > 0 || q.high < 0);
  const stats: Stat[] = [
    { label: 'Old method', value: num(q.baseline, 3) + ' K', note: 'error against the reference' },
    { label: 'New method', value: num(q.candidate, 3) + ' K' },
    { label: 'Improvement', value: signed(q.gain, 3) + ' K' },
    { label: '95% interval', value: q.draws.length ? `${num(q.low, 3)} to ${num(q.high, 3)} K` : 'needs 2 groups', note: q.draws.length ? `from ${q.units} ${t.v.unit ? 'groups' : 'rows'}` : undefined },
  ];
  return (
    <Tool id="compare" stats={stats} query={t.query} hasFile={!!file}
      onReset={() => { t.reset(); setFile(null); setError(''); }}
      table={() => ({ columns: PAIRED_COLUMNS.split(','), rows: rows.map((r) => [...r]) })}
      limits={<p>The interval says how much the result would move with other samples of the same kind. It says nothing about a reference that is itself wrong, or about conditions missing from the data. With only a few groups it is rough.</p>}
      controls={
        <>
          <p>{file ? 'Your paired results.' : 'A made-up test: 8 groups of 12 readings, each processed by two methods.'}</p>
          {t.fields('unit', 'loss', 'seed')}
          <FileButton label="Open paired results (CSV)" accept=".csv,.txt" onError={setError} onFile={async (f) => { setFile({ name: f.name, rows: parsePairs(await f.text()) }); setError(''); }} />
          <p class="hint">Columns: <code>{PAIRED_COLUMNS}</code></p>
          <FileStatus name={file?.name ?? null} error={error} onClear={() => setFile(null)} />
        </>
      }>
      <Chart title="Error of each reading" alt="Error of both methods for each reading in order." height={260} x={{ label: 'Reading' }} y={{ label: 'Error (K)' }}
        series={[{ name: 'Old method', points: rows.map((r, i) => [i + 1, r[2] - r[1]]), color: 2 }, { name: 'New method', points: rows.map((r, i) => [i + 1, r[3] - r[1]]), color: 1 }]} />
      {q.draws.length > 0 && (
        <Chart title="Improvement in 1,000 resampled data sets" alt="Histogram of the improvement over resampled data." height={260} digits={0} x={{ label: 'Improvement (K), right of zero means the new method is better' }} y={{ label: 'Data sets' }}
          marks={[{ x: 0, label: 'no difference' }]} band={{ from: q.low, to: q.high, label: '95%' }} series={[{ name: 'Data sets', kind: 'bars', points: counts.map((c, i) => [lo + (i + 0.5) * step, c]) }]} />
      )}
      <p><b>{clear ? (q.gain > 0 ? 'The new method is better in this data.' : 'The old method is better in this data.') : 'This data cannot tell the two methods apart.'}</b> {clear ? 'The interval stays clear of zero.' : 'The interval includes zero.'}</p>
    </Tool>
  );
}
