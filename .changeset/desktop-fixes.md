---
'@doc-recorder/desktop': patch
---

New projects now require a folder, and project save errors are shown in the dialog instead of closing it silently. Saved login sessions use Electron's asynchronous safeStorage API (the synchronous one is removed in Electron 46); sessions saved by earlier versions still restore. Project export and import dialogs open in Downloads, and the CSS file picker opens in Documents.
