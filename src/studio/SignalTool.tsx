import { useCallback, useMemo, useState } from 'preact/hooks';
import { num } from '../lib/format';
import { median, toDb } from '../physics/core';
import { demoIq, parseIqBinary, parseIqCsv, spectrum, type IqSample } from '../physics/signal';
import { Chart, Heatmap } from '../ui/Chart';
import { FileButton, Select, type Stat } from '../ui/controls';
import { choice, flag, slider } from './settings';
import { FileStatus, Tool, useSettings } from './Tool';

const SIZES = [64, 128, 256, 512];
export const schema = {
  size: choice('Frequency bins', 2, SIZES.map(String), 'More bins separate close signals but leave fewer rows in time.'),
  hann: flag('Smooth the block edges (Hann window)', true, 'Keeps a strong tone from smearing over its neighbours.'),
  centre: slider('Centre frequency', 3400, 100, 6000, 1, ' MHz'),
  rate: slider('Sample rate', 40, 1, 100, 1, ' Msps'),
};

export function SignalTool() {
  const t = useSettings(schema);
  const [file, setFile] = useState<{ name: string; samples: IqSample[] } | null>(null);
  const [error, setError] = useState('');
  const [format, setFormat] = useState<'int16' | 'float32'>('int16');
  const samples = useMemo(() => file?.samples ?? demoIq(), [file]);
  const size = SIZES[t.v.size];
  const q = useMemo(() => spectrum(samples, size, t.v.hann, t.v.rate), [samples, size, t.v.hann, t.v.rate]);
  const freq = (j: number) => t.v.centre + (j / size - 0.5) * t.v.rate;
  const peak = q.density.indexOf(Math.max(...q.density));
  const floor = median(q.density);
  const db = (p: number) => toDb(Math.max(p, 1e-30) / floor);
  const cell = useCallback((r: number, c: number) => db(q.waterfall[r][c]), [q]);
  const ms = (b: number) => ((b * size) / (t.v.rate * 1e6)) * 1e6;
  const oddest = q.kurtosis.reduce<number>((a, k, j) => (k !== null && Math.abs(k - 1) > Math.abs((q.kurtosis[a] ?? 1) - 1) ? j : a), 0);
  const stats: Stat[] = [
    { label: 'Strongest frequency', value: num(freq(peak), 2) + ' MHz', note: `${num(db(q.density[peak]))} dB above the typical bin` },
    { label: 'Its kurtosis', value: num(q.kurtosis[peak], 2), note: '1 is plain noise, more means bursts' },
    { label: 'Least noise-like', value: num(freq(oddest), 2) + ' MHz', note: `kurtosis ${num(q.kurtosis[oddest], 2)}` },
    { label: 'Extra power in the band', value: num(100 * (q.density.reduce((a, b) => a + b, 0) / (floor * size) - 1), 0) + '%', note: 'compared with a flat floor' },
  ];
  return (
    <Tool id="signal" stats={stats} query={t.query} hasFile={!!file}
      onReset={() => { t.reset(); setFile(null); setError(''); }}
      table={() => ({ columns: ['frequency_MHz', 'mean_power', 'kurtosis'], rows: q.density.map((d, j) => [freq(j), d, q.kurtosis[j]]) })}
      limits={<p>Power is relative: I/Q samples have no kelvin scale until the receiver is calibrated. Kurtosis here is the spectral kurtosis of each bin over all rows. It needs many rows to be steady, and a signal that is on about half the time can look like noise.</p>}
      controls={
        <>
          <p>{file ? 'Your recording.' : 'A made-up recording: noise with one tone that comes and goes.'}</p>
          {t.fields('size', 'hann', 'centre', 'rate')}
          <Select label="Binary file format" value={format} options={[['int16', '16-bit integers'], ['float32', '32-bit floats']]} onChange={setFormat} />
          <FileButton label="Open an I/Q recording" accept=".csv,.bin,.dat,.iq,.cs16,.cf32,.fc32" onError={setError} onFile={async (f) => {
            if (/\.csv$/i.test(f.name)) {
              const d = parseIqCsv(await f.text());
              setFile({ name: f.name, samples: d.samples });
              t.set({ ...(d.centreMHz ? { centre: d.centreMHz } : {}), ...(d.rateMsps ? { rate: d.rateMsps } : {}) });
            } else setFile({ name: f.name, samples: parseIqBinary(await f.arrayBuffer(), format) });
            setError('');
          }} />
          <p class="hint">CSV with columns I and Q, or pairs of little-endian numbers. Up to 262,144 pairs.</p>
          <FileStatus name={file?.name ?? null} error={error} onClear={() => setFile(null)} />
        </>
      }>
      <Chart title="Average spectrum" alt="Mean power in each frequency bin." height={250} x={{ label: 'Frequency (MHz)', min: freq(0), max: freq(size - 1) }} y={{ label: 'Power above the typical bin (dB)' }}
        series={[{ name: 'Power', points: q.density.map((d, j) => [freq(j), db(d)]) }]} />
      <Heatmap title="Waterfall: the spectrum over time" alt="Power against frequency and time." rows={q.blocks} columns={size} value={cell} unit="dB" range={[-10, Math.max(12, Math.min(40, db(q.density[peak]) + 6))]}
        x="frequency" y="time" xAt={(c) => num(freq(c), 2) + ' MHz'} yAt={(r) => num(ms(r), 1) + ' µs'} />
      <Chart title="Kurtosis: does each bin behave like noise?" alt="Spectral kurtosis in each bin." height={220} x={{ label: 'Frequency (MHz)', min: freq(0), max: freq(size - 1) }} y={{ label: 'Kurtosis' }} marks={[{ y: 1, label: 'plain noise' }]}
        series={[{ name: 'Kurtosis', points: q.kurtosis.map((k, j) => [freq(j), k]) }]} />
    </Tool>
  );
}
