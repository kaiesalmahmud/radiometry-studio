import { useMemo } from 'preact/hooks';
import { num } from '../lib/format';
import { defaultScene, retrieveMoisture, simulatePair, type RetrievalInput } from '../physics/scene';
import { Chart } from '../ui/Chart';
import type { Stat } from '../ui/controls';
import { flag, slider } from './settings';
import { Tool, useSettings } from './Tool';

export const schema = {
  moisture: slider('True water content', 25, 2, 48, 1, '%'),
  opacity: slider('True canopy opacity', 0.3, 0, 1, 0.02),
  angle: slider('Viewing angle', 40, 5, 65, 1, '°'),
  soil: slider('Soil temperature we assume', 294, 270, 315, 1, ' K'),
  noise: slider('Measurement noise', 1.5, 0.2, 6, 0.1, ' K'),
  bias: slider('Calibration error', 0, -8, 8, 0.5, ' K', 'Added to both polarizations.'),
  fix: flag('Take the canopy opacity as known', false),
  known: slider('Opacity we assume', 0.3, 0, 1, 0.02),
  own: flag('Type in my own pair of readings', false),
  h: slider('Horizontal reading', 235, 80, 310, 0.5, ' K'),
  v: slider('Vertical reading', 265, 80, 310, 0.5, ' K'),
  seed: slider('Measurement number', 11, 1, 200, 1),
};

export function Retrieval() {
  const t = useSettings(schema);
  const s = t.v;
  const input: RetrievalInput = { scene: defaultScene, angle: s.angle, soil: s.soil, noise: s.noise, fixedOpacity: s.fix ? s.known : null };
  const observed = s.own ? ([s.h, s.v] as const) : simulatePair(input, s.moisture / 100, s.opacity, s.bias, s.seed);
  const q = useMemo(() => retrieveMoisture(input, observed), [s]);
  const water = q.near.map((c) => c.moisture * 100);
  const [lo, hi] = [Math.min(...water), Math.max(...water)];
  const poor = q.best.cost > 9;
  const stats: Stat[] = [
    { label: 'Best fit', value: num(q.best.moisture * 100) + '%', note: s.own ? 'water by volume' : `the truth is ${s.moisture}%` },
    { label: 'Fits almost as well', value: `${num(lo)} to ${num(hi)}%`, note: `${num(q.near.length, 0)} combinations` },
    { label: 'Canopy opacity', value: num(q.best.opacity, 2), note: s.fix ? 'assumed' : 'from the same fit' },
    { label: 'Misfit', value: num(q.best.cost, 2), note: poor ? 'large: the model cannot explain these readings' : 'small: the model explains the readings', tone: poor ? 'bad' : undefined },
  ];
  return (
    <Tool id="retrieval" stats={stats} query={t.query} onReset={t.reset}
      table={() => ({ columns: ['moisture_fraction', 'opacity', 'horizontal_K', 'vertical_K', 'misfit'], rows: q.grid.map((c) => [c.moisture, c.opacity, c.fit[0], c.fit[1], c.cost]) })}
      limits={<p>Uses the teaching rule permittivity = 3 + 50 × water fraction, a smooth surface and a canopy at {defaultScene.canopy} K. The same model makes and fits the readings, which hides any error in the model itself. A real retrieval needs a tested soil model and independent samples.</p>}
      controls={
        <>
          {t.field('own')}
          {s.own ? t.fields('h', 'v') : t.fields('moisture', 'opacity', 'bias', 'seed')}
          <h2>What we assume</h2>
          {t.fields('angle', 'soil', 'noise', 'fix')}
          {s.fix && t.field('known')}
        </>
      }>
      <p>The readings are <b>{num(observed[0])} K</b> horizontal and <b>{num(observed[1])} K</b> vertical. Every dot is a combination of water and canopy that explains them about as well as the best one.</p>
      <Chart title="Combinations that fit" alt="Soil moisture and canopy opacity combinations that fit the readings." height={360} x={{ label: 'Water by volume (%)', min: 0, max: 50 }} y={{ label: 'Canopy opacity', min: 0, max: 1 }}
        series={[
          { name: 'Fits almost as well', kind: 'dots', color: 1, points: q.near.map((c) => [c.moisture * 100, c.opacity]) },
          { name: 'Best fit', kind: 'dots', label: true, points: [[q.best.moisture * 100, q.best.opacity]] },
          ...(s.own ? [] : [{ name: 'Truth', kind: 'dots' as const, label: true, color: 2 as const, points: [[s.moisture, s.opacity] as [number, number]] }]),
        ]} />
      {!s.own && (s.moisture < lo || s.moisture > hi) && <p><b>The truth is outside the range that fits.</b> {s.bias || (s.fix && s.known !== s.opacity) ? 'The calibration error and the wrong assumptions are not part of the noise, so the fit cannot know about them.' : `Noise of ${num(s.noise)} K moved the readings, and the fit follows the readings. Change the measurement number to draw new noise.`}</p>}
      <p>{hi - lo > 8 ? 'The range is wide: wetter soil under a thicker canopy can look the same as drier soil under a thin one. Knowing the canopy from another source would help most.' : 'The range is narrow, because two polarizations react differently to water and to leaves.'}</p>
    </Tool>
  );
}
