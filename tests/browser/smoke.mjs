// Opens the built page in Chromium and uses it the way a reader would.
// Run "npm run build" first, then "npm run test:browser".
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const appUrl = new URL('../../index.html', import.meta.url).href;
const tools = ['bench', 'fourstate', 'receiver', 'antenna', 'scene', 'orbit', 'signal', 'rfi', 'rfi?view=1', 'rfi?view=2', 'flight', 'flight?view=1', 'recording', 'retrieval', 'compare', 'equations', 'equations?view=1'];

const browser = await chromium.launch();
const errors = [];
async function open(options = {}, saved = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce', ...options });
  await context.addInitScript((s) => {
    if (!sessionStorage.seeded) for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v);
    sessionStorage.seeded = '1';
  }, saved);
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(`${page.url()}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`${page.url()}: ${m.text()}`));
  page.on('request', (r) => /^https?:/.test(r.url()) && errors.push('network request: ' + r.url()));
  await page.goto(appUrl);
  await page.waitForSelector('h1');
  return page;
}
const visit = async (page, route) => {
  await page.evaluate((r) => { location.hash = r; }, route);
  await page.waitForTimeout(60);
};
const heading = (page, text) => page.locator('h1', { hasText: text }).waitFor({ timeout: 3000 });
const setSlider = (page, value) => page.locator('.experiment input[type=range]').first().evaluate((el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); }, value);

const checks = {
  async 'every page fits every screen'() {
    const home = await open();
    const links = async (route) => {
      await visit(home, route);
      return home.$$eval('.trail a', (a) => a.map((x) => x.getAttribute('href')));
    };
    const trips = await links('#/');
    const lessons = await links('#/lessons');
    assert.equal(trips.length, 18);
    assert.equal(lessons.length, 16);
    const routes = ['#/', '#/lessons', '#/studio', '#/notebook', '#/nowhere', '#/%zz', ...trips, ...lessons, ...tools.map((t) => '#/studio/' + t)];
    await Promise.all([[1280, 800, 'light'], [768, 1024, 'dark'], [390, 844, 'light'], [320, 640, 'light']].map(async ([width, height, colorScheme]) => {
      const page = await open({ viewport: { width, height }, colorScheme });
      for (const r of routes) {
        await visit(page, r);
        const q = await page.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, h1: document.querySelectorAll('main h1').length, bad: /NaN|undefined|\[object/.test(document.querySelector('main').innerText) }));
        assert.ok(q.over <= 0, `${r} is ${q.over}px too wide at ${width}px`);
        assert.equal(q.h1, 1, `${r} needs one heading`);
        assert.ok(!q.bad, `${r} shows NaN or undefined`);
      }
    }));
  },
  async 'slider values are never cut off'() {
    const page = await open();
    // Arial has narrow digits, like the Windows system font. The room for a value must not depend on the font.
    await page.addStyleTag({ content: ':root { --sans: Arial, "Liberation Sans", sans-serif !important; }' });
    const links = [];
    for (const index of ['#/', '#/lessons']) {
      await visit(page, index);
      links.push(...(await page.$$eval('.trail a', (a) => a.map((x) => x.getAttribute('href')))));
    }
    const cut = [];
    for (const r of [...links, ...tools.map((t) => '#/studio/' + t)]) {
      await visit(page, r);
      const all = page.getByRole('button', { name: /Show all \d+ controls/ });
      if (await all.count()) await all.click();
      for (const end of ['start', 'min', 'max']) {
        if (end !== 'start')
          await page.$$eval('input[type=range]', (sliders, k) => sliders.forEach((el) => { el.value = el[k]; el.dispatchEvent(new Event('input', { bubbles: true })); }), end);
        await page.waitForTimeout(20);
        cut.push(...(await page.$$eval('.number-box input', (boxes, at) => boxes.filter((b) => b.scrollWidth > b.clientWidth).map((b) => `${at} ${b.ariaLabel}: ${b.value}`), `${r} ${end}`)));
      }
    }
    assert.equal(cut.length, 0, `${cut.length} values cut off, such as ${cut.slice(0, 4).join('; ')}`);
  },
  async 'trips unlock at the goal, explain wrong answers and lead on'() {
    const page = await open();
    await visit(page, '#/trip/thermal-emission');
    const check = page.getByRole('button', { name: 'Check your intuition' });
    assert.ok(await check.isDisabled());
    await setSlider(page, 309);
    assert.ok(await check.isDisabled(), 'near the goal is not the goal');
    await setSlider(page, 310);
    await check.click();
    await page.locator('.answers button').nth(0).click();
    assert.match(await page.locator('.feedback').innerText(), /Not quite/);
    await page.locator('.answers button').nth(2).click();
    assert.match(await page.locator('.feedback').innerText(), /^Yes/);
    await page.getByRole('link', { name: /Next trip/ }).click();
    await heading(page, 'How big is a microwave?');
    await page.goBack();
    await heading(page, 'Why does soil give off microwaves?');
    await page.reload();
    await visit(page, '#/');
    assert.match(await page.locator('.progress-line').innerText(), /1 of 18/);
  },
  async 'the first trip runs to its end'() {
    const page = await open();
    await visit(page, '#/trip/first');
    for (let i = 0; i < 6; i++) await page.locator('.panel .primary').click();
    await page.locator('.answers button').nth(1).click();
    await page.getByRole('link', { name: /Next trip/ }).waitFor();
  },
  async 'lessons keep progress and open all their controls'() {
    const page = await open();
    await visit(page, '#/lesson/two-point');
    await setSlider(page, 4770);
    await page.getByRole('button', { name: 'Check your intuition' }).click();
    for (let i = 0; i < 3 && !(await page.getByRole('link', { name: /Next lesson/ }).count()); i++) await page.locator('.answers button').nth(i).click();
    await page.getByRole('button', { name: /Show all 5 controls/ }).click();
    assert.equal(await page.locator('.experiment input[type=range]').count(), 5);
  },
  async 'progress from the previous version carries over'() {
    const page = await open({}, {
      'rs6-trailmap52': '1', 'rs6-trailmap53': '1',
      'rs6-trail43': JSON.stringify({ at: 2, values: { 0: 300 }, done: [-1, 0, 16] }),
      'rs-guide41': JSON.stringify({ at: 0, done: [0, 15] }),
    });
    assert.match(await page.locator('.progress-line').innerText(), /3 of 18/);
    assert.equal(await page.locator('.trail li.done').count(), 3);
    await visit(page, '#/lessons');
    assert.equal(await page.locator('.trail li.done').count(), 2);
  },
  async 'a broken saved state does not stop the app'() {
    for (const text of ['{', '[]', '{"trips":{"first":null,"soil-moisture":{"value":"x"}},"firstTrip":{"step":99},"notebook":[{}]}']) {
      const page = await open({}, { 'radiometry-studio': text });
      await visit(page, '#/trip/first');
      await visit(page, '#/notebook');
      assert.equal(await page.locator('h1').innerText(), 'Notebook');
    }
  },
  async 'the virtual radiometer can be calibrated by hand'() {
    const page = await open();
    await visit(page, '#/studio/bench');
    for (const name of ['Warm absorber', 'Cold absorber', 'Clear sky', 'The field']) {
      await page.locator('.targets button', { hasText: name }).click();
      await page.getByRole('button', { name: 'Take a reading' }).click();
    }
    await page.getByRole('button', { name: 'Use the calibrated value' }).click();
    await page.getByLabel('What was wrong?').selectOption('none');
    await page.getByRole('button', { name: 'Compare with the truth' }).click();
    assert.match(await page.locator('.verdict').innerText(), /good calibration[\s\S]*You found it/);
    await page.getByRole('button', { name: 'Next case →' }).click();
    assert.equal(await page.locator('.verdict').count(), 0);
  },
  async 'the virtual radiometer says what it does'() {
    const page = await open();
    await visit(page, '#/studio/bench?case=2');
    const read = async (name) => {
      await page.locator('.targets button', { hasText: name }).click();
      await page.getByRole('button', { name: 'Take a reading' }).click();
    };
    await page.locator('.targets button', { hasText: 'Clear sky' }).click();
    await page.getByRole('button', { name: 'Take the first reading: warm absorber' }).click();
    assert.match(await page.locator('tbody tr').innerText(), /Warm absorber/);
    for (const name of ['Cold absorber', 'Clear sky', 'The field']) await read(name);
    const known = page.locator('.card p', { hasText: 'Known target' });
    assert.match(await known.innerText(), /Sky reads/);
    await page.getByLabel('Cold load').selectOption({ index: 1 });
    assert.match(await known.innerText(), /cold absorber reads 8\d/);
    await page.getByRole('button', { name: 'Use the calibrated value' }).click();
    await page.getByLabel('What was wrong?').selectOption('drift');
    await page.getByRole('button', { name: 'Compare with the truth' }).click();
    assert.match(await page.locator('.verdict').innerText(), /You picked: the gain is drifting/);
    await page.getByRole('button', { name: 'Case 2, tried' }).waitFor();
    await page.getByLabel('What was wrong?').selectOption('cold-load');
    await page.getByRole('button', { name: 'Compare with the truth' }).click();
    await page.getByRole('button', { name: 'Case 2, solved' }).waitFor();
    await page.getByRole('button', { name: 'Case 3', exact: true }).click();
    await page.getByRole('button', { name: /Take the first reading/ }).waitFor();
  },
  async 'a preset that lands on the goal unlocks the question'() {
    const page = await open();
    await visit(page, '#/lesson/two-point');
    await page.getByRole('button', { name: /Show all 5 controls/ }).click();
    const check = page.getByRole('button', { name: 'Check your intuition' });
    assert.ok(await check.isDisabled());
    await page.getByRole('button', { name: 'Extrapolation' }).click();
    assert.ok(await check.isEnabled());
    await page.getByRole('button', { name: 'All defaults' }).click();
    assert.ok(await check.isEnabled(), 'it stays unlocked');
  },
  async 'settings travel in the address and in the notebook'() {
    const page = await open();
    await visit(page, '#/studio/scene?angle=20&opacity=999&junk=1');
    assert.equal(await page.getByLabel('Viewing angle, type a value').inputValue(), '20');
    assert.equal(await page.getByLabel('Canopy opacity, type a value').inputValue(), '0.25');
    await page.getByLabel('Viewing angle, type a value').fill('33');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(250);
    assert.match(page.url(), /angle=33$/);
    await page.getByRole('button', { name: 'Save to notebook' }).click();
    await page.getByLabel(/What did you see/).fill('A <b>note</b>');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await visit(page, '#/notebook');
    assert.equal(await page.locator('.entry textarea').inputValue(), 'A <b>note</b>');
    await page.locator('.entry textarea').fill('Kept while typing');
    await page.reload();
    await page.locator('.entry').waitFor();
    assert.equal(await page.locator('.entry textarea').inputValue(), 'Kept while typing');
    await page.getByRole('link', { name: 'Open with these settings' }).click();
    assert.equal(await page.getByLabel('Viewing angle, type a value').inputValue(), '33');
  },
  async 'a tool opened from a trip leads back to it'() {
    const page = await open();
    await visit(page, '#/trip/through-the-canopy');
    await page.getByText('Go deeper').click();
    await page.getByRole('link', { name: 'Studio: Land scene' }).click();
    await page.waitForTimeout(250);
    await page.getByRole('link', { name: /Back to the trip/ }).click();
    await heading(page, 'Can leaves hide wet soil?');
  },
  async 'files open locally and bad files say why'() {
    const page = await open();
    await visit(page, '#/studio/recording');
    const file = page.locator('input[type=file]');
    await file.setInputFiles({ name: 'bad.csv', mimeType: 'text/csv', buffer: Buffer.from('a,b\n1,2') });
    await page.locator('.error').waitFor();
    const row = (t, scene) => `${t},35.7,-78.7,${scene},1800,3900,90,300,289,0`;
    await file.setInputFiles({ name: 'good.csv', mimeType: 'text/csv', buffer: Buffer.from(['time_s,lat_deg,lon_deg,scene_ct,cold_ct,hot_ct,cold_K,hot_K,receiver_K,rfi_flag', row(0, 2850), row(1, 2850)].join('\n')) });
    await page.getByText('Using good.csv').waitFor();
    assert.match(await page.locator('.stats').innerText(), /195 K/);
  },
  async 'search finds pages and definitions'() {
    const page = await open();
    await page.keyboard.press('Control+k');
    await page.getByRole('searchbox').fill('emissivity');
    assert.ok(await page.locator('.glossary dt', { hasText: 'Emissivity' }).count());
    await page.getByRole('searchbox').fill('dicke');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(80);
    assert.equal(await page.locator('dialog').count(), 0);
    assert.match(page.url(), /dicke/);
  },
  async 'dark mode and starting again work'() {
    const page = await open({}, { 'radiometry-studio': JSON.stringify({ trips: { first: { done: true } } }) });
    const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const light = await background();
    await page.getByRole('button', { name: 'Guide and settings' }).click();
    await page.getByRole('button', { name: 'Dark' }).click();
    assert.notEqual(await background(), light);
    await page.getByRole('button', { name: 'Close' }).click();
    await page.getByRole('button', { name: 'Start again' }).click();
    await page.getByRole('button', { name: 'Yes, clear them' }).click();
    assert.match(await page.locator('.progress-line').innerText(), /0 of 18/);
  },
};

let failed = 0;
await Promise.all(Object.entries(checks).map(async ([name, run]) => {
  try {
    await run();
    console.log('✓ ' + name);
  } catch (e) {
    failed++;
    console.log(`✗ ${name}\n  ${e.message}`);
  }
}));
await browser.close();
if (errors.length) console.log('Page errors:\n  ' + [...new Set(errors)].join('\n  '));
console.log(`${Object.keys(checks).length - failed} of ${Object.keys(checks).length} passed (${fileURLToPath(appUrl)})`);
process.exit(failed || errors.length ? 1 : 0);
