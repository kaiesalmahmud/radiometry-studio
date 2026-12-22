import { num } from '../lib/format';
import { range } from '../physics/core';
import { brightness, defaultScene, HORIZONTAL, VERTICAL } from '../physics/scene';
import { Bars } from '../ui/Bars';
import { Chart } from '../ui/Chart';
import type { Stat } from '../ui/controls';
import { choice, slider } from './settings';
import { Tool, useSettings } from './Tool';

export const schema = {
  angle: slider('Viewing angle', 40, 0, 70, 1, '°', '0° looks straight down.'),
  pol: choice('Show layers for', 0, ['Horizontal', 'Vertical']),
  soil: slider('Soil temperature', defaultScene.soil, 250, 320, 1, ' K'),
  permittivity: slider('Soil permittivity', defaultScene.permittivity, 2, 40, 0.5, '', 'About 3 for dry soil and 25 or more for very wet soil.'),
  opacity: slider('Canopy opacity', defaultScene.opacity, 0, 2, 0.05, '', '0 is bare soil.'),
  canopy: slider('Canopy temperature', defaultScene.canopy, 250, 320, 1, ' K'),
  albedo: slider('Canopy scattering', defaultScene.albedo, 0, 0.3, 0.01),
  air: slider('Air opacity', defaultScene.airDepth, 0, 0.3, 0.005),
};

export function SceneTool() {
  const t = useSettings(schema);
  const s = { soil: t.v.soil, permittivity: t.v.permittivity, canopy: t.v.canopy, opacity: t.v.opacity, albedo: t.v.albedo, airDepth: t.v.air, air: defaultScene.air };
  const h = brightness(s, t.v.angle, HORIZONTAL);
  const v = brightness(s, t.v.angle, VERTICAL);
  const shown = t.v.pol ? v : h;
  const sweep = range(71, (a) => [a, brightness(s, a, HORIZONTAL).total, brightness(s, a, VERTICAL).total] as const);
  const stats: Stat[] = [
    { label: 'Horizontal', value: num(h.total) + ' K' },
    { label: 'Vertical', value: num(v.total) + ' K' },
    { label: 'Difference', value: num(v.total - h.total) + ' K', note: 'vertical minus horizontal' },
    { label: 'Soil seen through the canopy', value: num(100 * h.canopyTransmission, 0) + '%' },
  ];
  const k = shown.terms;
  const layers = [
    ['Soil, seen directly', k.soil, 'c-2'], ['Canopy, upward', k.canopyUp, 'c-4'], ['Canopy, off the soil', k.canopyReflected, 'c-4'],
    ['Sky, off the soil', k.skyReflected, 'c-1'], ['Air, upward', k.airUp, 'c-1'],
  ] as const;
  return (
    <Tool id="scene" stats={stats} query={t.query} onReset={t.reset}
      table={() => ({ columns: ['angle_deg', 'horizontal_K', 'vertical_K'], rows: sweep.map((r) => [...r]) })}
      limits={<p>A smooth soil surface under one uniform canopy layer and a thin layer of air at {defaultScene.air} K. Real fields are rough, have rows and dew, and change with depth. Permittivity depends on soil type and frequency as well as water.</p>}
      controls={t.fields('angle', 'pol', 'permittivity', 'opacity', 'soil', 'canopy', 'albedo', 'air')}>
      <Chart title="Brightness against viewing angle" alt="Horizontal and vertical brightness against viewing angle." x={{ label: 'Viewing angle (°)', min: 0, max: 70 }} y={{ label: 'Brightness (K)' }}
        series={[
          { name: 'Horizontal', points: sweep.map((r) => [r[0], r[1]]) }, { name: 'Vertical', points: sweep.map((r) => [r[0], r[2]]) },
          { name: 'Your angle', kind: 'dots', points: [[t.v.angle, h.total], [t.v.angle, v.total]] },
        ]} onPick={(angle) => t.set({ angle })} />
      <section>
        <h2>Where the {t.v.pol ? 'vertical' : 'horizontal'} {num(shown.total)} K comes from</h2>
        <Bars max={300} items={layers.map(([name, value, color]) => ({ name, value, color, text: num(value) + ' K' }))} />
      </section>
    </Tool>
  );
}
