// Input keyboard + mouse untuk browser. Menghasilkan snapshot yang sama
// dengan yang dipakai sim-test (up/down/left/right/boost/boostEdge/
// anyEdge/pitPick/restartEdge) supaya dunia game & tes berbicara satu bahasa.

// Tombol yang dikenali (code dari KeyboardEvent).
const KEYMAP = {
  ArrowUp: 'up', KeyW: 'up',
  ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyR: 'right',
  Space: 'boost',
};

// Snapshot kosong: tidak ada tombol ditekan.
export function emptyInput() {
  return {
    up: false, down: false, left: false, right: false,
    boost: false, boostEdge: false, anyEdge: false,
    pitPick: null, restartEdge: false,
  };
}

export function createInput() {
  const held = { up: false, down: false, left: false, right: false, boost: false };
  let boostEdge = false;
  let anyEdge = false;
  let restartEdge = false;
  let pitPick = null;
  let lastClick = null;
  let trackKey = null; // '1' / '2' saat countdown (ganti sirkuit)
  let chassisKey = false; // 'C' saat countdown (ganti chassis)

  function onKeyDown(e) {
    const name = KEYMAP[e.code];
    if (name) {
      if (!held[name]) {
        if (name === 'boost') boostEdge = true;
        anyEdge = true;
      }
      held[name] = true;
      e.preventDefault();
      return;
    }
    if (e.code === 'KeyR') {
      restartEdge = true;
      anyEdge = true;
      e.preventDefault();
    } else if (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3') {
      // Pit: pilih kartu 1-3. Countdown: 1/2 juga ganti sirkuit (dibaca
      // main.js lewat consumeMeta, sesuai state saat itu).
      pitPick = Number(e.code.slice(-1)) - 1;
      anyEdge = true;
    }
    if (e.code === 'KeyC') {
      chassisKey = true;
      anyEdge = true;
    }
    if (e.code === 'Digit1' || e.code === 'Digit2') {
      trackKey = e.code === 'Digit1' ? 'canyon' : 'ridge';
    }
  }

  function onKeyUp(e) {
    const name = KEYMAP[e.code];
    if (name) held[name] = false;
  }

  function onMouseDown(e) {
    lastClick = { x: e.offsetX, y: e.offsetY };
    anyEdge = true;
  }

  // Pasang listener pada window + canvas. Kembalikan pelepasnya.
  function attach(canvas) {
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    if (canvas) canvas.addEventListener('mousedown', onMouseDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      if (canvas) canvas.removeEventListener('mousedown', onMouseDown);
    };
  }

  // Ambil snapshot sekali per frame; edge dikonsumsi (sekali baca).
  function read() {
    const snap = {
      ...held,
      boostEdge,
      anyEdge,
      pitPick,
      restartEdge,
    };
    boostEdge = false;
    anyEdge = false;
    restartEdge = false;
    pitPick = null;
    return snap;
  }

  // Pilihan sekali-tekan di luar snapshot (countdown): dibaca main.js.
  function consumeMeta() {
    const out = { trackKey, chassisKey, click: lastClick };
    trackKey = null;
    chassisKey = false;
    lastClick = null;
    return out;
  }

  return { attach, read, consumeMeta, held };
}
