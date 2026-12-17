// Build-and-calibrate track: decibels, kTB, the receiver chain, loss before the LNA,
// the radiometer equation, linearity, stability and the tipping curve.
import test from 'node:test';
import assert from 'node:assert/strict';
import {loadPhysics, html} from './load.mjs';

const P = loadPhysics(['chain51', 'lossFirst51', 'deltaT51', 'linError51', 'allan51', 'bestTau51', 'sky51'],
  ['kB51', 'dbm51', 'ratio51', 'rack51']);
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);
const has = s => assert.ok(html.includes(s), 'text missing: ' + s);

test('decibels', () => {
  near(P.ratio51(20), 100, 1e-9, '20 dB'); near(P.ratio51(3), 1.995, .001, '3 dB');
  near(P.ratio51(22 - 1.5 - 0.6), 97.7, .05, 'chain gain');
  has('Total 22 − 1.5 − 0.6 = 19.9 dB, a power ratio of ×97.7');
});

test('thermal noise power kTB in the class bandwidth', () => {
  near(P.dbm51(300), -97.8, .05, '300 K'); near(P.kB51 * 300 * 40e6, 1.66e-13, .005e-13, 'watts');
  near(10 * Math.log10(77 / 300), -5.9, .05, 'cold/warm');
  has('= 1.66 × 10⁻¹³ W = −97.8 dBm'); has('It falls to about a quarter, −5.9 dB.');
});

test('the receiver chain adds the class radiometer\'s 110 K', () => {
  const c = P.chain51(4);
  near(c.Te, P.INSTRUMENT.trx, 0.5, 'chain Te');
  near(10 * Math.log10(c.G), 19.9, 1e-9, 'gain');
  near(P.chain51(0).signal, -99.57, .01, 'at the horn');
  near(c.total, -77.8, .05, 'at the SDR');
  near(P.chain51(4).Te - P.chain51(3).Te, 13.8, .05, 'SDR share');
  has('95 + 0.77 + 0.40 + 13.8 = 110 K');
});

test('loss before the amplifier', () => {
  near(P.lossFirst51(0).t, 110, 1e-9, 'no loss');
  near(P.lossFirst51(1).t, 216.2, .1, '1 dB');
  near(P.lossFirst51(0).nf, 1.40, .005, 'NF'); near(P.lossFirst51(1).nf, 2.42, .005, 'NF 1 dB');
  has('77.7 + 138.5 = 216 K');
});

test('radiometer equation', () => {
  near(P.deltaT51(10), 0.49, .005, '10 ms'); near(P.deltaT51(250), 0.098, .0005, '250 ms');
  near(P.deltaT51(40) / P.deltaT51(160), 2, 1e-12, 'four times longer halves');
});

test('detector compression: zero at the loads, wrong outside them', () => {
  near(P.linError51(2, 77), 0, 1e-9, 'cold'); near(P.linError51(2, 300), 0, 1e-9, 'warm');
  near(P.linError51(0, 10), 0, 1e-9, 'linear');
  near(P.linError51(2, 200), 0.62, .005, 'soil'); near(P.linError51(2, 10), -0.98, .005, 'sky');
  has('soil at 200 K reads 0.62 K high and the 10 K sky reads 0.98 K low');
});

test('Allan deviation minimum', () => {
  near(P.allan51(1, 0), 0.049, .0005, 'sigma 1 s');
  const t = P.bestTau51(2);
  near(t, 8.4, .05, 'best tau');
  for (const f of [0.8, 1.25]) assert.ok(P.allan51(t * f, 2) > P.allan51(t, 2), 'minimum');
});

test('tipping curve', () => {
  near(P.sky51(0).t, 4.90, .005, 'zenith'); near(P.sky51(60).t, 7.05, .005, '60 deg');
  near(P.sky51(60).A, 2, 1e-12, 'air mass');
  has('Overhead this gives 4.9 K; at 60° (A = 2) 7.1 K.');
});

test('one instrument: Studio defaults and stories agree with INSTRUMENT', () => {
  const I = P.INSTRUMENT;
  assert.equal(I.bw, 40); assert.equal(I.trx, 110); assert.equal(I.cold, 77); assert.equal(I.warm, 300);
  assert.match(html, /bw:40[,}]/); // Studio slider default
  has('The class radiometer adds 110 K.');
  has('185.8 K and 179.6 K');
});
