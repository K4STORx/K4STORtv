const CHESS_SAVE = 'k4os-chess';
const PIECE_NAMES = ['', 'pawn', 'knight', 'bishop', 'rook', 'queen', 'king'];
const DRAWS = {
  stalemate: 'Draw by stalemate',
  material: 'Draw, not enough pieces left',
  fifty: 'Draw by the fifty-move rule',
  repetition: 'Draw by repetition'
};

const board = $('#chess-board');
const levelSelect = $('#chess-level');
const sideSelect = $('#chess-side');
const undoButton = $('#chess-undo');

const chess = { game: new Chess(), moves: [], side: 1, legal: [], result: null, selected: null, promoting: null, request: 0, thinking: false };
let engine = null;

const pieceImage = piece => `img/chess/${piece > 0 ? 'white' : 'black'}-${PIECE_NAMES[Math.abs(piece)]}.svg`;
const squareButton = sq => $(`[data-square="${sq}"]`, board);
const myTurn = () => !chess.result && chess.game.turn === chess.side;
const movesTo = to => chess.legal.filter(move => moveFrom(move) === chess.selected && moveTo(move) === to);

function chessStatus() {
  if (chess.result === 'checkmate') return chess.game.turn === chess.side ? 'Checkmate. You lose' : 'Checkmate. You win!';
  if (chess.result) return DRAWS[chess.result];
  if (!myTurn()) return 'Thinking...';
  return chess.game.inCheck() ? 'Check! Your move' : 'Your move';
}

function renderChess() {
  const { game, moves, side, selected } = chess;
  const last = moves.at(-1);
  const targets = selected === null ? [] : chess.legal.filter(move => moveFrom(move) === selected).map(moveTo);
  const checked = game.inCheck() ? game.kings[game.turn] : -1;

  $$('.square', board).forEach((button, i) => {
    const row = side > 0 ? 7 - (i >> 3) : i >> 3;
    const column = side > 0 ? i & 7 : 7 - (i & 7);
    const sq = row * 16 + column;
    const piece = game.board[sq];

    button.dataset.square = sq;
    button.className = 'square';
    button.classList.toggle('dark', (row + column) % 2 === 0);
    button.classList.toggle('last', last !== undefined && (sq === moveFrom(last) || sq === moveTo(last)));
    button.classList.toggle('selected', sq === selected);
    button.classList.toggle('target', targets.includes(sq));
    button.classList.toggle('check', sq === checked);
    button.setAttribute(
      'aria-label',
      squareName(sq) + (piece ? ` ${piece > 0 ? 'white' : 'black'} ${PIECE_NAMES[Math.abs(piece)]}` : '')
    );

    const image = button.firstElementChild;
    image.hidden = !piece;
    if (piece) image.src = pieceImage(piece);
  });

  board.classList.toggle('thinking', !chess.result && !myTurn());
  undoButton.disabled = moves.length < (side > 0 ? 1 : 2);
  $('#chess .status').textContent = chessStatus();
}

function updateChess() {
  chess.selected = null;
  chess.legal = chess.game.legalMoves();
  chess.result = chess.game.result();
  closePromotion();
  renderChess();
  saveChess();
  if (!chess.result && !myTurn()) askEngine();
}

function playMove(move) {
  chess.game.play(move);
  chess.moves.push(move);
  updateChess();
}

function saveChess() {
  try {
    localStorage.setItem(CHESS_SAVE, JSON.stringify({ moves: chess.moves, side: chess.side, level: levelSelect.value }));
  } catch {}
}

function loadChess() {
  try {
    const { moves, side, level } = JSON.parse(localStorage.getItem(CHESS_SAVE));
    const game = new Chess();
    for (const move of moves) {
      if (!game.legalMoves().includes(move)) return;
      game.play(move);
    }
    Object.assign(chess, { game, moves, side: side < 0 ? -1 : 1 });
    levelSelect.value = ['easy', 'hard'].includes(level) ? level : 'medium';
    sideSelect.value = chess.side;
  } catch {}
}

function newGame() {
  cancelEngine();
  Object.assign(chess, { game: new Chess(), moves: [], side: Number(sideSelect.value) });
  updateChess();
}

function undoMove() {
  cancelEngine();
  do {
    chess.game.undo();
    chess.moves.pop();
  } while (chess.game.turn !== chess.side);
  updateChess();
}

// computer player

function startEngine() {
  try {
    const worker = new Worker('js/chess-worker.js');
    worker.onmessage = ({ data }) => receiveMove(data);
    return worker;
  } catch {
    // workers are blocked when the page is opened straight from disk
    return {
      postMessage: ({ id, moves, level }) => receiveMove({ id, move: chooseMove(moves, level) })
    };
  }
}

function askEngine() {
  if (chess.thinking) return;
  chess.thinking = true;
  engine ??= startEngine();
  const id = ++chess.request;
  setTimeout(() => {
    if (id === chess.request) engine.postMessage({ id, moves: chess.moves, level: levelSelect.value });
  }, 400);
}

function receiveMove({ id, move }) {
  if (id !== chess.request) return;
  chess.thinking = false;
  playMove(move);
}

function cancelEngine() {
  chess.request++;
  chess.thinking = false;
}

// promotion

function closePromotion() {
  chess.promoting = null;
  $('#promotion').hidden = true;
}

function askPromotion(options) {
  chess.promoting = options;
  $('#promotion').hidden = false;
  $$('#promotion button').forEach((button, i) => {
    const piece = movePromotion(options[i]);
    button.firstElementChild.src = pieceImage(piece * chess.side);
    button.setAttribute('aria-label', PIECE_NAMES[piece]);
  });
  $('#promotion button').focus();
}

$('#promotion').addEventListener('click', e => {
  const button = e.target.closest('button');
  if (button) playMove(chess.promoting[$$('#promotion button').indexOf(button)]);
});

// picking up and dropping pieces

function dropOn(sq) {
  const options = movesTo(sq);
  if (options.length > 1) askPromotion(options);
  else if (options.length) playMove(options[0]);
  return options.length > 0;
}

function selectSquare(sq) {
  chess.selected = myTurn() && chess.game.board[sq] * chess.side > 0 ? sq : null;
  closePromotion();
  renderChess();
}

let held = null;
let ignoreClick = false;

board.addEventListener('pointerdown', e => {
  const button = e.target.closest('.square');
  ignoreClick = false;
  if (!button || e.button !== 0 || !myTurn()) return;

  const sq = Number(button.dataset.square);
  if (chess.game.board[sq] * chess.side <= 0) return;

  held = { sq, image: button.firstElementChild, x: e.clientX, y: e.clientY, moved: false };
  button.setPointerCapture(e.pointerId);
});

board.addEventListener('pointermove', e => {
  if (!held) return;
  const x = e.clientX - held.x;
  const y = e.clientY - held.y;
  if (!held.moved && Math.hypot(x, y) < 6) return;

  if (!held.moved) {
    held.moved = true;
    selectSquare(held.sq);
    held.image.classList.add('held');
  }
  held.image.style.transform = `translate(${x}px, ${y}px)`;
});

function releasePiece(e) {
  if (!held) return;
  const { image, moved } = held;
  held = null;
  if (!moved) return;

  ignoreClick = true;
  image.style.transform = '';
  image.classList.remove('held');
  if (e.type !== 'pointerup') return;

  const target = document.elementFromPoint(e.clientX, e.clientY)?.closest('.square');
  if (target) dropOn(Number(target.dataset.square));
}

board.addEventListener('pointerup', releasePiece);
board.addEventListener('pointercancel', releasePiece);

board.addEventListener('click', e => {
  const button = e.target.closest('.square');
  if (!button || ignoreClick) return;

  const sq = Number(button.dataset.square);
  if (sq === chess.selected) selectSquare(-1);
  else if (!dropOn(sq)) selectSquare(sq);
});

board.addEventListener('keydown', e => {
  const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -8, ArrowDown: 8 }[e.key];
  const squares = $$('.square', board);
  const next = squares[squares.indexOf(e.target) + step];
  if (!next) return;

  e.preventDefault();
  e.target.tabIndex = -1;
  next.tabIndex = 0;
  next.focus();
});

$('#chess-new').addEventListener('click', newGame);
undoButton.addEventListener('click', undoMove);
levelSelect.addEventListener('change', saveChess);
sideSelect.addEventListener('change', newGame);

for (let i = 0; i < 64; i++) {
  const button = document.createElement('button');
  button.className = 'square';
  button.tabIndex = i ? -1 : 0;
  button.innerHTML = '<img alt="" draggable="false">';
  board.append(button);
}

loadChess();
windows.chess.onopen = updateChess;
