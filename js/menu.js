const menu = $('#menu');
const start = $('#start');
const folders = $$('.folder');
const shutdownDialog = $('#shutdown-dialog');

function openFolder(folder) {
  for (const f of folders) {
    const submenu = f.nextElementSibling;
    submenu.hidden = f !== folder;
    f.classList.toggle('open', f === folder);
    f.setAttribute('aria-expanded', f === folder);
    if (f === folder) {
      submenu.style.top = `${Math.min(f.offsetTop - 3, menu.clientHeight - submenu.offsetHeight)}px`;
    }
  }
}

function toggleMenu(show) {
  menu.hidden = !show;
  start.setAttribute('aria-expanded', show);
  openFolder(null);
}

start.addEventListener('click', () => toggleMenu(menu.hidden));

menu.addEventListener('pointerover', e => {
  const button = e.target.closest('.items > button');
  if (button && e.pointerType === 'mouse') openFolder(folders.includes(button) ? button : null);
});

for (const folder of folders) {
  folder.addEventListener('click', e => {
    const show = e.pointerType === 'mouse' || folder.nextElementSibling.hidden;
    openFolder(show ? folder : null);
  });
}

menu.addEventListener('click', e => {
  const item = e.target.closest('[data-open], a');
  if (!item) return;
  toggleMenu(false);
  if (item.dataset.open) openWindow(item.dataset.open);
});

menu.addEventListener('keydown', e => {
  const submenu = e.target.closest('.submenu');

  if (e.key === 'ArrowRight' && folders.includes(e.target)) {
    openFolder(e.target);
    e.target.nextElementSibling.firstElementChild.focus();
  } else if (e.key === 'ArrowLeft' && submenu) {
    submenu.previousElementSibling.focus();
    openFolder(null);
  } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    const items = submenu ? [...submenu.children] : $$('.items > button');
    const step = e.key === 'ArrowDown' ? 1 : -1;
    items.at((items.indexOf(e.target) + step) % items.length).focus();
  }
});

addEventListener('pointerdown', e => {
  if (!menu.contains(e.target) && !start.contains(e.target)) toggleMenu(false);
});

addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  endSelection();
  toggleMenu(false);
});

// shut down

$('#shutdown').addEventListener('click', () => {
  toggleMenu(false);
  shutdownDialog.showModal();
  $('#shutdown-no').focus();
});

$('#shutdown-no').addEventListener('click', () => shutdownDialog.close());

$('#shutdown-yes').addEventListener('click', () => {
  shutdownDialog.close();
  Object.values(windows).forEach(closeWindow);
  $('#off').hidden = false;
  for (const el of document.body.children) el.inert = true;
});

// clock

function updateClock() {
  const now = new Date();
  $('#date').textContent = now.toLocaleDateString('en-US');
  $('#time').textContent = now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  setTimeout(updateClock, 60000 - now % 60000);
}

updateClock();
