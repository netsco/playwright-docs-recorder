const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const sharp = require('sharp');
const { test, expect } = require('@playwright/test');
const {
  launchApp,
  createProject,
  waitForGuest,
  guestFill,
  guestClick,
  guestPress,
  guestEval,
  FIXTURE_ORIGIN,
} = require('./helpers');

const START_URL = `${FIXTURE_ORIGIN}/index.html`;
const NEXT_URL = `${FIXTURE_ORIGIN}/next.html`;

let ctx;

test.beforeEach(async () => {
  ctx = await launchApp();
});

test.afterEach(async () => {
  await ctx?.cleanup();
});

test('records a session and writes a replayable script, markdown and screenshots', async () => {
  const { app, window, outputDir } = ctx;
  const folder = path.join(outputDir, 'signup-docs');

  await createProject(app, window, { name: 'Signup Docs', folder, siteUrl: START_URL });

  await window.getByLabel('Recording Title').fill('Sign up guide');
  await window.getByRole('button', { name: 'Start Recording' }).click();
  await waitForGuest(app, START_URL);
  const statusBar = window.getByText(/\d+ actions?/);
  await expect(window.getByText('REC', { exact: true })).toBeVisible();

  // Interact with the page inside the <webview>.
  await guestFill(app, '#name', 'Ada');
  await guestFill(app, '#email', 'ada@example.test');
  await guestClick(app, '#submit');
  await expect.poll(() => guestEval(app, 'document.querySelector("#result").textContent')).toBe('Welcome, Ada');
  // goto (start URL), then a focus click and a fill per field, then the submit click.
  await expect(statusBar).toHaveText('6 actions');

  // Screenshot via the keyboard shortcut handled by the webview preload.
  await guestPress(app, 'S', { code: 'KeyS', keyCode: 83, modifiers: ['Control', 'Shift'] });
  await expect(window.getByText('1 screenshot')).toBeVisible();

  // Navigate, then take a screenshot with a note from the recorder panel.
  await guestClick(app, '#next');
  await waitForGuest(app, NEXT_URL);
  await window.getByRole('button', { name: 'Screenshot with note (Ctrl+Shift+K)' }).click();
  await window.getByPlaceholder('Enter your note (markdown supported)...').fill('Click **Done** to finish.');
  await window.getByRole('button', { name: 'Save Screenshot' }).click();
  await expect(window.getByText('2 screenshots')).toBeVisible();

  await window.getByRole('button', { name: 'Stop Recording' }).click();
  await expect(window.getByText('REC', { exact: true })).toBeHidden();

  const recordingDir = path.join(folder, 'sign-up-guide');
  await expect.poll(() => fs.existsSync(path.join(recordingDir, 'actions.json'))).toBe(true);

  // actions.json: starts at the start URL, records each page visited.
  const recording = JSON.parse(fs.readFileSync(path.join(recordingDir, 'actions.json'), 'utf8'));
  expect(recording).toMatchObject({ title: 'Sign up guide', viewport: { width: 1680, height: 950 } });
  expect(recording.actions.map(({ type, selector, url, value }) => [type, selector || url, value])).toEqual([
    ['goto', START_URL, undefined],
    ['click', '#name', undefined],
    ['fill', '#name', 'Ada'],
    ['click', '#email', undefined],
    ['fill', '#email', 'ada@example.test'],
    ['click', '#submit', undefined],
    ['screenshot', undefined, undefined],
    ['click', '#next', undefined],
    ['goto', NEXT_URL, undefined],
    ['screenshot', undefined, undefined],
  ]);
  expect(recording.actions.at(-1).note).toBe('Click **Done** to finish.');

  // Screenshots are real PNGs.
  for (const name of ['screenshot-001.png', 'screenshot-002.png']) {
    const png = fs.readFileSync(path.join(recordingDir, 'screenshots', name));
    expect(png.subarray(1, 4).toString()).toBe('PNG');
    // Not blank: a hidden window must still render the page into the capture.
    const { channels } = await sharp(png).stats();
    expect(Math.max(...channels.map((c) => c.stdev))).toBeGreaterThan(5);
  }

  // Markdown has front matter, both screenshots and the note.
  const markdown = fs.readFileSync(path.join(recordingDir, 'sign-up-guide.md'), 'utf8');
  expect(markdown).toContain('title: "Sign up guide"');
  expect(markdown).toContain('](screenshots/screenshot-001.png)');
  expect(markdown).toContain('Click **Done** to finish.');
  expect(markdown).toContain('](screenshots/screenshot-002.png)');

  // The replay script is valid JavaScript, opens the start URL first and has a real viewport.
  const scriptPath = path.join(recordingDir, 'recorded-script.js');
  execFileSync(process.execPath, ['--check', scriptPath]);
  const script = fs.readFileSync(scriptPath, 'utf8');
  expect(script).toContain('viewport: { width: 1680, height: 950 }');
  const gotoStart = script.indexOf(`await page.goto(${JSON.stringify(START_URL)})`);
  expect(gotoStart).toBeGreaterThan(-1);
  expect(gotoStart).toBeLessThan(script.indexOf('await page.locator("#name")'));

  // Replay the script (headless) and check it reproduces the screenshots and markdown.
  const replayDir = path.join(outputDir, 'replay');
  fs.mkdirSync(replayDir);
  fs.writeFileSync(
    path.join(replayDir, 'recorded-script.js'),
    script.replace('headless: false', 'headless: true')
  );
  execFileSync(process.execPath, ['recorded-script.js'], {
    cwd: replayDir,
    env: { ...process.env, NODE_PATH: path.join(__dirname, '..', '..', '..', 'node_modules') },
    timeout: 60000,
  });
  expect(fs.readdirSync(path.join(replayDir, 'screenshots')).sort()).toEqual(['screenshot-001.png', 'screenshot-002.png']);
  expect(fs.readFileSync(path.join(replayDir, 'sign-up-guide.md'), 'utf8')).toContain('Click **Done** to finish.');

  // The recording shows up in the sidebar and opens in the editor.
  await expect(window.getByText('Sign up guide').first()).toBeVisible();
  await expect(window.getByPlaceholder('Start writing markdown...')).toHaveValue(/Click \*\*Done\*\* to finish\./);
});
