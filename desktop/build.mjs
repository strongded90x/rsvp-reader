// Сборка RSVP Reader для Windows: один файл dist/RSVP-Reader-<версия>.exe
//   node build.mjs          — интерфейс + exe
//   node build.mjs --web    — только интерфейс в build/app (для проверки в браузере)
// Интерфейс собирается esbuild-ом (парсеры общие с мобильным приложением из ../src),
// оболочка — системным csc (.NET Framework 4) с вшитыми WebView2 SDK и интерфейсом.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
const OUT = path.join(ROOT, 'build');
const APP = path.join(OUT, 'app');
const webOnly = process.argv.includes('--web');

fs.rmSync(APP, { recursive: true, force: true });
fs.mkdirSync(APP, { recursive: true });

// ── интерфейс ──
await esbuild.build({
  entryPoints: [path.join(ROOT, 'web', 'main.js')],
  bundle: true,
  minify: true,
  format: 'esm',
  target: 'chrome110',
  outfile: path.join(APP, 'main.js'),
  nodePaths: [path.join(ROOT, '..', 'node_modules')],
  define: { __VERSION__: JSON.stringify(VERSION) },
  legalComments: 'none',
  logLevel: 'warning',
});
fs.copyFileSync(path.join(ROOT, 'web', 'index.html'), path.join(APP, 'index.html'));
const css = await esbuild.transform(fs.readFileSync(path.join(ROOT, 'web', 'style.css'), 'utf8'), { loader: 'css', minify: true });
fs.writeFileSync(path.join(APP, 'style.css'), css.code);
const sizes = fs.readdirSync(APP).map((f) => `${f} ${(fs.statSync(path.join(APP, f)).size / 1024).toFixed(0)} КБ`);
console.log(`интерфейс: ${sizes.join(', ')}`);
if (webOnly) process.exit(0);

// ── zip (deflate) без сторонних библиотек ──
const CRC = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
const crc32 = (b) => {
  let c = -1;
  for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
};
function zip(files) {
  const parts = [];
  const central = [];
  let off = 0;
  for (const [name, data] of files) {
    const nm = Buffer.from(name, 'utf8');
    const comp = zlib.deflateRawSync(data, { level: 9 });
    const crc = crc32(data);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(8, 8);
    lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(nm.length, 26);
    parts.push(lh, nm, comp);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(8, 10);
    ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(nm.length, 28);
    ch.writeUInt32LE(off, 42);
    central.push(ch, nm);
    off += 30 + nm.length + comp.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cd, end]);
}
const files = fs.readdirSync(APP).map((f) => [f, fs.readFileSync(path.join(APP, f))]);
fs.writeFileSync(path.join(OUT, 'app.zip'), zip(files));

// ── иконка ──
const ico = path.join(OUT, 'rsvp.ico');
execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(ROOT, 'tools', 'make-icon.ps1'), ico], { stdio: 'inherit' });

// ── компиляция ──
const FW = 'C:/Windows/Microsoft.NET/Framework64/v4.0.30319';
const V = path.join(ROOT, 'vendor');
const core = path.join(V, 'Microsoft.Web.WebView2.Core.dll');
const wf = path.join(V, 'Microsoft.Web.WebView2.WinForms.dll');
const loader = path.join(V, 'WebView2Loader.dll');
for (const f of [core, wf, loader]) {
  if (!fs.existsSync(f)) throw new Error(`Нет ${f}: положите DLL из NuGet-пакета Microsoft.Web.WebView2 (lib/net462 и runtimes/win-x64/native)`);
}
fs.mkdirSync(path.join(ROOT, 'dist'), { recursive: true });
const exe = path.join(ROOT, 'dist', `RSVP-Reader-${VERSION}.exe`);
const src = fs.readFileSync(path.join(ROOT, 'src', 'RsvpReader.cs'), 'utf8').replaceAll('__VERSION__', VERSION);
const srcOut = path.join(OUT, 'RsvpReader.cs');
fs.writeFileSync(srcOut, src);
execFileSync(path.join(FW, 'csc.exe'), [
  '/nologo', '/target:winexe', '/platform:x64', '/optimize+', '/codepage:65001',
  `/out:${exe}`,
  `/win32icon:${ico}`,
  `/reference:${core}`, `/reference:${wf}`,
  '/reference:System.Windows.Forms.dll', '/reference:System.Drawing.dll', '/reference:System.IO.Compression.dll',
  `/resource:${path.join(OUT, 'app.zip')},app.zip`,
  `/resource:${core},Microsoft.Web.WebView2.Core.dll`,
  `/resource:${wf},Microsoft.Web.WebView2.WinForms.dll`,
  `/resource:${loader},WebView2Loader.dll`,
  `/resource:${ico},rsvp.ico`,
  srcOut,
], { stdio: 'inherit' });
console.log(`Готово: ${exe} (${(fs.statSync(exe).size / 1024).toFixed(0)} КБ)`);
