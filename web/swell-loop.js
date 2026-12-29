// <swell-loop src="angle-4.tape"></swell-loop>
// Plays a recorded loop, as wide as its container and always 16:9. It starts while the file is still
// arriving, stops when scrolled out of view, and stays on its first picture for reduced motion.
import { createRenderer } from './renderer.js';
import { fitCells, loadEngine } from './engine.js';

const FPS = 30;
// More than any one frame needs, so a frame is only unpacked once all of it is here.
const AHEAD = 65536;
const still = matchMedia('(prefers-reduced-motion: reduce)');
let shared;

class SwellLoop extends HTMLElement {
  static observedAttributes = ['src'];
  #canvas; #draw; #grid; #engine; #ramp; #tape = 0;
  #data = 0; #room = 0; #size = 0; #whole = false; #cols = 0; #rows = 0;
  #load; #seen = false; #ticking = 0; #owed = 0; #last = 0;
  #stats = { frames: 0, cost: 0, since: 0 };
  #resize = new ResizeObserver(() => this.#fit());
  #sight = new IntersectionObserver(([entry]) => { this.#seen = entry.isIntersecting; this.#run(); });

  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>
      :host { display: block; aspect-ratio: 16 / 9; overflow: hidden; background: #000; }
      :host([hidden]) { display: none; }
      canvas { display: block; width: 100%; height: 100%; }
    </style><canvas></canvas>`;
    this.#canvas = root.querySelector('canvas');
    this.#canvas.addEventListener('webglcontextlost', (event) => event.preventDefault());
    this.#canvas.addEventListener('webglcontextrestored', () => { this.#draw = null; this.#paint(); });
  }

  connectedCallback() {
    if (!this.hasAttribute('role')) this.setAttribute('role', 'img');
    if (!this.hasAttribute('aria-label')) this.setAttribute('aria-label', 'Large ocean waves breaking off a beach, drawn in text characters');
    this.#resize.observe(this);
    this.#sight.observe(this);
    this.#open();
  }

  disconnectedCallback() {
    this.#resize.disconnect();
    this.#sight.disconnect();
    this.#load?.abort();
    this.#load = null;
    this.#seen = false;
    this.#run();
    if (this.#data) this.#engine.blood_free(this.#data, this.#room);
    if (this.#tape) this.#engine.blood_free(this.#tape, this.#engine.swell_tape_size());
    this.#data = this.#tape = this.#room = this.#cols = 0;
  }

  attributeChangedCallback() { if (this.isConnected) this.#open(); }

  async #open() {
    this.#load?.abort();
    const load = this.#load = new AbortController(), { signal } = load;
    const src = this.getAttribute('src');
    if (!src) return;
    try {
      const [{ engine, allocate, ramp }, response] = await Promise.all([shared ??= loadEngine(), fetch(src, { signal })]);
      if (signal.aborted) return;
      if (!response.ok) throw new Error(`${src} could not be loaded (${response.status}).`);
      this.#engine = engine;
      this.#ramp = ramp;
      this.#tape ||= allocate(engine.swell_tape_size());
      this.#size = this.#cols = 0;
      this.#whole = false;
      const reader = response.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (signal.aborted) return;
        if (done) this.#whole = true; else this.#store(value, allocate);
        if (!this.#cols && (this.#whole || this.#size > AHEAD)) {
          if (engine.swell_tape_open(this.#tape, this.#data, this.#size)) throw new Error(`${src} is not a loop.`);
          [this.#cols, this.#rows] = new Uint16Array(engine.memory.buffer, this.#data, 2);
          engine.swell_tape_play(this.#tape, this.#data, this.#size);
          this.#owed = 0;
          this.#fit();
          this.#run();
          // The first picture is all that reduced motion needs.
          if (still.matches) { await reader.cancel(); return; }
        }
        if (done) return;
      }
    } catch (error) {
      if (signal.aborted) return;
      shared = this.#engine && shared;
      console.error(error);
      this.dispatchEvent(new CustomEvent('error', { detail: error.message }));
    }
  }

  // Adds bytes to the file held in the engine's memory, moving it when it outgrows its place.
  #store(bytes, allocate) {
    const engine = this.#engine;
    if (this.#size + bytes.length > this.#room) {
      const room = Math.max(this.#room * 2, this.#size + bytes.length, 1 << 20), data = allocate(room);
      if (this.#data) {
        new Uint8Array(engine.memory.buffer).copyWithin(data, this.#data, this.#data + this.#size);
        engine.blood_free(this.#data, this.#room);
      }
      this.#data = data;
      this.#room = room;
    }
    new Uint8Array(engine.memory.buffer, this.#data + this.#size, bytes.length).set(bytes);
    this.#size += bytes.length;
  }

  #fit() {
    if (!this.#cols) return;
    const dpr = window.devicePixelRatio || 1;
    // Whole pixels per character, rounded up; the browser then shrinks the picture to fit exactly.
    this.#grid = fitCells(this.#cols, this.#rows, this.clientWidth * dpr, this.clientHeight * dpr, Math.ceil);
    this.#paint();
  }

  #paint() {
    if (!this.#cols || !this.#grid) return;
    this.#draw ??= createRenderer(this.#canvas, this.#ramp);
    this.#draw(new Uint8Array(this.#engine.memory.buffer, this.#tape, this.#cols * this.#rows * 4), this.#grid);
  }

  // Runs the clock only while there is something to show.
  #run() {
    const go = this.#seen && this.#cols > 0 && !still.matches;
    if (go && !this.#ticking) {
      this.#last = this.#stats.since = performance.now();
      this.#stats.frames = this.#stats.cost = 0;
      this.#ticking = requestAnimationFrame(this.#frame);
    } else if (!go && this.#ticking) {
      cancelAnimationFrame(this.#ticking);
      this.#ticking = 0;
    }
  }

  #frame = (now) => {
    this.#ticking = requestAnimationFrame(this.#frame);
    // After a pause, such as a hidden tab, carry on rather than catch up.
    this.#owed += Math.min(Math.max(now - this.#last, 0), 100) * FPS / 1000;
    this.#last = now;
    if (this.#owed < 1 || !this.#cols) return;
    const engine = this.#engine, t0 = performance.now();
    for (; this.#owed >= 1; this.#owed--) {
      // Wait here if playback has caught up with the download.
      if (!this.#whole && this.#size - engine.swell_tape_at(this.#tape) < AHEAD) { this.#owed = 0; return; }
      engine.swell_tape_play(this.#tape, this.#data, this.#size);
    }
    const stats = this.#stats;
    stats.cost += performance.now() - t0;
    this.#paint();
    if (++stats.frames === FPS) {
      const detail = `${(FPS * 1000 / (now - stats.since)).toFixed(0)} fps, Blood ${(stats.cost / FPS).toFixed(2)} ms, ${this.#cols} x ${this.#rows}`;
      this.dispatchEvent(new CustomEvent('stats', { detail }));
      stats.frames = stats.cost = 0;
      stats.since = now;
    }
  };
}

customElements.define('swell-loop', SwellLoop);
