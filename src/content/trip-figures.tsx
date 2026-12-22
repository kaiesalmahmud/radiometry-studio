import type { ComponentChildren } from 'preact';
import { num, signed } from '../lib/format';
import {
  allanModel, bestAveragingTime, chainAfter, coldLoadError, compressionError, gainDrift, lossBeforeAmplifier,
  sensitivity, skyBrightness, yFactor,
} from '../physics/calibration';
import { BOLTZMANN, COSMIC_BACKGROUND, fromDb, gaussian, noisePowerDbm, range, seeded, toDb } from '../physics/core';
import { notchBand } from '../physics/rfi';
import { brightness, coastFootprint, farmScene, HORIZONTAL } from '../physics/scene';
import { Bars } from '../ui/Bars';
import { Chart, type Series } from '../ui/Chart';

/** The pictures of field trips 2 to 18. Each takes the slider value and returns a picture and its readings. */
export interface Figure {
  out: string;
  caption: string;
  picture: ComponentChildren;
}

const sweep = (from: number, to: number, f: (x: number) => number, n = 60): [number, number][] =>
  range(n + 1, (i) => {
    const x = from + ((to - from) * i) / n;
    return [x, f(x)];
  });

function Picture(p: { alt: string; height?: number; children: ComponentChildren }) {
  return (
    <svg class="picture" viewBox={`0 0 420 ${p.height ?? 260}`} role="img" aria-label={p.alt}>
      {p.children}
    </svg>
  );
}

function thermalEmission(t: number): Figure {
  const soil = 0.9 * t + 1;
  const surface = (x: number, name: string, value: number, texture: boolean) => (
    <g transform={`translate(${x} 0)`}>
      <text class="t-strong" y={24} text-anchor="middle">{name}</text>
      <text class="t-big" y={54} text-anchor="middle">{num(value)} K</text>
      {range(5, (k) => (
        <path key={k} class="wave warm" d={`M${(k - 2) * 30} 196q-11 -11 0 -22t0 -22t0 -22t0 -22t0 -22`} stroke-width={1 + ((value - 220) / 100) * 4} opacity={0.35 + (value - 220) / 160} />
      ))}
      <rect class={texture ? 'soil' : 'black'} x={-86} y={204} width={172} height={36} rx={7} />
      {texture && range(16, (k) => <circle key={k} class="clod" cx={-76 + ((k * 27) % 156)} cy={212 + ((k * 19) % 22)} r={3} />)}
      <text y={257} text-anchor="middle">Surface at {t} K</text>
    </g>
  );
  return {
    out: num(soil) + ' K',
    caption: `The soil looks ${num(t - soil)} K dimmer even though both surfaces are equally warm.`,
    picture: (
      <Picture alt={`At ${t} kelvin the soil appears dimmer than the blackbody.`} height={266}>
        {surface(105, 'Blackbody', t, false)}
        {surface(315, 'Bare soil', soil, true)}
      </Picture>
    ),
  };
}

function microwaveSignals(f: number): Figure {
  const cm = 29.9792458 / f;
  const scale = 380 / 30;
  const span = cm * scale;
  const x0 = 20 + 2 * scale;
  const wave = range(381, (i) => (i ? 'L' : 'M') + (20 + i) + ' ' + (130 - 40 * Math.cos((2 * Math.PI * (20 + i - x0)) / span)).toFixed(1)).join('');
  return {
    out: num(cm, 2) + ' cm',
    caption: `About ${num(30 / cm)} cycles fit on the ruler. The marks always span one cycle.`,
    picture: (
      <Picture alt={`Two marked crests are ${num(cm, 2)} centimetres apart on a 30 centimetre ruler.`} height={250}>
        {range(7, (j) => (
          <g key={j}>
            <line class="grid" x1={20 + j * 5 * scale} x2={20 + j * 5 * scale} y1={76} y2={200} />
            <text x={20 + j * 5 * scale} y={218} text-anchor="middle">{j * 5}</text>
          </g>
        ))}
        <line class="axis" x1={20} x2={400} y1={200} y2={200} />
        <path class="line c-1" d={wave} />
        <line class="line c-2" x1={x0} x2={x0 + span} y1={56} y2={56} />
        {[x0, x0 + span].map((x) => (
          <g key={x}><line class="line c-2 dashed" x1={x} x2={x} y1={50} y2={90} /><circle class="dot c-2" cx={x} cy={90} r={5} /></g>
        ))}
        <text class="t-big" x={x0 + span / 2} y={38} text-anchor="middle">{num(cm, 2)} cm</text>
        <text x={210} y={240} text-anchor="middle">Distance (cm)</text>
      </Picture>
    ),
  };
}

function unitsAndDecibels(d: number): Figure {
  const x = (v: number) => 34 + (v + 10) * 7.1;
  const ratio = fromDb(d);
  const labels: [number, string][] = [[-10, '×0.1'], [0, '×1'], [10, '×10'], [20, '×100'], [30, '×1,000'], [40, '×10,000']];
  return {
    out: '× ' + num(ratio, ratio < 1 ? 3 : 1),
    caption: d === 3 ? '3 dB is almost exactly a doubling.' : d === 10 ? '10 dB is ×10. Every further 10 dB adds a zero.' : 'Ratio = 10^(dB / 10). Negative decibels mean a loss.',
    picture: (
      <>
        <Picture alt={`A decibel ruler from minus 10 to 40 dB. The marker at ${d} dB is a power ratio of ${num(ratio, 3)}.`} height={150}>
          <text class="t-strong" x={210} y={24} text-anchor="middle">Decibels add, ratios multiply</text>
          <line class="axis thick" x1={x(-10)} x2={x(40)} y1={86} y2={86} />
          {labels.map(([v, t]) => (
            <g key={v}>
              <line class="axis" x1={x(v)} x2={x(v)} y1={78} y2={94} />
              <text x={x(v)} y={62} text-anchor="middle">{t}</text>
              <text x={x(v)} y={114} text-anchor="middle">{num(v)} dB</text>
            </g>
          ))}
          <circle class="dot c-2" cx={x(d)} cy={86} r={8} />
        </Picture>
        <div class="side-notes">
          <p><b>Our chain:</b> amplifier +22 dB, filter −1.5 dB, cable −0.6 dB. Total 22 − 1.5 − 0.6 = 19.9 dB, a power ratio of ×97.7.</p>
          <p><b>dBm</b> means decibels relative to 1 milliwatt: 0 dBm = 1 mW.</p>
        </div>
      </>
    ),
  };
}

function whatNoiseIs(t: number): Figure {
  const r = seeded(51);
  const size = Math.sqrt(t / 300) * 44;
  const points = range(150, (i) => `${(15 + i * 2.6).toFixed(1)},${(96 - size * gaussian(r) * 0.55).toFixed(1)}`).join(' ');
  return {
    out: t > 0 ? num(noisePowerDbm(t, 40)) + ' dBm' : 'none',
    caption: 'Power is proportional to temperature: half the kelvin, half the power. The voltage spread grows only as √T.',
    picture: (
      <Picture alt={`A random noise waveform whose spread grows with temperature. At ${num(t, 0)} K the power is ${t > 0 ? num(noisePowerDbm(t, 40)) + ' dBm' : 'zero'}.`} height={230}>
        <text x={15} y={22}>Random voltage from a {num(t, 0)} K load</text>
        <line class="axis" x1={15} x2={405} y1={96} y2={96} />
        <polyline class="line c-1 thin" points={points} />
        <text class="t-big" x={15} y={200}>P = k T B</text>
        <text class="t-big" x={405} y={200} text-anchor="end">{num(BOLTZMANN * t * 40e6 * 1e12, 3)} pW</text>
        <text x={15} y={222}>k = 1.38 × 10⁻²³ J/K, B = 40 MHz</text>
      </Picture>
    ),
  };
}

const RACK: [name: string, what: string][] = [
  ['Horn', 'collects microwaves from the footprint'],
  ['Low-noise amplifier', '+22 dB, adds 95 K'],
  ['Bandpass filter', '−1.5 dB, keeps 3380 to 3420 MHz'],
  ['Cable', '−0.6 dB to the receiver box'],
  ['SDR and computer', 'digitizes, squares and averages into counts'],
];

function partsOfARadiometer(stage: number): Figure {
  const c = chainAfter(stage);
  const signal = noisePowerDbm(200 * c.gain, 40);
  const total = noisePowerDbm((200 + c.noise) * c.gain, 40);
  const reach = (dbm: number) => dbm + 110;
  return {
    out: num(total) + ' dBm',
    caption: stage === 1 ? 'The amplifier lifts everything by 22 dB, so later parts barely add noise.' : stage === 4 ? 'The chain adds 110 K in total. The computer turns power into counts.' : `Gain so far ${num(toDb(c.gain))} dB.`,
    picture: (
      <div class="rack" role="img" aria-label={`Receiver chain of five parts with stage ${stage + 1}, ${RACK[stage][0]}, highlighted. Power ${num(total)} dBm.`}>
        <ol>{RACK.map(([name], i) => <li key={name} class={i === stage ? 'now' : i < stage ? 'past' : ''}>{name}</li>)}</ol>
        <p><b>{RACK[stage][0]}</b> {RACK[stage][1]}</p>
        <Bars max={40} items={[
          { name: 'Field signal', value: reach(signal), text: num(signal) + ' dBm', color: 'c-1' },
          { name: 'Field + receiver noise', value: reach(total), text: num(total) + ' dBm', color: 'c-2' },
        ]} />
        <p>Noise added so far, referred to the horn: <b>{num(c.noise)} K</b></p>
      </div>
    ),
  };
}

function lossBeforeTheAmplifier(l: number): Figure {
  const q = lossBeforeAmplifier(l);
  return {
    out: num(q.kelvin, 0) + ' K',
    caption: `Noise figure ${q.noiseFigure.toFixed(2)} dB. Without the cable it is ${lossBeforeAmplifier(0).noiseFigure.toFixed(2)} dB.`,
    picture: (
      <Chart alt={`Receiver noise rises from 110 K with no loss to ${num(q.kelvin, 0)} K at ${num(l)} dB.`}
        x={{ label: 'Loss between horn and amplifier (dB)' }} y={{ label: 'Receiver noise at the horn (K)', min: 0 }}
        series={[{ name: 'Receiver noise', points: sweep(0, 3, (v) => lossBeforeAmplifier(v).kelvin) }, { name: 'Your cable', kind: 'dots', points: [[l, q.kelvin]] }]} />
    ),
  };
}

function radiometerEquation(ms: number): Figure {
  const d = sensitivity(ms);
  const r = seeded(52);
  const truth = (i: number) => (i >= 52 && i < 78 ? 199 : 200);
  return {
    out: num(d, 3) + ' K',
    caption: `The 1 K patch is ${num(1 / d)} times the noise per reading. Four times longer averaging halves the noise.`,
    picture: (
      <Chart alt={`Noisy readings around 200 K with a 1 K dip. Noise per reading ${num(d, 3)} K.`}
        x={{ label: 'Reading number' }} y={{ label: 'Reading (K), with a wet patch 1 K colder', min: 197, max: 203 }}
        series={[
          { name: 'Readings', points: range(104, (i) => [i, truth(i) + d * gaussian(r)]) },
          { name: 'True field', points: range(104, (i) => [i, truth(i)]), color: 2 },
        ]} />
    ),
  };
}

function spectrumSharing(width: number): Figure {
  const n = width / 2;
  const q = notchBand(n);
  const cut = (i: number) => i >= 19 - n && i < 19 + n;
  const group = (name: string, color: Series['color'], keep: (v: number, i: number) => boolean): Series => ({
    name, color, kind: 'bars', points: q.values.map((v, i) => [3380.5 + i, keep(v, i) ? v : null]),
  });
  return {
    out: num(q.average, 2) + ' K',
    caption: q.average > 180 ? 'Some excess remains. The orange channels contain extra power.' : width === 8 ? 'All four affected channels are out. Four clean ones are out too.' : 'The average is clean. Rejecting more raises the random noise spread.',
    picture: (
      <>
        <Chart alt={`Forty channels. Rejected ones are grey. Remaining average ${num(q.average, 2)} kelvin.`}
          x={{ label: 'Frequency (MHz)', min: 3380, max: 3420, format: (v) => String(Math.round(v)) }} y={{ label: 'Channel temperature (K)', min: 0 }}
          marks={[{ y: 180, label: '' }]}
          series={[group('Kept, clean', 1, (v, i) => !cut(i) && v === 180), group('Kept, extra power', 2, (v, i) => !cut(i) && v > 180), group('Rejected', 'muted', (_, i) => cut(i))]} />
        <p class="chart-note"><b>{q.keptMHz} MHz kept</b> gives {num(q.noiseFactor, 2)}× the noise spread of the full band.</p>
      </>
    ),
  };
}

function measureYourReceiver(t: number): Figure {
  const q = yFactor(t);
  const bar = (x: number, load: number, name: string, color: string) => (
    <g>
      <text class="t-strong" x={x} y={204 - (load + t) * 0.24 - 8} text-anchor="middle">{num(load + t, 0)} K</text>
      <rect class={'bar ' + color} x={x - 42} width={84} y={204 - (load + t) * 0.24} height={load * 0.24 - 2} rx={4} />
      <rect class="bar c-muted" x={x - 42} width={84} y={204 - t * 0.24} height={t * 0.24} rx={2} />
      <text x={x} y={224} text-anchor="middle">{name}</text>
      <text x={x} y={242} text-anchor="middle">{load} K</text>
    </g>
  );
  return {
    out: `${num(q.y, 3)} (${num(q.db, 2)} dB)`,
    caption: `Recovered receiver noise ${num(q.trx)} K, noise figure ${num(q.noiseFigure, 2)} dB. A 0.1 dB error in the power ratio would move it by ${num(q.errorPer01dB)} K.`,
    picture: (
      <Picture alt={`Warm absorber gives ${num(300 + t, 0)} K of power, the nitrogen-cooled absorber gives ${num(77 + t, 0)} K. The receiver adds ${num(t, 0)} K to both.`} height={252}>
        {bar(80, 300, 'Warm absorber', 'c-2')}
        {bar(205, 77, 'Soaked in LN₂', 'c-1')}
        <text class="t-big" x={285} y={90}>Y = {num(q.y, 3)}</text>
        <text x={285} y={112}>{num(q.db, 2)} dB</text>
        <rect class="bar c-muted" x={285} y={176} width={12} height={12} rx={2} /><text x={303} y={187}>Receiver noise</text>
        <rect class="bar c-1" x={285} y={196} width={6} height={12} /><rect class="bar c-2" x={291} y={196} width={6} height={12} /><text x={303} y={207}>Load</text>
      </Picture>
    ),
  };
}

const offBy = (e: number) => (Math.abs(e) < 0.005 ? 'no error' : `${num(Math.abs(e), 2)} K too ${e < 0 ? 'low' : 'high'}`);

function calibrationError(alt: string, f: (scene: number) => number, y: [number, number]) {
  return (
    <Chart alt={alt} x={{ label: 'True scene temperature (K)' }} y={{ label: 'Calibrated minus true (K)', min: y[0], max: y[1] }}
      band={{ from: 77, to: 300, label: 'between the two loads' }}
      series={[
        { name: 'Calibration error', points: sweep(0, 320, f) },
        { name: 'Sky', kind: 'dots', label: true, points: [[10, f(10)]] },
        { name: 'Soil', kind: 'dots', label: true, points: [[200, f(200)]] },
      ]} />
  );
}

function calibrateInTheField(extra: number): Figure {
  const e = (scene: number) => coldLoadError(extra, scene);
  return {
    out: offBy(e(10)),
    caption: `Dry soil at 200 K: ${offBy(e(200))}. The error is zero at the warm load and grows for scenes colder than the cold load.`,
    picture: calibrationError(`Calibration error against scene temperature. Sky error ${num(e(10), 2)} K, soil error ${num(e(200), 2)} K.`, e, [-15, 5]),
  };
}

function detectorLinear(percent: number): Figure {
  const e = (scene: number) => compressionError(percent, scene);
  return {
    out: signed(e(200)) + ' K',
    caption: `Sky at 10 K: ${signed(e(10))} K. The error is zero at both loads and changes sign outside them.`,
    picture: calibrationError(`Calibration error for a slightly compressing detector. Soil ${num(e(200), 2)} K, sky ${num(e(10), 2)} K.`, e, [-4, 4]),
  };
}

function stability(drift: number): Figure {
  const best = bestAveragingTime(drift);
  return {
    out: num(best) + ' s',
    caption: `Lowest noise ${num(allanModel(best, drift) * 1000, 0)} mK. Calibrate against the loads more often than every ${num(best, 0)} s.`,
    picture: (
      <Chart alt={`Allan deviation falls as one over root time, reaches a minimum near ${num(best)} s, then rises with drift.`}
        x={{ label: 'Averaging time (s)', log: true, min: 0.01, max: 100 }} y={{ label: 'Allan deviation (K)', log: true, min: 0.001, max: 1 }} digits={3}
        series={[
          { name: 'Allan deviation', points: range(81, (j) => { const t = 10 ** (-2 + j / 20); return [t, allanModel(t, drift)]; }) },
          { name: 'Best time', kind: 'dots', label: true, points: [[best, allanModel(best, drift)]] },
        ]} />
    ),
  };
}

function dickeSwitching(drift: number): Figure {
  const q = gainDrift(drift);
  const x = (v: number) => 90 + (v - 163) * 9;
  return {
    out: num(q.switched, 2) + ' K',
    caption: `Direct: ${num(q.direct, 2)} K. The switched error is ${num(Math.abs(q.switched - 180), 2)} K in magnitude.`,
    picture: (
      <Picture alt={`Both paths use one amplifier. Direct estimate ${num(q.direct, 2)} K. Switched estimate ${num(q.switched, 2)} K.`} height={270}>
        <rect class="box" x={10} y={14} width={120} height={40} rx={7} /><text x={70} y={39} text-anchor="middle">Field, 180 K</text>
        <rect class="box" x={10} y={74} width={120} height={40} rx={7} /><text x={70} y={99} text-anchor="middle">Load, 200 K</text>
        <path class="line c-1" d="M130 34H160L200 64" /><path class="line c-2 dashed" d="M130 94H160L200 64" />
        <path class="axis" d="M200 64H222" /><path class="amp" d="M222 36L274 64L222 92Z" /><text x={248} y={28} text-anchor="middle">Gain</text><path class="axis" d="M274 64H300" />
        <text x={308} y={56}>{num(q.field)} ct</text><text x={308} y={80}>{num(q.reference)} ct</text>
        <text class="t-strong" x={10} y={148}>Estimated temperature (K)</text>
        {[165, 180, 195].map((v) => (
          <g key={v}><line class={v === 180 ? 'mark' : 'grid'} x1={x(v)} x2={x(v)} y1={158} y2={244} /><text x={x(v)} y={262} text-anchor="middle">{v}</text></g>
        ))}
        {([['Direct', q.direct, 'c-2'], ['Switched', q.switched, 'c-1']] as const).map(([name, v, c], i) => (
          <g key={name}>
            <text x={10} y={186 + i * 40}>{name}</text>
            <line class={`line ${c}`} x1={x(180)} x2={x(v)} y1={181 + i * 40} y2={181 + i * 40} /><circle class={'dot ' + c} cx={x(v)} cy={181 + i * 40} r={6} />
          </g>
        ))}
      </Picture>
    ),
  };
}

function skyAsAColdLoad(zenith: number): Figure {
  const q = skyBrightness(zenith);
  return {
    out: num(q.kelvin, 2) + ' K',
    caption: `Air mass ${num(q.airMass, 2)}. Extending the line to zero air mass lands on the 2.7 K cosmic background.`,
    picture: (
      <Chart alt={`Sky brightness rises almost linearly with air mass, from about 4.9 K overhead. At ${zenith} degrees it is ${num(q.kelvin, 2)} K.`}
        x={{ label: 'Air mass = 1 / cos(zenith angle)', min: 0, max: 3 }} y={{ label: 'Sky brightness (K)', min: 0, max: 10 }}
        series={[
          { name: 'Sky', points: range(15, (j) => { const s = skyBrightness(j * 5); return [s.airMass, s.kelvin]; }) },
          { name: 'Extended to no air', dash: true, points: [[0, COSMIC_BACKGROUND], [1, skyBrightness(0).kelvin]] },
          { name: '2.7 K cosmic background', kind: 'dots', label: true, points: [[0, COSMIC_BACKGROUND]] },
          { name: 'Your angle', kind: 'dots', label: true, points: [[q.airMass, q.kelvin]] },
        ]} />
    ),
  };
}

function earthFromOrbit(angle: number): Figure {
  const q = coastFootprint(angle);
  const scale = 0.72;
  const coast = 250;
  const centre = coast + 40 * scale * 1.6;
  return {
    out: num(q.width) + ' km',
    caption: `Mixed brightness ${num(q.brightness)} K. ${q.land === 1 ? 'The circle stays on land.' : 'Cooler ocean brightness pulls the average down.'}`,
    picture: (
      <Picture alt={`Top view of a coast with a circular footprint ${num(q.width)} km wide, ${num(100 * (1 - q.land))} percent over the ocean.`}>
        <rect class="sea" width={420} height={260} rx={8} />
        <path class="land" d={`M${coast} 0H412Q420 0 420 8V252Q420 260 412 260H${coast}Z`} />
        {range(4, (i) => range(5, (j) => <rect key={`${i}-${j}`} class={'crop crop-' + ((i * 3 + j * j + i * j) % 4)} x={coast + 5 + i * 42} y={-14 + j * 56} width={39} height={53} />))}
        <line class="shore" x1={coast} x2={coast} y1={0} y2={260} />
        <circle class="spot" cx={centre} cy={130} r={(q.width / 2) * scale * 1.6} /><circle class="spot-centre" cx={centre} cy={130} r={4} />
        <rect class="plate" x={10} y={10} width={150} height={240} rx={10} />
        <g class="satellite" transform="translate(85 46)"><path d="M-42 0H42" /><rect x={-58} y={-10} width={36} height={20} /><rect x={22} y={-10} width={36} height={20} /><rect class="body" x={-14} y={-14} width={28} height={28} /></g>
        <path class="view" d={`M85 62L${85 - q.width * 0.4} 196Q85 206 ${85 + q.width * 0.4} 196Z`} />
        <path class="axis" d="M20 204Q85 186 150 204" />
        <text x={85} y={132} text-anchor="middle">520 km up</text>
        <text class="t-strong" x={85} y={236} text-anchor="middle">{num(100 * (1 - q.land))}% ocean</text>
        <text class="on-picture" x={205} y={26} text-anchor="middle">Sea</text><text class="on-picture" x={350} y={26} text-anchor="middle">Land</text>
      </Picture>
    ),
  };
}

function throughTheCanopy(opacity: number): Figure {
  const q = brightness(farmScene(0.3, opacity), 40, HORIZONTAL);
  const soil = q.terms.soil;
  const plants = q.terms.canopyUp + q.terms.canopyReflected;
  const air = q.terms.skyReflected + q.terms.airUp;
  return {
    out: num(soil) + ' K',
    caption: `Total ${num(q.total)} K. Only ${num((100 * soil) / q.total)}% arrives directly from the soil.`,
    picture: (
      <div class="split">
        <svg class="picture" viewBox="0 0 220 230" role="img" aria-label="Wet ground under a canopy that gets denser as its opacity rises.">
          <rect class="air" width={220} height={176} rx={8} /><path class="soil" d="M0 172H220V222Q220 230 212 230H8Q0 230 0 222Z" />
          {range(5, (j) => <path key={j} class="stem" d={`M${22 + 44 * j} 172V${100}`} opacity={Math.min(1, opacity * 5)} />)}
          {range(Math.round(opacity * 26), (j) => <ellipse key={j} class={'leaf leaf-' + (j % 4)} cx={24 + ((j * 71) % 176)} cy={92 + ((j * 33) % 56)} rx={19} ry={13} />)}
          <path class="wave warm" d="M118 170V42" stroke-width={1.5 + q.canopyTransmission * 9} opacity={0.15 + q.canopyTransmission * 0.85} />
          <path class="horn" d="M94 16Q118 54 142 16Z" />
          <text class="on-picture" x={110} y={208} text-anchor="middle">Wet ground</text>
        </svg>
        <div>
          <p class="t-strong">What reaches the sensor</p>
          <Bars max={300} items={[
            { name: 'Direct soil', value: soil, text: num(soil) + ' K', color: 'c-2' },
            { name: 'Plants, direct and reflected', value: plants, text: num(plants) + ' K', color: 'c-4' },
            { name: 'Sky and air', value: air, text: num(air) + ' K', color: 'c-1' },
          ]} />
        </div>
      </div>
    ),
  };
}

function soilMoisture(trial: number): Figure {
  const predict = (m: number) => brightness(farmScene(m / 100, 0.3), 40, HORIZONTAL).total;
  const observed = predict(30);
  const residual = predict(trial) - observed;
  return {
    out: signed(residual) + ' K',
    caption: `Prediction ${num(observed + residual)} K. ${trial === 30 ? 'Your prediction matches. Would a different canopy give the same answer?' : residual > 0 ? 'Too bright. Try wetter soil.' : 'Too dim. Try drier soil.'}`,
    picture: (
      <Chart alt={`The predicted curve falls as water content increases. The observation is ${num(observed)} kelvin.`}
        x={{ label: 'Water by volume (%)' }} y={{ label: 'Brightness (K)' }} marks={[{ y: observed, label: `Observed ${num(observed)} K` }]}
        series={[{ name: 'Predicted', points: sweep(0, 50, predict, 50) }, { name: 'Your trial', kind: 'dots', label: true, points: [[trial, observed + residual]] }]} />
    ),
  };
}

export const figures: Record<string, (value: number) => Figure> = {
  'thermal-emission': thermalEmission,
  'microwave-signals': microwaveSignals,
  'units-and-decibels': unitsAndDecibels,
  'what-noise-is': whatNoiseIs,
  'parts-of-a-radiometer': partsOfARadiometer,
  'loss-before-the-amplifier': lossBeforeTheAmplifier,
  'radiometer-equation': radiometerEquation,
  'spectrum-sharing': spectrumSharing,
  'measure-your-receiver': measureYourReceiver,
  'calibrate-in-the-field': calibrateInTheField,
  'detector-linear': detectorLinear,
  stability,
  'dicke-switching': dickeSwitching,
  'sky-as-a-cold-load': skyAsAColdLoad,
  'earth-from-orbit': earthFromOrbit,
  'through-the-canopy': throughTheCanopy,
  'soil-moisture': soilMoisture,
};
