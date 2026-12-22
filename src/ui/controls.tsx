import type { ComponentChildren, TargetedEvent } from 'preact';
import { useId, useRef, useState } from 'preact/hooks';
import { num } from '../lib/format';

type Change<T> = (value: T) => void;

export function Slider(p: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  hint?: ComponentChildren;
  onInput: Change<number>;
  onRelease?: () => void;
}) {
  const id = useId();
  const digits = Math.max(0, Math.ceil(-Math.log10(p.step) - 1e-9));
  return (
    <div class="field">
      <div class="field-row">
        <label for={id}>{p.label}</label>
        <NumberBox label={p.label} value={p.value} min={p.min} max={p.max} step={p.step} unit={p.unit} digits={Math.max(digits, 3)} onInput={p.onInput} />
      </div>
      <input
        id={id}
        type="range"
        min={p.min}
        max={p.max}
        step={p.step}
        value={p.value}
        aria-valuetext={num(p.value, Math.max(digits, 3)) + (p.unit ?? '')}
        style={{ '--fill': `${((p.value - p.min) / (p.max - p.min)) * 100}%` }}
        onInput={(e) => p.onInput(Number(e.currentTarget.value))}
        onPointerUp={p.onRelease}
      />
      {p.hint && <p class="hint">{p.hint}</p>}
    </div>
  );
}

/** The value of a slider, which can also be typed. */
function NumberBox(p: { label: string; value: number; min: number; max: number; step: number; unit?: string; digits: number; onInput: Change<number> }) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? String(Number(p.value.toFixed(p.digits)));
  const commit = (e: TargetedEvent<HTMLInputElement>) => {
    const v = Number(e.currentTarget.value);
    setDraft(null);
    if (e.currentTarget.value.trim() && Number.isFinite(v)) {
      const snapped = p.min + Math.round((v - p.min) / p.step) * p.step;
      p.onInput(Number(Math.min(p.max, Math.max(p.min, snapped)).toFixed(6)));
    }
  };
  return (
    <span class="number-box">
      <input
        type="text"
        inputMode="decimal"
        aria-label={`${p.label}, type a value`}
        style={{ width: `${Math.max(3, shown.length + 1)}ch` }}
        value={shown}
        onInput={(e) => setDraft(e.currentTarget.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && commit(e)}
      />
      {p.unit && <span>{p.unit.trim()}</span>}
    </span>
  );
}

export function Select<T extends string | number>(p: { label: string; value: T; options: readonly (readonly [T, string])[]; hint?: ComponentChildren; onChange: Change<T> }) {
  const id = useId();
  return (
    <div class="field">
      <label for={id}>{p.label}</label>
      <select
        id={id}
        value={String(p.value)}
        onChange={(e) => {
          const hit = p.options.find(([v]) => String(v) === e.currentTarget.value);
          if (hit) p.onChange(hit[0]);
        }}
      >
        {p.options.map(([v, text]) => (
          <option key={String(v)} value={String(v)}>{text}</option>
        ))}
      </select>
      {p.hint && <p class="hint">{p.hint}</p>}
    </div>
  );
}

export function Toggle(p: { label: string; checked: boolean; hint?: ComponentChildren; onChange: Change<boolean> }) {
  return (
    <div class="field">
      <label class="toggle">
        <input type="checkbox" checked={p.checked} onChange={(e) => p.onChange(e.currentTarget.checked)} />
        <span>{p.label}</span>
      </label>
      {p.hint && <p class="hint">{p.hint}</p>}
    </div>
  );
}

/** A small set of choices shown side by side. */
export function Segmented<T extends string | number | boolean>(p: { label: string; hideLabel?: boolean; value: T; options: readonly (readonly [T, string])[]; onChange: Change<T> }) {
  return (
    <div class="field" role="group" aria-label={p.label}>
      {!p.hideLabel && <span class="field-label">{p.label}</span>}
      <div class="segmented">
        {p.options.map(([v, text]) => (
          <button key={String(v)} type="button" aria-pressed={v === p.value} onClick={() => p.onChange(v)}>{text}</button>
        ))}
      </div>
    </div>
  );
}

/** Opens a local file. Nothing is uploaded: the text is read inside the browser. */
export function FileButton(p: { label: string; accept: string; onFile: (file: File) => Promise<void> | void; onError: (message: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" class="button" onClick={() => input.current?.click()}>{p.label}</button>
      <input
        ref={input}
        type="file"
        hidden
        accept={p.accept}
        aria-label={p.label}
        onChange={async (e) => {
          const box = e.currentTarget;
          const file = box.files?.[0];
          if (!file) return;
          try {
            if (file.size > 60e6) throw Error('The file is larger than 60 MB.');
            await p.onFile(file);
          } catch (err) {
            p.onError(err instanceof Error ? err.message : String(err));
          }
          box.value = '';
        }}
      />
    </>
  );
}

export interface Stat {
  label: string;
  value: string;
  note?: string;
  tone?: 'good' | 'bad';
}

export function Stats({ items }: { items: Stat[] }) {
  return (
    <dl class="stats">
      {items.map((s) => (
        <div key={s.label} class={s.tone ? 'tone-' + s.tone : undefined}>
          <dt>{s.label}</dt>
          <dd>{s.value}</dd>
          {s.note && <dd class="stat-note">{s.note}</dd>}
        </div>
      ))}
    </dl>
  );
}

export const Equation = ({ math }: { math: string }) => <div class="equation" dangerouslySetInnerHTML={{ __html: math }} />;
