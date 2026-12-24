const icons = $$('.icon');
const selection = $('#selection');

function selectIcon(icon) {
  icons.forEach(i => i.classList.toggle('selected', i === icon));
}

for (const icon of icons) {
  icon.addEventListener('click', e => {
    selectIcon(icon);

    const shouldOpen = e.detail % 2 === 0 || e.pointerType === 'touch';
    if (!shouldOpen) e.preventDefault();
    else if (icon.dataset.open) openWindow(icon.dataset.open);
  });
}

// selection box

let drag = null;

function drawSelection() {
  if (!drag) return;
  drag.frame = 0;

  const x = clamp(drag.x, 0, desktop.clientWidth);
  const y = clamp(drag.y, 0, desktop.clientHeight);
  const left = Math.min(x, drag.startX);
  const top = Math.min(y, drag.startY);
  const right = Math.max(x, drag.startX);
  const bottom = Math.max(y, drag.startY);

  selection.style.transform = `translate(${left}px, ${top}px)`;
  selection.style.width = `${right - left}px`;
  selection.style.height = `${bottom - top}px`;
  selection.hidden = false;

  icons.forEach((icon, i) => {
    const r = drag.rects[i];
    icon.classList.toggle('selected', r.left < right && r.right > left && r.top < bottom && r.bottom > top);
  });
}

function endSelection() {
  if (!drag) return;
  cancelAnimationFrame(drag.frame);
  drag = null;
  selection.hidden = true;
  desktop.classList.remove('selecting');
}

desktop.addEventListener('pointerdown', e => {
  if (e.target !== desktop || drag || e.button === 1) return;

  selectIcon(null);
  focusWindow(null);
  desktop.setPointerCapture(e.pointerId);
  desktop.classList.add('selecting');
  drag = {
    startX: e.clientX,
    startY: e.clientY,
    x: e.clientX,
    y: e.clientY,
    rects: icons.map(i => i.getBoundingClientRect()),
    frame: 0
  };
});

desktop.addEventListener('pointermove', e => {
  if (!drag) return;
  drag.x = e.clientX;
  drag.y = e.clientY;
  drag.frame ||= requestAnimationFrame(drawSelection);
});

desktop.addEventListener('pointerup', endSelection);
desktop.addEventListener('lostpointercapture', endSelection);
addEventListener('blur', endSelection);

addEventListener('contextmenu', e => {
  if (!e.target.closest('input, textarea')) e.preventDefault();
});

// click sound

const clickSound = new Audio('audio/click.wav');

function playClick() {
  if (!$('#off').hidden) return;
  clickSound.currentTime = 0;
  clickSound.play().catch(() => {});
}

addEventListener('pointerdown', e => e.pointerType === 'mouse' && playClick(), true);
addEventListener('pointerup', e => e.pointerType !== 'mouse' && playClick(), true);

// curved screen edge

function drawBezel() {
  const w = innerWidth;
  const h = innerHeight;
  const small = w <= 560;
  const c = small ? 5 : 9;
  const r = c + (small ? 14 : 24);

  const shape = `
    M-60 -60H${w + 60}V${h + 60}H-60z
    M${r} ${c}
    Q${w / 2} ${-c} ${w - r} ${c}
    Q${w - c} ${c} ${w - c} ${r}
    Q${w + c} ${h / 2} ${w - c} ${h - r}
    Q${w - c} ${h - c} ${w - r} ${h - c}
    Q${w / 2} ${h + c} ${r} ${h - c}
    Q${c} ${h - c} ${c} ${h - r}
    Q${-c} ${h / 2} ${c} ${r}
    Q${c} ${c} ${r} ${c}z
  `;
  $$('#bezel path, #fade path').forEach(path => path.setAttribute('d', shape));
}

drawBezel();
addEventListener('resize', drawBezel);

// twitch and youtube don't allow overlays on their players
new MutationObserver(() => {
  $('#glass').hidden = !!$('.window:not([hidden]) iframe');
}).observe(desktop, { childList: true, subtree: true, attributeFilter: ['hidden'] });

const welcome = windows.welcome;
openWindow('welcome');
moveWindow(
  welcome,
  (desktop.clientWidth - welcome.el.offsetWidth) / 2,
  (desktop.clientHeight - welcome.el.offsetHeight) / 2
);
