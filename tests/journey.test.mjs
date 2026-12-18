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
