import '@fontsource/source-serif-4/latin-600.css';
import { render } from 'preact';
import { App } from './app';
import { lessons } from './content/lessons';
import { loadStore } from './lib/store';
import './styles.css';

loadStore(lessons.map((l) => l.id));
render(<App />, document.getElementById('app')!);
