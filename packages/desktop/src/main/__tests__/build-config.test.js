import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const desktopDir = path.join(__dirname, '..', '..', '..');

describe('electron-builder config', () => {
  // electron-builder reads the Electron version from package.json and needs it
  // exact. A separate electronVersion pin went stale and shipped Electron 40.
  it('takes the Electron version from an exact package.json pin', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(desktopDir, 'package.json'), 'utf8'));
    expect(pkg.devDependencies.electron).toMatch(/^\d+\.\d+\.\d+$/);
    expect(pkg.devDependencies.electron).toBe(require('electron/package.json').version);

    const yml = fs.readFileSync(path.join(desktopDir, 'electron-builder.yml'), 'utf8');
    expect(yml).not.toMatch(/^electronVersion:/m);
  });
});
