import { useMemo, useState } from 'preact/hooks';
import { num, signed } from '../lib/format';
import { setStore, useStore } from '../lib/store';
import {
  benchCase, FAULT_IDS, FAULTS, FIRST_CASES, POINTING_TIME, readingCounts, takeReading, TARGETS,
  type BenchReading, type FaultId, type TargetId,
} from '../physics/bench';
import { twoPoint } from '../physics/calibration';
import { INSTRUMENT } from '../physics/core';
import { Chart } from '../ui/Chart';
import { Segmented, Select, Toggle, type Stat } from '../ui/controls';
import { slider } from './settings';
import { Tool, useSettings } from './Tool';

export const schema = { case: slider('Case number', 1, 1, 99, 1, '', 'Every case is a different receiver. Cases 1 to 5 are guided and case 1 has no fault. Later cases are random practice.') };
const TARGET_IDS = Object.keys(TARGETS) as TargetId[];
const COLOR = { warm: 2, cold: 1, sky: 3, field: 4 } as const;
const TIMES = [[50, '50 ms'], [250, '250 ms'], [1000, '1 s']] as const;
/** Close enough to count as a good calibration, in kelvin. */
export const TOLERANCE = 2;

const isSolved = (s: { error: number; found: boolean }) => s.found && Math.abs(s.error) <= TOLERANCE;
const lowerFirst = (s: string) => s[0].toLowerCase() + s.slice(1);
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

export function Bench() {
  const t = useSettings(schema);
  // A new case starts with an empty log.
  return <Session key={t.v.case} t={t} />;
}

function Session({ t }: { t: ReturnType<typeof useSettings<typeof schema>> }) {
  const c = useMemo(() => benchCase(t.v.case), [t.v.case]);
  const saved = useStore().bench;
  const [target, setTarget] = useState<TargetId>('warm');
  const [diode, setDiode] = useState(false);
  const [ms, setMs] = useState(250);
  const [reject, setReject] = useState(false);
  const [log, setLog] = useState<BenchReading[]>([]);
  const [coldPick, setColdPick] = useState<number | null>(null);
  const [warmPick, setWarmPick] = useState<number | null>(null);
  const [answer, setAnswer] = useState('');
  const [verdict, setVerdict] = useState<FaultId | ''>('');
  const [result, setResult] = useState<{ value: number; fault: FaultId } | null>(null);

  const now = log.at(-1)?.time ?? -POINTING_TIME;
  const take = (at: TargetId) => {
    const last = log.at(-1);
    const time = last && last.target === at ? now + 5 : now + POINTING_TIME;
    setTarget(at);
    setLog([...log, takeReading(c, at, diode, ms, time, log.length + 1)]);
  };
  const plain = log.filter((r) => !r.diode);
  const last = (...ids: TargetId[]) => plain.filter((r) => ids.includes(r.target)).at(-1);
  const cold = plain.find((r) => r.id === coldPick) ?? last('cold') ?? last('sky');
  const warm = plain.find((r) => r.id === warmPick) ?? last('warm');
  const counts = (r: BenchReading) => readingCounts(r, reject).counts;
  const known = (r: BenchReading) => TARGETS[r.target].kelvin!;
  const cal = cold && warm ? twoPoint(known(cold), counts(cold), known(warm), counts(warm)) : null;
  const field = last('field');
  const estimate = cal && field ? cal.toKelvin(counts(field)) : null;

  const noise = (kelvin: number, r: BenchReading) => (kelvin + cal!.receiverNoise) / Math.sqrt(INSTRUMENT.bandwidthMHz * 1000 * r.ms);
  let random: number | null = null;
  if (cal && field && estimate !== null) {
    const x = (estimate - known(cold!)) / (known(warm!) - known(cold!));
    random = Math.hypot(noise(estimate, field), (1 - x) * noise(known(cold!), cold!), x * noise(known(warm!), warm!));
  }

  // Checks that a careful operator would run. They report numbers and leave the conclusion to the reader.
  const sky = last('sky');
  const absorber = last('cold');
  // Whichever cold target is not used for the calibration can test it.
  const knownCheck = !cal ? 'Read the sky as well as both absorbers.'
    : cold!.target === 'sky'
      ? absorber
        ? `The sky is your cold load now. The cold absorber reads ${num(cal.toKelvin(counts(absorber)))} K. Liquid nitrogen should hold it at ${num(known(absorber))} K.`
        : 'The sky is your cold load now. Read the cold absorber as well, to test the calibration.'
      : sky
        ? `Sky reads ${num(cal.toKelvin(counts(sky)))} K. Expected ${num(known(sky))} K.`
        : 'Read the sky as well as both absorbers.';
  const repeat = TARGET_IDS.filter((k) => k !== 'field').flatMap((k) => {
    const a = plain.filter((r) => r.target === k);
    if (a.length < 2) return [];
    const [first, final] = [a[0], a.at(-1)!];
    return [`${TARGETS[k].name}: ${signed((counts(final) / counts(first) - 1) * 100, 2)}% after ${num((final.time - first.time) / 60)} min.`];
  });
  const steps = TARGET_IDS.flatMap((k) => {
    const on = log.filter((r) => r.diode && r.target === k).at(-1);
    const off = last(k);
    return on && off ? [`${TARGETS[k].name}: +${num(counts(on) - counts(off), 0)} counts.`] : [];
  });

  let start = 0;
  const strips = log.map((r) => {
    const at = start;
    start += r.trace.length + 12;
    return { r, points: r.trace.map((y, i): [number, number] => [at + i, y]) };
  });
  const series = TARGET_IDS.map((k) => ({
    name: TARGETS[k].name, color: COLOR[k],
    points: strips.filter((s) => s.r.target === k).flatMap((s) => [...s.points, [s.points.at(-1)![0] + 1, null] as [number, null]]),
  })).filter((s) => s.points.length);

  const stats: Stat[] = [
    { label: 'Gain', value: cal ? num(cal.gain, 2) + ' ct/K' : '–' },
    { label: 'Receiver noise', value: cal ? num(cal.receiverNoise) + ' K' : '–' },
    { label: 'Y-factor', value: cold && warm ? num(counts(warm) / counts(cold), 3) : '–' },
    { label: 'Field, calibrated', value: estimate !== null ? num(estimate) + ' K' : '–', note: random !== null ? `± ${num(random, 2)} K random noise` : 'needs a cold load, a warm load and the field' },
  ];
  const submit = () => {
    const value = Number(answer);
    if (!answer.trim() || !Number.isFinite(value) || !verdict) return;
    setResult({ value, fault: verdict });
    const score = { error: value - c.truth, found: verdict === c.fault };
    // A solved case stays solved while you experiment with it.
    if (!saved[t.v.case] || !isSolved(saved[t.v.case])) setStore({ bench: { ...saved, [t.v.case]: score } });
  };
  const restart = () => {
    setLog([]);
    setResult(null);
    setAnswer('');
    setVerdict('');
    setColdPick(null);
    setWarmPick(null);
    setReject(false);
    setDiode(false);
  };
  const name = (r: BenchReading) => `${r.id}. ${TARGETS[r.target].name} at ${clock(r.time)}`;
  const solved = Object.values(saved).filter(isSolved).length;

  return (
    <Tool
      id="bench" stats={stats} query={t.query} onReset={restart}
      table={log.length ? () => ({ columns: ['reading', 'time_s', 'target', 'diode_on', 'integration_ms', 'mean_counts', 'calibrated_K'], rows: log.map((r) => [r.id, r.time, r.target, r.diode ? 1 : 0, r.ms, counts(r), cal ? cal.toKelvin(counts(r)) : null]) }) : undefined}
      limits={<p>The bench is a simulation with one fault at most. Real instruments can have several at once, and add mismatch, spillover from the warm ground into the sky view, frost on the cold absorber and detector offsets. The sky value assumes clear, calm weather at {INSTRUMENT.freqMHz / 1000} GHz.</p>}
      controls={
        <>
          <div class="field" role="group" aria-label="Point the horn at">
            <span class="field-label">Point the horn at</span>
            <div class="targets">
              {TARGET_IDS.map((k) => (
                <button key={k} type="button" aria-pressed={k === target} onClick={() => setTarget(k)}>
                  <i class={'c-' + COLOR[k]} /><b>{TARGETS[k].name}</b><small>{TARGETS[k].hint}</small>
                </button>
              ))}
            </div>
          </div>
          <Toggle label="Noise diode on" checked={diode} hint="Adds a fixed step of about 150 K. A straight detector shows the same step in counts on every target." onChange={setDiode} />
          <Segmented label="Integration time" value={ms} options={TIMES} onChange={setMs} />
          <button type="button" class="button primary" onClick={() => take(target)}>Take a reading</button>
          <p class="hint" role="status">{log.length ? `${log.length} ${log.length === 1 ? 'reading' : 'readings'}. Clock ${clock(now)}.` : 'Turning the horn to a new target takes 30 seconds of simulated time.'}</p>
          <div class="field" role="group" aria-label="Guided cases">
            <span class="field-label">Guided cases</span>
            <div class="case-badges">
              {FIRST_CASES.map((_, i) => {
                const state = !saved[i + 1] ? '' : isSolved(saved[i + 1]) ? 'solved' : 'tried';
                return (
                  <button key={i} type="button" class={state} aria-current={t.v.case === i + 1 ? 'true' : undefined} aria-label={`Case ${i + 1}${state && ', ' + state}`} onClick={() => t.set({ case: i + 1 })}>
                    {state === 'solved' ? '✓ ' : ''}{i + 1}
                  </button>
                );
              })}
            </div>
          </div>
          {t.field('case')}
          {solved > 0 && <p class="hint">{solved} {solved === 1 ? 'case' : 'cases'} solved so far.</p>}
        </>
      }
    >
      {log.length === 0 ? (
        <div class="empty">
          <h2>Your radiometer is on the tripod. Nothing is calibrated yet.</h2>
          <ol>
            <li>Read the <b>warm</b> and the <b>cold absorber</b>. They turn counts into kelvin.</li>
            <li>Read the <b>clear sky</b>. You know what it should say, so it tests your calibration.</li>
            <li>Read <b>the field</b>, then report its temperature and what, if anything, was wrong.</li>
          </ol>
          <button type="button" class="button primary" onClick={() => take('warm')}>Take the first reading: warm absorber</button>
        </div>
      ) : (
        <>
          <Chart title="Strip chart" alt="Raw counts of every reading in the order they were taken." x={{ label: 'Sample', format: (v) => num(v, 0) }} y={{ label: 'Counts' }} digits={0} height={260} series={series} />
          <div class="table-wrap" tabIndex={0} role="region" aria-label="Reading log">
            <table>
              <thead><tr><th>#</th><th>Clock</th><th>Target</th><th>Diode</th><th>Time</th><th>Counts</th><th>Kelvin</th></tr></thead>
              <tbody>
                {log.map((r) => {
                  const q = readingCounts(r, reject);
                  return <tr key={r.id}><td>{r.id}</td><td>{clock(r.time)}</td><td>{TARGETS[r.target].name}</td><td>{r.diode ? 'on' : ''}</td><td>{r.ms} ms</td><td>{num(q.counts, 0)}{q.rejected ? ` (${q.rejected} cut)` : ''}</td><td>{cal ? num(cal.toKelvin(q.counts)) : '–'}</td></tr>;
                })}
              </tbody>
            </table>
          </div>
          <div class="cards">
            <section class="card">
              <h2>Calibrate</h2>
              {cold && warm ? (
                <>
                  <Select label="Cold load" value={cold.id} options={plain.filter((r) => r.target === 'cold' || r.target === 'sky').map((r) => [r.id, name(r)])} onChange={setColdPick} />
                  <Select label="Warm load" value={warm.id} options={plain.filter((r) => r.target === 'warm').map((r) => [r.id, name(r)])} onChange={setWarmPick} />
                </>
              ) : <p>Take a reading of the warm absorber and one of the cold absorber or the sky.</p>}
              <Toggle label="Reject bursts" checked={reject} hint="Leaves out samples far above the median of their reading." onChange={setReject} />
            </section>
            <section class="card">
              <h2>Check yourself</h2>
              <p><b>Known target.</b> {knownCheck}</p>
              <p><b>Repeat.</b> {repeat.length ? repeat.join(' ') : 'Read the same load twice, some time apart.'}</p>
              <p><b>Straight line.</b> {steps.length > 1 ? steps.join(' ') : 'Read two targets with the noise diode off and on.'}</p>
            </section>
            <section class="card report">
              <h2>Report</h2>
              <label class="field">Field temperature (K)
                <input type="text" inputMode="decimal" value={answer} placeholder={estimate !== null ? num(estimate) : ''} onInput={(e) => setAnswer(e.currentTarget.value)} />
              </label>
              {estimate !== null && <button type="button" class="link" onClick={() => setAnswer(estimate.toFixed(1))}>Use the calibrated value</button>}
              <Select label="What was wrong?" value={verdict} options={[['', 'Choose one'], ...FAULT_IDS.map((f) => [f, FAULTS[f].name] as const)]} onChange={setVerdict} />
              <button type="button" class="button primary" disabled={!answer.trim() || !Number.isFinite(Number(answer)) || !verdict} onClick={submit}>Compare with the truth</button>
            </section>
          </div>
          {result && (
            <section class={'verdict ' + (result.fault === c.fault && Math.abs(result.value - c.truth) <= TOLERANCE ? 'right' : 'wrong')} role="status">
              <h2>The field was at {num(c.truth)} K. You said {num(result.value)} K, {num(Math.abs(result.value - c.truth))} K {Math.abs(result.value - c.truth) <= TOLERANCE ? 'off: a good calibration.' : 'off.'}</h2>
              <p>{result.fault === c.fault ? <><b>You found it:</b> {lowerFirst(FAULTS[c.fault].name)}.</> : <><b>You picked:</b> {lowerFirst(FAULTS[result.fault].name)}. <b>What was wrong:</b> {lowerFirst(FAULTS[c.fault].name)}.</>}</p>
              <p><b>How to tell.</b> {FAULTS[c.fault].clue}</p>
              <p><b>What to do.</b> {FAULTS[c.fault].fix}</p>
              <div class="button-row">
                <button type="button" class="button" onClick={() => setResult(null)}>Keep working on this case</button>
                {t.v.case < 99 && <button type="button" class="button primary" onClick={() => t.set({ case: t.v.case + 1 })}>Next case →</button>}
              </div>
            </section>
          )}
        </>
      )}
    </Tool>
  );
}
