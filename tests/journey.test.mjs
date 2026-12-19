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
  const flow = html.slice(html.indexOf('const flow55='), html.indexOf('\n', html.indexOf('const flow55=')));
  const ids = [...flow.matchAll(/\[([-\d,]+)\]\]/g)].flatMap(m => m[1].split(',').map(Number));
  const expected = [12, 14, 23, 9, 15, 17, 24, 4, 8, 16, 1, 3, 10, 18, 11, 25, 2, 26, 27, 28, 13, 21, 30, 22, 5, 20];
  assert.deepEqual([...ids].sort((a, b) => a - b), [...expected].sort((a, b) => a - b), 'every Studio tool listed once');
});

test('the five older tool layouts are gone', () => {
  for (const name of ['older55', 'function labPanel', 'function labPaint', 'function sceneView', 'function design(', 'function challenge(']) assert.ok(!html.includes(name), name);
  const zones = html.slice(html.indexOf('const zones32='), html.indexOf('\n', html.indexOf('const zones32=')));
  assert.deepEqual(zones.match(/-\d+/g), ['-1'], 'only All lessons keeps a negative id');
  assert.ok(html.includes("nav=(i,j=0)=>i>=1&&i<=6?map43('studio')"), 'old page links land on the Studio list');
});

test('journey map, lessons and Studio are separate pages', () => {
  const map = html.slice(html.indexOf('function map43(part){'), html.indexOf('\nfunction', html.indexOf('function map43(part){') + 10));
  assert.ok(map.includes("part==='lessons'?lessonIndex54():part==='studio'?toolIndex54():journey56()"), 'map43 renders one part');
  assert.ok(!map.includes('scrollIntoView'), 'no scrolling to a part of one long page');
  assert.ok(html.includes('function step56(k)') && html.includes('class="rail56"'), 'Studio shows one step at a time');
});

test('trip checks have three options, varied answer order and feedback for each wrong answer', () => {
  const rows = [...html.matchAll(/opts:\[([^\]]*)\],key:(\d),miss:\[([^\]]*)\]/g)];
  assert.equal(rows.length, 17);
  const keys = rows.map(m => +m[2]);
  for (const k of [0, 1, 2]) assert.ok(keys.filter(x => x === k).length >= 4, `answer ${k + 1} is right in only ${keys.filter(x => x === k).length} of 17`);
  for (const m of rows) {
    const opts = m[1].match(/'(?:[^'\\]|\\.)*'/g), miss = m[3].match(/'(?:[^'\\]|\\.)*'/g);
    assert.equal(opts.length, 3); assert.equal(miss.length, 3);
    miss.forEach((t, j) => assert.equal(t === "''", j === +m[2], 'feedback for every wrong answer'));
  }
  for (const bad of ['The filter would overheat', 'To find the Sun', 'runs out of samples']) assert.ok(!html.includes(bad), bad);
});

test('trips and lessons make the learner do the step before the check', () => {
  assert.ok(!html.includes('Try ${n43(a.goal,3)}${a.unit}'), 'no button that jumps to the goal');
  assert.ok(html.includes('if(!reached57)return'));
  assert.ok(!html.includes('{move41(lessons[k].target);return}'), 'lessons no longer snap to the target');
  assert.ok(!html.includes('Show me what happens'));
  assert.ok(!html.includes(')v=a.goal'), 'trip slider never snaps over adjacent values');
  assert.ok(!html.includes(')v=t;'), 'lesson slider never snaps over adjacent values');
  assert.ok(html.includes('function hit41('));
  for (const b of html.split('trips43.push({').slice(1)) {
    const name = b.match(/name:'([^']+)'/)[1];
    const num = k => Number(b.match(new RegExp(k + ':(-?[\\d.]+)'))[1]);
    const [min, max, step, start, goal] = ['min', 'max', 'step', 'start', 'goal'].map(num);
    const steps = (goal - min) / step;
    assert.ok(Math.abs(steps - Math.round(steps)) < 1e-9, `${name}: goal ${goal} must sit on a slider step`);
    const tol = max - min <= 20 * step ? 0 : (max - min) / 40;
    assert.ok(Math.abs(start - goal) > tol, `${name}: start ${start} must not auto-unlock goal ${goal}`);
  }
});

test('lessons never drop into the old full-course layout', () => {
  assert.ok(!html.includes('exit41(true)\\\">Full lesson') && !html.includes('See the full lesson') && !html.includes('Explore the full course'));
  assert.ok(html.includes('function glossary56()') && html.includes('class="g56"'), 'glossary opens from the top bar');
  assert.ok(!html.includes('an schematic') && !html.includes('Radiometry Studio 7 ·'));
});

test('third-round fixes: lesson links, glossary, bridge, reset, Lesson 16 ending', () => {
  // Trip lesson buttons use the real lesson names, and no lesson leads more than 3 trips.
  assert.ok(html.includes("btn('Lesson · '+lessonText54[a.lessons[0]][0],"));
  assert.ok(!/lesson:'[^']*',lessons:/.test(html));
  const firsts = [...html.matchAll(/lessons:\[(\d+)/g)].map(m => +m[1]);
  assert.equal(firsts.length, 17);
  for (const n of new Set(firsts)) assert.ok(firsts.filter(x => x === n).length <= 3, 'lesson ' + n);
  for (const term of ['Y-factor', 'Allan deviation', 'Kurtosis', 'Tipping curve', 'Noise figure', 'dBm', 'VSWR'])
    assert.ok(html.includes("'" + term + "':"), term);
  assert.ok(html.includes('77 K liquid nitrogen (−196 °C)'));
  assert.ok(html.includes('From Lesson 2 on, the same physics moves to a radiometer in orbit'));
  assert.ok(!html.includes('The full course has its own in-depth questions.'));
  assert.ok(html.includes('function reset56('));
  assert.ok(html.includes("register('Book','Numeric problems for the 16 lessons',"));
});

test('fourth-round polish: back to trip, Step 4 levels, Guide everywhere, Handbook note', () => {
  assert.ok(html.includes('function returnTrip58()') && html.includes("fromTrip58='+i+';exit42("));
  assert.ok(html.includes('← Back to trip:'));
  assert.ok(html.includes('const level58={') && html.includes('lvl58-advanced'));
  assert.ok(html.includes('function guide58()') && html.includes('body.one54 #bar54 .tools54b{display:flex}'));
  assert.ok(!html.includes('body.one54:not(.on42):not(.guide41) #bar54 .tools54b'));
  assert.ok(html.includes('Tracked separately from the 16 Lessons.'));
});

test('checks unlock only at the goal; letting go nearby lands on it; Back to trip survives a lesson', () => {
  assert.ok(html.includes("atGoal=Math.abs(v-a.goal)<1e-9"), 'trip check unlocks only at the goal');
  assert.ok(html.includes('onpointerup="release57()"'), 'trip slider lands on the goal when released close to it');
  assert.ok(html.includes('function hit41(v=V[lessons[k].idx]){return Math.abs(v-lessons[k].target)\\u003c1e-9}'), 'lesson check unlocks only at the target');
  assert.ok(html.includes('onpointerup=\\"release41()\\"'), 'lesson slider lands on the target when released close to it');
  assert.ok(html.includes('const t=fromTrip58;frame.contentWindow.exit41(false);fromTrip58=t'), 'closing a lesson keeps the trip');
  assert.ok(html.includes('Journey<span class="m59"> map</span>') && html.includes('@media(max-width:340px){#bar54 .brand54{display:none}'), 'top bar fits small phones');
});
