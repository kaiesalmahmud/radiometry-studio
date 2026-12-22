import { useEffect, useState } from 'preact/hooks';

/** Everything the app remembers, kept in this browser only. */

export interface Progress {
  value?: number;
  done?: boolean;
}
export interface NotebookEntry {
  id: string;
  /** ISO date. */
  at: string;
  tool: string;
  toolName: string;
  title: string;
  note: string;
  /** Settings as an address query, so the entry can be opened again. */
  query: string;
  results: [name: string, value: string][];
  table?: { columns: string[]; rows: number[][] };
}
export interface Saved {
  version: 1;
  trips: Record<string, Progress>;
  lessons: Record<string, Progress>;
  practice: Record<string, boolean>;
  bench: Record<string, { error: number; found: boolean }>;
  firstTrip: { step: number; wet: boolean; mix: number; gain: number; radio: boolean };
  notebook: NotebookEntry[];
  theme: 'auto' | 'light' | 'dark';
  still: boolean;
}

export const KEY = 'radiometry-studio';
export const FIRST_TRIP_START: Saved['firstTrip'] = { step: 0, wet: false, mix: 0, gain: 10, radio: false };

export const emptyState = (): Saved => ({
  version: 1,
  trips: {},
  lessons: {},
  practice: {},
  bench: {},
  firstTrip: { ...FIRST_TRIP_START },
  notebook: [],
  theme: 'auto',
  still: false,
});

const isObject = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);

const isNumber = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const entries = (x: unknown) => (isObject(x) ? Object.entries(x) : []);

/** Accept only the parts of a saved state that have the right shape. */
export function readState(text: string | null): Saved {
  const s = emptyState();
  if (!text) return s;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return s;
  }
  if (!isObject(raw)) return s;
  for (const k of ['trips', 'lessons'] as const)
    for (const [id, p] of entries(raw[k]))
      if (isObject(p)) s[k][id] = { ...(p.done === true && { done: true }), ...(isNumber(p.value) && { value: p.value }) };
  for (const [id, right] of entries(raw.practice)) if (right === true) s.practice[id] = true;
  for (const [id, b] of entries(raw.bench)) if (isObject(b) && isNumber(b.error)) s.bench[id] = { error: b.error, found: b.found === true };
  if (isObject(raw.firstTrip))
    for (const [k, v] of Object.entries(FIRST_TRIP_START)) {
      const saved = raw.firstTrip[k];
      if (typeof saved === typeof v && (typeof saved !== 'number' || Number.isFinite(saved))) Object.assign(s.firstTrip, { [k]: saved });
    }
  if (Array.isArray(raw.notebook)) s.notebook = raw.notebook.filter(isEntry);
  if (raw.theme === 'light' || raw.theme === 'dark') s.theme = raw.theme;
  s.still = raw.still === true;
  return s;
}

export function isEntry(x: unknown): x is NotebookEntry {
  return (
    isObject(x) &&
    ['id', 'at', 'tool', 'toolName', 'title', 'note', 'query'].every((k) => typeof x[k] === 'string') &&
    Array.isArray(x.results) &&
    x.results.every((r) => Array.isArray(r) && r.length === 2 && r.every((v) => typeof v === 'string')) &&
    (x.table === undefined ||
      (isObject(x.table) &&
        Array.isArray(x.table.columns) &&
        Array.isArray(x.table.rows) &&
        x.table.rows.every((r) => Array.isArray(r))))
  );
}

// Trip order in versions 43 to 59, used only to read progress saved by them.
const ORDER_53 = [
  'thermal-emission', 'microwave-signals', 'units-and-decibels', 'what-noise-is', 'parts-of-a-radiometer',
  'loss-before-the-amplifier', 'radiometer-equation', 'spectrum-sharing', 'measure-your-receiver',
  'calibrate-in-the-field', 'detector-linear', 'stability', 'dicke-switching', 'sky-as-a-cold-load',
  'earth-from-orbit', 'through-the-canopy', 'soil-moisture',
];
const ORDER_43 = [
  'thermal-emission', 'microwave-signals', 'earth-from-orbit', 'through-the-canopy', 'dicke-switching',
  'spectrum-sharing', 'soil-moisture', 'measure-your-receiver', 'calibrate-in-the-field',
];
const ORDER_52 = [
  ...ORDER_43.slice(0, 7), 'units-and-decibels', 'what-noise-is', 'parts-of-a-radiometer', 'loss-before-the-amplifier',
  'radiometer-equation', 'measure-your-receiver', 'calibrate-in-the-field', 'detector-linear', 'stability', 'sky-as-a-cold-load',
];

/** Build a state from the progress of the previous app. The old entries are left in place. */
export function migrate(read: (key: string) => string | null, lessonIds: readonly string[]): Saved {
  const s = emptyState();
  const parse = (key: string): any => {
    try {
      return JSON.parse(read(key) ?? 'null');
    } catch {
      return null;
    }
  };
  const order = parse('rs6-trailmap53') ? ORDER_53 : parse('rs6-trailmap52') ? ORDER_52 : ORDER_43;
  const trail = parse('rs6-trail43');
  const tripId = (i: number) => (i === -1 ? 'first' : order[i]);
  if (Array.isArray(trail?.done))
    for (const i of trail.done) if (tripId(i)) s.trips[tripId(i)] = { done: true };
  if (isObject(trail?.values))
    for (const [i, v] of Object.entries(trail.values)) {
      const id = order[Number(i)];
      if (id && typeof v === 'number' && Number.isFinite(v)) s.trips[id] = { ...s.trips[id], value: v };
    }
  const guide = parse('rs-guide41');
  if (Array.isArray(guide?.done))
    for (const i of guide.done) if (lessonIds[i]) s.lessons[lessonIds[i]] = { done: true };
  return s;
}

let state = emptyState();
const listeners = new Set<() => void>();

export function loadStore(lessonIds: readonly string[]) {
  try {
    const text = localStorage.getItem(KEY);
    state = text ? readState(text) : migrate((k) => localStorage.getItem(k), lessonIds);
  } catch {
    state = emptyState();
  }
}

export const getStore = () => state;

/** Returns false when the browser refuses to save, for example because its storage is full. */
export function setStore(change: Partial<Saved>): boolean {
  const before = state;
  state = { ...state, ...change };
  let ok = true;
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    ok = false;
    if (change.notebook) state = { ...state, notebook: before.notebook };
  }
  listeners.forEach((f) => f());
  return ok;
}

export function useStore(): Saved {
  const [, update] = useState(0);
  useEffect(() => {
    const f = () => update((n) => n + 1);
    listeners.add(f);
    return () => void listeners.delete(f);
  }, []);
  return state;
}

export function markProgress(kind: 'trips' | 'lessons', id: string, change: Progress) {
  setStore({ [kind]: { ...state[kind], [id]: { ...state[kind][id], ...change } } });
}

/** Clears learning progress. The notebook and the display settings stay. */
export function clearProgress() {
  const { trips, lessons, practice, bench, firstTrip } = emptyState();
  setStore({ trips, lessons, practice, bench, firstTrip });
}
