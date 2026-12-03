// RNG seeded (mulberry32) — semua keacakan game & sim berasal dari sini
// supaya satu seed selalu menghasilkan balapan yang identik.

// Mengembalikan fungsi () => angka di [0, 1).
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Acak bilangan bulat di [min, max] dari sebuah fungsi rng.
export function randInt(rng, min, max) {
  return min + Math.floor(rng() * (max - min + 1));
}

// Pilih satu elemen array secara acak.
export function pick(rng, arr) {
  return arr[Math.floor(rng() * arr.length)];
}
