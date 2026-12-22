import { useState } from 'preact/hooks';
import { defaults, labs, type LabResult } from '../content/labs';
import { LESSON_GROUPS, lessons } from '../content/lessons';
import { trips } from '../content/trips';
import { href } from '../lib/router';
import { markProgress, useStore } from '../lib/store';
import { Chart } from '../ui/Chart';
import { Rich, usePage } from '../ui/common';
import { Equation, Slider } from '../ui/controls';
import { Experiment } from '../ui/Experiment';

export function LessonIndex() {
  usePage('Lessons');
  const saved = useStore().lessons;
  const done = (id: string) => !!saved[id]?.done;
  const count = lessons.filter((l) => done(l.id)).length;
  const next = lessons.find((l) => !done(l.id));
  return (
    <div class="wide">
      <h1 tabIndex={-1}>Sixteen deeper lessons</h1>
      <p class="lead">Calibration and validation, one question each. Every lesson has an experiment, a worked example and a quick check. Lesson 1 stays on the farm. From lesson 2 on the same physics moves to a radiometer in orbit, where every calibration has to work with no one there to check it.</p>
      <p class="button-row">
        {next
          ? <a class="button primary" href={href.lesson(next.id)}>{count ? 'Continue' : 'Start'}: {next.title}</a>
          : <a class="button primary" href={href.studio}>All lessons done. On to the Studio →</a>}
        <span class="small">{count} of {lessons.length} done</span>
      </p>
      <div class="lesson-groups">
        {LESSON_GROUPS.map((g, k) => (
          <section key={g}>
            <h2>{g}</h2>
            <ol class="trail">
              {lessons.map((l, i) => l.group === k && (
                <li key={l.id} class={done(l.id) ? 'done' : l === next ? 'next' : ''}>
                  <a href={href.lesson(l.id)}>
                    <span class="stop" aria-hidden="true">{done(l.id) ? '✓' : i + 1}</span>
                    <span><strong>{l.title}</strong><small>{l.name}{done(l.id) && <span class="sr">, done</span>}</small></span>
                  </a>
                </li>
              ))}
            </ol>
          </section>
        ))}
      </div>
    </div>
  );
}

function LabChart({ index, result }: { index: number; result: LabResult }) {
  const lab = labs[index];
  const [x, y] = result.axes ?? [lab.x, lab.y];
  const dotGroups = result.series.filter((s) => s.dots).length;
  return (
    <Chart
      alt={`${y} against ${x}. ${result.note}`}
      x={{ label: x }}
      y={{ label: y }}
      series={result.series.map((s) => ({ name: s.name, points: s.points, kind: s.dots ? 'dots' : 'line', label: dotGroups > 1 }))}
    />
  );
}

export function LessonPage({ id, from }: { id: string; from: string | null }) {
  const index = lessons.findIndex((l) => l.id === id);
  const l = lessons[index];
  const lab = labs[index];
  const saved = useStore().lessons[id] ?? {};
  usePage(l.title);
  const p = lab.params[l.param];
  const [values, setValues] = useState(() => {
    const v = saved.value;
    return v !== undefined && v >= p.min && v <= p.max ? defaults(lab).with(l.param, v) : defaults(lab);
  });
  const [full, setFull] = useState(false);
  const result = lab.run(...values);
  const split = (name: string): [string, string] => {
    const m = name.match(/^(.*) \(([^)]*)\)$/);
    return m && !/\d/.test(m[2]) ? [m[1], (m[2] === '%' || m[2] === '°' ? '' : ' ') + m[2]] : [name, ''];
  };
  const [label, unit] = split(p.name);
  const change = (v: number) => {
    setValues(values.with(l.param, v));
    markProgress('lessons', id, { value: v });
  };
  const after = lessons[index + 1];
  const trip = trips.find((t) => t.id === from);
  const others = result.metrics.filter((_, i) => i !== l.metric);
  return (
    <article class="wide">
      <div class="crumbs">
        <span><a href={href.lessons}>Lessons</a> / {LESSON_GROUPS[l.group]} / Lesson {index + 1} of {lessons.length}</span>
        {trip && <a class="back" href={href.trip(trip.id)}>← Back to the trip: {trip.name}</a>}
      </div>
      <h1 tabIndex={-1}>{l.title}</h1>
      <p class="lead"><Rich text={l.lead} /></p>
      <Experiment
        slider={{ label, min: p.min, max: p.max, step: p.step, unit, start: p.value, goal: l.goal }}
        value={values[l.param]}
        done={!!saved.done}
        task={l.task}
        metric={l.metricName}
        out={result.metrics[l.metric][1]}
        caption={full ? result.note : l.insight}
        picture={<LabChart index={index} result={result} />}
        check={l.check}
        onValue={change}
        onDone={() => markProgress('lessons', id, { done: true })}
        next={after
          ? <a class="button primary" href={href.lesson(after.id)}>Next lesson: {after.name} →</a>
          : <a class="button primary" href={href.studio}>That was the last lesson. On to the Studio →</a>}
        extra={
          <div class="full-lab">
            <button type="button" class="link" aria-expanded={full} onClick={() => setFull(!full)}>{full ? 'Hide the other controls' : `Show all ${lab.params.length} controls`}</button>
            {full && (
              <>
                {others.map(([k, v]) => <p key={k} class="mini-stat">{k} <b>{v}</b></p>)}
                {lab.params.map((q, i) => i !== l.param && (
                  <Slider key={q.name} label={split(q.name)[0]} unit={split(q.name)[1]} hint={l.help[i]} value={values[i]} min={q.min} max={q.max} step={q.step} onInput={(v) => setValues(values.with(i, v))} />
                ))}
                <div class="button-row">
                  {Object.entries(lab.presets).map(([name, v]) => <button key={name} type="button" class="button" onClick={() => setValues(v)}>{name}</button>)}
                  <button type="button" class="button" onClick={() => setValues(defaults(lab))}>All defaults</button>
                </div>
              </>
            )}
          </div>
        }
      />
      <details class="deeper">
        <summary>Go deeper: {l.question}</summary>
        {l.story.map((s) => <p key={s}><Rich text={s} /></p>)}
        {lab.equations.map((m) => <Equation key={m} math={m} />)}
        <p>{lab.why}</p>
        <h3>Worked example</h3>
        <p class="worked">{l.worked}</p>
        <h3>Reading the chart</h3>
        <p>{l.read}</p>
        <p class="small">Why it matters in the field: {l.why}</p>
      </details>
      <nav class="pager" aria-label="Lessons">
        {index > 0 ? <a class="button" href={href.lesson(lessons[index - 1].id)}>← {lessons[index - 1].name}</a> : <a class="button" href={href.lessons}>← All lessons</a>}
        {saved.done && after && <a class="button" href={href.lesson(after.id)}>{after.name} →</a>}
      </nav>
    </article>
  );
}

