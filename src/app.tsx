import type { FunctionComponent } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { lessons } from './content/lessons';
import { tools } from './content/tools';
import { stops } from './content/trips';
import { href, useRoute, type Route } from './lib/router';
import { FirstTrip } from './pages/FirstTrip';
import { Journey } from './pages/Journey';
import { LessonIndex, LessonPage } from './pages/Lessons';
import { Notebook } from './pages/Notebook';
import { StudioIndex } from './pages/Studio';
import { TripPage } from './pages/Trip';
import { Antenna } from './studio/Antenna';
import { Bench } from './studio/Bench';
import { Compare } from './studio/Compare';
import { Equations } from './studio/Equations';
import { FlightTool } from './studio/FlightTool';
import { FourState } from './studio/FourState';
import { OrbitTool } from './studio/OrbitTool';
import { Receiver } from './studio/Receiver';
import { Recording } from './studio/Recording';
import { Retrieval } from './studio/Retrieval';
import { Rfi } from './studio/Rfi';
import { SceneTool } from './studio/SceneTool';
import { SignalTool } from './studio/SignalTool';
import { usePage } from './ui/common';
import { Guide, Search, useDisplaySettings } from './ui/dialogs';

const TOOLS: Record<string, FunctionComponent> = {
  bench: Bench, fourstate: FourState, receiver: Receiver, antenna: Antenna, scene: SceneTool, orbit: OrbitTool, signal: SignalTool,
  rfi: Rfi, flight: FlightTool, recording: Recording, retrieval: Retrieval, compare: Compare, equations: Equations,
};

function NotFound() {
  usePage('Page not found');
  return (
    <div class="wide">
      <h1 tabIndex={-1}>There is no page at this address</h1>
      <p class="lead">The link may be from an older version.</p>
      <a class="button primary" href={href.home}>Go to the journey</a>
    </div>
  );
}

function Page({ route }: { route: Route }) {
  const [section, id] = route.path;
  if (!section) return <Journey />;
  if (section === 'trip' && id === 'first') return <FirstTrip />;
  if (section === 'trip' && stops.some((s) => s.id === id)) return <TripPage id={id} />;
  if (section === 'lessons') return <LessonIndex />;
  if (section === 'lesson' && lessons.some((l) => l.id === id)) return <LessonPage id={id} from={route.query.get('from')} />;
  if (section === 'studio' && !id) return <StudioIndex />;
  if (section === 'studio' && tools.some((t) => t.id === id)) {
    const Tool = TOOLS[id];
    return <Tool />;
  }
  if (section === 'notebook') return <Notebook />;
  return <NotFound />;
}

export function App() {
  const route = useRoute();
  const [open, setOpen] = useState<'search' | 'guide' | null>(null);
  useDisplaySettings();
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen('search');
      }
    };
    addEventListener('keydown', f);
    return () => removeEventListener('keydown', f);
  }, []);
  const part = { trip: 'journey', lesson: 'lessons', lessons: 'lessons', studio: 'studio', notebook: 'studio' }[route.path[0]] ?? 'journey';
  const link = (name: string, to: string, text: string) => <a href={to} aria-current={part === name ? 'page' : undefined}>{text}</a>;
  return (
    <>
      <a class="skip" href="#main" onClick={(e) => { e.preventDefault(); document.querySelector<HTMLElement>('main')?.focus(); }}>Skip to the content</a>
      <header class="top">
        <a class="brand" href={href.home} aria-label="Radiometry Studio, home">
          <svg viewBox="0 0 36 36" width="30" height="30" aria-hidden="true"><path class="dish" d="M3 11L25 33Q3 33 3 11Z" /><path d="M11 25L20 16M20 9Q27 9 27 16M20 3Q33 3 33 16" /><circle cx="20" cy="16" r="2.5" /></svg>
          <span>Radiometry Studio</span>
        </a>
        <nav aria-label="Main">{link('journey', href.home, 'Journey')}{link('lessons', href.lessons, 'Lessons')}{link('studio', href.studio, 'Studio')}</nav>
        <div class="top-buttons">
          <button type="button" onClick={() => setOpen('search')} aria-label="Search and glossary" title="Search and glossary (Ctrl+K)"><svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.5 15.5L21 21" /></svg></button>
          <button type="button" onClick={() => setOpen('guide')} aria-label="Guide and settings" title="Guide and settings"><svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true"><path d="M4 7h9M19 7h1M4 17h1M11 17h9" /><circle cx="16" cy="7" r="2.6" /><circle cx="8" cy="17" r="2.6" /></svg></button>
        </div>
      </header>
      <main id="main" tabIndex={-1}><Page key={route.key} route={route} /></main>
      <footer class="foot">
        <span>Radiometry Studio 60. Works offline; nothing you do here leaves your browser.</span>
        <a href={href.notebook}>Notebook</a>
        <a href="https://github.com/kaiesalmahmud/radiometry-studio">Source code</a>
      </footer>
      {open === 'search' && <Search onClose={() => setOpen(null)} />}
      {open === 'guide' && <Guide onClose={() => setOpen(null)} />}
    </>
  );
}
