const fs = require('fs');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { launchApp, createProject, waitForGuest, FIXTURE_ORIGIN } = require('./helpers');

const START_URL = `${FIXTURE_ORIGIN}/index.html`;

let ctx;

test.beforeEach(async () => {
  ctx = await launchApp();
});

test.afterEach(async () => {
  await ctx?.cleanup();
});

test('blurs a screenshot region with sharp and resets to the original', async () => {
  const { app, window, outputDir } = ctx;
  const folder = path.join(outputDir, 'edits-project');
  await createProject(app, window, { name: 'Edits Project', folder, siteUrl: START_URL });

  await window.getByLabel('Recording Title').fill('Edits');
  await window.getByRole('button', { name: 'Start Recording' }).click();
  await waitForGuest(app, START_URL);
  await window.getByRole('button', { name: 'Screenshot (Ctrl+Shift+S)' }).click();
  await expect(window.getByText('1 screenshot')).toBeVisible();
  await window.getByRole('button', { name: 'Stop Recording' }).click();

  const screenshotPath = path.join(folder, 'edits', 'screenshots', 'screenshot-001.png');
  await expect.poll(() => fs.existsSync(screenshotPath)).toBe(true);
  const original = fs.readFileSync(screenshotPath);

  // The editor view and screenshot editor are lazy-loaded chunks.
  await window.locator('[data-edit-screenshot="screenshot-001.png"]').first().click();
  const selectTool = window.getByRole('button', { name: 'Select (click to select and edit items)' });
  await expect(selectTool).toBeVisible();
  await expect(window.locator('canvas').first()).toBeVisible();
  await window.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(selectTool).toBeHidden();

  const { projects } = await window.evaluate(() => window.electronAPI.getProjects());
  const edit = {
    recordingId: 'edits',
    filename: 'screenshot-001.png',
    projectId: projects[0].id,
    blurRegions: [{ x: 0, y: 0, width: 600, height: 200, type: 'blur' }],
  };

  const saved = await window.evaluate((data) => window.electronAPI.saveScreenshotEdits(data), edit);
  expect(saved).toMatchObject({ success: true });
  const blurred = fs.readFileSync(screenshotPath);
  expect(blurred.equals(original)).toBe(false);
  expect(fs.readFileSync(path.join(folder, 'edits', 'screenshots-original', 'screenshot-001.png')).equals(original)).toBe(true);

  const reset = await window.evaluate(
    (data) => window.electronAPI.resetScreenshotToOriginal(data),
    { recordingId: edit.recordingId, filename: edit.filename, projectId: edit.projectId }
  );
  expect(reset).toMatchObject({ success: true });
  expect(fs.readFileSync(screenshotPath).equals(original)).toBe(true);
});
