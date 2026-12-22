import { isEntry, type NotebookEntry } from './store';

/** Notebook entries as a Jupyter notebook that holds the saved tables and plots them. */
export function toJupyter(entries: readonly NotebookEntry[]) {
  const lines = (s: string) => s.split('\n').map((l, i, a) => (i < a.length - 1 ? l + '\n' : l));
  const markdown = (s: string) => ({ cell_type: 'markdown', metadata: {}, source: lines(s) });
  const code = (s: string) => ({ cell_type: 'code', metadata: {}, execution_count: null, outputs: [], source: lines(s) });
  const python = (v: unknown) => JSON.stringify(v).replace(/\bnull\b/g, 'float("nan")');
  const cells = entries.flatMap((e) => {
    const settings = Object.fromEntries(new URLSearchParams(e.query));
    const head = markdown(
      [`## ${e.title}`, `${e.toolName}, ${e.at.slice(0, 10)}`, e.note, ...e.results.map(([k, v]) => `- ${k}: ${v}`)].filter(Boolean).join('\n\n'),
    );
    if (!e.table) return [head];
    return [
      head,
      code(
        [
          `settings = ${JSON.stringify(settings)}`,
          `columns = ${JSON.stringify(e.table.columns)}`,
          `rows = np.array(${python(e.table.rows)}, dtype=float)`,
          'plt.plot(rows[:, 0], rows[:, 1:])',
          'plt.xlabel(columns[0]); plt.legend(columns[1:]); plt.show()',
        ].join('\n'),
      ),
    ];
  });
  return {
    nbformat: 4,
    nbformat_minor: 4,
    metadata: { kernelspec: { name: 'python3', display_name: 'Python 3', language: 'python' }, language_info: { name: 'python' } },
    cells: [markdown('# Radiometry Studio notebook\n\nSimulated results unless an entry says it used a file.'), code('import numpy as np\nimport matplotlib.pyplot as plt'), ...cells],
  };
}

/** Read an exported notebook and add the entries that are not here yet. */
export function mergeNotebook(current: readonly NotebookEntry[], text: string): { notebook: NotebookEntry[]; added: number } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw Error('This is not a notebook file. Choose a .json file exported from this page.');
  }
  const list = Array.isArray(raw) ? raw : (raw as { notebook?: unknown } | null)?.notebook;
  if (!Array.isArray(list) || !list.every(isEntry)) throw Error('This file does not hold notebook entries exported from this page.');
  const known = new Set(current.map((e) => e.id));
  const fresh = list.filter((e) => !known.has(e.id));
  return { notebook: [...current, ...fresh].sort((a, b) => b.at.localeCompare(a.at)), added: fresh.length };
}
