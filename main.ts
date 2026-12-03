// CRIMSON CANYON GP — entrypoint harness (Node 22, stdlib only).
// Menyalin game/ + screenshots/ ke direktori output lalu menulis
// dossier.json lewat vendor/makefun-game.ts (kit, tidak diubah).
// Dijalankan 2x oleh grader di sandbox read-only; kedua run harus
// menulis byte yang sama.
//
//   MAKEFUN_OUTPUT_DIR=/tmp/out node main.ts
//   (default bila variabel tidak diset: /output)

import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Caps dari gate bounty (RULES.txt): game <=993 entri / <=48 MiB,
// screenshot <=4 file @ <=256 KiB, teks dossier <=163840 byte.
const CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
};

function main() {
  mkdirSync(outDir, { recursive: true });

  // Bersihkan hasil run sebelumnya di dalam outDir saja — run kedua
  // harus identik dengan run pertama.
  for (const name of ['game', 'screenshots', 'dossier.json']) {
    const target = join(outDir, name);
    if (existsSync(target)) rmSync(target, { recursive: true, force: true });
  }

  const gameSrc = join(here, 'game');
  const shotsSrc = join(here, 'screenshots');
  if (!existsSync(gameSrc)) throw new Error('main.ts: game/ tidak ditemukan di repo');
  if (!existsSync(shotsSrc)) throw new Error('main.ts: screenshots/ tidak ditemukan di repo');

  cpSync(gameSrc, join(outDir, 'game'), { recursive: true });
  cpSync(shotsSrc, join(outDir, 'screenshots'), { recursive: true });

  const dossier = buildDossier(outDir, CAPS);
  writeFileSync(join(outDir, 'dossier.json'), dossier);

  console.log(`CRIMSON CANYON GP -> ${outDir} (dossier ${dossier.length} bytes)`);
}

main();
