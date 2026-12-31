// The page around the loops: angle buttons, address and messages.
import './swell-loop.js';

const query = new URLSearchParams(location.search);
const loop = document.querySelector('swell-loop');
const note = document.getElementById('note');
const buttons = [...document.querySelectorAll('button[data-angle]')];

function show(angle) {
  for (const b of buttons) b.setAttribute('aria-pressed', b.dataset.angle === angle);
  note.hidden = true;
  loop.setAttribute('src', `angle-${angle}.tape`);
}
const say = ({ detail }) => { note.hidden = false; note.textContent = detail; };
// Said below the picture, so not on it as well.
loop.addEventListener('error', (event) => { event.preventDefault(); say(event); });
if (query.has('stats')) loop.addEventListener('stats', say);

for (const b of buttons) b.addEventListener('click', () => {
  query.set('angle', b.dataset.angle);
  history.replaceState(null, '', `?${query}`);
  show(b.dataset.angle);
});
const asked = query.get('angle');
show(buttons.some((b) => b.dataset.angle === asked) ? asked : '1');
