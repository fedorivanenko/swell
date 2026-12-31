# Swell

Large surf seen from the beach, drawn in black and white text characters. The sea, camera, rasterizer,
lighting and the loop player are written in [Blood](https://blood-lang.org/) and run as WebAssembly.
JavaScript only loads the module and draws the characters with WebGL2. There are no other dependencies.

![The surf from angle 1](docs/angle-1.png)

## Run

    make serve   # http://127.0.0.1:8420, needs only Python 3

The built module and the recordings are in the repository. To change them you also need
Blood 0.0.22 (pinned in `package.blood`), `wasm-ld` (`brew install lld`) and Node:

    make build   # web/swell.wasm
    make bake    # build, then record the loops again
    make test    # build, then headless checks

## Two pages

**`index.html`** plays a 30 second loop, recorded from the live sea, from one of five angles. It shows
30 pictures a second of 300 x 150 characters (200 x 100 for angles 4 and 5) and uses about 3 to 8% of
one core on an Apple silicon Mac, where the live sea uses about 37%. `?angle=2` opens an angle
directly. Each angle is a file of up to 4 MB, loaded when chosen.

**`live.html`** simulates the sea as you watch, at 60 pictures a second or at 30 to save power. Drag
sideways to orbit, up to 50 degrees either way, and up or down to change height. The camera cannot go
so low that the horizon comes into view. Controls has swell, wind, foam, orbit, height, view angle,
speed and detail (80 to 400 columns). The address updates as you go, so a link reproduces the view.
`seed=42` gives a different sea and `t` sets how many seconds run before the first frame.

Add `stats` to either address for frame timing.

## On your own site

Copy `swell-loop.js`, `engine.js`, `renderer.js`, `swell.wasm` and one `.tape` file from `web/` into one
folder, then:

    <script type="module" src="/swell/swell-loop.js"></script>
    <swell-loop src="/swell/angle-4.tape"></swell-loop>

It is as wide as its container and always 16:9. It starts while the file is still arriving, stops when
scrolled out of view, and shows its first picture and a Play button to people who prefer reduced
motion. If it cannot play it says why; to say it yourself, cancel its `error` event. The
characters are white on black; to let a dark page show through, use
`swell-loop { background: transparent; }`.

## How it works

- `bathymetry`: seabed profile, omega^2 = g k tanh(k h), and a fixed refraction map
- `waves`: 8 Gerstner components with precomputed onshore phase, shoaling and a height limit
- `breaking`: whitewater and height loss, stored per crest in coordinates that travel with the wave
- `rig`: hand-drawn outlines of a breaking wave. Each strip of each crest has its own stage, set off
  by the breaking model or by a curling neighbour, and is drawn as a finer patch over the sea
- `foam`: a lasting foam field stored on the water, moved by drift and eddies
- `spray`: up to 4,096 droplets with gravity, drag and offshore wind
- `camera`, `raster`: long-lens projection, 256 x 192 mesh, depth test, lighting
- `glyphs`: light to character
- `wide`: quick arithmetic, one number or four at a time, for the hot loops
- `tape`: records and plays the loops. Cells are coded as changes from the frame before, by an adaptive
  range coder, and unpacked one frame at a time, so a whole loop never sits in memory
- `wasm`: exports. The host allocates one `World`; its first `cols * rows * 4` bytes are the
  cells: glyph, tone, foam, palette. The page draws only glyph and tone; foam and palette are there
  for a coloured renderer

## Notes

- Physically inspired, not a validated solver. The refraction map, crest sharpening, breaking
  thresholds and foam pattern are approximations chosen for the look. The curling lip is an animated
  shape that the physics times and scales; it is not a fluid simulation. Each strip of a crest
  curls once, and only crests over 3.5 m that are more than 110 m out.
- A crest breaks when its water nears the wave's own speed or it is too tall for the depth. It
  then loses height down to a fixed fraction and never regains it.
- The surf model covers 316 m of shore. Beyond that the coast repeats as mirror images, which an
  orbited or very wide view can see.
- The orbit stops at 50 degrees because further round the camera would stand in the surf, and there
  is no land to look back at.
- The live page simulates 30 seconds before the first frame, so it opens on a developed sea after a
  second or two.
- A live frame costs roughly 5 to 6 ms at 200 columns and 9 ms at 400 on an Apple silicon Mac. Nothing is
  redrawn while nothing moves, such as between ticks on a 120 Hz screen or at speed 0.
- The sea never repeats by itself. The last two seconds of a loop fade into the two before its start,
  chosen where the waves nearly line up.
- `tools/bake.mjs` holds the angles. The page finds them by the buttons in `index.html`.

## License

[MIT](LICENSE)
