// The live sea: steps the Blood module at a fixed rate and draws its cells.
import { createRenderer } from './renderer.js';
import { createSettings, LAYERS } from './controls.js';
import { CELL_ASPECT, fitCells, loadEngine } from './engine.js';

const canvas = document.getElementById('sea');
const note = document.getElementById('note');
const say = (text) => { note.hidden = !text; note.textContent = text; };

// The grid is a cell budget plus a cell shape, so 16:9 gives `detail` columns by
// half as many rows, and any other picture shape gets the same detail.
function layout(maxCells, fill, detail) {
  const dpr = window.devicePixelRatio || 1;
  const W = innerWidth * dpr, H = innerHeight * dpr;
  const shape = fill ? W / H : 16 / 9;
  const w = Math.min(W, H * shape), h = w / shape;
  // When filling, small screens get fewer, larger characters.
  const wanted = Math.min(maxCells, (detail * detail) / 2);
  const budget = fill ? Math.min(wanted, (w * h) / (5 * dpr) ** 2) : wanted;
  const cols = Math.max(1, Math.floor(Math.sqrt((budget * shape) / CELL_ASPECT) + 1e-6));
  const rows = Math.max(1, Math.min(Math.floor(maxCells / cols), Math.round((cols * CELL_ASPECT) / shape)));
  const grid = fitCells(cols, rows, w, h);
  return { ...grid, aspect: (cols * grid.cw) / (rows * grid.ch) };
}

async function main() {
  const { engine: sea, allocate, ramp } = await loadEngine();
  const world = allocate(sea.swell_world_size());
  const draw = createRenderer(canvas, ramp);

  let grid, stale = true, warm = 0;
  const { values, nudge, save, stats } = createSettings((key) => {
    if (key === 'swell') fillSea();
    sea.swell_tune(world, values.wind, values.foam);
    setLayers();
    stale = true;
  });
  function setLayers() {
    for (const [key, , number] of LAYERS) sea.swell_layer(world, number, values[`${key}-on`] ? values[key] ?? 1 : 0);
  }
  function fillSea() {
    sea.swell_sea(world, values.swell, values.wind, values.foam, values.seed);
    warm = Math.max(Math.round(values.t * 60), 0);
  }
  function frameView() {
    grid = layout(sea.swell_max_cells(), values.fill, values.detail);
    grid.blocks = values.blocks;
    // Tilt so the same strip of sand stays at the bottom for any height and zoom.
    const fov = values.fov * Math.PI / 180;
    const pitch = fov / 2 + 0.0086 - Math.atan((values.height - 6) / 175);
    sea.swell_view(world, grid.cols, grid.rows, grid.aspect, values.height, 250, pitch, fov, values.orbit * Math.PI / 180);
    stale = false;
  }
  fillSea();
  setLayers();
  addEventListener('resize', () => { stale = true; });
  // Drag sideways to orbit, up and down to change height.
  canvas.addEventListener('pointerdown', (event) => { if (event.isPrimary && event.button === 0) canvas.setPointerCapture(event.pointerId); });
  canvas.addEventListener('pointermove', (event) => {
    if (!canvas.hasPointerCapture(event.pointerId)) return;
    nudge({ orbit: event.movementX * 100 / canvas.clientWidth, height: event.movementY * 46 / canvas.clientHeight });
  });
  canvas.addEventListener('lostpointercapture', save);

  let last = performance.now(), owed = 0, frames = 0, cost = 0, since = last;
  const frame = (now) => {
    requestAnimationFrame(frame);
    // The first frame's timestamp can precede `last`, and a negative count would wrap in WASM.
    owed += Math.min(Math.max(now - last, 0), 100) * 0.06 * values.speed;
    last = now;
    const t0 = performance.now();
    if (warm) {
      // Run in the unseen history a slice at a time, so the page stays responsive.
      while (warm && performance.now() - t0 < 40) { const n = Math.min(warm, 10); sea.swell_step(world, n); warm -= n; }
      owed = 0;
      if (warm) return;
    }
    // At 30 fps, wait for two steps and draw them together.
    const batch = values.half ? 2 : 1;
    const ticks = Math.floor(owed / batch) * batch;
    owed -= ticks;
    // Nothing moved: a screen faster than the simulation, or speed 0. The last picture stays up.
    if (!ticks && !stale) return;
    if (ticks) sea.swell_step(world, ticks);
    if (stale) frameView();
    sea.swell_render(world);
    cost += performance.now() - t0;
    draw(new Uint8Array(sea.memory.buffer, world, grid.cols * grid.rows * 4), grid);
    if (stats && ++frames === 60) {
      say(`${(60000 / (now - since)).toFixed(0)} fps, Blood ${(cost / 60).toFixed(1)} ms, ${grid.cols} x ${grid.rows}`);
      frames = cost = 0;
      since = now;
    }
  };
  requestAnimationFrame(frame);
}

main().catch((error) => say(error.message));
