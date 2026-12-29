// Loads the Blood module, and works out how a grid of characters fits the window.
export async function loadEngine() {
  const response = await fetch(new URL('swell.wasm', import.meta.url), { cache: 'no-cache' });
  if (!response.ok) throw new Error('swell.wasm is missing. Run "make build".');
  const { instance } = await WebAssembly.instantiate(await response.arrayBuffer(), {});
  const engine = instance.exports;
  engine.__wasm_call_ctors?.();
  // Zeroed memory for one of the engine's structures.
  const allocate = (size) => {
    const at = engine.blood_alloc(size, 16) >>> 0;
    if (!at) throw new Error('Not enough memory.');
    new Uint8Array(engine.memory.buffer, at, size).fill(0);
    return at;
  };
  const text = allocate(64);
  const ramp = new TextDecoder().decode(new Uint8Array(engine.memory.buffer, text, engine.swell_ramp(text, 64)));
  return { engine, allocate, ramp };
}

// Cell width over height that gives a 2:1 grid a 16:9 picture.
export const CELL_ASPECT = 8 / 9;

// Whole device pixels per cell keep the characters even.
export function fitCells(cols, rows, width, height, round = Math.floor) {
  const dpr = window.devicePixelRatio || 1;
  return { cols, rows, dpr, cw: Math.max(1, round(width / cols)), ch: Math.max(1, round(height / rows)) };
}
