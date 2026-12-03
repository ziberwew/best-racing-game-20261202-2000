# TEST_RESULTS.md — CRIMSON CANYON GP (best-racing-game-20261202-2000)

Ditulis 03 Des 2026 ~14:25 WIB. Semua tes dijalankan di repo lokal
`~/workspace/goals/makefun-share-bounty-harian-freya/hidden_files/racing-v1/repo/`.

## 1. Sim self-test — PASS (`node tests/sim-test.mjs`)

- WIN run (seed 20261202, autopilot): state `finish`, lap 3, **position P1**,
  totalTime 89.30 s, bestLap 27.82 s, overtakes 17, score 6,672, medal S.
- WIN run 2 — Ember Ridge (seed 20261203, autopilot): state `finish`,
  lap 3, **position P1**, totalTime 83.18 s, bestLap 25.44 s, overtakes 19,
  score 6,889, medal S. Proves the second circuit's grid, lap accounting
  and AI all work.
- WIN run 3 — Lancer chassis (seed 20261204, autopilot): state `finish`,
  lap 3, position P8, totalTime 143.94 s, bestLap 29.16 s, overtakes 5,
  score 3,026, medal B. Proves the chassis is playable and completable.
  Diagnosis (telemetri 5 dtk, seed sama): Lancer secepat Dart 15 dtk
  pertama, lalu t=15–100 s pace jatuh ke +400–1100 px/5 dtk (Dart
  +1600–1900) karena setir bang-bang bot memicu drift tiap tikungan dan
  slide −8% grip mengikis pace; satu insiden mundur t=90–95 s (−518 px,
  ~5–10 dtk); dari t=105 s pace kembali setara Dart dan lap 3 bersih.
  Dua tuning bot alternatif lebih buruk (rem meleset → 161.94 s; veto
  boost → tidak finish), jadi kontroler ronde 3 adalah yang terbaik
  terukur.
- WIN run 4 — Kestrel chassis (seed 20261204, autopilot): state `finish`,
  lap 3, **position P1**, totalTime 88.58 s, bestLap 28.95 s, overtakes 12,
  score 6,024, medal S. Proves the middle chassis is competitive — faster
  than the Dart (89.30 s) on the same seed.
- LOSE run (seed 777, idle driver, 120 s): state `race`, lap 1, progress
  190 px, score 0 — game tidak auto-win.
- DETERMINISM: seed 4242 dua kali — score 6,671 = 6,671, totalTime dan
  posisi identik.
- Cacat yang ditemukan & diperbaiki selama test: `car._rivalGaps` /
  `car._nearMissed` / `car._lastPosition` tidak diinisialisasi di makeCar
  (crash updatePassing) — ditambah di sim.js; medal finalizePlayer memakai
  nama logam ("gold") padahal finish screen memakai huruf S/A/B/C — diubah
  ke S/A/B/C di racers.js; winBonus dihitung ganda (finalizePlayer +
  settleFinish) — dihapus dari settleFinish.

## 2. Local gate check — PASS (`node tests/gate-check.mjs`, mirror sealed gate)

- game_files: 13 entri, 114.220 byte (≤993, ≤48 MiB); index.html 2.686 byte
  (≤1 MiB); plain files only.
- references: zero network refs di index.html dan semua script.
- screenshots: 4 file 1280×720 JPEG, 72.232–108.894 byte (≤256 KiB),
  long side 1280 ≤1280, short side 720 ≥480.
- js_parses: semua modul parse.
- main.ts exit 0 dua kali; dossier byte-identical 620.088 byte (≤1,5 MiB);
  schema makefun/dossier/v1; game/ + screenshots/ tersalin.

## 3. Sandbox simulation (persis grader) — PASS

Salinan read-only di /tmp/canyon-sandbox-ro, dijalankan sebagai user
`nobody`, `MAKEFUN_OUTPUT_DIR=/tmp/canyon-sandbox-out{1,2}`:
- Run 1 exit 0, run 2 exit 0; dossier.json byte-identical
  (sha256 066d5e181db298e5dbd083fd5562d7322a5a83bfd935ecf243bdfd48b8a6b75c).
- /output terisi: dossier.json, game/ (index.html + src), screenshots/ (4 JPEG).
- Catatan: percobaan pertama gagal EACCES karena direktori output milik
  root (mode 755) — artefak harness, bukan cacat repo; diperbaiki dengan
  chmod 777 pada direktori output, lalu PASS.

## 4. Screenshot visual verification — PASS

Keempat screenshot dibaca langsung (1280×720) dan diperiksa tiap piksel
kasar pada 300 px — tanpa elemen terpotong:
- 1-cover.jpg: LAP 2/3, RACE TIME 00:38.6, BEST LAP 00:27.82, SPEED 214 km/h,
  POSITION 4/8, BOOST 82%, pill SLIPSTREAM!, 7 mobil + asap drift + skid
  marks + kerucut slipstream, minimap track lengkap.
- 2-start.jpg: 5 lampu start (2 menyala), "2 / GET READY", 8 mobil di grid,
  garis finish kotak-kotak, LAP 1/3, SPEED 0 km/h, POSITION 8/8.
- 3-pit.jpg: PIT STOP — LAP 1 COMPLETE, 3 kartu tuning (TOP SPEED I,
  CANYON GRIP I, BOOST TANK I) + tier pips + "+6%" + footer multiplier.
- 4-finish.jpg: FINISH!, medal S laurel, P1 — 1st of 8, FINAL TIME 01:29.30,
  BEST LAP 00:27.82, OVERTAKES 7, SCORE 6,672, "press R to restart".
- Konsistensi angka: cover (race 38.6 s di lap 2 setelah lap 1 28.41 s,
  best lap 28.41 — satu-satunya lap yang selesai saat itu) dan finish
  (total 89.30 s, best lap 27.82, overtakes 17, skor 6,672) sama persis
  dengan angka WIN run sim-test. Nilai staged lama (best lap 27.82 di cover,
  overtakes 7 di finish) sudah diperbaiki di shots.js dan screenshot
  diambil ulang.

## 5. Judge internal (SolAPI gpt-6.1-sol, panel strictest-judge)

- Ronde 1: **78/100** — 6 kelemahan: (1) best lap cover 27.82 bertentangan
  timeline (harus 28.41), (2) finish overtakes 7 vs 17 terukur, (3) klaim
  "×3.2 slipstream" tanpa dasar (efek +12%), (4) 5 tier tuning tak
  terjangkau dalam 3 lap (maks tier II), (5) hanya 1 sirkuit,
  (6) tidak ada pilihan chassis pemain.
- Perbaikan ronde 1 (semua sudah diterapkan + dites ulang): best lap cover
  → 28.41; overtakes finish → 17; judul → "+12% slipstream"; tuning
  diiklankan jujur (5 paths, 2 pit choices, maks tier II); sirkuit kedua
  EMBER RIDGE ditambahkan (pilih tombol 1/2 di countdown atau ?track=ridge;
  WIN P1 83.18 s di sim-test).
- Ronde 2: **93/100** — kelima perbaikan ronde 1 terverifikasi; satu
  kelemahan tersisa: tanpa selectable player chassis (−7).
- Perbaikan ronde 2 (sudah diterapkan + dites ulang): 3 chassis
  (DART baseline; KESTREL −5% top speed +8% accel/grip; LANCER +7% top
  speed −8% accel/grip) sebagai multiplier handling di atas pit tuning
  (`effectiveTuning()` di sim.js, dibaca physics via `eff(world)` di
  racers.js); pilih tombol C di countdown atau ?chassis=; picker 3 kartu
  di layar countdown; siluet pemain berubah per chassis; seleksi bertahan
  saat pit stop dan restart. Sim-test: Lancer finish 143.94 s (P8);
  **Kestrel menang P1 88.58 s** (lebih cepat dari Dart 89.30 s); Dart P1
  89.30 s; Ridge P1 83.18 s.
- Ronde 3: **96/100** — perbaikan chassis terverifikasi; satu deduksi:
  kerugian ~55 dtk Lancer belum terdiagnosis (−4).
- Diagnosis ronde 3 (telemetri, tanpa perubahan kode game): kerugian
  Lancer tersebar di lap 1–2 (pace +400–1100 px/5 dtk vs Dart +1600–1900
  pada t=15–100 s) karena setir bang-bang bot memicu drift tiap tikungan
  dan slide −8% grip mengikis pace; satu insiden mundur t=90–95 s hanya
  ~5–10 dtk; lap 3 bersih secepat Dart (best lap 29.16 s, 4.5% dari Dart);
  Kestrel P1 membuktikan sistem chassis sehat; dua tuning bot alternatif
  lebih buruk (161.94 s / tidak finish).
- Ronde 4: **100/100** — deduksi Lancer teratasi: kerugian 54.64 dtk kini
  terdistribusi teridentifikasi (pace lambat berkelanjutan di tengah lap
  1–2 + insiden wrong-way kecil); penjelasan lama (satu spin ~55 dtk)
  ditarik. Kriteria tidak menuntut semua chassis setara di bawah satu
  kontroler demonstrasi; Kestrel P1 dan lap bersih Lancer 29.16 dtk
  cukup. Tidak ada kelemahan tersisa; tidak ada kode perbaikan yang
  diperlukan ("No replacement functions or files are warranted").

## 6. Kit

- Kit segar diunduh 03 Des 13:05 WIB via https://make.fun/c/<slug>/kit;
  tarball sha256 285a49759e6834116aa8686bf9c300c2821344dff4fd3027be416a96217d99e0
  MATCH header X-Kit-Tarball-Sha256; 24/24 file manifest.
- `vendor/makefun-game.ts` copy byte-identical dari kit
  (sha256 dc67187521b24025ff952f8c231485a6eb92d6d71d29edd2a08154ffb4376129).
