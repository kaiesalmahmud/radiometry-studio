// The learning journey: every field trip sits in exactly one chapter, and the
// removed Studio tools are gone from the menus.
import test from 'node:test';
import assert from 'node:assert/strict';
import {html} from './load.mjs';

const trips = [...html.matchAll(/trips43\.push\(\{\s*name:'([^']+)'/g)].map(m => m[1]);
const chapterBlock = html.slice(html.indexOf('const chapters53=['), html.indexOf('const chapter53='));
const inChapters = [...chapterBlock.matchAll(/\[([^\[\]]*)\]\]/g)].flatMap(m => [...m[1].matchAll(/'([^']+)'/g)].map(x => x[1]));

test('every field trip is in exactly one chapter', () => {
  assert.equal(trips.length, 17);
  assert.deepEqual([...inChapters].sort(), [...trips].sort());
});

test('removed Studio tools are not in the menus', () => {
  assert.ok(html.includes("['Academy',0,[-1,12,14]]"));
  for (const name of ['tutorView', 'instructorView', 'view19', 'view29'])
    assert.ok(!html.includes('function ' + name + '('), name);
});

test('in-page links do not use the external-link arrow', () => {
  for (const s of ['Full Studio ↗', 'Guided lesson · ${a.lesson} ↗', 'Browse all workspaces ↗'])
    assert.ok(!html.includes(s), s);
});

test('one bar and one index: 16 lessons and every Studio group', async () => {
  const vm = await import('node:vm');
  const i = html.indexOf('const courseText='), j = html.indexOf('\n', i);
  const courseText = vm.runInNewContext(html.slice(i + 17, j).replace(/;\s*$/, ''));
  const line = html.slice(html.indexOf('const lessonText54='), html.indexOf('\n', html.indexOf('const lessonText54=')));
  const lessons = vm.runInNewContext(line + ';lessonText54', {courseText});
  assert.equal(lessons.length, 16);
  for (const [name, q] of lessons) assert.ok(name && q && q.endsWith('?'), name + ': ' + q);
  assert.ok(html.includes('<div id="bar54">'));
  assert.ok(html.includes('#trail41 .gbar{display:none!important}'));
  for (const g of ['Reference', 'Laboratory', 'Simulator', 'Research', 'Projects']) assert.ok(html.includes("['" + g + "',"), g);
});
