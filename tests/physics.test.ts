// Compares the TypeScript physics with numbers recorded from version 59 of the app (tests/golden.json),
// and with textbook values that do not depend on either version.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as core from '../src/physics/core';
import * as cal from '../src/physics/calibration';
import * as rx from '../src/physics/receiver';
import * as scene from '../src/physics/scene';
import * as ant from '../src/physics/antenna';
import * as orbit from '../src/physics/orbit';
import * as rfi from '../src/physics/rfi';
import * as survey from '../src/physics/survey';
import * as sig from '../src/physics/signal';
import * as stats from '../src/physics/stats';
import * as bench from '../src/physics/bench';

const old = JSON.parse(readFileSync(new URL('./golden.json', import.meta.url), 'utf8'));
const near = (a: number | null, b: number | null, tolerance = 1e-9) => {
  if (a === null || b === null) return expect(a).toBe(b);
  expect(Math.abs(a - b)).toBeLessThanOrEqual(tolerance * Math.max(1, Math.abs(b)));
};

describe('same results as version 59', () => {
  it('random numbers', () => {
    const r = core.seeded(91);
    old.random.forEach((v: number) => near(r(), v));
    const n = core.seeded(17);
    old.normal.forEach((v: number) => near(core.gaussian(n), v));
  });
  it('radiative transfer', () => {
    for (const o of old.transfer) {
      const q = scene.brightness(scene.defaultScene, o.inc, o.pol);
      near(q.total, o.t);
      near(q.reflectivity, o.r);
      Object.values(q.terms).forEach((v, i) => near(v, o.terms[i]));
    }
    for (const [m, t, v] of old.soil46) near(scene.brightness(scene.farmScene(m, t), 40, 0).total, v);
  });
  it('first field trip', () => {
    for (const o of old.reading42) {
      const q = scene.twoFields(o.w, 10, 110);
      near(q.antenna, o.t);
      near(q.counts, o.counts);
      near(q.calibrated, o.cal);
    }
    near(scene.twoFields(0, 10, 110, 25).calibrated, old.reading42rfi.cal);
  });
  it('trip models', () => {
    for (const [a, o] of old.coast45) near(scene.coastFootprint(a).brightness, o.temp);
    for (const [d, o] of old.switch47) {
      near(cal.gainDrift(d).direct, o.tp);
      near(cal.gainDrift(d).switched, o.dicke);
    }
    for (const [n, avg, bw, penalty] of old.band48) {
      const q = rfi.notchBand(n);
      near(q.average, avg);
      near(q.keptMHz, bw);
      near(q.noiseFactor, penalty);
    }
    old.chain51.forEach((o: { G: number; Te: number }, i: number) => {
      near(cal.chainAfter(i).gain, o.G);
      near(cal.chainAfter(i).noise, o.Te);
    });
    for (const [l, o] of old.lossFirst51) {
      near(cal.lossBeforeAmplifier(l).kelvin, o.t);
      near(cal.lossBeforeAmplifier(l).noiseFigure, o.nf);
    }
    for (const [ms, v] of old.deltaT51) near(cal.sensitivity(ms), v);
    for (const [t, v] of old.dbm51) near(core.noisePowerDbm(t, 40), v);
    for (const [t, o] of old.yfactor51) {
      near(cal.yFactor(t).y, o.y);
      near(cal.yFactor(t).errorPer01dB, o.err);
    }
    for (const [w, s, v] of old.coldError51) near(cal.coldLoadError(w, s), v);
    for (const [a, s, v] of old.linError51) near(cal.compressionError(a, s), v);
    for (const [t, d, v] of old.allan51) near(cal.allanModel(t, d), v);
    for (const [d, v] of old.bestTau51) near(cal.bestAveragingTime(d), v);
    for (const [z, o] of old.sky51) near(cal.skyBrightness(z).kelvin, o.t);
  });
  it('receiver cascade, sensitivity, cost and power', () => {
    const c = rx.cascade(rx.classChain());
    near(c.noise, old.cascade.noise);
    near(c.gainDb, old.cascade.db);
    const s = { scene: 180, bandwidthMHz: 40, dwellMs: 100, vswr: 1 };
    old.solve23.forEach((o: Record<string, number>, architecture: number) => {
      const q = rx.solveReceiver(rx.classChain(), { ...s, architecture });
      near(q.sensitivity, o.noise);
      near(q.cost, o.cost);
      near(q.watts, o.watts);
      near(q.outputDbm, o.db);
    });
    near(rx.solveReceiver(rx.classChain(), { ...s, architecture: 1, vswr: 2 }).sensitivity, old.solve23vswr);
    near(rx.filterLoss(rx.demoFilter, 3400, 20), old.model15.loss);
  });
  it('time-frequency screening', () => {
    const q = rfi.observeBand({
      ...rfi.classBand, receiverNoise: old.model15.noise, bandwidthMHz: 20, excess: old.sample18.amount, firstChannel: old.sample18.left,
    });
    near(q.sigma, old.sample18.sigma);
    q.cells.slice(0, 5).forEach((c, i) => near(c.kelvin, old.sample18.first[i]));
    old.sample18.judge.forEach((o: Record<string, number>, policy: number) => {
      const r = rfi.screenBand(q, policy, 3);
      near(r.estimate, o.estimate);
      near(r.kept, o.share);
      near(r.caught, o.recall);
      near(r.falseCuts, o.fpr);
      near(r.residual, o.residual);
      near(r.noise, o.thermal);
    });
  });
  it('I/Q detectors', () => {
    const set = rfi.captureSet(rfi.classIq, 91);
    set[0].kurtosis.slice(0, 4).forEach((v, i) => near(v, old.sk[i]));
    old.detector.forEach((o: Record<string, number>, method: number) => {
      const r = rfi.scoreDetector(rfi.classIq, set, method, 3, true);
      near(r.caught, o.det);
      near(r.falseAlarms, o.fa);
      near(r.kept, o.kept);
      near(r.bias, o.bias, 1e-7);
      near(r.error, o.rmse, 1e-7);
    });
  });
  it('shoreline flight and ground route', () => {
    const land = scene.brightness(scene.defaultScene, 40, 0).total;
    const f = survey.flyShoreline(
      { height: 80, beamwidth: 14, shoreline: 0, land, sourceAt: 110, peakExcess: 25, sourceWidth: 75, detector: 1, threshold: 3, seed: 18 },
      true,
    );
    old.flight.forEach((o: Record<string, number>, i: number) => {
      near(f[i * 10].truth, o.truth);
      near(f[i * 10].raw, o.raw);
      near(f[i * 10].corrected, o.corrected);
    });
    const r = survey.driveRoute({
      distance: 75, heading: 0, beamwidth: 55, excessAt100: 45, dutyPercent: 40, recalibrateMin: 60, ground: 0, fading: true,
      receiverNoise: rx.cascade(rx.classChain()).noise,
    });
    old.route.forEach((o: Record<string, number>, i: number) => near(r[i * 20].measured, o.measured));
  });
  it('four-state receiver and hold-out test', () => {
    const rows = cal.demoFourState(1, 1, 17);
    const none = { loss1: 0, loss2: 0, cold: 0 };
    const fit = cal.fitFourState(rows, none);
    [0, 60, 119].forEach((i, k) => {
      near(fit[i].input1, old.twin[k].first);
      near(fit[i].residual, old.twin[k].residual, 1e-8);
    });
    const h = cal.holdOut(rows, none);
    expect(h.training).toBe(old.holdout.training);
    near(h.test[0].frozen, old.holdout.first.stored, 1e-8);
    near(h.test.at(-1)!.live, old.holdout.last.current, 1e-8);
  });
  it('orbit footprint', () => {
    const o = { node: -80, inclination: 52, altitude: 520 };
    for (const q of old.orbit) {
      const m = orbit.footprintMix(o, q.deg, (a) => ant.gaussianBeam(a, 8));
      near(m.kelvin, q.v);
      near(m.lat, q.lat);
      near(m.lon, q.lon);
    }
  });
  it('spectrum of the demo recording', () => {
    const s = sig.spectrum(sig.demoIq(), 128, true, 40);
    near(s.total, old.sdr.total);
    expect(s.blocks).toBe(old.sdr.m);
    near(Math.max(...s.density), old.sdr.peak);
    old.sdr.sk.forEach((v: number, i: number) => near(s.kurtosis[i], v));
  });
  it('antenna arrays', () => {
    for (const o of old.array) {
      const a = { elements: o.n, spacing: o.d, steer: o.a, tapered: false };
      [0, 30, 60, 90, 150].forEach((x, i) => near(ant.arrayPower(a, x), o.cut[i]));
      near(ant.arrayDirectivity(a), o.gain);
    }
  });
  it('field recording and source guess', () => {
    const rows = cal.demoRecording();
    const guess = { east: 250, north: 120, excessAt100: 25, background: 195, pointing: 0, beamwidth: 65, always: false };
    old.replay.forEach((o: Record<string, number>, k: number) => {
      near(rows[o.i].kelvin, o.T);
      const p = survey.predictSource(rows[o.i], rows[0], guess);
      near(p.predicted, old.map[k].pred);
      near(p.distance, old.map[k].range, 1e-7);
    });
  });
  it('soil moisture retrieval', () => {
    const i = { scene: scene.defaultScene, angle: 40, soil: 294, noise: 1, fixedOpacity: null };
    const obs = scene.simulatePair(i, 0.23, 0.34, 0, 35);
    obs.forEach((v, k) => near(v, old.inverse.obs[k]));
    const r = scene.retrieveMoisture(i, obs);
    near(r.best.moisture, old.inverse.m);
    near(r.best.opacity, old.inverse.t);
    expect(r.near.length).toBe(old.inverse.within);
  });
  it('paired comparison', () => {
    const g = stats.comparePairs(stats.demoPairs(), true, false, 71);
    near(g.baseline, old.stats.a);
    near(g.low, old.stats.lo);
    near(g.high, old.stats.hi);
    const r = stats.comparePairs(stats.demoPairs(), false, false, 71);
    near(r.low, old.statsRows.lo);
  });
});

describe('textbook values', () => {
  it('the class chain adds 110 K', () => near(rx.cascade(rx.classChain()).noise, 110, 1e-3));
  it('kTB at 300 K and 40 MHz is -97.8 dBm', () => near(core.noisePowerDbm(300, 40), -97.8, 1e-3));
  it('a matched line at equal temperature changes nothing', () => {
    const l = core.transmission(3);
    near(l * 290 + (1 - l) * 290, 290);
  });
  it('H and V agree at nadir', () => {
    near(scene.brightness(scene.defaultScene, 0, 0).total, scene.brightness(scene.defaultScene, 0, 1).total);
  });
  it('a bare matched surface shows its own temperature', () => {
    near(scene.brightness({ ...scene.defaultScene, permittivity: 1, opacity: 0, airDepth: 0 }, 40, 0).total, 294);
  });
  it('the half-power point sits at half the beamwidth', () => near(ant.gaussianBeam(10, 20), 0.5));
  it('footprint shares add up to one', () => {
    const m = orbit.footprintMix({ node: 0, inclination: 50, altitude: 500 }, 33, (a) => ant.gaussianBeam(a, 6));
    near(core.sum(m.shares), 1);
  });
  it('spectral kurtosis of noise is close to one', () => {
    const c = rfi.captureIq({ ...rfi.classIq, signal: -1 }, 5);
    near(core.mean(c.kurtosis), 1, 0.05);
  });
});

describe('virtual radiometer', () => {
  const solve = (n: number, coldTarget: 'cold' | 'sky', reject: boolean) => {
    const c = bench.benchCase(n);
    const read = (t: bench.TargetId, id: number) =>
      bench.readingCounts(bench.takeReading(c, t, false, 1000, id, id), reject).counts;
    const line = cal.twoPoint(bench.TARGETS[coldTarget].kelvin!, read(coldTarget, 1), 300, read('warm', 2));
    return { c, error: line.toKelvin(read('field', 3)) - c.truth, sky: line.toKelvin(read('sky', 4)) };
  };
  const cases = core.range(60, (i) => i + 1);
  it('case 1 is healthy and every fault turns up', () => {
    expect(bench.benchCase(1).fault).toBe('none');
    expect(new Set(cases.map((n) => bench.benchCase(n).fault)).size).toBe(5);
  });
  it('the plain routine works when healthy, and the listed fix works for each fault', () => {
    for (const n of cases) {
      const { fault } = bench.benchCase(n);
      const plain = solve(n, 'cold', false);
      if (fault === 'none') expect(Math.abs(plain.error)).toBeLessThan(1);
      if (fault === 'cold-load') {
        expect(plain.sky).toBeLessThan(0);
        expect(Math.abs(solve(n, 'sky', false).error)).toBeLessThan(1);
      }
      if (fault === 'rfi') {
        expect(plain.error).toBeGreaterThan(4);
        expect(Math.abs(solve(n, 'cold', true).error)).toBeLessThan(1);
      }
      if (fault === 'drift') expect(Math.abs(plain.error)).toBeLessThan(1.5); // loads read within seconds
      if (fault === 'compression') expect(Math.abs(plain.error)).toBeLessThan(2.5);
    }
  });
});
