# Swell

Large surf seen from the beach, drawn in black and white text characters. The sea, camera, rasterizer,
lighting and the loop player are written in [Blood](https://blood-lang.org/) and run as WebAssembly.
JavaScript only loads the module and draws the characters with WebGL2. There are no other dependencies.

![The surf from angle 1](docs/angle-1.png)

**[Demo](https://fedorivanenko.github.io/swell/)**

## Run

    make serve   # http://127.0.0.1:8420, needs only Python 3

The built module and the recordings are in the repository. To change them you also need
Blood 0.0.22 (pinned in `package.blood`), `wasm-ld` (`brew install lld`) and Node:

    make build   # web/swell.wasm
    make bake    # build, then record the loops again
    make test    # build, then headless checks

## The page

The page simulates the sea as you watch, at 60 pictures a second or at 30 to save power. Drag
sideways to orbit, up to 50 degrees either way, and up or down to change height. The camera cannot go
so low that the horizon comes into view. Controls has swell, wind, foam, orbit, height, view angle,
speed and detail (80 to 400 columns). Pixels draws plain grey squares in place of characters.

Under Layers, each part of the picture has a switch and most have a strength from 0 to 2: ripples,
reflection, sunlight, settled foam, foam pattern, whitewater, churn, spray, curl shadow, sand texture
and contrast. The curling lip and the walker are only on or off. Layers change the drawing and not the
sea, so they act at once and even with speed at 0. Recordings are finished pictures, so layers
do not apply to them. The address updates as you go, so a link reproduces the view.
`seed=42` gives a different sea and `t` sets how many seconds run before the first frame.

Add `stats` to the address for frame timing.

## On your own site

`<swell-loop>` plays a 30 second recording, which costs far less than the live sea. There are five, each
from its own angle. Copy `swell-loop.js`, `engine.js`, `renderer.js`, `swell.wasm` and one `.tape` file
from `web/` into one folder, then:

    <script type="module" src="/swell/swell-loop.js"></script>
    <swell-loop src="/swell/angle-4.tape"></swell-loop>

It is as wide as its container and always 16:9. It starts while the file is still arriving, stops when
scrolled out of view, and shows its first picture and a Play button to people who prefer reduced
motion. If it cannot play it says why; to say it yourself, cancel its `error` event. The
characters are white on black; to let a dark page show through, use
`swell-loop { background: transparent; }`.

## How each layer is built

Every frame starts from the same data for each character cell: which bit of water it shows, how that
water is tilted, how much fresh whitewater is on it and how deep it sits inside a curl. The layers turn
that into one brightness, and the brightness picks the character. Textures are smooth random noise
fixed to the water rather than the screen, so they ride up and over the waves.

**Water**

- **Ripples**: three sizes of moving noise, from about half a metre to several metres, tilt the surface
  a little more than the mesh does. More wind tilts it further. They fade with distance, where they
  would be finer than a character and only sparkle.
- **Reflection**: the sky is brightest at the horizon and darker overhead. Water reflects about 2% of
  it when seen from straight above and nearly all of it at a grazing angle (Schlick's Fresnel formula), which
  is why faces turned to you are dark and flat water is light.
- **Sunlight**: a low sun over the beach, to the left. Surfaces turned towards it get lighter: water
  slightly, foam a lot.

**Foam**

- **Whitewater**: a crest breaks when its water nears the wave's own speed or it is too tall for the
  depth. That feeds a strength from 0 to 1, which travels with the crest, tumbles down its front and
  dies away in about three seconds. Where it is strong the water is solid white.
- **Settled foam**: whitewater leaves foam in a 320 x 400 grid stored on the water. Slow currents and
  eddies stir it and it fades over 7 to 11 seconds.
- **Foam pattern**: ridges in broad and fine noise, plus grain, are compared with how dense the foam is.
  Dense foam is solid, then opens into a web, then into thin veins. The noise is stretched along the
  wave's path, so the veins run up the faces.
- **Churn**: quicker noise that lightens and darkens the foam, strongest in fresh whitewater.

**Breaking wave**

- **Curling lip**: five hand-drawn outlines, from rearing up to collapse, are blended in turn and laid
  over the crest as a finer 128 x 64 mesh. The sea decides where and when it starts, how tall it is and
  how fast it falls. A strip that curls pulls its neighbours over, so the wave peels along the shore.
- **Curl shadow**: the inside of each outline is marked as hollow, and is darkened by up to 92% while
  the lip is in the air.
- **Spray**: droplets are thrown from breaking crests, from the edge of the lip and from where it lands,
  then fall, slow down and blow out to sea. Each is drawn as a soft disc that grows and thins with age,
  hidden behind any nearer wave.

**Beach and tone**

- **Sand texture**: fine grain and broad drifts of noise. The darker wet strip by the water is always on.
- **Walker**: a 1.8 m figure on an upright card facing the camera, with a shadow to the right.
- **Contrast**: moves every brightness away from or towards middle grey, just before the character is
  picked from the 22 in ``  .`-:~=+*cvzsoaeS%#8&@ ``.

A strength multiplies its layer, so 0 removes it and 1 is normal. Foam pattern is the exception: at 0 it
becomes an even film, and above 1 its gaps and ridges are exaggerated. The code is in `src/raster.blood`,
mostly `water`, with the strengths in `src/look.blood`.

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
- `look`: how strongly each layer of the picture is drawn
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
- The page simulates 30 seconds before the first frame, so it opens on a developed sea after a
  second or two.
- A live frame costs roughly 5 to 6 ms at 200 columns and 9 ms at 400 on an Apple silicon Mac. Nothing is
  redrawn while nothing moves, such as between ticks on a 120 Hz screen or at speed 0.
- The sea never repeats by itself. The last two seconds of a loop fade into the two before its start,
  chosen where the waves nearly line up.
- `tools/bake.mjs` holds the angles of the recordings.

## License

[MIT](LICENSE)
