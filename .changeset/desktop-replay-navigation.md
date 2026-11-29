---
'@doc-recorder/desktop': patch
'@doc-recorder/shared': patch
---

Desktop recordings now record the start URL and each page navigation, and store the viewport as width and height. Replay scripts from new recordings open the right page at the right size, and refetch can load them. Recordings made with earlier desktop versions have no navigation steps, so their replay scripts and refetch still need re-recording or a `goto` step added to `actions.json`. Their "WIDTHxHEIGHT" viewport is now read correctly by script generation, refetch, GIF and video generation.
