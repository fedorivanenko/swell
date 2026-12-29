// Settings: read from the address, edited by the panel, written back so a link reproduces the view.
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const DEFAULTS = { swell: 1, wind: 1, foam: 1, orbit: 0, height: 40, fov: 9.2, speed: still ? 0 : 1, detail: 200, fill: 0, half: 0, seed: 7, t: 30 };

// A low camera tilts up. The lowest height that keeps the picture's top edge at least one degree
// below the horizon, for a view angle in degrees; the tilt itself is set in live.js.
const lowest = (fov) => Math.ceil((6 + 175 * Math.tan((fov + 1) * Math.PI / 180 + 0.0086)) * 10) / 10;

export function createSettings(onChange) {
  const query = new URLSearchParams(location.search);
  const form = document.getElementById('controls');
  const values = {};
  for (const [key, fallback] of Object.entries(DEFAULTS)) {
    const n = parseFloat(query.get(key));
    const box = form.elements[key];
    values[key] = Number.isFinite(n) ? n : fallback;
    if (box?.type === 'range') values[key] = Math.min(Math.max(values[key], +box.min), +box.max);
  }
  const show = () => {
    form.elements.height.min = lowest(values.fov);
    values.height = Math.max(values.height, lowest(values.fov));
    for (const box of form.elements) if (box.id) box.type === 'checkbox' ? (box.checked = !!values[box.id]) : (box.value = values[box.id]);
  };
  const save = () => {
    for (const [key, fallback] of Object.entries(DEFAULTS)) values[key] === fallback ? query.delete(key) : query.set(key, values[key]);
    history.replaceState(null, '', `${location.pathname}${query.size ? `?${query}` : ''}`);
  };
  const read = (box) => { values[box.id] = box.type === 'checkbox' ? +box.checked : +box.value; };
  // Swell rebuilds the sea, so it waits for the slider to be released.
  form.addEventListener('input', ({ target }) => { if (target.id !== 'swell') { read(target); show(); onChange(target.id); } });
  form.addEventListener('change', ({ target }) => { if (target.id === 'swell') { read(target); onChange('swell'); } save(); });
  form.addEventListener('submit', (event) => event.preventDefault());
  form.addEventListener('reset', (event) => {
    event.preventDefault();
    const rebuild = values.swell !== DEFAULTS.swell;
    for (const box of form.elements) if (box.id) values[box.id] = DEFAULTS[box.id];
    show(); save(); onChange(rebuild ? 'swell' : 'fill');
  });
  // Moves sliders by an amount, within their ranges.
  const nudge = (changes) => {
    for (const [key, by] of Object.entries(changes)) {
      const box = form.elements[key];
      values[key] = Math.min(Math.max(+(values[key] + by).toFixed(2), +box.min), +box.max);
    }
    show(); onChange('drag');
  };
  show();
  return { values, nudge, save, stats: query.has('stats') };
}
