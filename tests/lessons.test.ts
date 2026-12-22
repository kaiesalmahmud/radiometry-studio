import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { defaults, labs } from '../src/content/labs';
import { lessons } from '../src/content/lessons';

const old = JSON.parse(readFileSync(new URL('./golden.json', import.meta.url), 'utf8')).labs;
const flat = (m: [string, string][]) => m.flat();

describe('lessons', () => {
  it('there is one lab per lesson', () => expect(labs.length).toBe(lessons.length));
  labs.forEach((lab, i) => {
    const l = lessons[i];
    it(`${l.name} gives the same readouts and curves as version 59`, () => {
      const start = defaults(lab);
      const goal = start.with(l.param, l.goal);
      for (const [v, o] of [[start, old[i].def], [goal, old[i].target]] as const) {
        const r = lab.run(...v);
        expect(flat(r.metrics)).toEqual(o.stats);
        r.series.forEach((s, k) => {
          expect(s.points.length).toBe(o.lines[k][1]);
          s.points.at(-1)!.forEach((x, j) => expect(x).toBeCloseTo(o.lines[k][4][j], 8));
        });
      }
      Object.values(lab.presets).forEach((v, k) => expect(flat(lab.run(...v).metrics)).toEqual(old[i].sets[k][1]));
    });
    it(`${l.name} has a reachable goal and a complete check`, () => {
      const p = lab.params[l.param];
      expect(l.goal).toBeGreaterThanOrEqual(p.min);
      expect(l.goal).toBeLessThanOrEqual(p.max);
      const steps = (l.goal - p.min) / p.step;
      expect(Math.abs(steps - Math.round(steps))).toBeLessThan(1e-6);
      expect(l.goal).not.toBe(p.value);
      expect(l.check.options.length).toBe(3);
      l.check.miss.forEach((m, k) => expect(!!m).toBe(k !== l.check.key));
      expect(l.help.length).toBe(lab.params.length);
    });
  });
});
