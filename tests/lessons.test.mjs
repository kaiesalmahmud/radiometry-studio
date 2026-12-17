// Guided lessons: recompute every worked example and check the text still quotes the right numbers.
import test from 'node:test';
import assert from 'node:assert/strict';
import {lessons} from './load.mjs';

const L = lessons();
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);
const says = (text, s) => assert.ok(text.includes(s), `expected "${s}" in: ${text}`);
const eta = dB => 10 ** (-dB / 10);
const rss = (...a) => Math.sqrt(a.reduce((s, x) => s + x * x, 0));

test('there are 16 lessons with a valid answer key', () => {
  assert.equal(L.length, 16);
  for (const l of L) {
    assert.ok(l.choices.length >= 2 && l.key >= 0 && l.key < l.choices.length, l.question);
    assert.equal(new Set(l.choices).size, l.choices.length, 'duplicate options: ' + l.question);
  }
});

const cases = [
  ['1 two-point calibration', l => {
    // Class radiometer: 10 counts/K and 110 K receiver noise.
    near(10 * (77 + 110), 1870, 0, 'cold counts'); near(10 * (300 + 110), 4100, 0, 'warm counts');
    says(l.worked, '1,870 counts at 77 K'); says(l.worked, '4,100 at 300 K'); says(l.worked, '1,100 counts');
    const G = (4100 - 1870) / (300 - 77); near(G, 10, 1e-12, 'gain');
    near(77 + (3120 - 1870) / G, 202, 1e-9, 'scene'); says(l.worked, '202 K');
    near(77 + (4770 - 1870) / G, 367, 1e-9, 'extrapolated'); says(l.answer, '367 K'); says(l.task, '4,770');
  }],
  ['2 sidelobes', l => {
    const t = .9 * 250 + .06 * 170 + .04 * 3; near(t, 235.32, 1e-9, 'collected'); says(l.worked, '235.32 K');
    near((t - .06 * 200 - .12) / .9, 248, 1e-9, 'biased correction'); says(l.answer, '248 K');
  }],
  ['3 polarization leakage', l => {
    const h = .95 * 140 + .05 * 245, v = .95 * 245 + .05 * 140;
    near(h, 145.25, 1e-9, 'H'); near(v, 239.75, 1e-9, 'V'); says(l.worked, '145.25 K');
    const d = (h - v) / .8, m = (h + v) / 2;
    near(m + d / 2, 133.44, .005, 'H recovered'); near(m - d / 2, 251.56, .005, 'V recovered'); says(l.answer, '133.44');
  }],
  ['4 imperfect loads', l => {
    near(.99 * 300 + .01 * 200, 299, 1e-9, 'emissivity');
    near(.98 * 299 + .02 * 270, 298.42, 1e-9, 'hot'); near(.98 * 3 + .02 * 270, 8.34, 1e-9, 'cold');
    says(l.worked, '298.42 K'); says(l.worked, '8.34 K');
  }],
  ['5 Dicke and noise diode', l => {
    const u = eta(.8); near(u, .832, 5e-4, 'transmission');
    near(u * 180 + (1 - u) * 290, 198.5, .05, 'at switch'); says(l.worked, '198.5 K');
  }],
  ['6 averaging and drift', l => {
    const s = 600 / Math.sqrt(400e6 * .05), r = 600 / Math.sqrt(400e6 * .5);
    near(s, .134, 5e-4, 'scene'); near(r, .042, 5e-4, 'reference'); near(rss(s, r, .075), .159, 5e-4, 'total');
    says(l.worked, '0.159 K');
  }],
  ['7 thermal cycle', l => { near(10 * 10 ** (-.18 / 10), 9.59, .005, 'gain'); says(l.worked, '9.59'); }],
  ['8 diode linearity', l => {
    const q = .01, X = 50, N = 30, G = 2;
    near(G * ((X + N) + q * (X + N) ** 2 - X - q * X * X), G * N * (1 + q * (2 * X + N)), 1e-9, 'identity');
    near(.1 * 2.38, .24, .005, 'current error'); says(l.worked, '0.24 K');
  }],
  ['9 band centre', l => { says(l.worked, '0.4 GHz'); }],
  ['10 far field', l => {
    const lam = 299792458 / 3.4e9; near(lam, .088, 5e-4, 'wavelength');
    near(2 * 4 / lam, 91, .5, '2 m'); near(2 * 16 / lam, 363, .5, '4 m'); says(l.answer, '363 m');
  }],
  ['11 forest reference', l => { near(282.49 - 281.29, 1.2, 1e-9, 'residual'); says(l.worked, '+1.20 K'); }],
  ['12 double difference', l => { near((1 - 1.5) - (.2 - 1.5), .8, 1e-12, 'double difference'); says(l.worked, '+0.8 K'); }],
  ['13 coastal halo', l => {
    near(140 / (4 * 12), 2.92, .005, 'slope'); near(140 * Math.tanh(4 / 24), 23.1, .05, 'exact'); says(l.worked, '23.1 K');
  }],
  ['14 error budget', l => {
    near(rss(.2, .5, .2, .3), .6481, 5e-5, 'RSS'); says(l.worked, '0.6481 K');
    const extra = 2 * .1 * (.2 * .5 + .2 * .2 + .5 * .2); near(extra, .048, 1e-12, 'covariance');
    near(Math.sqrt(.42 + extra), .684, 5e-4, 'total'); says(l.answer, '0.684 K');
  }],
  ['15 cable loss', l => {
    const u = eta(1), a = (1 / u - 1) * 2, b = (288.56 - 120) * Math.LN10 / 10 * .02;
    near(a, .518, 5e-4, 'temperature term'); near(b, .776, 5e-4, 'loss term'); near(rss(a, b), .933, 5e-4, 'RSS');
    says(l.worked, '0.933 K');
  }],
  ['16 APC allowance', l => {
    near(Math.sqrt(2.5 ** 2 - .5 ** 2 - 1.6 ** 2), 1.855, 5e-4, 'allowance');
    near((240 - 3) * .005 / .9, 1.317, 5e-4, 'sky term'); says(l.worked, '1.317 K');
    near(2 * (240 - 3) * .005 / .9, 2.63, .005, 'doubled'); says(l.answer, '2.63 K');
  }],
];
cases.forEach(([name, check], i) => test('lesson ' + name, () => check(L[i])));
