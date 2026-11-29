---
'@doc-recorder/desktop': patch
---

Harden the packaged app with Electron fuses: it no longer runs as plain Node via ELECTRON_RUN_AS_NODE or honours NODE_OPTIONS, and it only loads app code from its integrity-checked asar.
