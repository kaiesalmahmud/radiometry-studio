// Loads the physics functions out of index.html so they can be tested in Node
// without a browser. Each function is copied by name from the main script.
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const here = new URL('../index.html', import.meta.url);
export const html = readFileSync(here, 'utf8');

const start = html.indexOf("<script>'use strict';");
const main = html.slice(start, html.lastIndexOf('</script>'));

// Source of the LAST top-level declaration of a function (later versions override earlier ones).
export function functionSource(name, src = main) {
  const re = new RegExp('(^|[\\n;}])function ' + name + '\\(', 'g');
  let at = -1, m;
  while ((m = re.exec(src))) at = m.index + m[1].length;
  if (at < 0) throw Error('function not found: ' + name);
  let depth = 0, i = src.indexOf('{', at);
  for (; i < src.length; i++) {
    const c = src[i];
    if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return src.slice(at, i + 1);
  }
  throw Error('unbalanced braces in ' + name);
}

// The shared helper line (sqrt, arr, avg, eta, dbm, D, ...).
function helperLine() {
  const line = start => { const i = main.indexOf(start); return main.slice(i, main.indexOf('\n', i)); };
  return line('const $=s=>') + '\n' + line('const INSTRUMENT=');
}

// One-line top-level constant, such as const rack51=[...].
export function constSource(name, src = main) {
  const i = src.indexOf('\nconst ' + name + '=');
  if (i < 0) throw Error('constant not found: ' + name);
  return src.slice(i + 1, src.indexOf('\n', i + 1));
}

export function loadPhysics(names, consts = []) {
  const code = [helperLine(), ...consts.map(n => constSource(n)), ...names.map(n => functionSource(n))].join('\n') +
    '\n;globalThis.__out={' + ['eta', 'dbm', 'D', 'INSTRUMENT', ...consts, ...names].join(',') + '};';
  const ctx = {Math, Number, Array, Object, Error, document: {}, globalThis: {}};
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  return ctx.__out;
}

// The 16 guided lessons are stored as a second HTML document in the courseText string.
export function lessons() {
  const i = main.indexOf('const courseText=');
  const j = main.indexOf('\n', i);
  const course = vm.runInNewContext(main.slice(i + 'const courseText='.length, j).replace(/;\s*$/, ''));
  const k = course.indexOf('const lessons=[];');
  const end = course.indexOf('\nconst essays=', k);
  const out = [];
  const teach = (question, story, worked, read, controls, idx, target, task, answer, quiz, choices, key, reason, bridge) =>
    out.push({question, story, worked, task, answer, quiz, choices: choices.split('|'), key, reason});
  vm.runInNewContext(course.slice(course.indexOf('\nteach(', k), end), {teach});
  return out;
}
