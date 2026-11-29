const fs = require('fs');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { launchApp, createProject, FIXTURE_ORIGIN } = require('./helpers');

let ctx;

test.beforeEach(async () => {
  ctx = await launchApp();
});

test.afterEach(async () => {
  await ctx?.cleanup();
});

test('starts on the installed Electron with isolated storage', async () => {
  const { app, window, outputDir } = ctx;

  const electronVersion = await app.evaluate(() => process.versions.electron);
  expect(electronVersion).toBe(require('electron/package.json').version);

  const settings = await window.evaluate(() => window.electronAPI.getSettings());
  expect(settings.outputDir).toBe(outputDir);

  await expect(window.getByRole('heading', { name: 'Projects' })).toBeVisible();
  await expect(window.getByText('No projects yet')).toBeVisible();
});

test('creates a project and opens the new recording form', async () => {
  const { app, window, outputDir } = ctx;
  const folder = path.join(outputDir, 'docs-project');
  const siteUrl = `${FIXTURE_ORIGIN}/index.html`;

  await createProject(app, window, { name: 'Docs Project', folder, siteUrl });

  await expect(window.getByRole('heading', { name: 'New Recording' })).toBeVisible();
  await expect(window.getByLabel('Starting URL')).toHaveValue(siteUrl);

  const { projects } = JSON.parse(fs.readFileSync(path.join(outputDir, 'projects.json'), 'utf8'));
  expect(projects).toHaveLength(1);
  expect(projects[0]).toMatchObject({ name: 'Docs Project', folder, settings: { siteUrl } });
  const marker = JSON.parse(fs.readFileSync(path.join(folder, 'project.json'), 'utf8'));
  expect(marker).toEqual({ projectId: projects[0].id, recordings: [] });

  // Persists across a reload of the renderer.
  await window.reload();
  await expect(window.getByText('Docs Project').first()).toBeVisible();
});
