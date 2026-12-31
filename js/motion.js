// Movement that answers the person: sheets that rise and can be pulled down again, and shapes that
// lean under a finger. The timing is in styles.css; where less motion is asked for, all is instant.
const root = document.documentElement;
const page = document.getElementById('page');

/** Open a dialog as a sheet that rises from the bottom, while the page behind it steps back. */
export function raise(sheet) {
  if (!sheet.open) {
    page.style.transformOrigin = `50% ${scrollY + innerHeight / 2}px`;
    sheet.showModal();
    // Start at the title. Left alone, the focus goes to the close button, and iPhones draw a ring on it.
    sheet.querySelector('h2').focus({ preventScroll: true });
    sheet.scrollTop = 0;
    sheet.getBoundingClientRect(); // lay it out below the edge, so that it has a way to travel
  }
  sheet.classList.add('up');
  root.classList.add('sheet-up');
}

export async function lower(sheet) {
  if (!sheet.open) return;
  sheet.classList.remove('up');
  root.classList.remove('sheet-up');
  await Promise.allSettled(sheet.getAnimations().map((a) => a.finished));
  if (!sheet.classList.contains('up')) sheet.close();
}

/** Escape, the round button, a tap outside, or pulling its head down: each lowers a sheet. */
export function prepareSheet(sheet) {
  const head = sheet.querySelector('.sheet-head');
  head.querySelector('h2').tabIndex = -1; // can hold the focus, but is no stop for the Tab key
  sheet.addEventListener('cancel', (event) => {
    if (event.target !== sheet) return; // a file picker inside says "cancel" too
    event.preventDefault();
    lower(sheet);
  });
  sheet.addEventListener('click', ({ target, clientX, clientY }) => {
    if (target !== sheet) return;
    const { left, right, top, bottom } = sheet.getBoundingClientRect();
    if (clientX < left || clientX > right || clientY < top || clientY > bottom) lower(sheet);
  });
  head.querySelector('.close').addEventListener('click', () => lower(sheet));

  let from = null;
  let last;
  let speed = 0; // pixels a millisecond
  head.addEventListener('pointerdown', (event) => {
    if (event.button || !event.isPrimary || event.target.closest('button')) return;
    head.setPointerCapture(event.pointerId);
    from = event.clientY;
    last = event;
    speed = 0;
  });
  head.addEventListener('pointermove', (event) => {
    if (from === null) return;
    speed = (event.clientY - last.clientY) / Math.max(1, event.timeStamp - last.timeStamp);
    last = event;
    sheet.classList.add('held');
    sheet.style.translate = `0 ${Math.max(0, event.clientY - from)}px`;
  });
  const letGo = (event) => {
    if (from === null) return;
    const pulled = event.clientY - from;
    from = null;
    sheet.classList.remove('held');
    sheet.style.translate = '';
    if (event.type === 'pointerup' && (pulled > sheet.clientHeight * 0.3 || (pulled > 20 && speed > 0.5))) lower(sheet);
  };
  head.addEventListener('pointerup', letGo);
  head.addEventListener('pointercancel', letGo);
}

/** Tell the styles how far a shape leans: -1 to 1, to the right and down. */
function setLean(node, x, y) {
  const within = (n) => Math.max(-1, Math.min(1, n)).toFixed(3);
  node.style.setProperty('--lean-x', within(x));
  node.style.setProperty('--lean-y', within(y));
}

/** Lean a shape towards the finger or the mouse, as a solid object would. */
export function leanable(node) {
  node.addEventListener('pointermove', ({ clientX, clientY }) => {
    const { left, top, width, height } = node.getBoundingClientRect();
    setLean(node, ((clientX - left) / width) * 2 - 1, ((clientY - top) / height) * 2 - 1);
  });
  for (const end of ['pointerleave', 'pointercancel']) {
    node.addEventListener(end, () => setLean(node, 0, 0));
  }
}
