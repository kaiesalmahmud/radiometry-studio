import { useState } from 'preact/hooks';
import { tools } from '../content/tools';
import { download, toCsv } from '../lib/files';
import { mergeNotebook, toJupyter } from '../lib/notebook';
import { href } from '../lib/router';
import { getStore, setStore, useStore, type NotebookEntry } from '../lib/store';
import { useNotice, usePage } from '../ui/common';
import { FileButton } from '../ui/controls';

const OLD_KEY = 'rs6-journal';

export function Notebook() {
  usePage('Notebook');
  const { notebook } = useStore();
  const [notice, setNotice] = useNotice();
  const [error, setError] = useState('');
  let old: string | null = null;
  try {
    old = localStorage.getItem(OLD_KEY);
    if (old && !(JSON.parse(old)?.length > 0)) old = null;
  } catch {
    old = null;
  }
  return (
    <div class="wide">
      <h1 tabIndex={-1}>Notebook</h1>
      <p class="lead">Results you saved from the Studio, with your notes and the settings that made them. They live in this browser only, so export a copy of anything you want to keep.</p>
      <div class="tool-bar">
        <button type="button" class="button" disabled={!notebook.length} onClick={() => download('radiometry-notebook.json', JSON.stringify({ notebook }, null, 1), 'application/json')}>Export</button>
        <button type="button" class="button" disabled={!notebook.length} onClick={() => download('radiometry-notebook.ipynb', JSON.stringify(toJupyter(notebook), null, 1), 'application/x-ipynb+json')}>Export for Jupyter</button>
        <button type="button" class="button" disabled={!notebook.length} onClick={() => print()}>Print</button>
        <FileButton label="Import" accept=".json" onError={setError} onFile={async (f) => {
          const r = mergeNotebook(getStore().notebook, await f.text());
          if (!setStore({ notebook: r.notebook })) throw Error('This browser’s storage is full. Nothing was imported.');
          setError('');
          setNotice(r.added ? `${r.added} ${r.added === 1 ? 'entry' : 'entries'} added.` : 'Everything in that file was already here.');
        }} />
        <span class="small" role="status">{notice}</span>
      </div>
      {error && <p class="error" role="alert">{error}</p>}
      {old && <p class="hint">You have runs saved by the previous version of the Studio. The new notebook cannot reopen them, but you can <button type="button" class="link" onClick={() => download('radiometry-old-runs.json', old, 'application/json')}>download them</button>.</p>}
      {notebook.length === 0 ? (
        <div class="empty"><h2>Nothing here yet</h2><p>Open a tool, find something worth keeping and press “Save to notebook”.</p><a class="button primary" href={href.studio}>Go to the Studio →</a></div>
      ) : (
        <div class="entries">{notebook.map((e) => <Entry key={e.id} e={e} />)}</div>
      )}
    </div>
  );
}

function Entry({ e }: { e: NotebookEntry }) {
  const [sure, setSure] = useState(false);
  const known = tools.some((t) => t.id === e.tool);
  const change = (part: Partial<NotebookEntry>) => setStore({ notebook: getStore().notebook.map((x) => (x.id === e.id ? { ...x, ...part } : x)) });
  return (
    <article class="card entry">
      <h2>{e.title}</h2>
      <p class="small">{e.toolName} · {new Date(e.at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</p>
      <label class="field"><span class="field-label">Notes</span><textarea rows={2} value={e.note} onChange={(ev) => change({ note: ev.currentTarget.value })} /></label>
      <dl class="stats small-stats">{e.results.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <div class="button-row">
        {known && <a class="button" href={href.tool(e.tool, e.query)}>Open with these settings</a>}
        {e.table && <button type="button" class="button" onClick={() => download(`${e.tool}.csv`, toCsv(e.table!), 'text/csv')}>CSV</button>}
        {sure
          ? <span role="alert">Delete this entry? <button type="button" class="link danger" onClick={() => setStore({ notebook: getStore().notebook.filter((x) => x.id !== e.id) })}>Yes, delete</button> <button type="button" class="link" onClick={() => setSure(false)}>Keep it</button></span>
          : <button type="button" class="link" onClick={() => setSure(true)}>Delete</button>}
      </div>
    </article>
  );
}
