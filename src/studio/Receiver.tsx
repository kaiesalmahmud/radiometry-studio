import { useMemo, useState } from 'preact/hooks';
import { num, percent } from '../lib/format';
import { INSTRUMENT, range } from '../physics/core';
import {
  ARCHITECTURES, classChain, demoFilter, filterLoss, isPassive, isValidChain, NEW_PART, PART_NAMES, parseS2p, solveReceiver,
  type FilterResponse, type Part, type PartKind,
} from '../physics/receiver';
import { Bars } from '../ui/Bars';
import { Chart } from '../ui/Chart';
import { FileButton, Slider, type Stat } from '../ui/controls';
import { choice, slider, text } from './settings';
import { FileStatus, Tool, useSettings } from './Tool';

/** The chain is written in the address as "lna:22:95,filter:1.5:295,...". */
export const writeChain = (parts: readonly Part[]) => parts.map((p) => `${p.kind}:${p.db}:${p.kelvin}`).join(',');
export function readChain(t: string): Part[] {
  return t.split(',').map((x) => {
    const [kind, db, kelvin] = x.split(':');
    return { kind: kind as PartKind, db: Number(db), kelvin: Number(kelvin) };
  });
}

export const schema = {
  chain: text('Parts', writeChain(classChain()), (t) => isValidChain(readChain(t))),
  scene: slider('Scene', 200, 3, 320, 1, ' K'),
  bandwidth: slider('Bandwidth', INSTRUMENT.bandwidthMHz, 1, 100, 1, ' MHz'),
  dwell: slider('Time per reading', INSTRUMENT.integrationMs, 1, 1000, 1, ' ms'),
  arch: choice('How it uses its time', 0, ARCHITECTURES),
  vswr: slider('Input VSWR', 1, 1, 3, 0.05, '', '1.0 is a perfect match. Higher values reflect part of the scene.'),
};
const ADDABLE = Object.keys(NEW_PART) as (keyof typeof NEW_PART)[];

export function Receiver() {
  const t = useSettings(schema);
  const [file, setFile] = useState<{ name: string; response: FilterResponse } | null>(null);
  const [error, setError] = useState('');
  const [showFilter, setShowFilter] = useState(false);
  const parts = useMemo(() => readChain(t.v.chain), [t.v.chain]);
  const settings = { scene: t.v.scene, bandwidthMHz: t.v.bandwidth, dwellMs: t.v.dwell, architecture: t.v.arch, vswr: t.v.vswr };
  const q = solveReceiver(parts, settings);
  const reference = solveReceiver(classChain(), settings);
  const update = (next: Part[]) => t.set({ chain: writeChain(next) });
  const swap = (i: number, j: number) => {
    const next = parts.slice();
    [next[i], next[j]] = [next[j], next[i]];
    update(next);
  };
  const response = file?.response ?? demoFilter;
  const loss = filterLoss(response, INSTRUMENT.freqMHz, t.v.bandwidth);
  const filterAt = parts.findIndex((p) => p.kind === 'filter');
  const worst = q.chain.parts.reduce((a, b) => (b.added > a.added ? b : a));

  const stats: Stat[] = [
    { label: 'Receiver noise', value: num(q.chain.noise) + ' K', note: `class radiometer ${num(reference.chain.noise)} K` },
    { label: 'Smallest visible change', value: num(q.sensitivity, 3) + ' K', note: `class radiometer ${num(reference.sensitivity, 3)} K` },
    { label: 'Total gain', value: num(q.chain.gainDb) + ' dB', note: `${num(q.outputDbm)} dBm at the end` },
    { label: 'Parts', value: '$' + num(q.cost, 0), note: `${num(q.watts)} W, example prices` },
  ];
  return (
    <Tool
      id="receiver" stats={stats} query={t.query} hasFile={!!file}
      onReset={() => { t.reset(); setFile(null); setError(''); }}
      table={() => ({ columns: ['position', 'part', 'gain_or_loss_dB', 'kelvin', 'noise_at_part_K', 'noise_at_horn_K', 'gain_so_far_dB'], rows: q.chain.parts.map((p, i) => [i + 1, PART_NAMES[p.kind], isPassive(p) ? -p.db : p.db, p.kelvin, p.local, p.added, 10 * Math.log10(p.gainSoFar)]) })}
      limits={<p>Parts are matched and linear, with flat gain across the band. The input mismatch is applied to the scene only. Prices and power draw are examples for comparing designs, not quotes.</p>}
      controls={<>{t.fields('scene', 'bandwidth', 'dwell', 'arch', 'vswr')}</>}
    >
      <section>
        <h2>The chain, from the horn to the computer</h2>
        <ol class="chain">
          {parts.map((p, i) => (
            <li key={i}>
              <div class="chain-head">
                <b>{i + 1}. {PART_NAMES[p.kind]}</b>
                <span>adds {num(q.chain.parts[i].added)} K at the horn</span>
                {p.kind !== 'sdr' && (
                  <span class="chain-buttons">
                    <button type="button" class="button" disabled={i === 0} aria-label={`Move ${PART_NAMES[p.kind]} earlier`} onClick={() => swap(i, i - 1)}>↑</button>
                    <button type="button" class="button" disabled={i >= parts.length - 2} aria-label={`Move ${PART_NAMES[p.kind]} later`} onClick={() => swap(i, i + 1)}>↓</button>
                    <button type="button" class="button" aria-label={`Remove ${PART_NAMES[p.kind]}`} onClick={() => update(parts.filter((_, j) => j !== i))}>Remove</button>
                  </span>
                )}
              </div>
              <div class="chain-sliders">
                {p.kind !== 'sdr' && <Slider label={isPassive(p) ? 'Loss' : 'Gain'} unit=" dB" value={p.db} min={0} max={isPassive(p) ? 6 : 35} step={0.1} onInput={(db) => update(parts.with(i, { ...p, db }))} />}
                <Slider label={isPassive(p) ? 'Its temperature' : 'Its noise'} unit=" K" value={p.kelvin} min={isPassive(p) ? 10 : 5} max={isPassive(p) ? 350 : 3000} step={5} onInput={(kelvin) => update(parts.with(i, { ...p, kelvin }))} />
              </div>
            </li>
          ))}
        </ol>
        <div class="button-row">
          {ADDABLE.map((k) => <button key={k} type="button" class="button" disabled={parts.length >= 8} onClick={() => update([...parts.slice(0, -1), NEW_PART[k], parts.at(-1)!])}>+ {PART_NAMES[k]}</button>)}
        </div>
      </section>
      <section>
        <h2>Where the noise comes from</h2>
        <Bars max={worst.added || 1} items={q.chain.parts.map((p, i) => ({ name: `${i + 1}. ${PART_NAMES[p.kind]}`, value: p.added, text: `${num(p.added)} K (${percent(q.chain.noise ? p.added / q.chain.noise : 0)})`, color: 'c-1' }))} />
      </section>
      <Chart title="Smallest visible change against time per reading" alt="Sensitivity improves with the square root of time."
        x={{ label: 'Time per reading (ms)', log: true, min: 1, max: 1000 }} y={{ label: 'Smallest visible change (K)', log: true }} digits={3} height={260}
        series={[
          { name: 'Your design', points: range(61, (i) => { const ms = 10 ** (i / 20); return [ms, solveReceiver(parts, { ...settings, dwellMs: ms }).sensitivity]; }) },
          { name: 'Class radiometer', points: range(61, (i) => { const ms = 10 ** (i / 20); return [ms, solveReceiver(classChain(), { ...settings, dwellMs: ms }).sensitivity]; }) },
          { name: 'Now', kind: 'dots', points: [[t.v.dwell, q.sensitivity]] },
        ]} />
      <details class="deeper" open={showFilter} onToggle={(e) => setShowFilter(e.currentTarget.open)}>
        <summary>Use a measured filter (.s2p file)</summary>
        {showFilter && (
          <>
            <p>A network analyzer saves a filter as an .s2p file. The tool averages its power through your band and uses the result as the filter’s loss. This curve is {file ? 'from your file' : 'a made-up example'}.</p>
            <Chart alt="Filter transmission and reflection against frequency." x={{ label: 'Frequency (MHz)' }} y={{ label: 'dB' }} height={240}
              band={{ from: INSTRUMENT.freqMHz - t.v.bandwidth / 2, to: INSTRUMENT.freqMHz + t.v.bandwidth / 2, label: 'your band' }}
              series={[{ name: 'Passes through (S21)', points: response.map((r) => [r[0], r[2]]) }, { name: 'Reflects (S11)', points: response.map((r) => [r[0], r[1]]) }]} />
            <p>{loss === null ? 'Your band reaches outside the file.' : `Average loss in the band: ${num(loss, 2)} dB.`}</p>
            <div class="button-row">
              <FileButton label="Open .s2p file" accept=".s2p,.txt" onError={setError} onFile={async (f) => { setFile({ name: f.name, response: parseS2p(await f.text()) }); setError(''); }} />
              <button type="button" class="button" disabled={loss === null || loss < 0 || loss > 6 || filterAt < 0} onClick={() => update(parts.with(filterAt, { ...parts[filterAt], db: Number(loss!.toFixed(2)) }))}>Use this loss for my filter</button>
            </div>
            <FileStatus name={file?.name ?? null} error={error} onClear={() => setFile(null)} />
          </>
        )}
      </details>
    </Tool>
  );
}
