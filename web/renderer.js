// Draws the cell buffer in one WebGL2 call: cells are a texture, glyphs are an atlas.
const VERTEX = `#version 300 es
void main() {
  gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0, 0.0, 1.0);
}`;
const FRAGMENT = `#version 300 es
precision highp float;
uniform highp usampler2D cells;
uniform sampler2D atlas;
uniform ivec3 size; // cell width, cell height, picture height in pixels
uniform bool blocks; // plain grey cells in place of characters
out vec4 color;
void main() {
  ivec2 p = ivec2(gl_FragCoord.x, float(size.z) - gl_FragCoord.y);
  uvec4 cell = texelFetch(cells, p / size.xy, 0);
  if (blocks) { color = vec4(float(cell.g) / 255.0); return; }
  ivec2 inside = p % size.xy;
  float ink = texelFetch(atlas, ivec2(int(cell.r) * size.x + inside.x, inside.y), 0).r;
  // White, more or less see-through, so any dark page shows behind: density carries most of the tone, ink strength the rest.
  color = vec4(ink * (0.30 + 0.70 * float(cell.g) / 255.0));
}`;

export function createRenderer(canvas, ramp) {
  const gl = canvas.getContext('webgl2', { antialias: false });
  if (!gl) throw new Error('This page needs WebGL2. Turn on hardware acceleration in the browser settings, or try another browser.');
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  gl.useProgram(program);
  gl.uniform1i(gl.getUniformLocation(program, 'cells'), 0);
  gl.uniform1i(gl.getUniformLocation(program, 'atlas'), 1);
  const size = gl.getUniformLocation(program, 'size');
  const blocks = gl.getUniformLocation(program, 'blocks');
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  for (const unit of [1, 0]) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const key of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, key, gl.NEAREST);
    for (const key of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, key, gl.CLAMP_TO_EDGE);
  }

  let shown = '';
  function prepare({ cols, rows, cw, ch, dpr }) {
    canvas.width = cols * cw;
    canvas.height = rows * ch;
    canvas.style.width = `${canvas.width / dpr}px`;
    canvas.style.height = `${canvas.height / dpr}px`;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform3i(size, cw, ch, canvas.height);
    const sheet = new OffscreenCanvas(ramp.length * cw, ch);
    const pen = sheet.getContext('2d');
    pen.fillStyle = '#fff';
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    const px = ch * 1.35;
    pen.font = `600 ${px}px ui-monospace, Menlo, Consolas, monospace`;
    const stretch = cw / pen.measureText('M').width;
    [...ramp].forEach((glyph, i) => {
      pen.setTransform(stretch, 0, 0, 1, (i + 0.5) * cw, ch * 0.53);
      pen.fillText(glyph, 0, 0);
    });
    gl.activeTexture(gl.TEXTURE1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sheet);
    gl.activeTexture(gl.TEXTURE0);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8UI, cols, rows, 0, gl.RGBA_INTEGER, gl.UNSIGNED_BYTE, null);
  }

  return (cells, grid) => {
    const key = `${grid.cols},${grid.rows},${grid.cw},${grid.ch},${grid.dpr}`;
    if (key !== shown) { prepare(grid); shown = key; }
    gl.uniform1i(blocks, grid.blocks ? 1 : 0);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, grid.cols, grid.rows, gl.RGBA_INTEGER, gl.UNSIGNED_BYTE, cells);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}
