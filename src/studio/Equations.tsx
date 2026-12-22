import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { askedValue, equations, isRight, problems, type Problem } from '../content/equations';
import { num } from '../lib/format';
import { getStore, setStore, useStore } from '../lib/store';
import { range } from '../physics/core';
import { Chart } from '../ui/Chart';
import { Equation, Segmented, Select, Slider, type Stat } from '../ui/controls';
import { choice, text } from './settings';
import { Tool, useSettings } from './Tool';

export const schema = {
  view: choice('Mode', 0, ['Explore an equation', 'Practice problems']),
  eq: text('Equation', equations[0].id, (t) => equations.some((e) => e.id === t)),
  /** Input values, separated by commas. Empty means the defaults. */
  at: text('Inputs', '', (t) => t.split(',').every((v) => Number.isFinite(Number(v)))),
};

type Settings = ReturnType<typeof useSettings<typeof schema>>;

export function Equations() {
  const t = useSettings(schema);
  const tabs = <Segmented label="Mode" hideLabel value={t.v.view} options={schema.view.options.map((o, i) => [i, o] as const)} onChange={(view) => t.set({ view })} />;
  return t.v.view ? <Practice tabs={tabs} query={t.query} /> : <Explore key={t.v.eq} t={t} tabs={tabs} />;
}

function Explore({ t, tabs }: { t: Settings; tabs: ComponentChildren }) {
  const id = t.v.eq;
  const e = equations.find((x) => x.id === id)!;
  const given = t.v.at.split(',').map(Number);
  const fits = given.length === e.inputs.length && given.every((v, i) => v >= e.inputs[i].min && v <= e.inputs[i].max);
  const values = fits ? given : e.inputs.map((q) => q.value);
  const setValues = (v: number[]) => t.set({ at: v.join(',') });
  const [axis, setAxis] = useState(0);
  const [pin, setPin] = useState<number[] | null>(null);
  const [a, b, y] = e.solve(...values);
  const q = e.inputs[axis];
  const sweep = (v: number[]) => range(101, (k): [number, number] => {
    const x = q.min + ((q.max - q.min) * k) / 100;
    return [x, e.solve(...v.with(axis, x))[2]];
  });
  const pinned = pin && e.solve(...pin)[2];
  const stats: Stat[] = [
    { label: e.steps[0], value: num(a, 4) }, { label: e.steps[1], value: num(b, 4) },
    { label: e.name, value: `${num(y, 4)} ${e.unit}`, note: pinned !== null ? `pinned ${num(pinned, 4)} ${e.unit}` : undefined },
  ];
  return (
    <Tool id="equations" stats={stats} query={t.query} onReset={() => { t.set({ at: '' }); setPin(null); }}
      table={() => ({ columns: [q.name + (q.unit ? ` (${q.unit})` : ''), e.name + (e.unit ? ` (${e.unit})` : '')], rows: sweep(values) })}
      limits={<p>{e.limits}</p>}
      controls={
        <>
          <Select label="Equation" value={id} options={equations.map((x) => [x.id, x.name])} onChange={(eq) => t.set({ eq, at: '' })} />
          {e.inputs.map((v, i) => <Slider key={v.name} label={v.name} unit={v.unit === '°' ? '°' : ' ' + v.unit} min={v.min} max={v.max} step={v.step} value={values[i]} onInput={(x) => setValues(values.with(i, x))} />)}
          <Select label="Curve sweeps" value={axis} options={e.inputs.map((v, i) => [i, v.name])} onChange={setAxis} />
          <button type="button" class="button" onClick={() => setPin(pin ? null : values)}>{pin ? 'Remove the pinned curve' : 'Pin this curve to compare'}</button>
        </>
      }>
      {tabs}
      <Equation math={e.math} />
      <p>{e.how}</p>
      <Chart title={`${e.name} against ${q.name.toLowerCase()}`} alt={`${e.name} while ${q.name} changes.`} digits={4} x={{ label: q.name + (q.unit ? ` (${q.unit})` : '') }} y={{ label: e.unit ? `Result (${e.unit})` : 'Result' }}
        series={[{ name: 'Now', points: sweep(values) }, ...(pin ? [{ name: 'Pinned', points: sweep(pin), dash: true }] : []), { name: 'Your value', kind: 'dots', points: [[values[axis], y]] }]} />
    </Tool>
  );
}

function Practice({ tabs, query }: { tabs: ComponentChildren; query: () => string }) {
  const done = useStore().practice;
  const [index, setIndex] = useState(() => Math.max(0, problems.findIndex((p) => !done[p.id])));
  const solved = problems.filter((p) => done[p.id]).length;
  return (
    <Tool id="equations" stats={[{ label: 'Solved', value: `${solved} of ${problems.length}` }]} query={query} onReset={() => setIndex(0)}
      limits={<p>Every problem is a one-line model with round numbers, meant for checking your arithmetic and units.</p>}
      controls={
        <ol class="picker">
          {problems.map((p, i) => <li key={p.id}><button type="button" aria-pressed={i === index} onClick={() => setIndex(i)}>{done[p.id] ? '✓ ' : ''}{p.name}</button></li>)}
        </ol>
      }>
      {tabs}
      <OneProblem key={problems[index].id} p={problems[index]} done={!!done[problems[index].id]} onNext={index < problems.length - 1 ? () => setIndex(index + 1) : undefined} />
    </Tool>
  );
}

function OneProblem({ p, done, onNext }: { p: Problem; done: boolean; onNext?: () => void }) {
  const [answer, setAnswer] = useState('');
  const [reply, setReply] = useState<'' | 'right' | 'wrong'>('');
  const [shown, setShown] = useState(false);
  const x = askedValue(p);
  const truth = p.solve(x);
  const check = () => {
    const ok = answer.trim() !== '' && isRight(p, Number(answer.replace(',', '.')));
    setReply(ok ? 'right' : 'wrong');
    if (ok) setStore({ practice: { ...getStore().practice, [p.id]: true } });
  };
  const open = reply === 'right' || shown;
  return (
    <section>
      <h2>{p.name}{done && <span class="small"> · solved</span>}</h2>
      <p>{p.idea}</p>
      <Equation math={p.math} />
      <form class="answer-form" onSubmit={(e) => { e.preventDefault(); check(); }}>
        <label>{p.input} is <b>{num(x, 4)}{p.unit}</b>. What is the answer{p.answerUnit !== '×' ? ` in ${p.answerUnit}` : ''}?
          <input type="text" inputMode="decimal" value={answer} onInput={(e) => { setAnswer(e.currentTarget.value); setReply(''); }} />
        </label>
        <button type="submit" class="button primary">Check</button>
      </form>
      <p role="status" class="feedback">
        {reply === 'right' && <><b>Correct.</b> The answer is {num(truth, 4)} {p.answerUnit}.</>}
        {reply === 'wrong' && <><b>Not yet.</b> Put the value into the formula. Write a percentage as a fraction and milliseconds as seconds, and give at least two decimals.</>}
      </p>
      {reply === 'wrong' && !shown && <button type="button" class="link" onClick={() => setShown(true)}>Show the answer</button>}
      {shown && reply !== 'right' && <p>The answer is {num(truth, 4)} {p.answerUnit}.</p>}
      {open && (
        <>
          <Chart alt={`${p.name}: the answer against ${p.input}.`} digits={4} height={240} x={{ label: p.input + (p.unit ? ` (${p.unit.trim()})` : '') }} y={{ label: `Answer (${p.answerUnit})` }}
            series={[{ name: 'Answer', points: range(101, (i) => { const v = p.min + ((p.max - p.min) * i) / 100; return [v, p.solve(v)]; }) }, { name: 'The question', kind: 'dots', label: true, points: [[x, truth]] }]} />
          <p><b>Watch out.</b> {p.caution}</p>
          <p><b>Take it further.</b> {p.further}</p>
          {onNext && <button type="button" class="button primary" onClick={onNext}>Next problem →</button>}
        </>
      )}
    </section>
  );
}
