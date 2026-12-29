// Plays a recorded loop: the Blood module unpacks 30 pictures a second, the renderer draws them.
import { createRenderer } from './renderer.js';
import { loadEngine, fitCells } from './engine.js';

const FPS = 30;
const note = document.getElementById('note');
const say = (text) => { note.hidden = !text; note.textContent = text; };
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const query = new URLSearchParams(location.search);

async function main() {
  const { engine, allocate, ramp } = await loadEngine();
  const draw = createRenderer(document.getElementById('sea'), ramp);
  const tape = allocate(engine.swell_tape_size());
  const buttons = [...document.querySelectorAll('button[data-angle]')];
  let data = 0, size = 0, cols = 0, rows = 0, wanted, grid;
  let owed = 0, last = 0, fresh = false, frames = 0, cost = 0, since = 0;

  const fit = () => {
    if (!cols) return;
    const dpr = window.devicePixelRatio || 1;
    const width = Math.min(innerWidth, innerHeight * 16 / 9) * dpr;
    grid = fitCells(cols, rows, width, width * 9 / 16);
    fresh = true;
  };

  async function show(angle) {
    wanted = angle;
    for (const b of buttons) b.setAttribute('aria-pressed', b.dataset.angle === angle);
    const response = await fetch(`angle-${angle}.tape`);
    if (!response.ok) throw new Error(`angle-${angle}.tape is missing. Run "make bake".`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (wanted !== angle) return; // Another angle was chosen meanwhile.
    if (data) engine.blood_free(data, size);
    size = bytes.length;
    data = allocate(size);
    new Uint8Array(engine.memory.buffer, data, size).set(bytes);
    if (engine.swell_tape_open(tape, data, size)) throw new Error(`angle-${angle}.tape is damaged.`);
    [cols, rows] = new Uint16Array(bytes.buffer, 0, 2);
    engine.swell_tape_play(tape, data, size);
    owed = 0;
    fit();
  }

  for (const b of buttons) b.addEventListener('click', () => {
    query.set('angle', b.dataset.angle);
    history.replaceState(null, '', `?${query}`);
    show(b.dataset.angle).catch((error) => say(error.message));
  });
  addEventListener('resize', fit);

  const frame = (now) => {
    requestAnimationFrame(frame);
    // After a pause, such as a hidden tab, carry on rather than catch up.
    owed = still ? 0 : owed + Math.min(Math.max(now - last, 0), 100) * FPS / 1000;
    last = now;
    if (!grid || (owed < 1 && !fresh)) return;
    const t0 = performance.now();
    for (; owed >= 1; owed--) engine.swell_tape_play(tape, data, size);
    cost += performance.now() - t0;
    fresh = false;
    draw(new Uint8Array(engine.memory.buffer, tape, cols * rows * 4), grid);
    if (query.has('stats') && ++frames === FPS) {
      say(`${(FPS * 1000 / (now - since)).toFixed(0)} fps, Blood ${(cost / FPS).toFixed(2)} ms, ${cols} x ${rows}`);
      frames = cost = 0;
      since = now;
    }
  };
  const asked = query.get('angle');
  await show(buttons.some((b) => b.dataset.angle === asked) ? asked : '1');
  requestAnimationFrame((now) => { last = since = now; frame(now); });
}

main().catch((error) => say(error.message));
