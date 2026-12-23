const $ = (selector, parent = document) => parent.querySelector(selector);
const $$ = (selector, parent = document) => [...parent.querySelectorAll(selector)];
const clamp = (n, min, max) => Math.max(min, Math.min(n, max));

const desktop = $('#desktop');
const windows = {};
let activeWindow = null;
let zIndex = 1;
let cascade = 0;

function focusWindow(win) {
  if (win === activeWindow) return;

  if (activeWindow) {
    activeWindow.el.classList.remove('active');
    activeWindow.task.classList.remove('active');
  }

  activeWindow = win;

  if (win) {
    win.el.style.zIndex = ++zIndex;
    win.el.classList.add('active');
    win.task.classList.add('active');
  }
}

function moveWindow(win, x, y) {
  win.x = clamp(x, 60 - win.el.offsetWidth, desktop.clientWidth - 60);
  win.y = clamp(y, 0, desktop.clientHeight - 28);
  win.el.style.transform = `translate(${win.x}px, ${win.y}px)`;
}

function keepOnScreen(win) {
  if (win.el.hidden) return;
  moveWindow(
    win,
    clamp(win.x, 4, desktop.clientWidth - win.el.offsetWidth - 4),
    clamp(win.y, 12, desktop.clientHeight - win.el.offsetHeight - 4)
  );
}

function openWindow(id) {
  const win = windows[id];
  const wasHidden = win.el.hidden;

  win.open = true;
  win.el.hidden = false;
  win.task.hidden = false;

  if (win.x === undefined) {
    win.x = 110 + cascade * 28;
    win.y = 40 + cascade * 32;
    cascade++;
  }

  if (wasHidden) win.onopen?.();
  if (wasHidden) keepOnScreen(win);
  focusWindow(win);
}

function minimizeWindow(win) {
  win.el.hidden = true;
  if (win === activeWindow) focusWindow(null);
}

function closeWindow(win) {
  win.open = false;
  win.task.hidden = true;
  minimizeWindow(win);
  win.onclose?.();
}

function createEmbed(src, title) {
  const iframe = document.createElement('iframe');
  iframe.src = src;
  iframe.title = title;
  iframe.allow = 'autoplay; fullscreen; picture-in-picture';
  iframe.referrerPolicy = 'strict-origin-when-cross-origin';
  return iframe;
}

async function request(url) {
  const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res;
}

for (const el of $$('.window')) {
  const task = document.createElement('button');
  const win = { el, task, open: false };
  windows[el.id] = win;

  task.className = 'btn task';
  task.hidden = true;
  task.append($('.titlebar img', el).cloneNode());
  task.insertAdjacentHTML('beforeend', `<span>${$('h2', el).textContent}</span><i class="alert">!</i>`);
  $('#tasks').append(task);

  task.addEventListener('click', () => {
    if (win === activeWindow) minimizeWindow(win);
    else openWindow(el.id);
  });

  el.addEventListener('pointerdown', () => focusWindow(win));
  el.addEventListener('focusin', () => focusWindow(win));
  $('.minimize', el).addEventListener('click', () => minimizeWindow(win));
  $('.close', el).addEventListener('click', () => closeWindow(win));
  $('.ok', el)?.addEventListener('click', () => closeWindow(win));

  const titlebar = $('.titlebar', el);
  titlebar.addEventListener('pointerdown', e => {
    if (e.button !== 0 || e.target.closest('button')) return;

    const offsetX = e.clientX - win.x;
    const offsetY = e.clientY - win.y;
    const drag = e => moveWindow(win, e.clientX - offsetX, e.clientY - offsetY);

    desktop.classList.add('dragging');
    titlebar.setPointerCapture(e.pointerId);
    titlebar.addEventListener('pointermove', drag);
    titlebar.addEventListener('lostpointercapture', () => {
      titlebar.removeEventListener('pointermove', drag);
      desktop.classList.remove('dragging');
    }, { once: true });
  });
}

addEventListener('resize', () => Object.values(windows).forEach(keepOnScreen));

// clicks inside an iframe never reach the page, but the page does lose focus
addEventListener('blur', () => {
  const el = document.activeElement;
  if (el?.tagName === 'IFRAME') focusWindow(windows[el.closest('.window').id]);
});
