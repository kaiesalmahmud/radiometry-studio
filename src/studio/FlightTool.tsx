import { useMemo } from 'preact/hooks';
import { num, signed } from '../lib/format';
import { rms } from '../physics/core';
import { DETECTORS } from '../physics/rfi';
import { driveRoute, flyShoreline, footprint, GROUNDS } from '../physics/survey';
import { Chart } from '../ui/Chart';
import { Segmented, type Stat } from '../ui/controls';
import { choice, flag, slider } from './settings';
import { Tool, useSettings } from './Tool';

export const schema = {
  view: choice('Survey', 0, ['Fly over a shoreline', 'Drive a ground route']),
  height: slider('Height', 120, 20, 400, 5, ' m'),
  beam: slider('Beam width', 25, 5, 60, 1, '°'),
  shore: slider('Shoreline at', 0, -300, 300, 10, ' m'),
  land: slider('Land brightness', 265, 150, 300, 1, ' K'),
  source: slider('Transmitter at', 180, -450, 450, 15, ' m'),
  peak: slider('Transmitter strength', 8, 0, 40, 1, ' K'),
  spread: slider('Its reach', 45, 15, 200, 5, ' m'),
  detector: choice('Interference filter', 3, DETECTORS),
  threshold: slider('Alarm level', 4, 1, 10, 0.5, ' σ'),
  seed: slider('Flight number', 21, 1, 200, 1),
  distance: slider('Closest approach', 80, 20, 300, 5, ' m'),
  heading: slider('Horn turned by', 0, -90, 90, 5, '°', '0° faces the transmitter at the closest point.'),
  excess: slider('Strength at 100 m', 15, 0, 100, 1, ' K'),
  duty: slider('Time it is on', 60, 0, 100, 5, '%'),
  recal: slider('Calibrate every', 60, 6, 360, 6, ' min'),
  ground: choice('Ground', 0, GROUNDS),
  fading: flag('Reflections off the ground', true, 'Makes the signal rise and fall with distance.'),
};
type Settings = ReturnType<typeof useSettings<typeof schema>>;

export function FlightTool() {
  const t = useSettings(schema);
  return t.v.view ? <Drive t={t} /> : <Fly t={t} />;
}
const Tabs = ({ t }: { t: Settings }) => <Segmented label="Survey" hideLabel value={t.v.view} options={schema.view.options.map((o, i) => [i, o] as const)} onChange={(view) => t.set({ view })} />;

function Fly({ t }: { t: Settings }) {
  const v = t.v;
  const q = useMemo(() => flyShoreline({ height: v.height, beamwidth: v.beam, shoreline: v.shore, land: v.land, sourceAt: v.source, peakExcess: v.peak, sourceWidth: v.spread, detector: v.detector, threshold: v.threshold, seed: v.seed }), [v]);
  const good = q.filter((r) => r.corrected !== null);
  const stats: Stat[] = [
    { label: 'Footprint', value: num(footprint(v.height, v.beam)) + ' m' },
    { label: 'Error, untouched', value: num(rms(q.map((r) => r.raw - r.truth)), 2) + ' K' },
    { label: 'Error, filtered', value: num(rms(good.map((r) => r.corrected! - r.truth)), 2) + ' K' },
    { label: 'Worst point', value: num(Math.max(...good.map((r) => Math.abs(r.corrected! - r.truth))), 2) + ' K', note: 'after filtering' },
  ];
  return (
    <Tool id="flight" stats={stats} query={t.query} onReset={t.reset}
      table={() => ({ columns: ['distance_m', 'truth_K', 'injected_K', 'raw_K', 'filtered_K', 'bins_kept'], rows: q.map((r) => [r.x, r.truth, r.excess, r.raw, r.corrected, r.kept]) })}
      limits={<p>A straight pass at constant height over water at 122 K and uniform land. The transmitter is a steady tone whose strength follows a bell curve along the track. Each point is one short recording, so the noise is larger than in a real average.</p>}
      controls={<><h2>The flight</h2>{t.fields('height', 'beam', 'shore', 'land')}<h2>The transmitter</h2>{t.fields('source', 'peak', 'spread')}<h2>The filter</h2>{t.fields('detector', 'threshold', 'seed')}</>}>
      <Tabs t={t} />
      <Chart title="Along the flight line" alt="True, untouched and filtered brightness along the flight." height={340} x={{ label: 'Distance along the track (m)' }} y={{ label: 'Brightness (K)' }}
        band={{ from: Math.max(-450, v.shore - footprint(v.height, v.beam) / 2), to: Math.min(450, v.shore + footprint(v.height, v.beam) / 2), label: 'footprint on the shore' }}
        series={[{ name: 'True mix in the beam', points: q.map((r) => [r.x, r.truth]) }, { name: 'Untouched', points: q.map((r) => [r.x, r.raw]) }, { name: 'Filtered', points: q.map((r) => [r.x, r.corrected]) }]} />
      <Chart title="What is left after filtering" alt="Error along the flight before and after filtering." height={220} x={{ label: 'Distance along the track (m)' }} y={{ label: 'Error (K)' }}
        series={[{ name: 'Untouched', points: q.map((r) => [r.x, r.raw - r.truth]), color: 2 }, { name: 'Filtered', points: q.map((r) => [r.x, r.corrected === null ? null : r.corrected - r.truth]), color: 3 }]} />
    </Tool>
  );
}

function Drive({ t }: { t: Settings }) {
  const v = t.v;
  const q = useMemo(() => driveRoute({ distance: v.distance, heading: v.heading, beamwidth: v.beam, excessAt100: v.excess, dutyPercent: v.duty, recalibrateMin: v.recal, ground: v.ground, fading: v.fading, receiverNoise: 110 }), [v]);
  const stats: Stat[] = [
    { label: 'Total error', value: num(rms(q.map((r) => r.measured - r.truth)), 2) + ' K', note: 'root mean square' },
    { label: 'Largest from drift', value: signed(q.reduce((a, r) => (Math.abs(r.driftError) > Math.abs(a) ? r.driftError : a), 0)) + ' K' },
    { label: 'Largest from the transmitter', value: '+' + num(Math.max(...q.map((r) => r.excess)), 2) + ' K' },
  ];
  return (
    <Tool id="flight" stats={stats} query={t.query} onReset={() => { t.reset(); t.set({ view: 1 }); }}
      table={() => ({ columns: ['minutes', 'position_m', 'truth_K', 'transmitter_K', 'drift_error_K', 'measured_K'], rows: q.map((r) => [r.minutes, r.x, r.truth, r.excess, r.driftError, r.measured]) })}
      limits={<p>A 600 m route walked in 12 hours, one reading every 6 minutes. Gain follows the air temperature at 0.1% per kelvin and is reset at every calibration. The transmitter weakens with distance squared.</p>}
      controls={<><h2>The route</h2>{t.fields('ground', 'recal', 'beam', 'heading')}<h2>The transmitter</h2>{t.fields('distance', 'excess', 'duty', 'fading')}</>}>
      <Tabs t={t} />
      <Chart title="Twelve hours along the route" alt="True and measured brightness against time." height={320} x={{ label: 'Hours since the start' }} y={{ label: 'Brightness (K)' }}
        series={[{ name: 'True ground', points: q.map((r) => [r.minutes / 60, r.truth]) }, { name: 'Measured', points: q.map((r) => [r.minutes / 60, r.measured]) }]} />
      <Chart title="Two causes of error" alt="Error from drift and from the transmitter against time." height={240} x={{ label: 'Hours since the start' }} y={{ label: 'Error (K)' }}
        series={[{ name: 'Gain drift', points: q.map((r) => [r.minutes / 60, r.driftError]), color: 3 }, { name: 'Transmitter', points: q.map((r) => [r.minutes / 60, r.excess]), color: 4 }]} />
    </Tool>
  );
}
