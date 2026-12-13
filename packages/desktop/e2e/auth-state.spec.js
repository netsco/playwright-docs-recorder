const fs = require('fs');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { launchApp, createProject, waitForGuest, FIXTURE_ORIGIN } = require('./helpers');

const START_URL = `${FIXTURE_ORIGIN}/index.html`;

let ctx;

test.beforeEach(async () => {
  ctx = await launchApp();
  // Needs an OS secret store (Keychain, libsecret, DPAPI); headless CI Linux has none.
  const available = await ctx.app.evaluate(({ safeStorage }) => safeStorage.isAsyncEncryptionAvailable());
  test.skip(!available, 'safeStorage encryption is not available on this machine');
});

test.afterEach(async () => {
  await ctx?.cleanup();
});

async function currentProjectId(window) {
  const { projects } = await window.evaluate(() => window.electronAPI.getProjects());
  return projects[0].id;
}

test('saves the login session encrypted when a recording stops', async () => {
  const { app, window, outputDir } = ctx;
  const folder = path.join(outputDir, 'auth-project');
  await createProject(app, window, { name: 'Auth Project', folder, siteUrl: START_URL });

  await window.getByLabel('Recording Title').fill('Signed in');
  await window.getByRole('button', { name: 'Start Recording' }).click();
  await waitForGuest(app, START_URL);
  await window.getByRole('button', { name: 'Stop Recording' }).click();

  const authFile = path.join(folder, 'auth-state.enc');
  await expect.poll(() => fs.existsSync(authFile)).toBe(true);
  const raw = fs.readFileSync(authFile, 'utf8');
  expect(raw).not.toContain('signed-in');

  const projectId = await currentProjectId(window);
  const info = await window.evaluate((id) => window.electronAPI.getAuthStateInfo(id), projectId);
  expect(info).toMatchObject({ exists: true, sourceUrl: START_URL });
  expect(info.cookieCount).toBeGreaterThanOrEqual(1);
});

test('restores a session saved with the old synchronous encryption', async () => {
  const { app, window, outputDir } = ctx;
  // The sync API can be unavailable where the async one works (headless Linux CI);
  // such a machine could never have written a legacy file.
  const syncAvailable = await app.evaluate(({ safeStorage }) => safeStorage.isEncryptionAvailable());
  test.skip(!syncAvailable, 'synchronous safeStorage encryption is not available on this machine');

  const folder = path.join(outputDir, 'legacy-project');
  await createProject(app, window, { name: 'Legacy Project', folder, siteUrl: START_URL });

  // Write the file the way earlier versions did, with the deprecated sync API.
  const data = await app.evaluate(({ safeStorage }, url) => {
    const payload = {
      version: 1,
      savedAt: '2026-01-01T00:00:00.000Z',
      sourceUrl: url,
      cookies: [{ name: 'legacy_session', value: 'abc', domain: '127.0.0.1', path: '/', secure: false, httpOnly: false }],
    };
    return safeStorage.encryptString(JSON.stringify(payload)).toString('base64');
  }, START_URL);
  fs.writeFileSync(path.join(folder, 'auth-state.enc'), JSON.stringify({ encrypted: true, data }));

  const projectId = await currentProjectId(window);
  const loaded = await window.evaluate((id) => window.electronAPI.loadAuthState(id), projectId);
  expect(loaded).toEqual({ success: true, cookieCount: 1 });

  const cookies = await app.evaluate(({ session }) => session.defaultSession.cookies.get({ name: 'legacy_session' }));
  expect(cookies).toEqual([expect.objectContaining({ value: 'abc' })]);
});
