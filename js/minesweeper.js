const MINE_LEVELS = {
  easy: { columns: 9, rows: 9, cans: 10 },
  medium: { columns: 16, rows: 16, cans: 40 },
  hard: { columns: 30, rows: 16, cans: 99 }
};
const MINE_SAVE = 'k4os-minesweeper';

const WIRED = [
  'You can hear colors now',
  'You cleaned the whole house. Twice',
  'You blinked once. It is now Thursday',
  'You are vibrating through the floor',
  'You started nine projects and a podcast',
  'You just explained the plot of a game to a lamp',
  'Your left eye is doing its own thing'
];

const mineGrid = $('#mine-grid');
const mineLevel = $('#mine-level');
const mineFace = $('#mine-face');
const mineWindow = $('#minesweeper');

const inSeconds = n => `${n} ${n === 1 ? 'second' : 'seconds'}`;

const mines = { cells: [], columns: 0, cans: 0, state: 'ready', seconds: 0, best: {} };

function neighbors(index) {
  const { columns, cells } = mines;
  const column = index % columns;
  const found = [];
  for (let row = -1; row <= 1; row++) {
    for (let col = -1; col <= 1; col++) {
      const next = index + row * columns + col;
      const inside = column + col >= 0 && column + col < columns && next >= 0 && next < cells.length;
      if (inside && next !== index) found.push(next);
    }
  }
  return found;
}

function setFace(name) {
  mineFace.firstElementChild.src = `img/minesweeper/${name}.svg`;
}

function updateMineBar() {
  const { cells, cans, state, seconds } = mines;
  const flags = cells.filter(cell => cell.flagged).length;
  const opened = cells.filter(cell => cell.open).length / (cells.length - cans);
  const pulse = state === 'won' ? 58 : state === 'lost' ? 999 : 70 + Math.round(opened * 110);

  $('#mine-count').textContent = cans - flags;
  $('#mine-time').textContent = inSeconds(seconds);
  $('#mine-pulse').textContent = pulse;
  mineWindow.style.setProperty('--beat', `${Math.max(60 / pulse, 0.25)}s`);
}

function mineStatus(text) {
  const best = mines.best[mineLevel.value];
  $('.status', mineWindow).textContent = text ?? (best === undefined ? 'Open the decaf, leave the strong stuff' : `Fastest nap: ${inSeconds(best)}`);
}

function describeCell(index) {
  const { columns } = mines;
  const cell = mines.cells[index];
  const place = `Row ${Math.floor(index / columns) + 1}, column ${(index % columns) + 1}`;
  const content = cell.flagged ? 'marked' : !cell.open ? 'closed' : cell.near ? `${cell.near} nearby` : 'empty';
  cell.el.setAttribute('aria-label', `${place}, ${content}`);
}

function newMinefield() {
  const { columns, rows, cans } = MINE_LEVELS[mineLevel.value];
  const cells = Array.from({ length: columns * rows }, (_, i) => {
    const el = document.createElement('button');
    el.className = 'cell';
    el.tabIndex = i ? -1 : 0;
    return { el, can: false, open: false, flagged: false, near: 0 };
  });

  Object.assign(mines, { cells, columns, cans, state: 'ready', seconds: 0 });
  mineGrid.style.gridTemplateColumns = `repeat(${columns}, var(--cell))`;
  mineGrid.replaceChildren(...cells.map(cell => cell.el));
  cells.forEach((_, i) => describeCell(i));
  mineWindow.classList.remove('wired');
  setFace('smile');
  updateMineBar();
  mineStatus();
}

// cans are placed after the first click so it always opens some space
function placeCans(first) {
  const { cells, cans } = mines;
  const safe = [first, ...neighbors(first)];
  const spots = cells.map((_, i) => i).filter(i => !safe.includes(i));

  for (let i = 0; i < cans; i++) {
    const j = i + Math.floor(Math.random() * (spots.length - i));
    [spots[i], spots[j]] = [spots[j], spots[i]];
    cells[spots[i]].can = true;
  }
  cells.forEach((cell, i) => {
    cell.near = neighbors(i).filter(n => cells[n].can).length;
  });
}

function openCells(start) {
  const { cells } = mines;
  const queue = [...start];

  while (queue.length) {
    const index = queue.pop();
    const cell = cells[index];
    if (cell.open || cell.flagged) continue;
    if (cell.can) {
      loseMines(cell);
      return;
    }

    cell.open = true;
    cell.el.classList.add('open');
    if (cell.near) {
      cell.el.textContent = cell.near;
      cell.el.classList.add(`near-${cell.near}`);
    } else {
      queue.push(...neighbors(index));
    }
    describeCell(index);
  }

  updateMineBar();
  if (cells.every(cell => cell.open || cell.can)) winMines();
}

function dig(index) {
  const cell = mines.cells[index];
  if (mines.state === 'won' || mines.state === 'lost' || cell.flagged) return;

  if (mines.state === 'ready') {
    placeCans(index);
    mines.state = 'playing';
  }

  if (!cell.open) {
    openCells([index]);
  } else if (cell.near) {
    const around = neighbors(index);
    const flags = around.filter(n => mines.cells[n].flagged).length;
    if (flags === cell.near) openCells(around);
  }
}

function toggleFlag(index) {
  const cell = mines.cells[index];
  if (mines.state === 'won' || mines.state === 'lost' || cell.open) return;
  cell.flagged = !cell.flagged;
  cell.el.classList.toggle('flagged', cell.flagged);
  describeCell(index);
  updateMineBar();
}

function loseMines(hit) {
  mines.state = 'lost';
  setFace('lost');
  mineWindow.classList.add('wired');
  hit.el.classList.add('hit');
  for (const cell of mines.cells) {
    if (cell.can && !cell.flagged) cell.el.classList.add('can');
    if (cell.flagged && !cell.can) cell.el.classList.add('wrong');
  }
  updateMineBar();
  mineStatus(WIRED[Math.floor(Math.random() * WIRED.length)]);
}

function winMines() {
  const level = mineLevel.value;
  const { seconds, best } = mines;
  mines.state = 'won';
  setFace('won');
  for (const cell of mines.cells) {
    if (!cell.can) continue;
    cell.flagged = true;
    cell.el.classList.add('flagged');
  }
  updateMineBar();

  const record = best[level] === undefined || seconds < best[level];
  if (record) best[level] = seconds;
  saveMines();
  mineStatus(record ? `Asleep in ${inSeconds(seconds)}, a new record!` : `Finally asleep in ${inSeconds(seconds)}`);
}

function saveMines() {
  try {
    localStorage.setItem(MINE_SAVE, JSON.stringify({ level: mineLevel.value, best: mines.best }));
  } catch {}
}

function loadMines() {
  try {
    const { level, best } = JSON.parse(localStorage.getItem(MINE_SAVE));
    if (MINE_LEVELS[level]) mineLevel.value = level;
    mines.best = best ?? {};
  } catch {}
}

const cellIndex = el => mines.cells.findIndex(cell => cell.el === el);

let flagTimer = 0;
let heldFlag = false;

mineGrid.addEventListener('pointerdown', e => {
  const el = e.target.closest('.cell');
  heldFlag = false;
  if (!el) return;

  if (e.button === 2) {
    toggleFlag(cellIndex(el));
    return;
  }
  if (e.button !== 0) return;

  if (mines.state === 'ready' || mines.state === 'playing') setFace('worried');
  if (e.pointerType !== 'mouse') {
    flagTimer = setTimeout(() => {
      heldFlag = true;
      toggleFlag(cellIndex(el));
      navigator.vibrate?.(30);
    }, 400);
  }
});

function endPress() {
  clearTimeout(flagTimer);
  if (mines.state === 'ready' || mines.state === 'playing') setFace('smile');
}

addEventListener('pointerup', endPress);
addEventListener('pointercancel', endPress);

mineGrid.addEventListener('click', e => {
  const el = e.target.closest('.cell');
  if (el && !heldFlag) dig(cellIndex(el));
});

mineGrid.addEventListener('keydown', e => {
  const index = cellIndex(e.target);
  if (e.key === 'f' || e.key === 'F') {
    toggleFlag(index);
    return;
  }

  const { columns, cells } = mines;
  const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns }[e.key];
  const next = cells[index + step];
  if (!next) return;

  e.preventDefault();
  e.target.tabIndex = -1;
  next.el.tabIndex = 0;
  next.el.focus();
});

mineFace.addEventListener('click', newMinefield);
mineLevel.addEventListener('change', () => {
  saveMines();
  newMinefield();
  keepOnScreen(windows.minesweeper);
});

setInterval(() => {
  if (mines.state !== 'playing' || mineWindow.hidden || document.hidden || mines.seconds >= 999) return;
  mines.seconds++;
  updateMineBar();
}, 1000);

loadMines();
newMinefield();
