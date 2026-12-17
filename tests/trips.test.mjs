// Build-and-calibrate field trips: Y-factor and cold-load error.
import test from 'node:test';
import assert from 'node:assert/strict';
import {loadPhysics, html} from './load.mjs';

const P = loadPhysics(['yfactor51', 'coldError51']);
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

test('Y-factor recovers the receiver noise it was built from', () => {
  for (const t of [20, 110, 300, 400]) near(P.yfactor51(t).trx, t, 1e-9, 'Trx ' + t);
  const q = P.yfactor51(110);
  near(q.y, 410 / 187, 1e-12, 'Y'); near(q.db, 3.41, .005, 'dB');
  near(q.nf, 10 * Math.log10(1 + 110 / 290), 1e-12, 'noise figure');
});

test('a noisier receiver makes the Y-factor more sensitive to power errors', () => {
  assert.ok(P.yfactor51(300).err > 2 * P.yfactor51(110).err);
});

test('cold-load error: none when the load is right, pivots on the warm load', () => {
  near(P.coldError51(0, 10), 0, 1e-12, 'no offset');
  near(P.coldError51(4, 300), 0, 1e-12, 'warm load');
  near(P.coldError51(4, 200), -1.83, .005, 'soil');
  near(P.coldError51(4, 10), -5.30, .005, 'sky');
  near(P.coldError51(4, 77), -4 * 223 / 219, 1e-9, 'at the cold load');
});

test('the trip text quotes the computed numbers', () => {
  for (const s of ['Y = 410 / 187 = 2.193, or 3.41 dB', 'soil at 200 K reads 1.83 K low and sky at 10 K reads 5.30 K low'])
    assert.ok(html.includes(s), s);
});
