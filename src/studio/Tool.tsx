import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { TOOL_GROUPS, tools } from '../content/tools';
import { stops } from '../content/trips';
import { copyText, download, toCsv, type Table } from '../lib/files';
import { href, replaceQuery, useRoute } from '../lib/router';
import { getStore, setStore } from '../lib/store';
import { Dialog, useNotice, usePage } from '../ui/common';
import { Segmented, Select, Slider, Stats, Toggle, type Stat } from '../ui/controls';
import { decode, defaultsOf, encode, type Schema, type Values } from './settings';

/** Settings of a tool, read from the address and written back to it. */
export function useSettings<S extends Schema>(schema: S) {
  const route = useRoute();
  const [values, setValues] = useState(() => decode(schema, route.query));
  const from = useRef(route.query.get('from'));
  useEffect(() => {
    const t = setTimeout(() => {
      const q = encode(schema, values);
      if (from.current) q.set('from', from.current);
      replaceQuery(q);
    }, 150);
    return () => clearTimeout(t);
  }, [values]);
  const set = (change: Partial<Values<S>>) => setValues((v) => ({ ...v, ...change }));

  /** The control for one setting. */
  const field = (key: keyof S & string) => {
    const s = schema[key];
    const v = values[key];
    const update = (x: unknown) => set({ [key]: x } as Partial<Values<S>>);
    switch (s.kind) {
      case 'range':
        return <Slider key={key} label={s.label} value={v as number} min={s.min} max={s.max} step={s.step} unit={s.unit} hint={s.hint} onInput={update} />;
      case 'flag':
        return <Toggle key={key} label={s.label} checked={v as boolean} hint={s.hint} onChange={update} />;
      case 'choice': {
        const options = s.options.map((o, i) => [i, o] as const);
        const short = s.options.length <= 3 && s.options.join('').length <= 26;
        return short
          ? <Segmented key={key} label={s.label} value={v as number} options={options} onChange={update} />
          : <Select key={key} label={s.label} value={v as number} options={options} hint={s.hint} onChange={update} />;
      }
      case 'text':
        return null;
    }
  };
  return { v: values, set, field, fields: (...keys: (keyof S & string)[]) => keys.map(field), reset: () => setValues(defaultsOf(schema)), query: () => encode(schema, values).toString() };
}

/** Frame shared by every tool: the question, the controls, the results and the ways to keep them. */
export function Tool(p: {
  id: string;
  controls: ComponentChildren;
  children: ComponentChildren;
  stats?: Stat[];
  table?: () => Table;
  query: () => string;
  onReset: () => void;
  /** What the model leaves out. */
  limits: ComponentChildren;
  /** Files opened here are not part of the link. */
  hasFile?: boolean;
}) {
  const tool = tools.find((t) => t.id === p.id)!;
  usePage(tool.name);
  const route = useRoute();
  const from = stops.find((s) => s.id === route.query.get('from'));
  const [notice, setNotice] = useNotice();
  const [saving, setSaving] = useState(false);
  const trip = stops.find((s) => s.id === tool.trip)!;
  const index = tools.indexOf(tool);
  return (
    <article class="wide tool">
      <div class="crumbs">
        <span><a href={href.studio}>Studio</a> / {TOOL_GROUPS[tool.group][0]}</span>
        {from && <a class="back" href={href.trip(from.id)}>← Back to the trip: {from.name}</a>}
      </div>
      <h1 tabIndex={-1}>{tool.name}</h1>
      <p class="lead">{tool.question}</p>
      <div class="tool-bar">
        <button type="button" class="button" onClick={() => setSaving(true)}>Save to notebook</button>
        <button type="button" class="button" onClick={async () => {
          const q = p.query();
          const ok = await copyText(location.href.split('#')[0] + href.tool(p.id, q));
          setNotice(ok ? `Link copied. It opens this tool with these settings${p.hasFile ? ', but without your file' : ''}.` : 'The browser did not allow copying. The address bar holds the same link.');
        }}>Copy link</button>
        {p.table && <button type="button" class="button" onClick={() => { download(`${p.id}.csv`, toCsv(p.table!()), 'text/csv'); setNotice('CSV saved to your downloads.'); }}>Download CSV</button>}
        <button type="button" class="button" onClick={p.onReset}>Reset</button>
        <span role="status" class="small">{notice}</span>
      </div>
      <p class="try"><b>Try this:</b> {tool.tryThis}</p>
      <div class="tool-grid">
        <div class="results">
          {p.stats && <Stats items={p.stats} />}
          {p.children}
        </div>
        <aside class="panel" aria-label="Controls">{p.controls}</aside>
      </div>
      <details class="deeper">
        <summary>What this model leaves out</summary>
        <div>{p.limits}</div>
      </details>
      <nav class="pager" aria-label="Tools">
        <a class="button" href={href.trip(trip.id)}>The idea behind it: {trip.name}</a>
        {tools[index + 1] && <a class="button" href={href.tool(tools[index + 1].id)}>Next tool: {tools[index + 1].name} →</a>}
      </nav>
      {saving && <SaveDialog tool={p.id} name={tool.name} query={p.query()} stats={p.stats ?? []} table={p.table} hasFile={!!p.hasFile} onClose={(ok) => { setSaving(false); if (ok) setNotice('Saved. Open the notebook from the top bar.'); }} />}
    </article>
  );
}

const MAX_SAVED_ROWS = 500;

function SaveDialog(p: { tool: string; name: string; query: string; stats: Stat[]; table?: () => Table; hasFile: boolean; onClose: (saved: boolean) => void }) {
  const [title, setTitle] = useState(p.name);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const save = () => {
    const t = p.table?.();
    const numeric = t && t.rows.every((r) => r.every((v) => typeof v === 'number' || v === null)) ? t : undefined;
    const ok = setStore({
      notebook: [
        {
          id: `${Date.now().toString(36)}-${getStore().notebook.length}`,
          at: new Date().toISOString(),
          tool: p.tool,
          toolName: p.name,
          title: title.trim() || p.name,
          note: note.trim(),
          query: p.query,
          results: p.stats.map((s) => [s.label, s.value]),
          table: numeric && { columns: numeric.columns, rows: numeric.rows.slice(0, MAX_SAVED_ROWS).map((r) => r.map((v) => (v === null ? NaN : Number(v)))) },
        },
        ...getStore().notebook,
      ],
    });
    if (ok) p.onClose(true);
    else setError('This browser’s storage is full. Export and delete older notebook entries, then try again.');
  };
  return (
    <Dialog title="Save to notebook" onClose={() => p.onClose(false)}>
      <form onSubmit={(e) => { e.preventDefault(); save(); }}>
        <label class="field">Title<input type="text" value={title} maxLength={120} onInput={(e) => setTitle(e.currentTarget.value)} /></label>
        <label class="field">What did you see, and what do you make of it?<textarea rows={4} value={note} maxLength={4000} onInput={(e) => setNote(e.currentTarget.value)} /></label>
        <p class="small">Saved with your settings and results, in this browser only.{p.hasFile ? ' The file you opened is not saved with it.' : ''}</p>
        {error && <p class="error" role="alert">{error}</p>}
        <button type="submit" class="button primary">Save</button>
      </form>
    </Dialog>
  );
}

/** Message about a file that could not be read, or the file in use. */
export function FileStatus(p: { name: string | null; error: string; onClear: () => void }) {
  return (
    <>
      {p.error && <p class="error" role="alert">{p.error}</p>}
      {p.name && <p class="hint">Using {p.name}. <button type="button" class="link" onClick={p.onClear}>Back to the example</button></p>}
    </>
  );
}
