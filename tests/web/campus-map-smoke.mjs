/** Local browser regression: real StudyScreen + locally bundled AITU room geometry. */
import { chromium, expect } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStudySeed } from '../fixtures/study.ts';

const root = fileURLToPath(new URL('../../', import.meta.url));
const base = process.env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:5236';
if (!['localhost', '127.0.0.1'].includes(new URL(base).hostname))
  throw new Error('Local fixtures only');
const output = path.join(root, 'test-results', 'campus');
await mkdir(output, { recursive: true });
const results = [],
  errors = [],
  external = [];
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
});
const context = await browser.newContext({
  viewport: { width: 375, height: 812 },
  locale: 'kk-KZ',
  colorScheme: 'dark',
  serviceWorkers: 'block',
});
const seed = createStudySeed();
// Public room IDs from the licensed floor map; all people and subjects are synthetic.
const cases = [
  ['3-қабаттағы тест сабағы', 'C1.1.366P'],
  ['Атау айырмасы бар сабақ', 'C1.2.221K'],
  ['Картада жоқ сабақ', 'C1.1.999'],
  ['Қауіпсіздік тесті', '<img src=x onerror="window.__injected=true">'],
  ['Бірінші қабаттағы сабақ', 'C1.2.123 Huawei'],
];
let doc = {
  ...seed,
  term: { ...seed.term, institution: 'AITU · test fixture', incompleteDays: [] },
  lessons: cases.map(([title, room], index) => ({
    ...seed.lessons[2],
    id: `e0f8a222-d4c1-4000-8000-${String(index + 1).padStart(12, '0')}`,
    weekday: index + 1,
    title,
    room,
    teacher: `Тестовый преподаватель ${index + 1}`,
    campus: 'AITU',
  })),
  version: 1,
  updatedAt: '2026-12-07T08:00:00.000Z',
};
await context.route('**/*', async (route) => {
  const url = new URL(route.request().url());
  if (url.origin !== new URL(base).origin) {
    external.push(url.origin + url.pathname);
    await route.abort();
    return;
  }
  await route.fallback();
});
await context.route('**/src/web/main.tsx*', (route) =>
  route.fulfill({
    contentType: 'application/javascript',
    body: `
import React from '/node_modules/.vite/deps/react.js';
import ReactDOM from '/node_modules/.vite/deps/react-dom_client.js';
import StudyScreen from '/src/web/study/StudyScreen.tsx';
import {activatePrivateSession} from '/src/web/offline.ts';
import '/src/web/styles.css';
window.__testUid='campus-map-fixture';
activatePrivateSession(window.__testUid);
let props={uid:window.__testUid,locale:'kk',online:true};
const root=ReactDOM.createRoot(document.getElementById('root'));
function render(){root.render(React.createElement(React.StrictMode,null,React.createElement('main',{className:'app-shell'},React.createElement(StudyScreen,props))));}
window.campusHarness={setProps(p){props={...props,...p};render();}};
render();`,
  }),
);
await context.route('**/src/web/firebase.ts*', (route) =>
  route.fulfill({
    contentType: 'application/javascript',
    body: `export function currentAuth(){return {currentUser:{uid:window.__testUid,getIdToken:async()=> 'fixture-token'}};}`,
  }),
);
await context.route('**/api/study', async (route) => {
  if (route.request().method() === 'GET') {
    await route.fulfill({ json: { study: doc } });
    return;
  }
  const body = route.request().postDataJSON();
  expect(body.version).toBe(doc.version);
  doc = { ...body.data, version: doc.version + 1, updatedAt: '2026-12-07T08:01:00.000Z' };
  await route.fulfill({ json: { study: doc } });
});
const page = await context.newPage();
page.on('pageerror', (error) => errors.push(error.message));
const dialog = () => page.getByRole('dialog');
const map = () => page.getByTestId('campus-map');
const selected = () => map().locator('[data-selected="true"]');
const open = (title) => page.locator('.study-full-row').filter({ hasText: title }).click();
const close = () =>
  dialog()
    .getByRole('button', { name: /^(Жабу|Закрыть)$/ })
    .click();
const passed = (name) => {
  results.push(name);
  console.log(name);
};
const noOverflow = async () =>
  expect(
    await page.evaluate(() => ({
      document: document.documentElement.scrollWidth <= innerWidth,
      sheet: [...document.querySelectorAll('.modal')].every(
        (el) => el.scrollWidth <= el.clientWidth + 1,
      ),
    })),
  ).toEqual({ document: true, sheet: true });
const expectRoom = async (id, floor) => {
  await expect(map()).toHaveAttribute('data-room-id', id);
  await expect(map()).toHaveAttribute('data-floor', String(floor));
  await expect(selected()).toHaveCount(1);
  await expect(selected()).toHaveAttribute('data-room-id', id);
  const bounds = await selected().evaluate((el) => {
    const room = el.getBoundingClientRect(),
      viewport = el.ownerSVGElement.getBoundingClientRect();
    return {
      width: room.width,
      height: room.height,
      visible:
        room.right > viewport.left &&
        room.left < viewport.right &&
        room.bottom > viewport.top &&
        room.top < viewport.bottom,
    };
  });
  expect(bounds.width).toBeGreaterThan(1);
  expect(bounds.height).toBeGreaterThan(1);
  expect(bounds.visible).toBe(true);
};

try {
  await page.clock.install({ time: new Date('2026-12-07T08:00:00Z') });
  await page.goto(base);
  await expect(page.getByTestId('study-full-schedule')).toBeVisible();
  await open(cases[0][0]);
  await expect(dialog()).toContainText('Тестовый преподаватель 1');
  await expectRoom('C1.1.366P', 3);
  await noOverflow();
  expect(page.url()).toBe(new URL(base).href);
  expect(context.pages()).toHaveLength(1);
  await page.screenshot({ path: path.join(output, 'lesson-375-dark-kk.png') });
  passed(
    'Lesson from full timetable opens teacher, actual room geometry and correct floor inside DayPact',
  );

  const viewport = () => map().locator('.campus-map-art > svg');
  const beforeZoom = await viewport().getAttribute('viewBox');
  await map().getByRole('button', { name: 'Жақындату', exact: true }).click();
  await expect(viewport()).not.toHaveAttribute('viewBox', beforeZoom);
  await map().getByRole('button', { name: 'Бүкіл қабат', exact: true }).click();
  const overview = await viewport().getAttribute('viewBox');
  await map().getByRole('button', { name: 'Менің кабинетім', exact: true }).click();
  await expect(viewport()).not.toHaveAttribute('viewBox', overview);
  await expectRoom('C1.1.366P', 3);
  const canvas = map().locator('.campus-map-canvas');
  await canvas.focus();
  const beforeKeys = await viewport().getAttribute('viewBox');
  await page.keyboard.press('ArrowRight');
  await expect(viewport()).not.toHaveAttribute('viewBox', beforeKeys);
  await page.keyboard.press('Home');
  await expect(viewport()).toHaveAttribute('viewBox', beforeKeys);
  const rect = await canvas.boundingBox();
  const beforeDrag = await viewport().getAttribute('viewBox');
  await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
  await page.mouse.down();
  await page.mouse.move(rect.x + rect.width / 2 + 35, rect.y + rect.height / 2, { steps: 4 });
  await page.mouse.up();
  await expect(viewport()).not.toHaveAttribute('viewBox', beforeDrag);
  await map().getByRole('button', { name: 'Менің кабинетім', exact: true }).click();
  const touch = await context.newCDPSession(page);
  const touchRect = await canvas.boundingBox();
  const touchY = Math.round(touchRect.y + touchRect.height / 2);
  const touchX = Math.round(touchRect.x + touchRect.width / 2);
  const beforePinchWidth = Number((await viewport().getAttribute('viewBox')).split(' ')[2]);
  await touch.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [
      { x: touchX - 20, y: touchY },
      { x: touchX + 20, y: touchY },
    ],
  });
  await touch.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [
      { x: touchX - 40, y: touchY },
      { x: touchX + 40, y: touchY },
    ],
  });
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await touch.detach();
  expect(Number((await viewport().getAttribute('viewBox')).split(' ')[2])).toBeLessThan(
    beforePinchWidth,
  );
  await map().getByRole('button', { name: 'Менің кабинетім', exact: true }).click();
  await noOverflow();
  passed(
    'Map zoom, floor overview, drag, two-finger pinch, keyboard pan and room recenter work with real SVG viewport',
  );

  await page.evaluate(() => {
    document.documentElement.dataset.theme = 'light';
    window.campusHarness.setProps({ locale: 'ru' });
  });
  await expect(map().getByRole('button', { name: 'Мой кабинет', exact: true })).toBeVisible();
  await expectRoom('C1.1.366P', 3);
  await noOverflow();
  await page.screenshot({ path: path.join(output, 'lesson-375-light-ru.png') });
  await page.setViewportSize({ width: 320, height: 700 });
  await noOverflow();
  await page.setViewportSize({ width: 375, height: 812 });
  await page.evaluate(() => {
    document.documentElement.dataset.theme = 'dark';
    window.campusHarness.setProps({ locale: 'kk' });
  });
  passed('KK/RU map labels and light/dark themes remain usable at 375px and 320px');

  await dialog().getByRole('button', { name: 'Тек осы күнді өзгерту', exact: true }).click();
  await dialog().getByLabel('Кабинет', { exact: true }).fill('C1.2.123 Huawei');
  await dialog().getByRole('button', { name: 'Сақтау', exact: true }).click();
  await expect(dialog()).toHaveCount(0);
  await open(cases[0][0]);
  await expectRoom('C1.2.123K', 1);
  await expect(map()).not.toContainText('C1.1.366P');
  await page.screenshot({ path: path.join(output, 'dated-room-floor-1.png') });
  await close();
  passed('A dated room change selects new floor and room, with no stale old-room highlight');

  await open(cases[1][0]);
  await expectRoom('C1.2.221P', 2);
  await expect(dialog()).toContainText('C1.2.221K');
  await expect(map()).toContainText('C1.2.221P');
  await page.screenshot({ path: path.join(output, 'source-room-name-difference.png') });
  await close();
  passed(
    'Unique numeric match 221K/221P is visibly distinguished rather than silently mislabelled',
  );

  for (const [title, room] of [cases[2], cases[3]]) {
    await open(title);
    await expect(dialog()).toContainText(room);
    await expect(map()).toHaveAttribute('data-room-id', '');
    await expect(selected()).toHaveCount(0);
    expect(await page.evaluate(() => window.__injected === true)).toBe(false);
    await expect(map().locator('iframe,object,embed,script,foreignObject')).toHaveCount(0);
    await noOverflow();
    await close();
  }
  passed(
    'Unknown and HTML-shaped room values render as text with no guessed highlight or active content',
  );

  await context.setOffline(true);
  await page.evaluate(() => window.campusHarness.setProps({ online: false }));
  await open(cases[4][0]);
  await expectRoom('C1.2.123K', 1);
  await close();
  await open(cases[1][0]);
  await expectRoom('C1.2.221P', 2);
  await close();
  await open(cases[0][0]);
  await expectRoom('C1.2.123K', 1);
  await page.keyboard.press('Escape');
  await expect(dialog()).toHaveCount(0);
  await expect(page.locator('.study-full-row').filter({ hasText: cases[0][0] })).toBeFocused();
  expect(context.pages()).toHaveLength(1);
  expect(external).toEqual([]);
  expect(errors).toEqual([]);
  passed(
    'Previously loaded local maps work offline; Escape returns focus, with no third-party requests or runtime errors',
  );
  await writeFile(
    path.join(output, 'results.json'),
    JSON.stringify({ passed: results, errors, external }, null, 2),
  );
} catch (error) {
  console.log('Browser errors', errors);
  console.log((await page.locator('body').innerText()).slice(0, 4500));
  await page.screenshot({ path: path.join(output, 'failure.png'), fullPage: true });
  throw error;
} finally {
  await browser.close();
}
