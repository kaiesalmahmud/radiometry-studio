// Saved progress, the notebook, links and the content that ties the pages together.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { askedValue, equations, isRight, problems, wrongHint } from '../src/content/equations';
import { glossary } from '../src/content/glossary';
import { lessons } from '../src/content/lessons';
import { tools } from '../src/content/tools';
import { CHAPTERS, stops, trips } from '../src/content/trips';
import { mergeNotebook, toJupyter } from '../src/lib/notebook';
import { emptyState, migrate, readState, type NotebookEntry } from '../src/lib/store';
import { INSTRUMENT } from '../src/physics/core';
import { classChain } from '../src/physics/receiver';
import * as bench from '../src/physics/bench';
import { twoPoint } from '../src/physics/calibration';
import { decode, defaultsOf, encode, type Schema } from '../src/studio/settings';
import { schema as antenna } from '../src/studio/Antenna';
import { schema as benchSettings, TOLERANCE } from '../src/studio/Bench';
import { schema as compare } from '../src/studio/Compare';
import { schema as equationSettings } from '../src/studio/Equations';
import { schema as flight } from '../src/studio/FlightTool';
import { schema as fourstate } from '../src/studio/FourState';
import { schema as orbit } from '../src/studio/OrbitTool';
import { readChain, schema as receiver, writeChain } from '../src/studio/Receiver';
import { schema as recording } from '../src/studio/Recording';
import { schema as retrieval } from '../src/studio/Retrieval';
import { schema as rfi } from '../src/studio/Rfi';
import { schema as scene } from '../src/studio/SceneTool';
import { schema as signal } from '../src/studio/SignalTool';

const old = JSON.parse(readFileSync(new URL('./golden.json', import.meta.url), 'utf8'));
const schemas: Record<string, Schema> = {
  antenna, bench: benchSettings, compare, equations: equationSettings, flight, fourstate, orbit, receiver, recording, retrieval, rfi, scene, signal,
};
const lessonIds = lessons.map((l) => l.id);
const entry = (id: string, more: Partial<NotebookEntry> = {}): NotebookEntry => ({
  id, at: `2026-12-0${id}T10:00:00.000Z`, tool: 'scene', toolName: 'Land scene', title: 'Entry ' + id, note: '', query: 'angle=20', results: [['Total', '200 K']], ...more,
});

// The two-point examples now use the class radiometer (77 K, 300 K, 10 counts/K), so they have their own numbers.
old.eq[1][1] = [223, 1250 / 2230, 202];
old.book[0] = ['Two-point calibration', 3120, 202, 3430];

describe('equations', () => {
  it('hints name a conversion only where the problem needs it', () => {
    for (const p of problems) {
      expect(wrongHint(p).includes('percentage'), p.id).toBe(p.unit === '%');
      expect(wrongHint(p).includes('seconds'), p.id).toBe(p.unit.trim() === 'ms');
    }
  });
  it('give the numbers of version 59 at its inputs', () => {
    expect(equations.length).toBe(old.eq.length);
    equations.forEach((e, k) => e.solve(...e.inputs.map((i) => i.value)).forEach((v, i) => expect(v, e.id).toBeCloseTo(old.eq[k][1][i], 9)));
  });
  it('practice problems ask reachable values and accept only their own answer', () => {
    for (const [i, p] of problems.entries()) {
      const [, input, answer, asked] = old.book[i];
      expect(p.solve(input), p.id).toBeCloseTo(answer, 9);
      expect(askedValue(p), p.id).toBeCloseTo(asked, 9);
      const truth = p.solve(asked);
      expect(isRight(p, truth)).toBe(true);
      expect(isRight(p, truth * 1.05 + 0.1)).toBe(false);
    }
  });
});

describe('links between pages', () => {
  it('trips point at lessons, tools, settings and equations that exist', () => {
    expect(new Set(stops.map((s) => s.id)).size).toBe(18);
    for (const t of trips) {
      expect(lessonIds, t.id).toContain(t.lesson);
      expect(tools.map((x) => x.id), t.id).toContain(t.tool);
      expect(CHAPTERS[t.chapter], t.id).toBeTruthy();
      const query = new URLSearchParams(t.toolQuery);
      const values = decode(schemas[t.tool], query);
      for (const [k, v] of query) expect(String(values[k]), t.id).toBe(v);
    }
  });
  it('every tool has settings and a trip behind it', () => {
    expect(Object.keys(schemas).sort()).toEqual(tools.map((t) => t.id).sort());
    for (const t of tools) expect(stops.map((s) => s.id), t.id).toContain(t.trip);
  });
  it('glossary entries are unique and no two claim the same word', () => {
    const names = glossary.map((g) => g.name);
    expect(new Set(names).size).toBe(names.length);
    const words = glossary.flatMap((g) => g.match ?? []).map((w) => w.toLowerCase());
    expect(new Set(words).size).toBe(words.length);
  });
});

describe('settings in the address', () => {
  it('survive the round trip and stay short', () => {
    for (const [id, s] of Object.entries(schemas)) {
      expect(encode(s, defaultsOf(s)).toString(), id).toBe('');
      const changed = Object.fromEntries(
        Object.entries(s).map(([k, x]) => [k, x.kind === 'range' ? x.max : x.kind === 'choice' ? x.options.length - 1 : x.kind === 'flag' ? !x.value : x.value]),
      );
      expect(decode(s, new URLSearchParams(encode(s, changed as never).toString())), id).toEqual(changed);
    }
  });
  it('fall back to the default when they make no sense', () => {
    for (const s of Object.values(schemas))
      for (const bad of ['', 'x', 'NaN', 'Infinity', '-1e9', '1e9', '<b>'])
        expect(decode(s, new URLSearchParams(Object.keys(s).filter((k) => !(s === equationSettings && k === 'at')).map((k) => [k, bad])))).toEqual(defaultsOf(s));
  });
  it('carry a receiver chain', () => {
    expect(readChain(writeChain(classChain()))).toEqual(classChain());
    for (const bad of ['', 'sdr', 'lna:20:90', 'sdr:0:1350,lna:20:90', 'x:1:1,sdr:0:1350', 'lna:NaN:90,sdr:0:1350'])
      expect(decode(receiver, new URLSearchParams({ chain: bad })).chain, bad).toBe(receiver.chain.value);
  });
});

describe('saved state', () => {
  it('reads what it wrote', () => {
    const s = { ...emptyState(), trips: { first: { done: true }, stability: { value: 4 } }, practice: { timing: true }, theme: 'dark' as const, notebook: [entry('1')] };
    expect(readState(JSON.stringify(s))).toEqual(s);
  });
  it('drops anything with the wrong shape', () => {
    for (const bad of [null, '', '{', 'null', '[]', '5', '{"trips":[1],"lessons":{"a":null},"bench":{"1":{"error":"x"}},"firstTrip":{"step":"1"},"notebook":[{}],"theme":"red"}'])
      expect(readState(bad)).toEqual(emptyState());
  });
  it('takes over progress from each earlier trip order', () => {
    const from = (saved: Record<string, unknown>) => migrate((k) => (k in saved ? JSON.stringify(saved[k]) : null), lessonIds);
    const trail = { at: 1, done: [-1, 2, 99], values: { 4: 3, 5: 'x' } };
    expect(from({ 'rs6-trail43': trail, 'rs6-trailmap52': 1, 'rs6-trailmap53': 1 }).trips).toEqual({ first: { done: true }, 'units-and-decibels': { done: true }, 'parts-of-a-radiometer': { value: 3 } });
    expect(from({ 'rs6-trail43': trail, 'rs6-trailmap52': 1 }).trips).toEqual({ first: { done: true }, 'earth-from-orbit': { done: true }, 'dicke-switching': { value: 3 } });
    expect(from({ 'rs6-trail43': trail }).trips['earth-from-orbit']).toEqual({ done: true });
    expect(from({ 'rs-guide41': { done: [0, 15, 40] } }).lessons).toEqual({ [lessonIds[0]]: { done: true }, [lessonIds[15]]: { done: true } });
    expect(from({ 'rs6-trail43': 'nonsense', 'rs-guide41': 3 })).toEqual(emptyState());
  });
});

describe('notebook', () => {
  it('merges an export without repeating entries', () => {
    const { notebook, added } = mergeNotebook([entry('2')], JSON.stringify({ notebook: [entry('1'), entry('2'), entry('3')] }));
    expect(added).toBe(2);
    expect(notebook.map((e) => e.id)).toEqual(['3', '2', '1']);
    for (const bad of ['', '{}', '[{"id":1}]']) expect(() => mergeNotebook([], bad)).toThrow(/file/);
  });
  it('exports runnable Jupyter cells', () => {
    const book = toJupyter([entry('1', { note: 'Two\nlines', table: { columns: ['t "s"', 'K'], rows: [[0, 1], [1, NaN]] } })]);
    expect(book.nbformat).toBe(4);
    const code = book.cells.filter((c) => c.cell_type === 'code').at(-1)!.source.join('');
    expect(code).toContain('columns = ["t \\"s\\"","K"]');
    expect(code).toContain('[[0,1],[1,float("nan")]]');
  });
});

describe('virtual radiometer', () => {
  // What the page recommends for each fault, on every case it offers.
  const calibrate = (n: number, coldTarget: 'cold' | 'sky', reject: boolean) => {
    const c = bench.benchCase(n);
    const read = (t: bench.TargetId, id: number) => bench.readingCounts(bench.takeReading(c, t, false, 1000, id * bench.POINTING_TIME, id), reject).counts;
    const cold = read(coldTarget, 1);
    const field = read('field', 2);
    return twoPoint(bench.TARGETS[coldTarget].kelvin!, cold, INSTRUMENT.warm, read('warm', 3)).toKelvin(field) - c.truth;
  };
  const cases = Array.from({ length: 99 }, (_, i) => i + 1);
  it('every case can be solved with the advice it gives', () => {
    for (const n of cases) {
      const { fault } = bench.benchCase(n);
      expect(Math.abs(calibrate(n, fault === 'cold-load' ? 'sky' : 'cold', fault === 'rfi')), `case ${n}, ${fault}`).toBeLessThan(TOLERANCE);
    }
  });
  it('interference that is left in ruins the answer', () => {
    for (const n of cases.filter((n) => bench.benchCase(n).fault === 'rfi')) expect(calibrate(n, 'cold', false), `case ${n}`).toBeGreaterThan(TOLERANCE);
  });
});
