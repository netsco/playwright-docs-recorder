---
'@doc-recorder/desktop': minor
'@doc-recorder/cli': patch
---

Update dependencies, including Electron 45, electron-store 12 and Playwright 1.65, and pick up patched transitive packages (fast-uri, nanoid, tar, undici, form-data, js-yaml, brace-expansion). The packaged desktop app now ships the Electron version it is developed against; the build config had been pinned to Electron 40. Development now needs Node.js 22 or later.
