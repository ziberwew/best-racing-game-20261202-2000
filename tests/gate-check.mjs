// CRIMSON CANYON GP — gate check lokal (cermin gate tersegel kit).
// Memeriksa: game_files, references (tanpa network), screenshots,
// js_parses, dan main.ts 2x -> dossier byte-identik.
// Pakai: node tests/gate-check.mjs  (exit 0 hanya bila semua lolos)

import { readdirSync, readFileSync, statSync, existsSync, mkdtempSync } from 'node:fs';
import { join, extname } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const GAME = join(ROOT, 'game');
const SHOTS = join(ROOT, 'screenshots');

const MAX_ENTRIES = 993;
const MAX_GAME_BYTES = 48 * 1024 * 1024;
const MAX_INDEX_BYTES = 1024 * 1024;
const MAX_SHOT_BYTES = 256 * 1024;
const MAX_DOSSIER_BYTES = 1.5 * 1024 * 1024;

let failures = 0;
function check(ok, label, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures += 1;
}

// --- 1. game_files: hitung entri & byte di game/ ---
function walk(dir, base = '') {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const rel = base ? `${base}/${entry.name}` : entry.name;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push({ rel, dir: true, bytes: 0 });
      out.push(...walk(full, rel));
    } else if (entry.isFile()) {
      out.push({ rel, dir: false, bytes: statSync(full).size });
    } else {
      out.push({ rel, dir: false, bytes: 0, special: true });
    }
  }
  return out;
}
const entries = walk(GAME);
const files = entries.filter((e) => !e.dir);
const totalBytes = files.reduce((n, f) => n + f.bytes, 0);
check(entries.length <= MAX_ENTRIES, 'game_files count', `${entries.length} entri (<=${MAX_ENTRIES})`);
check(totalBytes <= MAX_GAME_BYTES, 'game_files bytes', `${totalBytes} byte (<=${MAX_GAME_BYTES})`);
check(!entries.some((e) => e.special), 'game_files plain', 'tanpa symlink / file spesial');
const indexPath = join(GAME, 'index.html');
const indexBytes = existsSync(indexPath) ? statSync(indexPath).size : -1;
check(indexBytes > 0 && indexBytes <= MAX_INDEX_BYTES, 'index.html size', `${indexBytes} byte (<=${MAX_INDEX_BYTES})`);

// --- 2. references: tanpa referensi network di html & js ---
const NETWORK = /(?:https?:)?\/\/[A-Za-z0-9]|\bhttps?:[A-Za-z0-9]/;
const srcFiles = files.filter((f) => ['.html', '.js', '.mjs'].includes(extname(f.rel)));
let netRefs = [];
for (const f of srcFiles) {
  const text = readFileSync(join(GAME, f.rel), 'utf8');
  // Abaikan komentar yang menyebut http sebagai contoh teks biasa? Tidak:
  // gate menghitung semua kemunculan — jadi nol toleransi di sini juga.
  if (NETWORK.test(text)) netRefs.push(f.rel);
}
check(netRefs.length === 0, 'references no-network', netRefs.length ? `di ${netRefs.join(', ')}` : 'nol referensi network');

// --- 3. screenshots: 3-4 file, dimensi & ukuran ---
function jpegSize(buf) {
  // Pindai marker JPEG sampai SOF0/2 untuk lebar x tinggi.
  if (buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) { i += 1; continue; }
    const marker = buf[i + 1];
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
    const len = buf.readUInt16BE(i + 2);
    if (marker === 0xc0 || marker === 0xc2) {
      return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
    }
    i += 2 + len;
  }
  return null;
}
const shots = existsSync(SHOTS)
  ? readdirSync(SHOTS).filter((n) => ['.jpg', '.jpeg', '.png'].includes(extname(n).toLowerCase())).sort()
  : [];
check(shots.length >= 3 && shots.length <= 4, 'screenshots count', `${shots.length} file`);
for (const name of shots) {
  const buf = readFileSync(join(SHOTS, name));
  const size = jpegSize(buf);
  const okSize = buf.length <= MAX_SHOT_BYTES;
  const okDim = size && size.w <= 1280 && size.h >= 480 && size.w >= 480;
  check(okSize && okDim, `screenshot ${name}`, size ? `${size.w}x${size.h}, ${buf.length} byte` : 'bukan JPEG valid');
}

// --- 4. js_parses: tiap modul harus lolos node --check ---
let parseFail = [];
for (const f of srcFiles.filter((x) => ['.js', '.mjs'].includes(extname(x.rel)))) {
  try {
    execFileSync('node', ['--check', join(GAME, f.rel)], { stdio: 'pipe' });
  } catch {
    parseFail.push(f.rel);
  }
}
check(parseFail.length === 0, 'js_parses', parseFail.length ? `gagal: ${parseFail.join(', ')}` : `${srcFiles.length} file sumber diperiksa`);

// --- 5. main.ts 2x -> dossier byte-identik ---
function runMain(outDir) {
  execFileSync('node', ['main.ts'], {
    cwd: ROOT,
    env: { ...process.env, MAKEFUN_OUTPUT_DIR: outDir },
    stdio: 'pipe',
  });
  return readFileSync(join(outDir, 'dossier.json'));
}
let dossierA = null;
let dossierB = null;
let mainError = null;
try {
  const dirA = mkdtempSync(join(tmpdir(), 'canyon-gate-a-'));
  const dirB = mkdtempSync(join(tmpdir(), 'canyon-gate-b-'));
  dossierA = runMain(dirA);
  dossierB = runMain(dirB);
} catch (err) {
  mainError = err;
}
check(mainError === null, 'main.ts exit 0 (2x)', mainError ? String(mainError.message).slice(0, 120) : 'dua run selesai');
if (dossierA && dossierB) {
  check(Buffer.compare(dossierA, dossierB) === 0, 'dossier byte-identical', `${dossierA.length} byte`);
  check(dossierA.length <= MAX_DOSSIER_BYTES, 'dossier size', `${dossierA.length} byte (<=${MAX_DOSSIER_BYTES})`);
  check(dossierA.includes(Buffer.from('makefun/dossier/v1')), 'dossier schema', 'makefun/dossier/v1');
}

if (failures > 0) {
  console.error(`GATE-CHECK FAIL: ${failures} baris gagal`);
  process.exit(1);
}
console.log('GATE-CHECK PASS: semua baris lolos');
