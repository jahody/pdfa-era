// Tiny static server for local testing: serves ./app on http://localhost:8137
import http from 'http'; import fs from 'fs'; import path from 'path';
const root = path.resolve(new URL('../app', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.icc': 'application/vnd.iccprofile', '.pdf': 'application/pdf' };
const testDir = process.env.TEST_PDFS;
http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let file = p.startsWith('/__test/') && testDir ? path.join(testDir, path.basename(p)) : path.join(root, p.endsWith('/') ? p + 'index.html' : p);
  if (!file.startsWith(root) && !(testDir && file.startsWith(path.resolve(testDir)))) { res.writeHead(403).end(); return; }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404).end('not found'); return; }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' }).end(data);
  });
}).listen(8137, () => console.log('http://localhost:8137'));
