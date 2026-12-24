const PAWN = 1, KNIGHT = 2, BISHOP = 3, ROOK = 4, QUEEN = 5, KING = 6;
const LETTERS = '.pnbrqk';
const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const DIAGONALS = [-17, -15, 15, 17];
const STRAIGHTS = [-16, -1, 1, 16];
const ALL_DIRECTIONS = [...DIAGONALS, ...STRAIGHTS];
const KNIGHT_JUMPS = [-33, -31, -18, -14, 14, 18, 31, 33];
const STEPS = [null, null, KNIGHT_JUMPS, DIAGONALS, STRAIGHTS, ALL_DIRECTIONS, ALL_DIRECTIONS];

const EN_PASSANT = 1, CASTLE = 2, DOUBLE = 3;
const MATE = 100000;

// castling rights lost when a piece leaves or lands on a corner or king square
const RIGHTS = new Uint8Array(128).fill(15);
RIGHTS[0] = 13;
RIGHTS[4] = 12;
RIGHTS[7] = 14;
RIGHTS[112] = 7;
RIGHTS[116] = 3;
RIGHTS[119] = 11;

const moveFrom = move => move & 127;
const moveTo = move => (move >> 7) & 127;
const movePromotion = move => (move >> 14) & 7;
const moveFlag = move => move >> 17;
const encode = (from, to, promotion = 0, flag = 0) => from | (to << 7) | (promotion << 14) | (flag << 17);
const squareName = sq => 'abcdefgh'[sq & 7] + ((sq >> 4) + 1);
const squareIndex = name => (name.charCodeAt(1) - 49) * 16 + name.charCodeAt(0) - 97;

const MATERIAL_MID = [0, 100, 320, 330, 500, 900, 0];
const MATERIAL_END = [0, 120, 300, 320, 530, 930, 0];
const PHASE = [0, 0, 1, 1, 2, 4, 0];

// piece values for each square, from white's side of the board
const MID = [];
const END = [];

function positionBonus(piece, rank, file) {
  const fileCenter = Math.min(file, 7 - file);
  const center = fileCenter + Math.min(rank, 7 - rank);

  switch (piece) {
    case PAWN: {
      let mid = [0, 0, 4, 10, 18, 35, 60, 0][rank];
      if (fileCenter === 3) mid += rank === 1 ? -20 : rank === 3 ? 18 : 8;
      if (fileCenter === 2 && rank === 3) mid += 6;
      return [mid, [0, 0, 5, 15, 35, 65, 110, 0][rank]];
    }
    case KNIGHT: return [center * 9 - 32, center * 7 - 25];
    case BISHOP: return [center * 5 - 14 - (rank === 0 ? 8 : 0), center * 4 - 10];
    case ROOK: return [rank === 6 ? 18 : rank === 0 ? fileCenter * 3 : 0, rank === 6 ? 12 : 0];
    case QUEEN: return [center * 2 - 6, center * 5 - 15];
    default: return [rank === 0 ? [20, 32, 12, -8, 0, -8, 32, 20][file] : rank === 1 ? -15 : -45, center * 9 - 30];
  }
}

for (let piece = PAWN; piece <= KING; piece++) {
  MID[piece] = new Int16Array(128);
  END[piece] = new Int16Array(128);
  for (let sq = 0; sq < 128; sq++) {
    if (sq & 0x88) continue;
    const [mid, end] = positionBonus(piece, sq >> 4, sq & 7);
    MID[piece][sq] = MATERIAL_MID[piece] + mid;
    END[piece][sq] = MATERIAL_END[piece] + end;
  }
}

const random32 = (() => {
  let seed = 0x9e3779b9;
  return () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return seed;
  };
})();
const randomTable = size => Int32Array.from({ length: size }, random32);
const PIECE_KEYS = [randomTable(13 * 128), randomTable(13 * 128)];
const RIGHTS_KEYS = [randomTable(16), randomTable(16)];
const EP_KEYS = [randomTable(129), randomTable(129)];
const TURN_KEYS = [random32(), random32()];

class Chess {
  constructor(fen = START_FEN) {
    const [placement, turn, castling, ep, clock = '0'] = fen.split(' ');
    this.board = new Int8Array(128);
    this.kings = { 1: 0, [-1]: 0 };
    this.mid = this.end = this.phase = 0;
    this.hashA = this.hashB = 0;
    this.history = [];
    this.keys = [];

    placement.split('/').forEach((row, i) => {
      let sq = (7 - i) * 16;
      for (const c of row) {
        if (c >= '1' && c <= '8') sq += Number(c);
        else this.put(sq++, LETTERS.indexOf(c.toLowerCase()) * (c === c.toLowerCase() ? -1 : 1));
      }
    });

    this.turn = turn === 'w' ? 1 : -1;
    this.castling = [...'KQkq'].reduce((bits, c, i) => bits | (castling.includes(c) ? 1 << i : 0), 0);
    this.ep = ep === '-' ? 128 : squareIndex(ep);
    this.clock = Number(clock);
  }

  put(sq, piece) {
    const side = piece > 0 ? 1 : -1;
    const type = piece * side;
    const view = side > 0 ? sq : sq ^ 112;
    this.board[sq] = piece;
    if (type === KING) this.kings[side] = sq;
    this.mid += side * MID[type][view];
    this.end += side * END[type][view];
    this.phase += PHASE[type];
    this.toggle(sq, piece);
  }

  remove(sq) {
    const piece = this.board[sq];
    const side = piece > 0 ? 1 : -1;
    const type = piece * side;
    const view = side > 0 ? sq : sq ^ 112;
    this.board[sq] = 0;
    this.mid -= side * MID[type][view];
    this.end -= side * END[type][view];
    this.phase -= PHASE[type];
    this.toggle(sq, piece);
  }

  toggle(sq, piece) {
    const i = (piece + 6) * 128 + sq;
    this.hashA ^= PIECE_KEYS[0][i];
    this.hashB ^= PIECE_KEYS[1][i];
  }

  key() {
    const turn = this.turn > 0 ? 1 : 0;
    const a = this.hashA ^ RIGHTS_KEYS[0][this.castling] ^ EP_KEYS[0][this.ep] ^ (turn && TURN_KEYS[0]);
    const b = this.hashB ^ RIGHTS_KEYS[1][this.castling] ^ EP_KEYS[1][this.ep] ^ (turn && TURN_KEYS[1]);
    return (a >>> 0) * 2097152 + (b >>> 11);
  }

  attacked(sq, side) {
    const { board } = this;
    for (const step of [15, 17]) {
      const from = sq - side * step;
      if (!(from & 0x88) && board[from] === side * PAWN) return true;
    }
    for (const step of KNIGHT_JUMPS) {
      if (!((sq + step) & 0x88) && board[sq + step] === side * KNIGHT) return true;
    }
    for (let i = 0; i < 8; i++) {
      const step = ALL_DIRECTIONS[i];
      const slider = i < 4 ? BISHOP : ROOK;
      let to = sq + step;
      if (!(to & 0x88) && board[to] === side * KING) return true;
      while (!(to & 0x88)) {
        const piece = board[to] * side;
        if (piece === slider || piece === QUEEN) return true;
        if (piece) break;
        to += step;
      }
    }
    return false;
  }

  inCheck() {
    return this.attacked(this.kings[this.turn], -this.turn);
  }

  // may leave the king in check, play() rejects those
  generate(capturesOnly = false) {
    const { board, turn } = this;
    const moves = [];

    for (let from = 0; from < 120; from++) {
      if (from & 0x88) {
        from += 7;
        continue;
      }
      const type = board[from] * turn;
      if (type <= 0) continue;

      if (type === PAWN) {
        this.pawnMoves(moves, from, capturesOnly);
        continue;
      }

      const slides = type >= BISHOP && type <= QUEEN;
      for (const step of STEPS[type]) {
        for (let to = from + step; !(to & 0x88); to += step) {
          const target = board[to] * turn;
          if (target > 0) break;
          if (target < 0 || !capturesOnly) moves.push(encode(from, to));
          if (target || !slides) break;
        }
      }
    }

    if (!capturesOnly) this.castlingMoves(moves);
    return moves;
  }

  pawnMoves(moves, from, capturesOnly) {
    const { board, turn } = this;
    const lastRank = turn > 0 ? 7 : 0;
    const add = (to, flag) => {
      if (to >> 4 !== lastRank) moves.push(encode(from, to, 0, flag));
      else for (const piece of [QUEEN, ROOK, BISHOP, KNIGHT]) moves.push(encode(from, to, piece));
    };

    const ahead = from + turn * 16;
    if (!board[ahead] && (!capturesOnly || ahead >> 4 === lastRank)) {
      add(ahead);
      const two = ahead + turn * 16;
      if (!capturesOnly && from >> 4 === (turn > 0 ? 1 : 6) && !board[two]) add(two, DOUBLE);
    }
    for (const side of [-1, 1]) {
      const to = ahead + side;
      if (to & 0x88) continue;
      if (board[to] * turn < 0) add(to);
      else if (to === this.ep) add(to, EN_PASSANT);
    }
  }

  castlingMoves(moves) {
    const { board, turn } = this;
    const rights = turn > 0 ? this.castling & 3 : this.castling >> 2;
    if (!rights) return;

    const king = this.kings[turn];
    if (this.attacked(king, -turn)) return;
    if (rights & 1 && !board[king + 1] && !board[king + 2] && !this.attacked(king + 1, -turn)) {
      moves.push(encode(king, king + 2, 0, CASTLE));
    }
    if (rights & 2 && !board[king - 1] && !board[king - 2] && !board[king - 3] && !this.attacked(king - 1, -turn)) {
      moves.push(encode(king, king - 2, 0, CASTLE));
    }
  }

  play(move) {
    const { board, turn } = this;
    const from = moveFrom(move);
    const to = moveTo(move);
    const flag = moveFlag(move);
    const piece = board[from];
    const captureSquare = flag === EN_PASSANT ? to - turn * 16 : to;
    const captured = board[captureSquare];

    this.history.push({ move, piece, captured, castling: this.castling, ep: this.ep, clock: this.clock });
    this.keys.push(this.key());

    if (captured) this.remove(captureSquare);
    this.remove(from);
    this.put(to, movePromotion(move) ? turn * movePromotion(move) : piece);
    if (flag === CASTLE) this.moveRook(from, to);

    this.castling &= RIGHTS[from] & RIGHTS[to];
    this.clock = captured || piece === turn * PAWN ? 0 : this.clock + 1;
    this.ep = 128;
    if (flag === DOUBLE) {
      const canCapture = [to - 1, to + 1].some(sq => !(sq & 0x88) && board[sq] === -turn * PAWN);
      if (canCapture) this.ep = to - turn * 16;
    }
    this.turn = -turn;

    if (this.attacked(this.kings[turn], -turn)) {
      this.undo();
      return false;
    }
    return true;
  }

  moveRook(kingFrom, kingTo) {
    const short = kingTo > kingFrom;
    const from = short ? kingFrom + 3 : kingFrom - 4;
    const to = short ? kingFrom + 1 : kingFrom - 1;
    const rook = this.board[from];
    this.remove(from);
    this.put(to, rook);
  }

  undo() {
    const last = this.history.pop();
    if (!last) return;
    this.keys.pop();

    const from = moveFrom(last.move);
    const to = moveTo(last.move);
    const flag = moveFlag(last.move);
    this.turn = -this.turn;

    this.remove(to);
    this.put(from, last.piece);
    if (last.captured) this.put(flag === EN_PASSANT ? to - this.turn * 16 : to, last.captured);
    if (flag === CASTLE) {
      const short = to > from;
      const rook = this.board[short ? from + 1 : from - 1];
      this.remove(short ? from + 1 : from - 1);
      this.put(short ? from + 3 : from - 4, rook);
    }

    this.castling = last.castling;
    this.ep = last.ep;
    this.clock = last.clock;
  }

  legalMoves() {
    return this.generate().filter(move => {
      const legal = this.play(move);
      if (legal) this.undo();
      return legal;
    });
  }

  repetitions() {
    const key = this.key();
    let count = 1;
    for (let i = this.keys.length - 2; i >= 0 && i >= this.keys.length - this.clock; i -= 2) {
      if (this.keys[i] === key) count++;
    }
    return count;
  }

  insufficientMaterial() {
    const minors = [];
    for (let sq = 0; sq < 120; sq++) {
      if (sq & 0x88) continue;
      const type = Math.abs(this.board[sq]);
      if (type === PAWN || type === ROOK || type === QUEEN) return false;
      if (type === KNIGHT || type === BISHOP) minors.push({ type, color: ((sq >> 4) + sq) & 1 });
    }
    if (minors.length < 2) return true;
    return minors.every(m => m.type === BISHOP && m.color === minors[0].color);
  }

  result() {
    if (!this.legalMoves().length) return this.inCheck() ? 'checkmate' : 'stalemate';
    if (this.insufficientMaterial()) return 'material';
    if (this.clock >= 100) return 'fifty';
    if (this.repetitions() >= 3) return 'repetition';
    return null;
  }

  evaluate() {
    const phase = Math.min(this.phase, 24);
    return (this.turn * (this.mid * phase + this.end * (24 - phase))) / 24 + 10;
  }
}

class Search {
  constructor(game) {
    this.game = game;
    this.table = new Map();
    this.killers = [];
    this.quiet = new Int32Array(128 * 128);
    this.nodes = 0;
    this.deadline = Infinity;
  }

  order(moves, best, ply) {
    const { board } = this.game;
    const killer = this.killers[ply];
    const score = move => {
      if (move === best) return 1e9;
      const victim = Math.abs(board[moveTo(move)]);
      if (victim) return 1e8 + victim * 10 - Math.abs(board[moveFrom(move)]);
      if (movePromotion(move)) return 9e7 + movePromotion(move);
      if (move === killer) return 8e7;
      return this.quiet[moveFrom(move) * 128 + moveTo(move)];
    };
    return moves
      .map(move => [score(move), move])
      .sort((a, b) => b[0] - a[0])
      .map(pair => pair[1]);
  }

  tick() {
    if ((++this.nodes & 1023) === 0 && performance.now() > this.deadline) throw new Error('timeout');
  }

  captures(alpha, beta) {
    this.tick();
    const { game } = this;
    const standing = game.evaluate();
    if (standing >= beta) return beta;
    alpha = Math.max(alpha, standing);

    for (const move of this.order(game.generate(true), 0, 0)) {
      const gain = MATERIAL_MID[Math.abs(game.board[moveTo(move)])] + (movePromotion(move) ? 800 : 0);
      if (standing + gain + 200 < alpha && moveFlag(move) !== EN_PASSANT) continue;
      if (!game.play(move)) continue;
      const score = -this.captures(-beta, -alpha);
      game.undo();
      if (score >= beta) return beta;
      alpha = Math.max(alpha, score);
    }
    return alpha;
  }

  run(depth, alpha, beta, ply, allowNull = true) {
    const { game } = this;
    if (game.clock >= 100 || game.repetitions() > 1 || (game.phase < 3 && game.insufficientMaterial())) return 0;

    const check = game.inCheck();
    if (check) depth++;
    if (depth <= 0) return this.captures(alpha, beta);
    this.tick();

    const key = game.key();
    const known = this.table.get(key);
    if (known && known.depth >= depth) {
      const score = known.score > MATE - 500 ? known.score - ply : known.score < 500 - MATE ? known.score + ply : known.score;
      if (known.type === 0 || (known.type > 0 && score >= beta) || (known.type < 0 && score <= alpha)) return score;
    }

    // if passing the turn is still good enough, the real moves will be too
    if (allowNull && !check && depth >= 3 && game.phase > 4 && game.evaluate() >= beta) {
      const { ep } = game;
      game.keys.push(game.key());
      game.turn = -game.turn;
      game.ep = 128;
      const score = -this.run(depth - 3, -beta, 1 - beta, ply + 1, false);
      game.turn = -game.turn;
      game.ep = ep;
      game.keys.pop();
      if (score >= beta) return beta;
    }

    let best = -Infinity;
    let bestMove = 0;
    let type = -1;
    let count = 0;

    for (const move of this.order(game.generate(), known?.move, ply)) {
      const quiet = !game.board[moveTo(move)] && !movePromotion(move);
      if (!game.play(move)) continue;
      count++;

      let score;
      if (count === 1) {
        score = -this.run(depth - 1, -beta, -alpha, ply + 1);
      } else {
        const reduced = quiet && !check && depth >= 3 && count > 4 ? 1 : 0;
        score = -this.run(depth - 1 - reduced, -alpha - 1, -alpha, ply + 1);
        if (score > alpha && (reduced || score < beta)) score = -this.run(depth - 1, -beta, -alpha, ply + 1);
      }
      game.undo();

      if (score > best) {
        best = score;
        bestMove = move;
      }
      if (score > alpha) {
        alpha = score;
        type = 0;
      }
      if (alpha >= beta) {
        type = 1;
        if (quiet) {
          this.killers[ply] = move;
          this.quiet[moveFrom(move) * 128 + moveTo(move)] += depth * depth;
        }
        break;
      }
    }

    if (!count) return check ? ply - MATE : 0;

    if (this.table.size > 400000) this.table.clear();
    const stored = best > MATE - 500 ? best + ply : best < 500 - MATE ? best - ply : best;
    this.table.set(key, { depth, score: stored, move: bestMove, type });
    return best;
  }

  // every move gets an exact score, so noise can be added for weaker play
  scoreAll(depth) {
    return this.game.legalMoves().map(move => {
      this.game.play(move);
      const score = -this.run(depth - 1, -Infinity, Infinity, 1);
      this.game.undo();
      return { move, score };
    });
  }

  // running out of time leaves the game mid-search, so don't reuse it afterwards
  timed(milliseconds) {
    const { game } = this;
    let moves = this.order(game.legalMoves(), 0, 0);
    let best = moves[0];
    if (moves.length === 1) return best;
    this.deadline = performance.now() + milliseconds;

    try {
      for (let depth = 1; depth <= 30; depth++) {
        let alpha = -Infinity;
        let found = best;
        for (const move of moves) {
          game.play(move);
          let score = alpha === -Infinity ? Infinity : -this.run(depth - 1, -alpha - 1, -alpha, 1);
          if (score > alpha) score = -this.run(depth - 1, -Infinity, -alpha, 1);
          game.undo();
          if (score > alpha) {
            alpha = score;
            found = move;
          }
        }
        best = found;
        moves = [best, ...moves.filter(move => move !== best)];
        if (Math.abs(alpha) > MATE - 500) break;
      }
    } catch (err) {
      if (err.message !== 'timeout') throw err;
    }
    return best;
  }
}

const OPENINGS = {
  '': ['e2e4', 'd2d4', 'g1f3', 'c2c4'],
  e2e4: ['e7e5', 'c7c5', 'e7e6', 'c7c6'],
  d2d4: ['d7d5', 'g8f6'],
  g1f3: ['d7d5', 'g8f6'],
  c2c4: ['e7e5', 'g8f6']
};

function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

function chooseMove(moves, level) {
  const game = new Chess();
  moves.forEach(move => game.play(move));

  const line = moves.map(move => squareName(moveFrom(move)) + squareName(moveTo(move))).join(' ');
  if (OPENINGS[line]) {
    const opening = pick(OPENINGS[line]);
    return game.legalMoves().find(move => squareName(moveFrom(move)) + squareName(moveTo(move)) === opening);
  }

  const search = new Search(game);
  if (level === 'hard') return search.timed(1500);

  const easy = level === 'easy';
  if (easy && Math.random() < 0.15) return pick(game.legalMoves());

  const noise = easy ? 130 : 30;
  let best = null;
  for (const { move, score } of search.scoreAll(easy ? 1 : 3)) {
    const total = score + (Math.random() * 2 - 1) * noise;
    if (!best || total > best.total) best = { move, total };
  }
  return best.move;
}
