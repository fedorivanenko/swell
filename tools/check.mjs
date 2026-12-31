// Headless checks on the built module: self-contained, deterministic, stable, coherent, timed.
import fs from 'node:fs';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads';

const bytes = fs.readFileSync(new URL('../web/swell.wasm', import.meta.url));
const module = await WebAssembly.compile(bytes);

async function open(seed = 7) {
  const e = (await WebAssembly.instantiate(module, {})).exports;
  e.__wasm_call_ctors?.();
  const size = e.swell_world_size(), w = e.blood_alloc(size, 16) >>> 0, out = e.blood_alloc(32, 16) >>> 0;
  new Uint8Array(e.memory.buffer, w, size).fill(0);
  e.swell_sea(w, 1, 1, 1, seed);
  assert.equal(e.swell_view(w, 400, 200, 16 / 9, 40, 250, -5.9 * Math.PI / 180, 9.2 * Math.PI / 180, 0), 0);
  const cells = () => Buffer.from(new Uint8Array(e.memory.buffer, w, 320000));
  const stats = () => {
    e.swell_stats(w, out, 7);
    const [height, least, roller, foam, spray, top, curls] = new Float32Array(e.memory.buffer, out, 7);
    return { height, least, roller, foam, spray, top, curls };
  };
  return { e, w, size, cells, stats };
}
const picture = (s) => { s.e.swell_render(s.w); return crypto.createHash('sha256').update(s.cells()).digest('hex'); };

const jobs = {
  // Ten simulated minutes without a break: foam, breaking and spray all carry history.
  async long() {
    const s = await open();
    let low = 1, high = 0, foam = 0, spray = 0, broke = 0, curls = 0, curling = false;
    for (let t = 0; t < 600; t++) {
      s.e.swell_step(s.w, 60);
      s.e.swell_render(s.w);
      const k = s.cells();
      let sum = 0;
      for (let i = 0; i < k.length; i += 4) {
        if (k[i] >= 22 || k[i + 3] >= 4) throw new Error(`bad cell at ${t} s`);
        sum += k[i + 1];
      }
      const mean = sum / 80000 / 255, q = s.stats();
      low = Math.min(low, mean); high = Math.max(high, mean);
      for (const [name, v] of Object.entries(q)) assert.ok(Number.isFinite(v), `${name} at ${t} s`);
      // Breaking only removes energy, and never more than the model allows.
      assert.ok(q.height <= 1 && q.least >= 0.659 && q.roller <= 1 && q.foam <= 1, `out of bounds at ${t} s`);
      assert.ok(q.top < 60, `spray at ${q.top} m`);
      if (q.curls > 5 && !curling) curls++;
      curling = q.curls > 0;
      if (t >= 30) { foam += q.foam / 570; spray += q.spray / 570; broke += (1 - q.height) / 570; }
    }
    assert.ok(low > 0.1 && high < 0.8, `mean light out of range: ${low}..${high}`);
    assert.ok(foam > 0.05 && spray > 50 && broke > 0.005, 'surf must be active');
    assert.ok(curls > 10, `only ${curls} curling waves`);
    return `ten minutes: light ${low.toFixed(2)}..${high.toFixed(2)}, mean foam ${foam.toFixed(2)}, mean spray ${spray.toFixed(0)}, ${curls} curling waves`;
  },
  // Same seed and tick count give the same picture, however ticks are batched or drawn.
  async repeat() {
    const a = await open(), b = await open(), c = await open(8);
    for (let i = 0; i < 1500; i++) { a.e.swell_step(a.w, 1); if (i % 50 === 0) a.e.swell_render(a.w); }
    b.e.swell_step(b.w, 1500); c.e.swell_step(c.w, 1500);
    const p = picture(a);
    assert.equal(p, picture(b), 'deterministic');
    assert.notEqual(p, picture(c), 'seed matters');
    return 'deterministic for a fixed seed';
  },
  // Every end of the control ranges stays finite, bounded and drawable.
  async extremes() {
    for (const [size, wind, foam] of [[0.1, 0, 0], [1.6, 2, 2], [1.6, 0, 2], [9, -5, 99], [0.1, 2, 0]]) {
      const s = await open();
      s.e.swell_sea(s.w, size, wind, foam, 3);
      for (let i = 0; i < 20; i++) {
        s.e.swell_step(s.w, 60);
        s.e.swell_render(s.w);
        const q = s.stats();
        for (const [name, v] of Object.entries(q)) assert.ok(Number.isFinite(v), `${name} at swell ${size}`);
        assert.ok(q.height <= 1 && q.roller <= 1 && q.foam <= 1 && q.top < 80, `bounds at swell ${size}`);
      }
      if (foam === 0) assert.equal(s.stats().foam, 0, 'no foam when foam is off');
    }
    return 'control extremes stay stable';
  },
  // Every orbit angle, lens and height the page allows shows water to the picture's edges.
  async orbit() {
    const s = await open(), rad = Math.PI / 180;
    s.e.swell_step(s.w, 2880);
    assert.ok(s.stats().curls > 5, 'must be checked while a lip is in the air');
    for (const aspect of [0.5, 16 / 9, 3]) for (const height of [24, 40, 70]) for (const fov of [6, 13]) {
      const pitch = fov * rad / 2 + 0.0086 - Math.atan((height - 6) / 175);
      for (let yaw = -50; yaw <= 50; yaw += 10) {
        s.e.swell_view(s.w, 200, 100, aspect, height, 250, pitch, fov * rad, yaw * rad);
        s.e.swell_render(s.w);
        const k = s.cells();
        // Palette 0 is sky: it may only run down from the top, never show through below water.
        for (let x = 0; x < 200; x++) for (let y = 1; y < 100; y++) {
          const at = (y * 200 + x) * 4 + 3;
          assert.ok(k[at] !== 0 || k[at - 800] === 0, `gap at ${x},${y}: aspect ${aspect}, height ${height}, view ${fov}, orbit ${yaw}`);
        }
        assert.notEqual(k[(99 * 200) * 4 + 3], 0, 'left edge covered');
        assert.notEqual(k[(99 * 200 + 199) * 4 + 3], 0, 'right edge covered');
      }
    }
    return 'no gaps from any orbit angle';
  },
  // Every recorded loop unpacks to whole pictures, moves smoothly across its join and repeats exactly.
  async tapes() {
    const e = (await WebAssembly.instantiate(module, {})).exports, notes = [];
    e.__wasm_call_ctors?.();
    const size = e.swell_tape_size(), tape = e.blood_alloc(size, 16) >>> 0;
    new Uint8Array(e.memory.buffer, tape, size).fill(0);
    for (const angle of [1, 2, 3, 4, 5]) {
      const file = fs.readFileSync(new URL(`../web/angle-${angle}.tape`, import.meta.url));
      const data = e.blood_alloc(file.length, 16) >>> 0;
      new Uint8Array(e.memory.buffer, data, file.length).set(file);
      assert.equal(e.swell_tape_open(tape, data, file.length), 0);
      const n = file.readUInt16LE(0) * file.readUInt16LE(2) * 4, frames = file.readUInt16LE(4);
      const next = () => { const i = e.swell_tape_play(tape, data, file.length); return [i, Buffer.from(new Uint8Array(e.memory.buffer, tape, n))]; };
      const [, first] = next(), changes = [];
      for (let i = 1, before = first; i <= frames; i++) {
        const [at, now] = next();
        assert.equal(at, i % frames);
        let change = 0;
        for (let k = 0; k < n; k += 4) {
          if (now[k] >= 22) throw new Error(`bad character in angle ${angle}, frame ${at}`);
          change += Math.abs(now[k + 1] - before[k + 1]);
        }
        changes.push(change / (n / 4) / 255);
        if (i === frames) assert.ok(now.equals(first), 'the loop repeats exactly');
        before = now;
      }
      const join = changes.at(-1), usual = changes.sort((a, b) => a - b)[Math.floor(frames * 0.99)];
      assert.ok(join <= usual, `angle ${angle} jumps at the join: ${join} against ${usual}`);
      // Damaged data must not crash the page.
      new Uint8Array(e.memory.buffer, data + 1000, 5000).fill(170);
      e.swell_tape_open(tape, data, file.length);
      for (let i = 0; i < 20; i++) next();
      assert.equal(e.swell_tape_open(tape, data, 4), 1, 'too short to be a tape');
      e.blood_free(data, file.length);
      notes.push(`${(file.length / 1e6).toFixed(1)} MB`);
    }
    return `five loops join and repeat (${notes.join(', ')})`;
  },
  // Every layer changes the picture, none of them the sea, and normal amounts restore it exactly.
  async layers() {
    const s = await open(), { e, w } = s, rad = Math.PI / 180;
    // The usual view of the page, with sand and the walker in it, while a lip is in the air.
    e.swell_view(w, 200, 100, 16 / 9, 40, 250, 4.6 * rad + 0.0086 - Math.atan(34 / 175), 9.2 * rad, 0);
    e.swell_step(w, 2880);
    assert.ok(s.stats().curls > 5, 'must be checked while a lip is in the air');
    const normal = picture(s), sea = s.stats();
    let layers = 0;
    for (; e.swell_layer(w, layers, 1) === 0; layers++) {
      for (const amount of [0, 2]) {
        e.swell_layer(w, layers, amount);
        // The walker and the curling lip are only on or off.
        if (amount === 0 || (layers !== 9 && layers !== 11)) assert.notEqual(picture(s), normal, `layer ${layers} at ${amount} does nothing`);
      }
      e.swell_layer(w, layers, 1);
      assert.equal(picture(s), normal, `layer ${layers} does not come back`);
    }
    assert.equal(layers, 13);
    for (let i = 0; i < layers; i++) e.swell_layer(w, i, 0);
    e.swell_render(w);
    assert.deepEqual(s.stats(), sea, 'layers must not touch the sea');
    return `${layers} layers switch and restore`;
  },
  // Consecutive frames differ a little, not a lot.
  async motion() {
    const s = await open();
    assert.equal(s.e.swell_view(s.w, 401, 200, 2, 40, 250, 0, 0.1, 0), 1, 'oversized grid must be refused');
    // Long enough to rear up, throw a lip, land it and collapse.
    s.e.swell_step(s.w, 2600);
    let worst = 0;
    s.e.swell_render(s.w);
    for (let n = 0, before = s.cells(); n < 600; n++) {
      s.e.swell_step(s.w, 1); s.e.swell_render(s.w);
      const after = s.cells();
      let change = 0;
      for (let i = 1; i < after.length; i += 4) change += Math.abs(before[i] - after[i]);
      change /= 80000 * 255;
      assert.ok(change > 0 && change < 0.05, `frame-to-frame change ${change}`);
      worst = Math.max(worst, change);
      before = after;
    }
    return `largest frame-to-frame change ${worst.toFixed(4)}`;
  },
};

if (!isMainThread) {
  parentPort.postMessage(await jobs[workerData]());
} else {
  assert.equal(WebAssembly.Module.imports(module).length, 0, 'module must be self-contained');
  await Promise.all(Object.keys(jobs).map((name) => new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: name });
    worker.once('message', (line) => { console.log(`ok  ${line}`); resolve(); });
    worker.once('error', reject);
  })));
  // Timed alone, once the other checks have finished.
  const s = await open(), step = [], draw = [];
  s.e.swell_step(s.w, 2700);
  for (let i = 0; i < 200; i++) {
    const a = performance.now(); s.e.swell_step(s.w, 1);
    const b = performance.now(); s.e.swell_render(s.w);
    step.push(b - a); draw.push(performance.now() - b);
  }
  const at = (v, q) => v.sort((x, y) => x - y)[Math.floor(v.length * q)].toFixed(1);
  console.log(`    simulate ${at(step, 0.5)} ms (p95 ${at(step, 0.95)}), draw ${at(draw, 0.5)} ms (p95 ${at(draw, 0.95)}), Node ${process.version} ${process.arch}`);
  console.log(`    memory ${(s.e.memory.buffer.byteLength / 1048576).toFixed(1)} MB, wasm ${bytes.length} B, gzip ${zlib.gzipSync(bytes, { level: 9 }).length} B`);
}
