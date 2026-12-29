// Records web/angle-1.tape to web/angle-5.tape: a 30 second loop of the live sea from each angle.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads';

const FPS = 30, SECONDS = 30, FADE = 2, FOV = 9.2, DEG = Math.PI / 180;
// `start` is the second of the live sea (seed 7) where that angle's loop joins most smoothly.
const ANGLES = {
  1: { cols: 300, orbit: -21.63, height: 41.14, start: 206 },
  2: { cols: 300, orbit: -0.68, height: 39.13, start: 202.5 },
  3: { cols: 300, orbit: 8.76, height: 46.42, start: 98 },
  4: { cols: 200, orbit: 9.85, height: 42.06, start: 203.5 },
  5: { cols: 200, orbit: 0, height: 40, start: 203.5 },
};

if (isMainThread) {
  const lines = await Promise.all(Object.keys(ANGLES).map((angle) => new Promise((done, fail) => {
    new Worker(new URL(import.meta.url), { workerData: angle }).on('message', done).on('error', fail);
  })));
  console.log(lines.join('\n'));
} else {
  const { cols: COLS, orbit, height, start } = ANGLES[workerData], ROWS = COLS / 2;
  const e = (await WebAssembly.instantiate(fs.readFileSync(new URL('../web/swell.wasm', import.meta.url)), {})).instance.exports;
  e.__wasm_call_ctors?.();
  const allocate = (size) => { const at = e.blood_alloc(size, 16) >>> 0; new Uint8Array(e.memory.buffer, at, size).fill(0); return at; };
  const bytes = (at, size) => new Uint8Array(e.memory.buffer, at, size);
  const SIZE = COLS * ROWS * 4, FRAMES = FPS * SECONDS, JOIN = FPS * FADE;
  const world = allocate(e.swell_world_size()), tape = allocate(e.swell_tape_size()), early = allocate(SIZE), out = allocate(131072);
  e.swell_sea(world, 1, 1, 1, 7);
  const pitch = FOV * DEG / 2 + 0.0086 - Math.atan((height - 6) / 175);
  assert.equal(e.swell_view(world, COLS, ROWS, 16 / 9, height, 250, pitch, FOV * DEG, orbit * DEG), 0);
  const film = () => { e.swell_step(world, 60 / FPS); e.swell_render(world); };

  // The two seconds before the loop starts; its end fades into them, so the start follows on.
  e.swell_step(world, (start - FADE) * 60);
  const before = [];
  assert.equal(e.swell_tape_record(tape, COLS, ROWS, FRAMES), 0);
  for (let i = 0; i < JOIN; i++) {
    film();
    before.push(bytes(world, SIZE).slice());
    e.swell_tape_settle(tape, world, SIZE);
  }
  const parts = [];
  for (let i = 0; i < FRAMES; i++) {
    film();
    const late = i - (FRAMES - JOIN);
    if (late >= 0) {
      bytes(early, SIZE).set(before[late]);
      e.swell_tape_fade(world, SIZE, early, SIZE, (late + 1) / (JOIN + 1));
    }
    const size = e.swell_tape_write(tape, world, SIZE);
    // The player waits for 65536 bytes before unpacking a frame.
    assert.ok(size > 0 && size < 65536, `frame ${i} packed to ${size} bytes`);
    e.swell_tape_out(tape, out, size);
    parts.push(Buffer.from(bytes(out, size)));
  }
  const all = Buffer.concat(parts);
  fs.writeFileSync(new URL(`../web/angle-${workerData}.tape`, import.meta.url), all);
  parentPort.postMessage(`angle ${workerData}: ${SECONDS} s, ${(all.length / 1e6).toFixed(2)} MB`);
}
