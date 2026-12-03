// CRIMSON CANYON GP — keyboard + mouse input (no DOM access at import time).
// The main loop also keeps its own held-keys set; this module is the input
// object the simulation reads: held directions plus one-frame edge flags
// (boostEdge, restartEdge, pitPick, mouseEdge) cleared by update().
const KEY_MAP = {
  ArrowUp: "up",
  KeyW: "up",
  ArrowDown: "down",
  KeyS: "down",
  ArrowLeft: "left",
  KeyA: "left",
  ArrowRight: "right",
  KeyD: "right",
  Space: "boost",
};

export function createInput() {
  const input = {
    up: false,
    down: false,
    left: false,
    right: false,
    boost: false,
    boostEdge: false,
    anyEdge: false,
    pitPick: -1,
    restartEdge: false,
    mouseX: -1,
    mouseY: -1,
    mouseEdge: false,
    _attached: false,
    _canvas: null,

    attach(canvas) {
      if (this._attached || !canvas || typeof window === "undefined") return;
      this._attached = true;
      this._canvas = canvas;
      window.addEventListener("keydown", (event) => {
        const field = KEY_MAP[event.code];
        if (field) {
          if (!event.repeat) {
            if (field === "boost") this.boostEdge = true;
            this.anyEdge = true;
          }
          this[field] = true;
        }
        if (event.code === "KeyR" && !event.repeat) {
          this.restartEdge = true;
          this.anyEdge = true;
        }
        const pit = /^(?:Digit|Numpad)([1-3])$/.exec(event.code);
        if (pit && !event.repeat) {
          this.pitPick = Number(pit[1]) - 1;
          this.anyEdge = true;
        }
      });
      window.addEventListener("keyup", (event) => {
        const field = KEY_MAP[event.code];
        if (field) this[field] = false;
      });
      window.addEventListener("blur", () => {
        this.up = this.down = this.left = this.right = this.boost = false;
      });
      canvas.addEventListener("pointermove", (event) => {
        const bounds = canvas.getBoundingClientRect();
        this.mouseX = (event.clientX - bounds.left) * canvas.width / Math.max(1, bounds.width);
        this.mouseY = (event.clientY - bounds.top) * canvas.height / Math.max(1, bounds.height);
      });
      canvas.addEventListener("pointerdown", (event) => {
        const bounds = canvas.getBoundingClientRect();
        this.mouseX = (event.clientX - bounds.left) * canvas.width / Math.max(1, bounds.width);
        this.mouseY = (event.clientY - bounds.top) * canvas.height / Math.max(1, bounds.height);
        this.mouseEdge = true;
        this.anyEdge = true;
      });
      canvas.addEventListener("pointerleave", () => {
        this.mouseX = -1;
        this.mouseY = -1;
      });
    },

    update() {
      this.boostEdge = false;
      this.anyEdge = false;
      this.pitPick = -1;
      this.restartEdge = false;
      this.mouseEdge = false;
    },
  };
  return input;
}

// Build an input object from a plain state (used by headless tests).
export function keysFromState(state) {
  const input = createInput();
  if (!state) return input;
  for (const key of ["up", "down", "left", "right", "boost"]) {
    input[key] = Boolean(state[key]);
  }
  input.boostEdge = Boolean(state.boostEdge);
  input.pitPick = Number.isInteger(state.pitPick) ? state.pitPick : -1;
  input.restartEdge = Boolean(state.restartEdge);
  return input;
}
