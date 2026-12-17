// Physics checks: the same cases as the in-app checks() plus independent textbook values.
import test from 'node:test';
import assert from 'node:assert/strict';
import {loadPhysics} from './load.mjs';

const P = loadPhysics(['random', 'normal', 'rfi', 'model', 'cascade', 'fft', 'capture', 'transfer', 'allan']);
const base = {scene: 180, freq: 3400, bw: 30, ms: 250, loss: .8, temp: 300, rx: 110, gain: 10, cold: 90, hot: 300,
  drift: 0, lossErr: 0, mode: 0, power: 80, duty: 20, offset: 15, mask: 0, threshold: 20, sl: .015, st: 1, sr: .2, rho: 0};
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b} (tol ${tol})`);

test('two-load inversion recovers the scene', () => near(P.model(base).retrieved, 180, 1e-9, 'retrieved'));
test('a lossy line at the scene temperature changes nothing', () => near(P.model({...base, scene: 300, loss: 3}).y, 300, 1e-9, 'y'));
test('3.0103 dB passive loss at 290 K adds 290 K', () =>
  near(P.cascade([{kind: 'cable', db: 10 * Math.log10(2), t: 290}]).noise, 290, 1e-8, 'noise'));
test('Friis: 10 dB LNA at 50 K then 200 K stage gives 70 K', () =>
  near(P.cascade([{kind: 'lna', db: 10, t: 50}, {kind: 'sdr', db: 0, t: 200}]).noise, 70, 1e-9, 'noise'));

test('FFT: tone in bin 11 and round trip', () => {
  const x = Array.from({length: 128}, (_, i) => Math.cos(2 * Math.PI * 11 * i / 128));
  const y = Array.from({length: 128}, (_, i) => Math.sin(2 * Math.PI * 11 * i / 128));
  P.fft(x, y); near(x[11], 128, 1e-8, 'bin 11');
  P.fft(x, y, true);
  near(Math.max(...x.map((v, i) => Math.abs(v - Math.cos(2 * Math.PI * 11 * i / 128)))), 0, 1e-10, 'round trip');
});

test('synthetic capture: Parseval, thermal power, Gaussian kurtosis', () => {
  const q = P.capture(base, 128, 23);
  near(q.means.reduce((a, b) => a + b) / q.means.length, q.mean, 1e-8, 'Parseval');
  near(q.mean, q.base, 5 * q.base / 128, 'thermal power');
  near(q.kurt, 0, .12, 'excess kurtosis');
});

test('pulsed carrier 20% x 80 K biases by 16 K', () => near(P.model({...base, mode: 2}).bias, 16, 1e-8, 'bias'));
test('radiometer equation: 4x integration halves the noise', () =>
  near(P.model({...base, ms: 1000}).white / P.model(base).white, .5, 1e-10, 'ratio'));
test('time blanking removes a continuous source entirely', () =>
  near(P.model({...base, mode: 1, mask: 2}).rf.fraction, 0, 1e-10, 'fraction'));
test('Allan deviation of 0, 2, 0 is sqrt 2', () => near(P.allan([0, 2, 0], 1), Math.SQRT2, 1e-10, 'adev'));

test('dbm: kTB at 290 K in 1 MHz is -113.98 dBm', () => near(P.dbm(290, 1), -113.98, .01, 'dBm'));

const scene = {soil: 295, perm: 12, airTau: 0, canopy: 290, airT: 275, albedo: 0, opacity: 0, inc: 40, pol: 0};
test('Fresnel reflectivity at permittivity 12, 40 degrees', () => {
  near(P.transfer(scene, 40, 0).r, 0.4002, 1e-4, 'H');
  // V: (e cos - sqrt(e - sin^2))^2 / (...)^2
  const c = Math.cos(40 * Math.PI / 180), b = Math.sqrt(12 - Math.sin(40 * Math.PI / 180) ** 2);
  near(P.transfer(scene, 40, 1).r, ((12 * c - b) / (12 * c + b)) ** 2, 1e-12, 'V');
  assert.ok(P.transfer(scene, 40, 1).r < P.transfer(scene, 40, 0).r, 'V reflects less than H');
});
test('bare soil, clear air: Tb = (1 - r) Ts + r Tsky', () => {
  const q = P.transfer(scene, 40, 0);
  near(q.t, (1 - q.r) * 295 + q.r * 2.73, 1e-9, 'Tb');
});
test('canopy transmission is exp(-tau / cos theta)', () =>
  near(P.transfer({...scene, opacity: .25}, 40, 0).g, Math.exp(-.25 / Math.cos(40 * Math.PI / 180)), 1e-12, 'gamma'));
test('everything at one temperature and no sky: brightness equals that temperature', () => {
  // A black canopy-air system over a black surface emits its physical temperature.
  const q = P.transfer({soil: 290, perm: 1, airTau: .3, canopy: 290, airT: 290, albedo: 0, opacity: .7}, 0, 0);
  assert.equal(q.r, 0);
  near(q.t, 290, 1e-9, 'Tb');
});

test('chart ticks fall on round values inside the range', () => {
  const T = loadPhysics(['niceTicks', 'niceRange']);
  assert.deepEqual([...T.niceTicks(-173.06, -172.70).ticks], [-173, -172.9, -172.8, -172.7]);
  assert.deepEqual([...T.niceTicks(3385.125, 3414.875).ticks], [3390, 3400, 3410]);
  assert.deepEqual([...T.niceRange(0.3, 9.7)], [0, 10]);
});
