import { figures } from '../content/trip-figures';
import { lessons } from '../content/lessons';
import { tools } from '../content/tools';
import { CHAPTERS, stops, trips } from '../content/trips';
import { href } from '../lib/router';
import { markProgress, useStore } from '../lib/store';
import { Rich, usePage } from '../ui/common';
import { Equation } from '../ui/controls';
import { Experiment } from '../ui/Experiment';

export function TripPage({ id }: { id: string }) {
  const index = trips.findIndex((t) => t.id === id);
  const t = trips[index];
  const saved = useStore().trips[id] ?? {};
  usePage(t.title);
  const inRange = saved.value !== undefined && saved.value >= t.min && saved.value <= t.max;
  const value = inRange ? saved.value! : t.start;
  const figure = figures[id](value);
  const before = stops[index];
  const after = trips[index + 1];
  const lesson = lessons.find((l) => l.id === t.lesson)!;
  const tool = tools.find((x) => x.id === t.tool)!;
  const toolQuery = [t.toolQuery, `from=${id}`].filter(Boolean).join('&');
  return (
    <article class="wide">
      <div class="crumbs"><span><a href={href.home}>Journey</a> / {CHAPTERS[t.chapter][0]} / Trip {index + 2} of {stops.length}</span></div>
      <h1 tabIndex={-1}>{t.title}</h1>
      <p class="lead"><Rich text={t.why} /></p>
      <Experiment
        slider={{ label: t.control, min: t.min, max: t.max, step: t.step, unit: t.unit, start: t.start, goal: t.goal }}
        value={value}
        done={!!saved.done}
        task={t.task}
        metric={t.metric}
        out={figure.out}
        caption={figure.caption}
        picture={figure.picture}
        check={t.check}
        onValue={(v) => markProgress('trips', id, { value: v })}
        onDone={() => markProgress('trips', id, { done: true })}
        next={after
          ? <a class="button primary" href={href.trip(after.id)}>Next trip: {after.name} →</a>
          : <a class="button primary" href={href.lessons}>That was the last trip. On to the lessons →</a>}
      />
      <details class="deeper">
        <summary>Go deeper: {t.topic}</summary>
        {t.equations.map((m) => <Equation key={m} math={m} />)}
        <p><Rich text={t.explain} /></p>
        <p class="small"><b>What this leaves out.</b> {t.limits}</p>
        <div class="button-row">
          <a class="button" href={`${href.lesson(lesson.id)}?from=${id}`}>Lesson: {lesson.name}</a>
          <a class="button" href={href.tool(tool.id, toolQuery)}>Studio: {tool.name}</a>
        </div>
      </details>
      <nav class="pager" aria-label="Trips">
        <a class="button" href={href.trip(before.id)}>← {before.name}</a>
        {saved.done && after && <a class="button" href={href.trip(after.id)}>{after.name} →</a>}
      </nav>
    </article>
  );
}
