import { useEffect, useMemo, useState } from 'preact/hooks';
import { glossary } from '../content/glossary';
import { lessons } from '../content/lessons';
import { tools } from '../content/tools';
import { stops } from '../content/trips';
import { go, href } from '../lib/router';
import { setStore, useStore } from '../lib/store';
import { Dialog } from './common';
import { Segmented, Toggle } from './controls';

const pages = [
  ...stops.map((s, i) => ({ kind: `Trip ${i + 1}`, title: s.title, text: s.name, to: href.trip(s.id) })),
  ...lessons.map((l, i) => ({ kind: `Lesson ${i + 1}`, title: l.title, text: l.name + ' ' + l.question, to: href.lesson(l.id) })),
  ...tools.map((t) => ({ kind: 'Studio', title: t.name, text: t.question, to: href.tool(t.id) })),
  { kind: 'Page', title: 'Notebook', text: 'saved results export print', to: href.notebook },
];

/** One box that finds pages and definitions. With nothing typed it is the glossary. */
export function Search({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState('');
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  const { hits, terms } = useMemo(() => {
    const match = (s: string) => words.every((w) => s.toLowerCase().includes(w));
    // Matches in a title come before matches in the description.
    const rank = (title: string) => (match(title) ? 0 : 1);
    return {
      hits: words.length ? pages.filter((p) => match(`${p.title} ${p.text} ${p.kind}`)).sort((a, b) => rank(a.title) - rank(b.title)).slice(0, 8) : [],
      terms: glossary.filter((t) => match(`${t.name} ${t.text}`)).sort((a, b) => (words.length ? rank(a.name) - rank(b.name) : 0)),
    };
  }, [text]);
  return (
    <Dialog title="Search and glossary" onClose={onClose} wide>
      <form onSubmit={(e) => { e.preventDefault(); if (hits[0]) { onClose(); go(hits[0].to); } }}>
        <input type="search" autoFocus value={text} aria-label="Search trips, lessons, tools and definitions" placeholder="Search trips, lessons, tools and definitions" onInput={(e) => setText(e.currentTarget.value)} />
      </form>
      <div class="search-results" aria-live="polite">
        {hits.length > 0 && <ul class="hits">{hits.map((h) => <li key={h.to}><a href={h.to} onClick={onClose}><small>{h.kind}</small><span>{h.title}</span></a></li>)}</ul>}
        {!words.length && <p class="small">Anchors: 2.7 K cosmic background, 77 K liquid nitrogen (−196 °C), 295 K warm day (22 °C). A change of 1 K is a change of 1 °C.</p>}
        {terms.length > 0 && <><h3>{words.length ? 'Definitions' : 'Glossary'}</h3><dl class="glossary">{terms.map((t) => <div key={t.name}><dt>{t.name}</dt><dd>{t.text}</dd></div>)}</dl></>}
        {words.length > 0 && !hits.length && !terms.length && <p>No matches. Try a shorter word.</p>}
      </div>
    </Dialog>
  );
}

export function Guide({ onClose }: { onClose: () => void }) {
  const s = useStore();
  return (
    <Dialog title="Guide and settings" onClose={onClose}>
      <Segmented label="Colours" value={s.theme} options={[['auto', 'Match my device'], ['light', 'Light'], ['dark', 'Dark']]} onChange={(theme) => setStore({ theme })} />
      <Toggle label="Pause animation" checked={s.still} onChange={(still) => setStore({ still })} />
      <h3>How it is laid out</h3>
      <p><b>Journey</b> has {stops.length} short trips in four chapters. Move the slider to its goal, then answer the question. Start here.</p>
      <p><b>Lessons</b> goes deeper into calibration and validation. Each one can show all of its controls.</p>
      <p><b>Studio</b> has {tools.length} full tools. Start with the virtual radiometer: you take the readings, calibrate and find what is wrong.</p>
      <h3>Good to know</h3>
      <ul>
        <li>Words with a dotted underline open their definition.</li>
        <li>Slider values can be typed. On charts, the arrow keys read values and “Show values” lists them.</li>
        <li><kbd>Ctrl</kbd> or <kbd>⌘</kbd> + <kbd>K</kbd> opens search.</li>
        <li>Progress and notes stay in this browser. Files you open are read here and never uploaded.</li>
      </ul>
      <p class="small">All results are teaching simulations unless you open your own file.</p>
    </Dialog>
  );
}

/** Applies the colour and motion settings to the page. */
export function useDisplaySettings() {
  const { theme, still } = useStore();
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'auto') delete root.dataset.theme;
    else root.dataset.theme = theme;
    root.classList.toggle('still', still);
  }, [theme, still]);
}
