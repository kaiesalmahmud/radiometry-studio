import { useEffect, useState } from 'preact/hooks';

/** Pages live in the part of the address after "#", so the app works from a file and the Back button works. */
export interface Route {
  path: string[];
  query: URLSearchParams;
  /** Changes on every navigation, but not when a tool updates its own settings in the address. */
  key: number;
}

let count = 0;
const listeners = new Set<() => void>();

/** A damaged address leads to the "no page here" message, not to an error. */
const decodePart = (part: string) => {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
};

function parse(): Route {
  const [path, query = ''] = location.hash.replace(/^#\/?/, '').split('?');
  return { path: path.split('/').filter(Boolean).map(decodePart), query: new URLSearchParams(query), key: count };
}

let current: Route = typeof location === 'undefined' ? { path: [], query: new URLSearchParams(), key: 0 } : parse();

if (typeof window !== 'undefined')
  window.addEventListener('hashchange', () => {
    count++;
    current = parse();
    listeners.forEach((f) => f());
  });

export function useRoute(): Route {
  const [, update] = useState(0);
  const shown = current;
  useEffect(() => {
    const f = () => update((n) => n + 1);
    listeners.add(f);
    // The address may have changed between the first drawing and this line.
    if (current !== shown) f();
    return () => void listeners.delete(f);
  }, []);
  return current;
}

export const go = (href: string) => {
  location.hash = href.replace(/^#/, '');
};

/** Rewrite the settings in the address without adding a step to the browser history. */
export function replaceQuery(query: URLSearchParams) {
  const path = location.hash.split('?')[0] || '#/';
  const text = query.toString();
  history.replaceState(history.state, '', path + (text ? '?' + text : ''));
  current = { ...current, query };
}

export const href = {
  home: '#/',
  trip: (id: string) => `#/trip/${id}`,
  lessons: '#/lessons',
  lesson: (id: string) => `#/lesson/${id}`,
  studio: '#/studio',
  tool: (id: string, query = '') => `#/studio/${id}${query ? '?' + query : ''}`,
  notebook: '#/notebook',
};
