import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Check } from '../content/lessons';
import { num } from '../lib/format';
import { Rich } from './common';
import { Slider } from './controls';

export interface GoalSlider {
  label: string;
  min: number;
  max: number;
  step: number;
  unit: string;
  start: number;
  goal: number;
}

const atGoal = (s: GoalSlider, v: number) => Math.abs(v - s.goal) < 1e-9;
/** Letting go this close to the goal lands on it. Only used on sliders with more than 20 steps. */
export const nearGoal = (s: GoalSlider, v: number) => s.max - s.min > 20 * s.step && Math.abs(v - s.goal) <= (s.max - s.min) / 40;

/**
 * One idea, one slider: move it to the goal, then answer a question about what happened.
 * Field trips and lessons share this layout.
 */
export function Experiment(p: {
  slider: GoalSlider;
  value: number;
  done: boolean;
  task: string;
  metric: string;
  out: string;
  caption: string;
  picture: ComponentChildren;
  check: Check;
  onValue: (v: number) => void;
  onDone: () => void;
  next: ComponentChildren;
  /** Extra controls under the slider. */
  extra?: ComponentChildren;
}) {
  const [wasReached, setReached] = useState(p.done);
  const [asked, setAsked] = useState(false);
  const { slider: s, value: v } = p;
  const goalText = num(s.goal, 3) + s.unit;
  // A preset can land on the goal too, so look at the value and not at how it got there.
  const here = atGoal(s, v);
  const reached = wasReached || here;
  useEffect(() => {
    if (here) setReached(true);
  }, [here]);
  const status = reached
    ? p.done
      ? 'Done. Keep experimenting if you like.'
      : 'Goal reached. Now check your intuition.'
    : nearGoal(s, v)
      ? `Almost there. Let go here to land on ${goalText}, or use the arrow keys.`
      : `Move the slider to ${goalText} to unlock the question.`;
  return (
    <>
      <div class="experiment">
        <figure>
          <div class="figure-body">{p.picture}</div>
          <figcaption aria-live="polite">
            <div class="headline"><small>{p.metric}</small><strong>{p.out}</strong></div>
            <p>{p.caption}</p>
          </figcaption>
        </figure>
        <div class="panel">
          <p class="task"><Rich text={p.task} /></p>
          <Slider label={s.label} value={v} min={s.min} max={s.max} step={s.step} unit={s.unit} onInput={p.onValue} onRelease={() => nearGoal(s, v) && p.onValue(s.goal)} />
          <div class="goal-row">
            <span class={'goal' + (reached ? ' met' : '')}>{reached ? '✓ ' : ''}Goal {goalText}</span>
            <button type="button" class="link" onClick={() => p.onValue(s.start)}>Reset</button>
          </div>
          <button type="button" class="button primary" disabled={!reached} onClick={() => setAsked(true)}>Check your intuition</button>
          <p class="hint" role="status">{status}</p>
          {p.extra}
        </div>
      </div>
      {asked && <Question check={p.check} onRight={p.onDone} next={p.next} />}
    </>
  );
}

export function Question(p: { check: Check; onRight: () => void; next: ComponentChildren }) {
  const [picked, setPicked] = useState(-1);
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
    ref.current?.scrollIntoView({ block: 'nearest' });
  }, []);
  const right = picked === p.check.key;
  return (
    <section class="question" ref={ref} tabIndex={-1}>
      <h2>{p.check.question}</h2>
      <div class="answers">
        {p.check.options.map((text, i) => (
          <button
            key={text}
            type="button"
            aria-pressed={i === picked}
            class={i === picked ? (right ? 'right' : 'wrong') : undefined}
            onClick={() => {
              setPicked(i);
              if (i === p.check.key) p.onRight();
            }}
          >
            {i === picked && <span aria-hidden="true">{right ? '✓ ' : '✕ '}</span>}{text}
          </button>
        ))}
      </div>
      <p role="status" class="feedback">{picked < 0 ? '' : right ? <><b>Yes.</b> {p.check.reason}</> : <><b>Not quite.</b> {p.check.miss[picked]}</>}</p>
      {right && p.next}
    </section>
  );
}
