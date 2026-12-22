import type { ComponentChildren } from 'preact';
import { trips } from '../content/trips';
import { num } from '../lib/format';
import { href } from '../lib/router';
import { markProgress, setStore, useStore, type Saved } from '../lib/store';
import { INSTRUMENT } from '../physics/core';
import { twoFields } from '../physics/scene';
import { Rich, usePage } from '../ui/common';
import { Equation, Segmented, Slider } from '../ui/controls';
import { Question } from '../ui/Experiment';
import { Farm } from '../ui/Farm';

type State = Saved['firstTrip'];

interface Step {
  topic: string;
  title: string;
  lead: string;
  action: string;
  next: string;
  deeper: string;
  equations: string[];
  explain: string;
  sections: string;
}

const STEPS: Step[] = [
  {
    topic: 'The instrument', title: 'What is a radiometer?',
    lead: 'A microwave radiometer measures the faint radio waves that objects naturally give off. It listens without sending out a pulse.',
    action: 'A farmer needs to decide where to irrigate. Can we spot wetter ground from a distance, even when both fields are equally warm?',
    next: 'Compare the fields', deeper: 'A passive sensor', equations: [],
    explain: 'A radar sends a signal and measures its echo. This receiver collects microwave power already arriving at the antenna. The moving marks show the direction of travel. The waves themselves are invisible.',
    sections: 'Sections 6-1 and 6-2',
  },
  {
    topic: 'The surface', title: 'Can two warm fields look different?',
    lead: 'Both thermometers read 295 kelvin (K), about 22 °C. In this example, wet soil emits less microwave energy and reflects more of the cold sky.',
    action: 'Switch fields. Watch the microwave reading while the thermometer stays still.',
    next: 'Explore the footprint', deeper: 'Brightness temperature',
    equations: [tex`T_B = \varepsilon \times 295 + (1-\varepsilon) \times 10 \;\text{K}`],
    explain: 'Brightness temperature describes microwave intensity on a temperature scale. It is the temperature a perfect emitter would need to produce the same brightness. The formula is for this opaque surface at a fixed frequency, angle and polarization. The emitted fraction ε is 0.90 for dry soil and 0.65 for wet soil. These illustrative values are not universal moisture estimates.',
    sections: 'Sections 6-4 and 6-7',
  },
  {
    topic: 'The antenna', title: 'How much ground does it see?',
    lead: 'The antenna collects energy from an area called its footprint. Near a boundary, both fields can contribute to one reading.',
    action: 'We’re looking at the wet field. Increase the share of the signal coming from the dry side.',
    next: 'Look inside the receiver', deeper: 'Antenna temperature',
    equations: [tex`T_A = f\,T_{B,dry} + (1-f)\,T_{B,wet}`],
    explain: 'The antenna weights each direction by its sensitivity. Here f is the dry share. The shaded patches represent relative contributions, not a measured beam pattern. A real antenna also picks up distant signals through sidelobes.',
    sections: 'Section 6-5',
  },
  {
    topic: 'The receiver', title: 'Why does the screen show counts?',
    lead: 'The antenna delivers a tiny amount of power. The receiver amplifies it and records a number called a count. The same field can give different counts on different instruments.',
    action: 'Change the amplification, or gain. The soil stays exactly the same.',
    next: 'Calibrate the reading', deeper: 'From waves to numbers',
    equations: [tex`P \approx k\,T_A\,B`, tex`C = G\,(T_A + 110\;\text{K})`],
    explain: 'The power formula holds for a matched, single-polarization receiver in the microwave approximation, with Boltzmann’s constant k and bandwidth B. G is in counts per kelvin and 110 K is the noise the class radiometer adds itself, more than the 71 K contrast between the two fields. Counts are rounded for display.',
    sections: 'Section 6-3',
  },
  {
    topic: 'Calibration', title: 'What do those counts mean?',
    lead: 'We give the receiver two known temperatures, like marking two points on a ruler. Now we can place the field reading on that scale.',
    action: 'Change gain again. Watch the reference counts move with the field reading.',
    next: 'Check for interference', deeper: 'Two-point calibration',
    equations: [tex`T_A = 77 + \frac{C - C_c}{C_h - C_c}\,(300 - 77)`],
    explain: 'The cold reference is 77 K and the warm reference is 300 K. This assumes a straight response and the same gain for all three readings. The first lesson lets you test the limits of this assumption.',
    sections: 'Section 6-3',
  },
  {
    topic: 'Interference', title: 'Did the soil really change?',
    lead: 'A nearby transmitter can add energy in the same band. A radiometer measures that energy too, even when the ground has stayed the same.',
    action: 'Switch the transmitter on and off. Would you trust the higher reading?',
    next: 'Interpret the observation', deeper: 'Radio-frequency interference', equations: [],
    explain: 'This teaching example adds the equivalent of 25 K at the antenna during the field view only. The calibration loads remain clean. Calibration cannot separate these two sources. Real interference depends on frequency, timing, geometry and filtering.',
    sections: 'Sections 6-1 and 6-3',
  },
  {
    topic: 'Interpretation', title: 'What can we tell the farmer?',
    lead: 'We found a microwave contrast. To interpret it, we need to know what else could have produced it.',
    action: 'Both fields are equally warm. The view is clean and each footprint contains one field. Which conclusion fits?',
    next: '', deeper: 'From a field to a satellite',
    equations: [tex`T_{seen} = \gamma\,T_B + T_{up}`],
    explain: 'A satellite also sees atmospheric emission and a weakened surface signal. In this simple non-scattering model γ is the path transmission, and the surface brightness already includes reflected downwelling radiation. Vegetation, surface roughness, polarization and temperature also affect the result.',
    sections: 'Sections 6-6 through 6-9',
  },
];

const Readings = ({ items }: { items: [string, string][] }) => (
  <div class="readings">{items.map(([k, v]) => <div key={k}><small>{k}</small><strong>{v}</strong></div>)}</div>
);

function scene(s: State): { info: ComponentChildren; note: string; dry: number; radio: boolean } {
  const dry = s.step === 0 ? 100 : s.step === 1 ? (s.wet ? 0 : 100) : s.step === 6 ? 0 : s.mix;
  const radio = s.step === 5 && s.radio;
  const q = twoFields(dry, s.gain, INSTRUMENT.receiverNoise, radio ? 25 : 0);
  const k = (x: number) => num(x, 2) + ' K';
  const ct = (x: number) => num(Math.round(x), 0) + ' counts';
  const base = { dry, radio };
  switch (s.step) {
    case 0:
      return { ...base, info: <p>The glowing oval marks the ground the antenna sees. The dashed lines show energy arriving from below.</p>, note: '' };
    case 1:
      return { ...base, info: <Readings items={[['Thermometer', '295 K'], ['Microwave brightness', k(q.antenna)]]} />, note: s.wet ? 'The microwave reading fell by 71.25 K. The ground is still just as warm.' : 'The dry field gives a stronger signal. Try the wet side.' };
    case 2:
      return { ...base, info: <Readings items={[['Wet field alone', k(q.wet)], ['Antenna reading', k(q.antenna)]]} />, note: s.mix ? `The dry field raises the reading by ${k(q.antenna - q.wet)}. The wet soil itself hasn’t changed.` : 'Only the wet field contributes here. Slide right to include some dry ground.' };
    case 3:
      return { ...base, info: <Readings items={[['Antenna input', k(q.antenna)], ['Receiver output', ct(q.counts)]]} />, note: `At this gain, each extra kelvin adds ${s.gain} counts. We need a way to compare readings across gain settings.` };
    case 4:
      return { ...base, info: <Readings items={[['Cold, 77 K', ct(q.cold)], ['Field', ct(q.counts)], ['Warm, 300 K', ct(q.warm)]]} />, note: `Calibrated reading: ${k(q.calibrated)}. The counts change with gain, but the temperature estimate holds steady.` };
    case 5:
      return { ...base, info: <Readings items={[['Clean signal', k(q.antenna)], ['Measured', k(q.calibrated)]]} />, note: radio ? 'The transmitter added 25 K to the reading. Mistaking this for a surface change could mislead the farmer.' : 'The transmitter is quiet. This is our reference for comparison.' };
    default:
      return { ...base, info: <Readings items={[['Dry field', k(q.dry)], ['Wet field', k(q.wet)]]} />, note: '' };
  }
}

export function FirstTrip() {
  const s = useStore().firstTrip;
  const step = Math.min(6, Math.max(0, Math.floor(s.step) || 0));
  const d = STEPS[step];
  usePage(d.title);
  const set = (change: Partial<State>) => setStore({ firstTrip: { ...s, ...change } });
  const goTo = (n: number) => set(n === 0 ? { step: 0, wet: false, mix: 0, gain: 10, radio: false } : { step: n });
  const view = scene({ ...s, step });
  return (
    <article class="wide">
      <div class="crumbs">
        <span><a href={href.home}>Journey</a> / Trip 1 of {trips.length + 1}</span>
        <ol class="steps" aria-label="Steps of this trip">
          {STEPS.map((x, i) => (
            <li key={x.topic}><button type="button" class={i <= step ? 'past' : ''} aria-label={`Step ${i + 1}: ${x.topic}`} title={x.topic} aria-current={i === step ? 'step' : undefined} onClick={() => goTo(i)} /></li>
          ))}
        </ol>
      </div>
      <p class="kicker">Step {step + 1} of 7 · {d.topic}</p>
      <h1 tabIndex={-1}>{d.title}</h1>
      <p class="lead"><Rich text={d.lead} /></p>
      <div class="experiment">
        <figure>
          <Farm dry={view.dry} transmitter={view.radio} />
          <figcaption aria-live="polite">{view.info}</figcaption>
        </figure>
        <div class="panel">
          <p class="task">{d.action}</p>
          {step === 1 && <Segmented label="Field in view" hideLabel value={s.wet} options={[[false, 'Dry soil'], [true, 'Wet soil']]} onChange={(wet) => set({ wet })} />}
          {step === 2 && <Slider label="Dry field contribution" value={s.mix} min={0} max={50} step={10} unit="%" onInput={(mix) => set({ mix })} />}
          {(step === 3 || step === 4) && <Segmented label="Receiver gain" value={s.gain} options={[[5, 'Low'], [10, 'Medium'], [15, 'High']]} onChange={(gain) => set({ gain })} />}
          {step === 5 && <Segmented label="Transmitter" value={s.radio} options={[[false, 'Off'], [true, 'On']]} onChange={(radio) => set({ radio })} />}
          {view.note && <p class="hint" role="status">{view.note}</p>}
          {step < 6 && <button type="button" class="button primary" onClick={() => goTo(step + 1)}>{d.next} →</button>}
        </div>
      </div>
      {step === 6 && (
        <Question
          check={{
            question: 'Which conclusion fits?',
            options: ['The weaker signal proves the soil is colder.', 'The weaker signal is consistent with wetter soil.', 'The weaker signal means the receiver lost gain.'],
            key: 1,
            reason: 'This contrast tells us where to check the soil. A moisture estimate also needs information about vegetation, roughness and temperature.',
            miss: ['Both thermometers read 295 K. Think about how efficiently each surface emits.', '', 'Calibration against the two loads removes gain. Both fields were read on the same calibrated scale.'],
          }}
          onRight={() => markProgress('trips', 'first', { done: true })}
          next={<a class="button primary" href={href.trip(trips[0].id)}>Next trip: {trips[0].name} →</a>}
        />
      )}
      <details class="deeper">
        <summary>Go deeper: {d.deeper}</summary>
        {d.equations.map((m) => <Equation key={m} math={m} />)}
        <p><Rich text={d.explain} /></p>
        <p class="small">Further reading: F. T. Ulaby and D. G. Long, <i>Microwave Radar and Radiometric Remote Sensing</i> (University of Michigan Press, 2014), Chapter 6, {d.sections}.</p>
      </details>
      <nav class="pager" aria-label="Steps">
        {step > 0 ? <button type="button" class="button" onClick={() => goTo(step - 1)}>← {STEPS[step - 1].topic}</button> : <span class="small">Simulation, not a live sensor</span>}
        {step > 0 && <button type="button" class="link" onClick={() => goTo(0)}>Start this trip over</button>}
      </nav>
    </article>
  );
}
