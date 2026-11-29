---
'@doc-recorder/desktop': patch
'@doc-recorder/shared': patch
---

Desktop recordings now record the start URL and each page navigation, and store the viewport as width and height. Replay scripts previously started on a blank page with an undefined viewport and crashed, and refetch had no page to load. Replay scripts generated from older recordings with a "WIDTHxHEIGHT" viewport now use it instead of crashing.
