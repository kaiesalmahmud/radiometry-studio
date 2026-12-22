import { TOOL_GROUPS, tools } from '../content/tools';
import { href } from '../lib/router';
import { useStore } from '../lib/store';
import { usePage } from '../ui/common';

export function StudioIndex() {
  usePage('Studio');
  const notes = useStore().notebook.length;
  const [first, ...rest] = tools;
  return (
    <div class="wide">
      <h1 tabIndex={-1}>Studio</h1>
      <p class="lead">Full instruments and models for your own questions. Every tool opens with a working example, keeps its settings in the address so you can share them, and saves to your notebook.</p>
      <a class="feature" href={href.tool(first.id)}>
        <span><strong>{first.name}</strong><span>{first.question}</span></span>
        <span class="button primary">Open the bench →</span>
      </a>
      <div class="tool-groups">
        {TOOL_GROUPS.map(([name, text], g) => {
          const list = rest.filter((t) => t.group === g);
          return (
            <section key={name}>
              <div><h2>{name}</h2><p>{text}</p></div>
              <ul>
                {list.map((t) => (
                  <li key={t.id}><a href={href.tool(t.id)}><strong>{t.name}{t.level && <em class="level">{t.level}</em>}</strong><span>{t.question}</span></a></li>
                ))}
              </ul>
            </section>
          );
        })}
        <section>
          <div><h2>Keep</h2><p>What you saved from the tools.</p></div>
          <ul><li><a href={href.notebook}><strong>Notebook</strong><span>{notes ? `${notes} saved ${notes === 1 ? 'entry' : 'entries'}. Reopen, export or print them.` : 'Save a result from any tool and it appears here.'}</span></a></li></ul>
        </section>
      </div>
    </div>
  );
}
