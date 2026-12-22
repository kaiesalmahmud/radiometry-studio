import { useEffect, useMemo, useState } from 'preact/hooks';
import { num } from '../lib/format';
import { useStore } from '../lib/store';
import { gaussianBeam } from '../physics/antenna';
import { DEG, range } from '../physics/core';
import { COASTLINES, footprintMix, groundPoint, orbitTrack, SURFACE_KELVIN, SURFACES, type Orbit } from '../physics/orbit';
import { footprint } from '../physics/survey';
import { Bars } from '../ui/Bars';
import { Chart } from '../ui/Chart';
import type { Stat } from '../ui/controls';
import { slider } from './settings';
import { Tool, useSettings } from './Tool';

export const schema = {
  phase: slider('Position along the orbit', 32, 0, 360, 1, '°'),
  beam: slider('Beam width', 5, 1, 30, 1, '°'),
  altitude: slider('Altitude', 500, 300, 1500, 25, ' km'),
  inclination: slider('Orbit tilt', 98, 30, 110, 1, '°', '98° keeps passing over at the same local time.'),
  node: slider('Longitude where it crosses the equator', -75, -180, 180, 5, '°'),
};

const LAND_COLORS = ['c-1', 'c-muted', 'c-2', 'c-4', 'c-3'];

/** A globe seen from above the satellite, with its ground track and footprint. */
function Globe({ orbit, phase, beam }: { orbit: Orbit; phase: number; beam: number }) {
  const [lat0, lon0] = groundPoint(orbit, phase);
  const R = 150;
  const project = (lat: number, lon: number) => {
    const [a, b, l] = [lat * DEG, lat0 * DEG, (lon - lon0) * DEG];
    return {
      x: 160 + R * Math.cos(a) * Math.sin(l),
      y: 160 - R * (Math.cos(b) * Math.sin(a) - Math.sin(b) * Math.cos(a) * Math.cos(l)),
      front: Math.sin(b) * Math.sin(a) + Math.cos(b) * Math.cos(a) * Math.cos(l) > 0,
    };
  };
  const outline = (points: [number, number][]) => {
    // Points behind the globe slide to its rim, which keeps outlines closed.
    return points.map(([lat, lon], i) => {
      const q = project(lat, lon);
      let { x, y } = q;
      if (!q.front) {
        const d = Math.hypot(x - 160, y - 160) || 1;
        x = 160 + ((x - 160) / d) * R;
        y = 160 + ((y - 160) / d) * R;
      }
      return (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1);
    }).join('');
  };
  const land = COASTLINES.map((c) => {
    const pts: [number, number][] = [];
    for (let i = 0; i < c.length; i += 2) {
      const j = (i + 2) % c.length;
      for (let k = 0; k < 8; k++) pts.push([c[i + 1] + ((c[j + 1] - c[i + 1]) * k) / 8, c[i] + ((c[j] - c[i]) * k) / 8]);
    }
    return pts;
  });
  let track = '';
  let pen = false;
  for (let i = 0; i <= 180; i++) {
    const q = project(...groundPoint(orbit, i * 2));
    track += q.front ? (pen ? 'L' : 'M') + q.x.toFixed(1) + ' ' + q.y.toFixed(1) : '';
    pen = q.front;
  }
  const radius = Math.min(R, (footprint(orbit.altitude, beam) / 2 / 6371) * R);
  return (
    <svg class="picture globe" viewBox="0 0 320 320" role="img" aria-label={`Globe seen from above latitude ${num(lat0)}, longitude ${num(lon0)}, with the ground track of the orbit and the footprint.`}>
      <circle class="sea" cx={160} cy={160} r={R} />
      {[...range(5, (i) => range(37, (k): [number, number] => [-60 + i * 30, lon0 - 90 + k * 5])), ...range(6, (i) => range(37, (k): [number, number] => [-90 + k * 5, i * 30]))].map((line, i) => (
        <path key={i} class="graticule" d={line.map((p) => project(...p)).map((q, k, all) => (q.front ? (k && all[k - 1].front ? 'L' : 'M') + q.x.toFixed(1) + ' ' + q.y.toFixed(1) : '')).join('')} />
      ))}
      {land.map((pts, i) => <path key={i} class="land" d={outline(pts) + 'Z'} />)}
      <path class="land ice" d={outline(range(73, (i): [number, number] => [-66, i * 5])) + 'Z'} />
      <path class="track" d={track} />
      <circle class="spot" cx={160} cy={160} r={Math.max(3, radius)} />
      <circle class="spot-centre" cx={160} cy={160} r={2} />
    </svg>
  );
}

export function OrbitTool() {
  const t = useSettings(schema);
  const { still } = useStore();
  const [flying, setFlying] = useState(false);
  const orbit: Orbit = { node: t.v.node, inclination: t.v.inclination, altitude: t.v.altitude };
  const gain = (a: number) => gaussianBeam(a, t.v.beam);
  const here = footprintMix(orbit, t.v.phase, gain);
  // The whole pass takes a moment to compute, so it follows after the sliders settle.
  const [track, setTrack] = useState<number[]>([]);
  const key = JSON.stringify([orbit, t.v.beam]);
  useEffect(() => {
    const w = setTimeout(() => setTrack(orbitTrack(orbit, gain)), 120);
    return () => clearTimeout(w);
  }, [key]);
  useEffect(() => {
    if (!flying) return;
    let phase = t.v.phase;
    const w = setInterval(() => {
      phase = (phase + 1) % 360;
      t.set({ phase });
    }, 100);
    return () => clearInterval(w);
  }, [flying]);
  const main = here.shares.indexOf(Math.max(...here.shares));
  const stats: Stat[] = useMemo(() => [
    { label: 'Antenna temperature', value: num(here.kelvin) + ' K' },
    { label: 'Mostly', value: SURFACES[main], note: num(100 * here.shares[main], 0) + '% of the signal' },
    { label: 'Footprint', value: num(footprint(t.v.altitude, t.v.beam), 0) + ' km', note: 'half-power width on flat ground' },
    { label: 'Below the satellite', value: `${num(Math.abs(here.lat))}° ${here.lat >= 0 ? 'N' : 'S'}, ${num(Math.abs(here.lon))}° ${here.lon >= 0 ? 'E' : 'W'}` },
  ], [t.v]);
  return (
    <Tool id="orbit" stats={stats} query={t.query} onReset={() => { setFlying(false); t.reset(); }}
      table={() => ({ columns: ['orbit_position_deg', 'latitude_deg', 'longitude_deg', 'antenna_K'], rows: range(73, (i) => { const q = footprintMix(orbit, i * 5, gain); return [i * 5, q.lat, q.lon, q.kelvin]; }) })}
      limits={<p>A map with a few dozen corners per continent and one temperature for each surface: {SURFACES.map((s, i) => `${s.toLowerCase()} ${SURFACE_KELVIN[i]} K`).join(', ')}. The Earth does not turn under the satellite, there is no atmosphere, and the beam is a smooth bell shape pointing straight down.</p>}
      controls={
        <>
          <button type="button" class="button" disabled={still} aria-pressed={flying} onClick={() => setFlying(!flying)}>{flying ? 'Pause the pass' : 'Fly the pass'}</button>
          {still && <p class="hint">Animation is paused in the menu.</p>}
          {t.fields('phase', 'beam', 'altitude', 'inclination', 'node')}
        </>
      }>
      <div class="split">
        <Globe orbit={orbit} phase={t.v.phase} beam={t.v.beam} />
        <section>
          <h2>What the beam collects</h2>
          <Bars max={1} items={SURFACES.map((name, i) => ({ name, value: here.shares[i], text: `${num(100 * here.shares[i])}%`, color: LAND_COLORS[i] }))} />
        </section>
      </div>
      <Chart title="One trip around the Earth" alt="Antenna temperature along one orbit." height={240} x={{ label: 'Position along the orbit (°)', min: 0, max: 360, ticks: [0, 90, 180, 270, 360] }} y={{ label: 'Antenna temperature (K)', min: 100, max: 300 }}
        series={[{ name: 'Antenna temperature', points: track.map((k, i) => [i * 5, k]) }, { name: 'Now', kind: 'dots', points: [[t.v.phase, here.kelvin]] }]}
        onPick={(phase) => t.set({ phase })} />
    </Tool>
  );
}
