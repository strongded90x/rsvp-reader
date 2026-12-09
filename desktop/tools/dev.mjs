// Просмотр интерфейса в браузере: пересобирает web/ при изменениях и раздаёт build/app.
//   node tools/dev.mjs [--port 5176]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(ROOT, 'build', 'app');
const port = +(process.argv[process.argv.indexOf('--port') + 1] || 5176) || 5176;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };

let stamp = 0;
function rebuild() {
  try {
    execFileSync(process.execPath, [path.join(ROOT, 'build.mjs'), '--web'], { stdio: 'inherit' });
  } catch {}
  stamp = Date.now();
}
rebuild();
let t;
for (const d of [path.join(ROOT, 'web'), path.join(ROOT, '..', 'src', 'parsers'), path.join(ROOT, '..', 'src', 'utils')]) {
  fs.watch(d, () => {
    clearTimeout(t);
    t = setTimeout(rebuild, 150);
  });
}

http
  .createServer((req, res) => {
    const url = decodeURIComponent(req.url.split('?')[0]);
    if (url === '/__stamp') return res.end(String(stamp));
    const f = path.join(APP, url === '/' ? 'index.html' : url);
    if (!f.startsWith(APP) || !fs.existsSync(f)) {
      res.writeHead(404);
      return res.end();
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(f).pipe(res);
  })
  .listen(port, () => console.log(`http://localhost:${port}/`));
