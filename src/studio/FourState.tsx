import { useMemo, useState } from 'preact/hooks';
import { num } from '../lib/format';
import { demoFourState, fitFourState, FOUR_STATE_COLUMNS, holdOut, parseFourState, type FourStateRow } from '../physics/calibration';
import { mean, rms } from '../physics/core';
import { Chart } from '../ui/Chart';
import { FileButton, Select, type Stat } from '../ui/controls';
import { choice, slider } from './settings';
import { FileStatus, Tool, useSettings } from './Tool';

export const schema = {
  channel: choice('Frequency (MHz)', 1, ['3300', '3400', '3500']),
  plate: choice('Heated plate', 1, ['38 °C', '40 °C', '42 °C']),
  loss1: slider('Error in Input 1 loss', 0, -0.2, 0.2, 0.01, ' dB'),
  loss2: slider('Error in Input 2 loss', 0, -0.2, 0.2, 0.01, ' dB'),
  cold: slider('Error in the cold reference', 0, -5, 5, 0.1, ' K'),
  seed: slider('Recording number', 5, 1, 200, 1),
};

export function FourState() {
  const t = useSettings(schema);
  const [file, setFile] = useState<{ name: string; rows: FourStateRow[] } | null>(null);
  const [error, setError] = useState('');
  const [freq, setFreq] = useState<number | null>(null);
  const all = useMemo(() => file?.rows ?? demoFourState(t.v.channel, t.v.plate, t.v.seed), [file, t.v.channel, t.v.plate, t.v.seed]);
  const freqs = [...new Set(all.map((r) => r[1]))].sort((a, b) => a - b);
  const rows = file ? all.filter((r) => r[1] === (freq ?? freqs[0])) : all;
  const offsets = { loss1: t.v.loss1, loss2: t.v.loss2, cold: t.v.cold };
  const fits = useMemo(() => fitFourState(rows, offsets), [rows, t.v]);
  const q = useMemo(() => holdOut(rows, offsets), [rows, t.v]);
  const live = rms(q.test.map((r) => r.live));
  const frozen = rms(q.test.map((r) => r.frozen));
  const split = rows[q.training]?.[0] ?? rows.at(-1)![0];
  const stats: Stat[] = [
    { label: 'Live calibration', value: num(live, 3) + ' K', note: 'error on held-out cycles' },
    { label: 'Frozen calibration', value: num(frozen, 3) + ' K', note: 'same cycles, old gain and offset' },
    { label: 'Gain', value: num(mean(fits.map((f) => f.gain)), 3) + ' ct/K', note: 'average' },
    { label: 'Receiver noise', value: num(mean(fits.map((f) => f.receiverNoise))) + ' K', note: 'average' },
  ];
  return (
    <Tool id="fourstate" stats={stats} query={t.query} hasFile={!!file}
      onReset={() => { t.reset(); setFile(null); setError(''); }}
      table={() => ({ columns: [...FOUR_STATE_COLUMNS, 'gain_ct_per_K', 'receiver_noise_K', 'input1_K', 'input2_K', 'residual_K'], rows: rows.map((r, i) => [...r, fits[i].gain, fits[i].receiverNoise, fits[i].input1, fits[i].input2, fits[i].residual]) })}
      limits={<p>Assumes a straight detector, matched lines at one temperature each, and gain that holds still within a cycle. Input 2 looks at a load of known temperature, which is what makes the check possible.</p>}
      controls={
        <>
          <p>{file ? 'Your recording.' : 'A made-up receiver that cycles through Input 1, a cold reference, Input 2 and a warm reference, on a heated plate.'}</p>
          {file ? freqs.length > 1 && <Select label="Frequency" value={freq ?? freqs[0]} options={freqs.map((f) => [f, num(f, 3) + ' MHz'])} onChange={setFreq} /> : t.fields('channel', 'plate', 'seed')}
          <h2>Suppose we got it wrong</h2>
          {t.fields('loss1', 'loss2', 'cold')}
          <FileButton label="Open four-state data (CSV)" accept=".csv,.txt" onError={setError} onFile={async (f) => { setFile({ name: f.name, rows: parseFourState(await f.text()) }); setError(''); setFreq(null); }} />
          <p class="hint">Download the CSV of the example to see the columns.</p>
          <FileStatus name={file?.name ?? null} error={error} onClear={() => setFile(null)} />
        </>
      }>
      <Chart title="Input 1, calibrated" alt="Calibrated Input 1 temperature over time." height={260} x={{ label: 'Time (s)' }} y={{ label: 'Temperature (K)' }} series={[{ name: 'Input 1', points: fits.map((f) => [f.time, f.input1]) }]} />
      <Chart title="Error on the known load at Input 2" alt="Residual on Input 2 with live and frozen calibration, on held-out cycles." height={280} digits={3} x={{ label: 'Time (s)', min: rows[0][0], max: rows.at(-1)![0] }} y={{ label: 'Calibrated minus true (K)' }}
        band={{ from: rows[0][0], to: split, label: 'used to fix the frozen calibration' }}
        series={[{ name: 'Live: both references, every cycle', points: q.test.map((r) => [r.time, r.live]) }, { name: 'Frozen: average of the first 60%', points: q.test.map((r) => [r.time, r.frozen]) }]} />
      <p>The live calibration reads both references in every cycle, so slow drift cancels. The frozen one shows what happens if you calibrate once and trust it. An error that both share, such as a wrong loss, shows up in both.</p>
    </Tool>
  );
}
