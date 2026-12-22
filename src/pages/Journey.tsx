import { useState } from 'preact/hooks';
import { CHAPTERS, stops, trips } from '../content/trips';
import { href } from '../lib/router';
import { clearProgress, useStore } from '../lib/store';
import { INSTRUMENT } from '../physics/core';
import { usePage } from '../ui/common';
import { Farm } from '../ui/Farm';

export function Journey() {
  usePage('');
  const saved = useStore().trips;
  const done = (id: string) => !!saved[id]?.done;
  const count = stops.filter((s) => done(s.id)).length;
  const next = stops.find((s) => !done(s.id));
  const I = INSTRUMENT;
  return (
    <div class="wide">
      <section class="hero">
        <div>
          <h1 tabIndex={-1}>Follow a measurement, from a warm field to a calibrated radiometer</h1>
          <p class="lead">Eighteen short trips. Each one asks a question, gives you one thing to move and checks what you make of it.</p>
          {next
            ? <a class="button primary big" href={href.trip(next.id)}>{count ? 'Continue' : 'Start'}: {next.title}</a>
            : <a class="button primary big" href={href.lessons}>All trips done. On to the lessons →</a>}
          <p class="progress-line">
            <progress max={stops.length} value={count}>{count} of {stops.length}</progress>
            <span>{count} of {stops.length} trips done{count > 0 && <> · <Restart /></>}</span>
          </p>
        </div>
        <a class="hero-picture" href={href.trip('first')} aria-label="Open the first trip"><Farm dry={0} transmitter={false} /></a>
      </section>
      <div class="chapters">
        {CHAPTERS.map(([title, text], c) => (
          <section key={title}>
            <h2><span class="chapter-number">{c + 1}</span>{title}</h2>
            <p>{text}</p>
            <ol class="trail">
              {stops.map((s, i) => s.chapter === c && (
                <li key={s.id} class={done(s.id) ? 'done' : s === next ? 'next' : ''}>
                  <a href={href.trip(s.id)}>
                    <span class="stop" aria-hidden="true">{done(s.id) ? '✓' : i + 1}</span>
                    <span><strong>{s.title}</strong><small>{s.name}{done(s.id) && <span class="sr">, done</span>}</small></span>
                  </a>
                </li>
              ))}
            </ol>
          </section>
        ))}
      </div>
      <details class="deeper">
        <summary>The class radiometer: {(I.freqMHz / 1000).toFixed(1)} GHz, {I.bandwidthMHz} MHz wide, {I.receiverNoise} K of its own noise</summary>
        <p>All {trips.length + 1} trips, the first lesson and the Studio start from this one instrument: a horn and low-noise amplifier tuned to {I.freqMHz} MHz with a {I.bandwidthMHz} MHz band ({I.freqMHz - I.bandwidthMHz / 2} to {I.freqMHz + I.bandwidthMHz / 2} MHz), receiver noise of {I.receiverNoise} K, a gain of {I.gain} counts per kelvin, and two calibration loads: an absorber soaked in liquid nitrogen ({I.cold} K) and one at room temperature ({I.warm} K). A page that studies a different instrument says so.</p>
      </details>
    </div>
  );
}

function Restart() {
  const [sure, setSure] = useState(false);
  if (!sure) return <button type="button" class="link" onClick={() => setSure(true)}>Start again</button>;
  return (
    <span role="alert">
      Clear every trip, lesson and practice result? Your notebook stays.{' '}
      <button type="button" class="link danger" onClick={() => { clearProgress(); setSure(false); }}>Yes, clear them</button>{' '}
      <button type="button" class="link" onClick={() => setSure(false)}>Keep them</button>
    </span>
  );
}
