import { useCallback, useEffect, useMemo, useState } from 'preact/hooks';
import { num, percent, signed } from '../lib/format';
import { median, range } from '../physics/core';
import {
  captureIq, captureSet, CHANNELS, classBand, classIq, CYCLES, detectBins, DETECTORS, observeBand, POLICIES, scoreDetector,
  screenBand, searchPolicies, SIGNALS, type IqScene,
} from '../physics/rfi';
import { Chart, Heatmap } from '../ui/Chart';
import { Segmented, type Stat } from '../ui/controls';
import { choice, slider } from './settings';
import { Tool, useSettings } from './Tool';

export const schema = {
  view: choice('Work on', 0, ['Screen a band', 'Compare detectors', 'Search for a rule']),
  // Screening and search
  excess: slider('Transmitter strength', classBand.excess, 0, 60, 1, ' K', 'Extra kelvin in each channel it uses.'),
  duty: slider('Time it is on', classBand.dutyPercent, 0, 100, 5, '%'),
  occupied: slider('Channels it uses', classBand.occupied, 1, 32, 1),
  first: slider('First channel', classBand.firstChannel, 0, 31, 1),
  policy: choice('Rule', 1, POLICIES),
  threshold: slider('Cut above', 3, 1, 10, 0.5, ' σ', 'Lower cuts more, including good data.'),
  seed: slider('Recording number', classBand.seed, 1, 200, 1),
  penalty: slider('Price of lost data', 1, 0, 5, 0.1, ' K', 'Score = error + this × share of data cut.'),
  // Detectors
  signal: choice('Signal', classIq.signal, SIGNALS),
  power: slider('Signal strength', classIq.excess, 0, 40, 1, ' K'),
  pulse: slider('Pulse on-time', classIq.dutyPercent, 5, 100, 5, '%'),
  offset: slider('Place in the band', classIq.offsetPercent, -45, 45, 1, '%'),
  method: choice('Detector', 3, DETECTORS),
  limit: slider('Alarm level', 4, 1, 10, 0.5, ' σ'),
};
type Settings = ReturnType<typeof useSettings<typeof schema>>;

export function Rfi() {
  const t = useSettings(schema);
  return t.v.view === 0 ? <Screen t={t} /> : t.v.view === 1 ? <Detectors t={t} /> : <Search t={t} />;
}

const Tabs = ({ t }: { t: Settings }) => (
  <Segmented label="Work on" hideLabel value={t.v.view} options={schema.view.options.map((o, i) => [i, o] as const)} onChange={(view) => t.set({ view })} />
);
const bandOf = (v: Settings['v']) => ({ ...classBand, excess: v.excess, dutyPercent: v.duty, occupied: v.occupied, firstChannel: v.first, seed: v.seed });

function Screen({ t }: { t: Settings }) {
  const q = useMemo(() => observeBand(bandOf(t.v)), [t.v.excess, t.v.duty, t.v.occupied, t.v.first, t.v.seed]);
  const r = useMemo(() => screenBand(q, t.v.policy, t.v.threshold), [q, t.v.policy, t.v.threshold]);
  const raw = useMemo(() => screenBand(q, 0, 3), [q]);
  const cell = useCallback((row: number, c: number) => (r.cut[row * CHANNELS + c] ? null : q.cells[row * CHANNELS + c].kelvin), [q, r]);
  const kept = range(CHANNELS, (c) => {
    const v = range(CYCLES, (row) => cell(row, c)).filter((x) => x !== null);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  });
  const stats: Stat[] = [
    { label: 'Estimate', value: num(r.estimate, 2) + ' K', note: `the clean field is ${num(q.truth)} K` },
    { label: 'Error', value: r.error === null ? '–' : signed(r.error, 3) + ' K', note: `${signed(raw.error!)} K with no rule` },
    { label: 'Data kept', value: percent(r.kept), note: `random noise ${num((r.noise ?? 0) * 1000)} mK` },
    { label: 'Interference caught', value: percent(r.caught), note: `${percent(r.falseCuts, 1)} of good data cut` },
  ];
  const usesThreshold = t.v.policy >= 1 && t.v.policy <= 3;
  return (
    <Tool id="rfi" stats={stats} query={t.query} onReset={() => { const view = t.v.view; t.reset(); t.set({ view }); }}
      table={() => ({ columns: ['cycle', 'channel', 'kelvin', 'injected_K', 'cut'], rows: q.cells.map((c, i) => [c.cycle, c.channel, c.kelvin, c.extra, r.cut[i] ? 1 : 0]) })}
      limits={<p>The rules measure “hot” against the known clean level, which a field campaign does not have. Channels are independent and equally sensitive, and the transmitter switches on and off as a block. The Field recording tool uses a threshold set from the data alone.</p>}
      controls={<><h2>The rule</h2>{t.field('policy')}{usesThreshold && t.field('threshold')}<h2>The transmitter</h2>{t.fields('excess', 'duty', 'occupied', 'first', 'seed')}</>}>
      <Tabs t={t} />
      <Heatmap title={`${CYCLES} readings of ${CHANNELS} channels`} alt="Temperature of every channel in every reading. Cut cells are blank." rows={CYCLES} columns={CHANNELS} value={cell} unit="K" range={[q.truth, q.truth + Math.max(8 * q.sigma, t.v.excess)]}
        x="channel" y="reading" xAt={(c) => 'channel ' + c} yAt={(k) => 'reading ' + (k + 1)} legend={<span class="cut-key"><i /> cut</span>} height={300} />
      <Chart title="Average of each channel" alt="Mean temperature per channel before and after screening." height={220} x={{ label: 'Channel' }} y={{ label: 'Temperature (K)' }} marks={[{ y: q.truth, label: 'clean field' }]}
        series={[{ name: 'Everything', points: q.channels.map((v, i) => [i, v]), color: 2 }, { name: 'After the rule', points: kept.map((v, i) => [i, v]), color: 1 }]} />
    </Tool>
  );
}

function Detectors({ t }: { t: Settings }) {
  const s: IqScene = { ...classIq, signal: t.v.signal, excess: t.v.power, dutyPercent: t.v.pulse, offsetPercent: t.v.offset };
  const key = JSON.stringify(s);
  const one = useMemo(() => captureIq(s, t.v.seed), [key, t.v.seed]);
  const now = detectBins(s, one, t.v.method, t.v.limit);
  // Twelve captures take a moment, so they follow once the sliders settle.
  const [set, setSet] = useState<ReturnType<typeof captureSet> | null>(null);
  useEffect(() => {
    setSet(null);
    const w = setTimeout(() => setSet(captureSet(s, t.v.seed + 1000)), 200);
    return () => clearTimeout(w);
  }, [key, t.v.seed]);
  const curves = useMemo(() => set && [1, 2, 3].map((m) => range(25, (i) => scoreDetector(s, set, m, 0.5 + i * 0.5)).map((r): [number, number] => [100 * r.falseAlarms, 100 * r.caught])), [set]);
  const score = set && scoreDetector(s, set, t.v.method, t.v.limit);
  const floor = median(one.means);
  const stats: Stat[] = [
    { label: 'Estimate', value: num(now.estimate, 2) + ' K', note: `the scene is ${s.scene} K; untouched it reads ${num(now.raw, 2)} K` },
    { label: 'Bins caught', value: `${now.hits} of ${now.signalBins}`, note: `${now.falseAlarms} false alarms in ${now.cleanBins} clean bins` },
    { label: 'Error over 12 recordings', value: score ? num(score.error, 2) + ' K' : '…', note: score ? `average ${signed(score.bias ?? 0)} K` : undefined },
    { label: 'Bandwidth kept', value: score ? percent(score.kept) : '…' },
  ];
  const bins = (v: number[]) => v.map((x, i): [number, number] => [i - 64, x]);
  return (
    <Tool id="rfi" stats={stats} query={t.query} onReset={() => { t.reset(); t.set({ view: 1 }); }}
      table={() => ({ columns: ['bin', 'mean_power_K', 'kurtosis', 'signal_present'], rows: one.means.map((m, i) => [i - 64, m, one.kurtosis[i], one.truth[i] ? 1 : 0]) })}
      limits={<p>Each recording is 128 blocks of 128 samples through a 0.8 dB line. The clean level is taken as the median bin, so a signal wider than half the band would fool it. Real receivers have ripple across the band and drift between blocks.</p>}
      controls={<><h2>The detector</h2>{t.fields('method', 'limit')}<h2>The signal</h2>{t.fields('signal', 'power')}{t.v.signal === 1 && t.field('pulse')}{t.fields('offset', 'seed')}</>}>
      <Tabs t={t} />
      <Chart title="Power in each frequency bin" alt="Mean power per bin." height={220} x={{ label: 'Frequency bin' }} y={{ label: 'Power (K)' }} marks={[{ y: floor * (1 + t.v.limit / Math.sqrt(one.frames)), label: 'power alarm' }]} series={[{ name: 'Power', points: bins(one.means) }]} />
      <Chart title="Kurtosis in each frequency bin" alt="Spectral kurtosis per bin." height={220} x={{ label: 'Frequency bin' }} y={{ label: 'Kurtosis' }}
        marks={[{ y: 1 + (2 * t.v.limit) / Math.sqrt(one.frames), label: 'kurtosis alarm' }, { y: 1 - (2 * t.v.limit) / Math.sqrt(one.frames), label: '' }]} series={[{ name: 'Kurtosis', points: bins(one.kurtosis) }]} />
      {curves && (
        <Chart title="Catching more costs false alarms" alt="Share of signal caught against false alarms for three detectors." height={280} x={{ label: 'False alarms (% of clean bins)', min: 0, max: 20 }} y={{ label: 'Caught (%)', min: 0, max: 100 }}
          series={[1, 2, 3].map((m, i) => ({ name: DETECTORS[m], points: curves[i].slice().sort((a, b) => a[0] - b[0]) }))} />
      )}
      <p>Power sees anything strong. Kurtosis sees anything that is not shaped like noise, which finds weak pulses but can miss wideband signals.</p>
    </Tool>
  );
}

function Search({ t }: { t: Settings }) {
  const [result, setResult] = useState<ReturnType<typeof searchPolicies> | null>(null);
  const key = JSON.stringify([bandOf(t.v), t.v.penalty]);
  useEffect(() => {
    setResult(null);
    const w = setTimeout(() => setResult(searchPolicies(bandOf(t.v), t.v.penalty, 12)), 250);
    return () => clearTimeout(w);
  }, [key]);
  const best = result?.ranking[0];
  const label = (r: { policy: number; threshold: number }) => POLICIES[r.policy] + (r.policy >= 1 && r.policy <= 3 ? ` above ${r.threshold} σ` : '');
  const stats: Stat[] = [
    { label: 'Best in practice', value: best ? label(best) : '…' },
    { label: 'Its error on new recordings', value: result ? num(result.winner.error, 3) + ' K' : '…', note: result ? `${num(result.baseline.error, 3)} K with no rule` : undefined },
    { label: 'Data it keeps', value: result ? percent(result.winner.kept) : '…' },
  ];
  return (
    <Tool id="rfi" stats={stats} query={t.query} onReset={() => { t.reset(); t.set({ view: 2 }); }}
      table={result ? () => ({ columns: ['rule', 'threshold_sigma', 'error_K', 'kept_fraction', 'score_K'], rows: result.ranking.map((r) => [POLICIES[r.policy], r.threshold, r.error, r.kept, r.score]) }) : undefined}
      limits={<p>Fourteen rules compete on 12 simulated recordings, and only the winner is tested on 12 new ones. A rule that wins here can lose against a different transmitter, so change the transmitter and search again.</p>}
      controls={<>{t.field('penalty')}<h2>The transmitter</h2>{t.fields('excess', 'duty', 'occupied', 'first', 'seed')}</>}>
      <Tabs t={t} />
      <p>Which rule is best depends on what lost data costs you. Every rule is scored on the same practice recordings. The winner then faces recordings it has never seen, because a rule can win practice by luck.</p>
      {result ? (
        <div class="table-wrap" tabIndex={0} role="region" aria-label="Ranking of rules">
          <table>
            <thead><tr><th>Rule</th><th>Error (K)</th><th>Kept</th><th>Score (K)</th><th /></tr></thead>
            <tbody>{result.ranking.map((r) => (
              <tr key={label(r)} class={r === best ? 'best' : ''}><td>{label(r)}</td><td>{num(r.error, 3)}</td><td>{percent(r.kept)}</td><td>{num(r.score, 3)}</td>
                <td><button type="button" class="link" onClick={() => t.set({ view: 0, policy: r.policy, threshold: r.threshold })}>See it</button></td></tr>
            ))}</tbody>
          </table>
        </div>
      ) : <p role="status">Comparing rules…</p>}
    </Tool>
  );
}
