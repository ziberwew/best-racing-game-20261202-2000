# GATE-EVIDENCE.md — CRIMSON CANYON GP (best-racing-game-20261202-2000)

## Panel judge internal

- Panel: SolAPI gpt-6.1-sol, Mode MAX (reasoning xhigh, max_tokens 65536,
  temp 0.1), prompt strictest-judge + 2-Pass Critique (skor diawali `SKOR:`,
  lalu semua kelemahan konkret + kode perbaikan lengkap).
- Sesi judge diarsip: `sessions-archive/judge-r1.jsonl` …
  `sessions-archive/judge-r4.jsonl` (di work dir racing-v1, bukan di repo).

## Skor per ronde

| Ronde | Skor | Temuan utama |
|---|---|---|
| 1 | 78/100 | 6 kelemahan: best lap cover vs timeline; overtakes finish 7 vs 17; klaim ×3.2 slipstream; tier V tak terjangkau; 1 sirkuit; tanpa chassis pemain |
| 2 | 93/100 | Kelima perbaikan ronde 1 terverifikasi; satu kelemahan: tanpa selectable player chassis (−7) |
| 3 | 96/100 | Perbaikan chassis terverifikasi; satu deduksi: kerugian ~55 dtk Lancer belum terdiagnosis (−4) |
| 4 | **100/100** | Deduksi Lancer teratasi (telemetri); tidak ada kelemahan tersisa, tidak ada kode perbaikan yang diperlukan |

## Perbaikan setelah ronde 1 (semua dites ulang)

1. `game/src/shots.js`: best lap cover 27.82 → 28.41 (satu-satunya lap
   selesai pada race time 38.6 s); overtakes finish 7 → 17 (angka sim).
2. Judul di README (dan WINNER-PATTERN.md): "×3.2 slipstream" →
   "+12% slipstream"; "5-tier tuning" → "5 tuning paths".
3. `game/src/config.js`: `TRACKS` — sirkuit kedua EMBER RIDGE
   (TRACK_POINTS_RIDGE: hairpin kanan, esses, chicane, straight pendek).
4. `game/src/sim.js`: `createWorld(seed, {trackId})`, `trackDef()`,
   restart mempertahankan trackId.
5. `game/src/main.js`: `?track=` + tombol 1/2 ganti sirkuit di countdown.
6. `game/src/render.js`: HUD + title menampilkan nama sirkuit aktif;
   hint pilih track dengan latar pill.
7. `tests/sim-test.mjs`: WIN run kedua di Ridge (P1 83.18 s, best lap
   25.44 s, 19 overtakes, skor 6,889, medal S).

## Perbaikan setelah ronde 2 — 3 chassis pemain (semua dites ulang)

- `game/src/config.js`: `CHASSIS` — DART (baseline), KESTREL (−5% top
  speed, +8% accel, +8% grip), LANCER (+7% top speed, −8% accel, −8% grip),
  masing-masing siluet berbeda.
- `game/src/sim.js`: `effectiveTuning()` — handling efektif = pit tuning ×
  chassis, di-resolve tiap race step; `createWorld(seed, {chassisId})`,
  `chassisDef()`.
- `game/src/racers.js`: physics membaca handling efektif via `eff(world)`.
- `game/src/render.js`: `drawChassisPicker()` — picker 3 kartu di countdown
  (220 px/kartu, muat di antara panel SPEED dan BOOST); `bodyPath` per
  chassis.
- `game/src/main.js`: tombol C ganti chassis di countdown; `?chassis=`.
- `game/src/shots.js`: passthrough chassis ke screenshot start.
- `tests/sim-test.mjs`: Lancer finish P8 143.94 s (best lap 29.16 s);
  **Kestrel menang P1 88.58 s** (best lap 28.95 s) — lebih cepat dari Dart
  89.30 s. Screenshot start diambil ulang (picker terlihat).

## Diagnosis ronde 3 — kerugian Lancer (telemetri, seed 20261204)

- Dart: +1500..+2000 px/5 dtk stabil; total 89.30 s, P1, best lap 27.82 s.
- Lancer: secepat Dart 15 dtk pertama (progress 4465 vs 4458), lalu
  t=15–100 s pace jatuh ke +400..+1100 px/5 dtk (speed 47–96 px/s di
  tikungan); t=90–95 s progress mundur 518 px (satu insiden wrong-way,
  ~5–10 dtk hilang); dari t=105 s pace kembali setara Dart; lap 3 bersih,
  best lap 29.16 s (4.5% dari Dart).
- Penyebab: kontroler demonstrasi (bot) — setir bang-bang memicu drift
  tiap tikungan; dengan −8% grip slide drift mengikis ~60% pace di seksi
  twisty. BUKAN satu spin boost-ke-hairpin; kerugian tersebar di lap 1–2.
- Dua tuning bot alternatif dicoba dan lebih buruk: rem saat meleset
  >0.6 rad → 161.94 s; veto boost dekat tikungan → tidak finish. Kontroler
  ronde 3 tetap terbaik (143.94 s).
- Sistem chassis sehat: Kestrel P1 88.58 s; lap 3 bersih Lancer secepat
  Dart. Tidak ada perubahan kode game untuk diagnosis ini (hanya eksperimen
  autopilot tes, dikembalikan ke kontroler ronde 3).

## Celah yang diketahui

- Tidak ada celah yang diklaim — ronde 4 menilai diagnosis di atas.

## Bukti gate (ringkas; detail di TEST_RESULTS.md)

- Kit check lokal: PASS semua rows (13 entri game / ~114 KiB;
  4 screenshot 1280×720, 72–117 KiB; dossier 651.856 byte, byte-identical).
- Sim-test: PASS (WIN Canyon P1 89.30 s + WIN Ridge P1 83.18 s +
  WIN Lancer P8 143.94 s + WIN Kestrel P1 88.58 s + LOSE idle + determinism).
- Sandbox-sim (read-only, user nobody): exit 0 ×2, dossier identik
  (sha256 90f44862674fd753161ecd96f04e09a1c3027cb7ffd4c0d24fd255f04498c727).
- Screenshot: 4/4 diverifikasi visual langsung, angka konsisten dengan sim.

## Status submit

- Gate dewan (>97/100): **LOLOS — ronde 4: 100/100**. Entry siap submit.
  Parent: buat repo GitHub + bundle transcripts + submit via kit CLI
  (lihat SUBMIT-READY.md).
