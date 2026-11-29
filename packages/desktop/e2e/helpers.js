// Shared harness for the desktop e2e suite.
//
// Every launch gets its own throwaway userData and output directory, so a run
// never touches the real settings or ~/Documents/DocRecorder. The window stays
// hidden and never takes focus (set E2E_HEADED=1 to watch). Native dialogs are
// stubbed in the main process, and the <webview> guest is driven with trusted
// input events over its DevTools protocol, so the recorder's real listeners fire.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { _electron: electron, expect } = require('@playwright/test');

const DESKTOP_DIR = path.join(__dirname, '..');
const FIXTURE_ORIGIN = `http://127.0.0.1:${process.env.E2E_FIXTURE_PORT || 8765}`;

/**
 * Launch the desktop app against fresh, isolated storage.
 * @returns {Promise<{app, window, userDataDir, outputDir, cleanup}>}
 */
async function launchApp() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'docrec-e2e-'));
  const userDataDir = path.join(root, 'user-data');
  const outputDir = path.join(root, 'output');
  fs.mkdirSync(userDataDir, { recursive: true });
  fs.mkdirSync(outputDir, { recursive: true });
  fs.writeFileSync(
    path.join(userDataDir, 'settings.json'),
    JSON.stringify({ outputDir, windowBounds: { width: 1400, height: 900 } })
  );

  // E2E_APP_PATH runs the suite against a packaged build, e.g.
  // "dist/mac-arm64/Documentation Recorder.app/Contents/MacOS/Documentation Recorder".
  const packaged = process.env.E2E_APP_PATH
    ? { executablePath: path.resolve(DESKTOP_DIR, process.env.E2E_APP_PATH), args: [] }
    : { args: ['.'] };

  const app = await electron.launch({
    ...packaged,
    // safeStorage would otherwise use the real macOS login keychain, and each
    // unsigned build prompts for access to it. The mock keystore keeps tests
    // off your keychain entirely.
    args: [...packaged.args, '--use-mock-keychain'],
    cwd: DESKTOP_DIR,
    env: {
      ...process.env,
      DOC_RECORDER_USER_DATA_DIR: userDataDir,
      DOC_RECORDER_NO_UPDATE_CHECK: '1',
      // Keep the app hidden and out of the Dock so it never takes focus.
      // Set E2E_HEADED=1 to watch the run instead.
      ...(process.env.E2E_HEADED ? {} : { DOC_RECORDER_BACKGROUND: '1' }),
    },
  });

  // Refuse to continue if isolation failed: the app would write to real data.
  const actualUserData = await app.evaluate(({ app: electronApp }) => electronApp.getPath('userData'));
  if (path.resolve(actualUserData) !== path.resolve(userDataDir)) {
    await app.close();
    throw new Error(`userData isolation failed: app is using ${actualUserData}`);
  }

  const window = await app.firstWindow();
  await window.waitForLoadState('domcontentloaded');

  const cleanup = async () => {
    await app.close().catch(() => {});
    fs.rmSync(root, { recursive: true, force: true });
  };

  return { app, window, userDataDir, outputDir, cleanup };
}

/** Make the next native folder/file picker return `filePath` without showing UI. */
async function stubOpenDialog(app, filePath) {
  await app.evaluate(({ dialog }, picked) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [picked] });
  }, filePath);
}

/** Send a DevTools protocol command to the <webview> guest. */
async function guestCommand(app, method, params = {}) {
  return app.evaluate(async ({ webContents }, { method: m, params: p }) => {
    const guest = webContents.getAllWebContents().find((wc) => wc.getType() === 'webview');
    if (!guest) throw new Error('No webview guest');
    if (!guest.debugger.isAttached()) guest.debugger.attach('1.3');
    return guest.debugger.sendCommand(m, p);
  }, { method, params });
}

/** Evaluate an expression in the guest page and return its value. */
async function guestEval(app, expression) {
  const { result, exceptionDetails } = await guestCommand(app, 'Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (exceptionDetails) throw new Error(exceptionDetails.text);
  return result.value;
}

/** Wait until the guest has loaded `url` and the recorder preload is listening. */
async function waitForGuest(app, url) {
  await expect
    .poll(async () => {
      try {
        return await guestEval(app, 'document.readyState === "complete" && location.href');
      } catch {
        return null;
      }
    }, { timeout: 15000 })
    .toBe(url);
}

/** Click the centre of the element matching `selector` with real mouse events. */
async function guestClick(app, selector) {
  const box = await guestEval(
    app,
    `(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`
  );
  for (const type of ['mousePressed', 'mouseReleased']) {
    await guestCommand(app, 'Input.dispatchMouseEvent', {
      type, x: box.x, y: box.y, button: 'left', clickCount: 1,
    });
  }
}

/** Type into a field and leave it, so the page fires a real `change` event. */
async function guestFill(app, selector, text) {
  await guestClick(app, selector);
  await guestCommand(app, 'Input.insertText', { text });
  await guestPress(app, 'Tab', { code: 'Tab', keyCode: 9 });
}

const MODIFIERS = { Alt: 1, Control: 2, Meta: 4, Shift: 8 };

/** Press a key in the guest, optionally with modifiers (e.g. ['Control', 'Shift']). */
async function guestPress(app, key, { code, keyCode, modifiers = [] } = {}) {
  const mask = modifiers.reduce((m, name) => m | MODIFIERS[name], 0);
  const base = { key, code, windowsVirtualKeyCode: keyCode, modifiers: mask };
  await guestCommand(app, 'Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base });
  await guestCommand(app, 'Input.dispatchKeyEvent', { type: 'keyUp', ...base });
}

/** Create a project through the UI, picking `folder` via the stubbed dialog. */
async function createProject(app, window, { name, folder, siteUrl }) {
  await window.getByRole('button', { name: /new project|create your first project/i }).first().click();
  const dialog = window.getByRole('dialog');
  await dialog.getByLabel('Project Name').fill(name);
  await stubOpenDialog(app, folder);
  await dialog.locator('button:has(svg.lucide-folder-open)').click();
  await expect(dialog.getByLabel('Project Folder')).toHaveValue(folder);
  if (siteUrl) await dialog.getByLabel('Site URL').fill(siteUrl);
  await dialog.getByRole('button', { name: 'Create' }).click();
  await expect(dialog).toBeHidden();
}

module.exports = {
  FIXTURE_ORIGIN,
  launchApp,
  stubOpenDialog,
  guestCommand,
  guestEval,
  waitForGuest,
  guestClick,
  guestFill,
  guestPress,
  createProject,
};
