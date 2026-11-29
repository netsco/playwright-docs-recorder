import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const desktopDir = path.join(__dirname, '..', '..', '..');

describe('electron-builder config', () => {
  it('packages the installed Electron version', () => {
    // electron-builder uses this pin instead of detecting the version, so a
    // stale value silently ships an old Electron (it was stuck on 40.0.0).
    const yml = fs.readFileSync(path.join(desktopDir, 'electron-builder.yml'), 'utf8');
    const pinned = yml.match(/^electronVersion:\s*"?([^"\s]+)"?/m)?.[1];
    const installed = require('electron/package.json').version;
    expect(pinned).toBe(installed);
  });
});
