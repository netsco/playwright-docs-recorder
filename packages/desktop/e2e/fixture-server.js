// Minimal static server for the e2e fixture pages (no external sites in tests).
const http = require('http');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, 'fixtures');
const port = Number(process.env.E2E_FIXTURE_PORT || 8765);

http
  .createServer((req, res) => {
    const name = path.basename(new URL(req.url, 'http://localhost').pathname) || 'index.html';
    const file = path.join(root, name);
    if (!fs.existsSync(file)) {
      res.writeHead(404).end('Not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    fs.createReadStream(file).pipe(res);
  })
  .listen(port, '127.0.0.1', () => console.log(`Fixture server on http://127.0.0.1:${port}`));
