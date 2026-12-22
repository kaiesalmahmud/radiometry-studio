import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { glossary, type Term } from '../content/glossary';

/** Set the browser title and move the reader to the top of a new page. */
export function usePage(title: string) {
  useEffect(() => {
    document.title = title ? `${title} · Radiometry Studio` : 'Radiometry Studio';
    window.scrollTo(0, 0);
    document.querySelector<HTMLElement>('main h1')?.focus({ preventScroll: true });
  }, [title]);
}

const byMatch = new Map<string, Term>();
for (const t of glossary) for (const m of t.match ?? []) byMatch.set(m.toLowerCase(), t);
const pattern = new RegExp(
  `(?<![\\p{L}\\d-])(${[...byMatch.keys()].sort((a, b) => b.length - a.length).join('|')})(?![\\p{L}\\d-])`,
  'giu',
);

/** Text in which the first mention of each glossary term can be tapped for its definition. */
export function Rich({ text }: { text: string }) {
  const seen = new Set<Term>();
  const out: ComponentChildren[] = [];
  let last = 0;
  for (const m of text.matchAll(pattern)) {
    const term = byMatch.get(m[0].toLowerCase())!;
    if (seen.has(term)) continue;
    seen.add(term);
    out.push(text.slice(last, m.index), <TermLink key={m.index} term={term}>{m[0]}</TermLink>);
    last = m.index + m[0].length;
  }
  out.push(text.slice(last));
  return <>{out}</>;
}

function TermLink({ term, children }: { term: Term; children: ComponentChildren }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  const card = useRef<HTMLSpanElement>(null);
  const [shift, setShift] = useState(0);
  useEffect(() => {
    if (!open) return;
    const r = card.current!.getBoundingClientRect();
    const edge = document.documentElement.clientWidth - 12;
    setShift(r.right > edge ? edge - r.right : r.left < 12 ? 12 - r.left : 0);
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);
  return (
    <span class="term" ref={box}>
      <button type="button" aria-expanded={open} onClick={() => { setShift(0); setOpen(!open); }}>{children}</button>
      {open && <span class="term-card" role="note" ref={card} style={{ transform: `translateX(${shift}px)` }}><b>{term.name}</b> {term.text}</span>}
    </span>
  );
}

/** A native dialog that closes on Escape, on its button and on a click outside. */
export function Dialog(p: { title: string; onClose: () => void; children: ComponentChildren; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    if (!d.open) d.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      class={p.wide ? 'wide' : undefined}
      aria-label={p.title}
      onClose={p.onClose}
      onClick={(e) => { if (e.target === ref.current) ref.current?.close(); }}
    >
      <div class="dialog-body">
        <div class="dialog-head">
          <h2>{p.title}</h2>
          <button type="button" class="button" onClick={() => ref.current!.close()}>Close</button>
        </div>
        {p.children}
      </div>
    </dialog>
  );
}

/** Short message that disappears by itself. */
export function useNotice(): [string, (text: string) => void] {
  const [text, setText] = useState('');
  useEffect(() => {
    if (!text) return;
    const t = setTimeout(() => setText(''), 5000);
    return () => clearTimeout(t);
  }, [text]);
  return [text, setText];
}
