// Number Sanctuary — one round of the Sudoku courtyard: the browser build's
// main.js game state and actions, pure (no I/O, no clock of its own) so the
// engine client, the node tests and the play-script generator share it.
// The round clock is `elapsedMs`, advanced by the caller (the engine's fixed
// steps while a round runs unpaused). Actions return the event the client
// answers with sound and colour: 'place' | 'invalid' | 'erase' | 'note' |
// 'hint' | 'solve' | null (nothing happened).
import { countSolutions, generateGrid, makePuzzle } from '../rules.js';
import { advancedPuzzle } from './advanced.js';

export const SIZE = 9;
export const BOX = 3;
export const MODES = ['learn', 'journey', 'daily', 'practice', 'challenge', 'season'];
export const DIFFICULTIES = ['quick', 'easy', 'medium', 'hard', 'expert', 'master'];
const REMOVALS = { quick: 32, easy: 40, medium: 50, hard: 56 };
const WEIGHTS = { quick: 5, easy: 10, medium: 20, hard: 30, expert: 40, master: 50 };
const DIGITS = Array.from({ length: SIZE }, (_, i) => i + 1);

export function boxIndex(r, c) { return Math.floor(r / BOX) * BOX + Math.floor(c / BOX); }

export const HOUSES = ['row', 'column', 'box'].flatMap((kind) => DIGITS.map((_, n) => ({ kind, n, cells: DIGITS.map((_, i) => {
  if (kind === 'row') return n * SIZE + i;
  if (kind === 'column') return i * SIZE + n;
  return (Math.floor(n / BOX) * BOX + Math.floor(i / BOX)) * SIZE + (n % BOX) * BOX + i % BOX;
}) })));
const PEERS = Array.from({ length: SIZE * SIZE }, (_, cell) => new Set(HOUSES.filter(({ cells }) => cells.includes(cell))
  .flatMap(({ cells }) => cells).filter((other) => other !== cell)));

export function sharesHouse(cell, other) { return PEERS[cell]?.has(other) ?? false; }

export function conflictingCells(r) {
  const clashes = new Set();
  for (let i = 0; i < r.board.length; i++) {
    const digit = r.board[i];
    if (!digit) continue;
    for (const peer of PEERS[i]) if (r.board[peer] === digit) { clashes.add(i); break; }
  }
  return clashes;
}

/** Learn & Practice easy, Journey medium, Daily & Challenge hard (setActiveMode). */
export function difficultyFor(mode) {
  if (mode === 'learn' || mode === 'practice') return 'easy';
  if (mode === 'journey') return 'medium';
  return 'hard';
}

/** Daily rounds: the same grid for everyone on a UTC day (YYYYMMDD as the seed). */
export function dailySeed(ms) {
  const d = new Date(ms);
  return (d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate()) >>> 0;
}

export function seasonMonth(ms) { return Math.floor(dailySeed(ms) / 100); }

export function seasonPuzzles(month) {
  return ['easy', 'medium', 'hard', 'expert', 'master'].map((difficulty, index) => ({
    difficulty, seed: (Math.imul(month, 0x41c64e6d) ^ Math.imul(index + 1, 0x9e3779b9)) >>> 0,
  }));
}

/** The browser build's rules stream (mulberry32 over a running seed): fresh seeds for non-daily rounds. */
export function makeRng(seed) {
  let state = seed >>> 0;
  return () => {
    let s = (state + 1) | 0;
    state = (s + 0x6D2B79F5) | 0;
    s = state;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** nextSeed(): the UTC date for Daily, else a fresh seed from the rules stream. */
export function nextSeed(mode, rand, nowMs) {
  if (mode === 'daily') return dailySeed(nowMs);
  return (Math.floor(rand() * 0xFFFFFFFF) ^ (mode.length * 7919)) >>> 0;
}

/** A new round on the selected difficulty, keeping one solution and the old seeded layouts. */
export function newRound(mode, seed, difficulty = difficultyFor(mode)) {
  if (!DIFFICULTIES.includes(difficulty)) difficulty = difficultyFor(mode);
  const puzzleSeed = seed >>> 0;
  let grid, board;
  if (difficulty === 'expert' || difficulty === 'master') {
    ({ grid, board } = advancedPuzzle(difficulty, makeRng(puzzleSeed)));
  } else {
    grid = generateGrid(puzzleSeed);
    board = makePuzzle(grid, puzzleSeed, REMOVALS[difficulty]).puzzle;
  }
  return {
    mode, difficulty, puzzleSeed, grid, board, given: board.map((v) => v !== 0),
    notes: new Map(), history: [], future: [], selected: -1, mistakes: 0, moves: 0, hints: 0, autoCheck: true,
    elapsedMs: 0, gameOver: false, completedElapsed: null, timerOn: true, timed: true, lightBoard: false, season: null, seasonIndex: null,
  };
}

export function diffWeight(r) { return WEIGHTS[r.difficulty]; }

export function elapsedSeconds(r) {
  if (r.gameOver && r.completedElapsed !== null) return r.completedElapsed;
  return Math.max(0, Math.floor(r.elapsedMs / 1000));
}

/** Integer score parts (scoreParts): placements, penalties, and on a solve the solve and time bonuses. */
export function scoreParts(r) {
  const placed = diffWeight(r) * r.moves;
  const mistakePenalty = -5 * r.mistakes;
  const hintPenalty = -25 * r.hints;
  let solveBonus = 0, timeBonus = 0;
  if (r.gameOver) {
    solveBonus = 100 * diffWeight(r) / 10;
    timeBonus = r.timed ? Math.max(0, 600 - elapsedSeconds(r)) : 0;
  }
  return { placed, mistakePenalty, hintPenalty, solveBonus, timeBonus, total: placed + mistakePenalty + hintPenalty + solveBonus + timeBonus };
}
export function computeScore(r) { return scoreParts(r).total; }

export function setTimer(r, on) {
  r.timerOn = on;
  if (!on && !r.gameOver) r.timed = false;
}

export function recordClear(records, round) {
  if (!round.gameOver) return;
  if (round.timed) {
    const best = records.bestSeconds[round.difficulty];
    const now = elapsedSeconds(round);
    if (best === undefined || now < best) records.bestSeconds[round.difficulty] = now;
  }
  if (round.mode === 'daily' && !records.dailyTrophies.includes(round.puzzleSeed)) {
    records.dailyTrophies.push(round.puzzleSeed);
    records.dailyTrophies.sort((a, b) => a - b);
  }
  if (round.mode === 'season' && round.season !== null && round.seasonIndex !== null) {
    const prior = records.seasonClears[round.season] ?? 0;
    records.seasonClears[round.season] = prior | (1 << round.seasonIndex);
  }
}

/** The share of the player's own cells holding the right digit (0..1). */
export function computeProgress(r) {
  let open = 0, correct = 0;
  for (let i = 0; i < SIZE * SIZE; i++) {
    if (r.given[i]) continue;
    open++;
    if (r.board[i] && r.board[i] === r.grid[i]) correct++;
  }
  return open ? correct / open : 1;
}

export function filledCount(r) {
  let n = 0;
  for (let i = 0; i < SIZE * SIZE; i++) if (r.board[i]) n++;
  return n;
}

/** How many of digit d are on the board (the pad greys a digit placed nine times). */
export function digitCount(r, d) {
  let n = 0;
  for (let i = 0; i < SIZE * SIZE; i++) if (r.board[i] === d) n++;
  return n;
}

/** A digit may go in a cell when no other cell of its row, column or box holds it. */
export function isLegal(r, cell, digit) {
  if (!Number.isInteger(digit) || digit < 1 || digit > SIZE || !PEERS[cell]) return false;
  for (const peer of PEERS[cell]) if (r.board[peer] === digit) return false;
  return true;
}

function candidates(r, cell) { return DIGITS.filter((digit) => isLegal(r, cell, digit)); }
export function noteDigits(r, cell) {
  const mask = r.notes.get(cell) ?? 0;
  return DIGITS.filter((digit) => mask & (1 << digit));
}

export function isSolved(r) {
  const b = r.board;
  for (let i = 0; i < SIZE * SIZE; i++) if (!b[i]) return false;
  const unit = (cells) => {
    const seen = new Array(SIZE + 1).fill(false);
    for (const p of cells) { if (seen[b[p]]) return false; seen[b[p]] = true; }
    return true;
  };
  for (let k = 0; k < SIZE; k++) {
    const row = [], col = [], box = [];
    const br = Math.floor(k / BOX), bc = k % BOX;
    for (let i = 0; i < SIZE; i++) {
      row.push(k * SIZE + i);
      col.push(i * SIZE + k);
      box.push((br * BOX + Math.floor(i / BOX)) * SIZE + bc * BOX + (i % BOX));
    }
    if (!unit(row) || !unit(col) || !unit(box)) return false;
  }
  return true;
}

function applyDigit(r, cell, digit) {
  if (!r.board[cell]) r.moves++;
  r.board[cell] = digit;
  r.notes.delete(cell);
  for (const peer of PEERS[cell]) {
    const mask = r.notes.get(peer);
    if (!mask) continue;
    const next = mask & ~(1 << digit);
    if (next) r.notes.set(peer, next);
    else r.notes.delete(peer);
  }
}

function snapshot(r) {
  return { board: r.board.slice(), notes: new Map(r.notes), selected: r.selected, moves: r.moves };
}

function remember(r) {
  r.history.push(snapshot(r));
  if (r.history.length > 128) r.history.shift();
  r.future.length = 0;
}

function travel(r, from, into, event) {
  if (r.gameOver || !from.length) return null;
  into.push(snapshot(r));
  Object.assign(r, from.pop());
  return isSolved(r) ? finish(r) : event;
}

export function undo(r) { return travel(r, r.history, r.future, 'undo'); }
export function redo(r) { return travel(r, r.future, r.history, 'redo'); }

function finish(r) {
  if (r.completedElapsed === null) r.completedElapsed = elapsedSeconds(r);
  r.gameOver = true;
  r.selected = -1;
  return 'solve';
}

/** Selects a cell (-1: none). */
export function select(r, idx) {
  if (r.gameOver) return null;
  r.selected = idx;
  return 'select';
}

/** Arrow keys: one cell, clamped; from no selection, the centre (index 40). */
export function moveSelection(r, dr, dc) {
  if (r.gameOver) return null;
  if (r.selected === -1) return select(r, 40);
  const row = Math.min(SIZE - 1, Math.max(0, Math.floor(r.selected / SIZE) + dr));
  const col = Math.min(SIZE - 1, Math.max(0, (r.selected % SIZE) + dc));
  return select(r, row * SIZE + col);
}

/** enterDigit: a clue refuses (no mistake); the cell's own digit erases; an illegal digit is a mistake. */
export function enterDigit(r, d) {
  if (r.gameOver || r.selected === -1) return null;
  const s = r.selected;
  if (r.given[s]) return 'invalid';
  if (r.board[s] === d) return eraseCell(r);
  if (!Number.isInteger(d) || d < 1 || d > SIZE) return null;
  if (!isLegal(r, s, d)) {
    r.mistakes++;
    if (r.autoCheck) return 'mistake';
  }
  remember(r);
  applyDigit(r, s, d);
  return isSolved(r) ? finish(r) : 'place';
}

/** Erases the selected player cell (digit and mark); 'erase' when there was something, else 'none'. */
export function eraseCell(r) {
  if (r.gameOver || r.selected === -1 || r.given[r.selected]) return null;
  const s = r.selected;
  const had = !!r.board[s] || r.notes.has(s);
  if (!had) return 'none';
  remember(r);
  if (r.board[s]) { r.board[s] = 0; r.moves = Math.max(0, r.moves - 1); }
  r.notes.delete(s);
  return 'erase';
}

/** Toggle one pencil digit. A legacy undifferentiated mark maps to the legal candidates. */
export function toggleNote(r, digit) {
  if (r.gameOver || r.selected === -1 || r.board[r.selected]) return null;
  if (digit !== undefined && !DIGITS.includes(digit)) return null;
  const prior = r.notes.get(r.selected) ?? 0;
  const next = digit === undefined ? (prior ? 0 : candidates(r, r.selected).reduce((mask, d) => mask | (1 << d), 0)) : prior ^ (1 << digit);
  if (prior === next) return null;
  remember(r);
  if (next) r.notes.set(r.selected, next);
  else r.notes.delete(r.selected);
  return 'note';
}

export function explainNext(r) {
  if (r.gameOver) return null;
  const clash = conflictingCells(r);
  const wrong = r.board.findIndex((digit, i) => digit && !r.given[i] && (clash.has(i) || digit !== r.grid[i]));
  if (wrong >= 0) return { kind: 'review', cell: wrong };
  const choices = r.board.map((digit, i) => digit ? [] : candidates(r, i));
  const single = choices[r.selected]?.length === 1 ? r.selected : choices.findIndex((option) => option.length === 1);
  if (single >= 0) return { kind: 'naked', cell: single, digit: choices[single][0] };
  for (const house of HOUSES) {
    for (const digit of DIGITS) {
      const where = house.cells.filter((cell) => choices[cell].includes(digit));
      if (where.length === 1) return { kind: 'hidden', cell: where[0], digit, house: house.kind, number: house.n + 1 };
    }
  }
  let cell = -1;
  for (let i = 0; i < choices.length; i++) {
    if (choices[i].length > 1 && (cell < 0 || choices[i].length < choices[cell].length)) cell = i;
  }
  if (cell >= 0) {
    const trial = r.board.slice();
    const viable = choices[cell].filter((digit) => {
      trial[cell] = digit;
      return countSolutions(trial, 1) === 1;
    });
    if (viable.length === 1) return { kind: 'elimination', cell, digit: viable[0], ruledOut: choices[cell].filter((digit) => digit !== viable[0]) };
  }
  return { kind: 'stuck' };
}

export function applyHintStep(r, step) {
  if (r.gameOver || !step || !['naked', 'hidden', 'elimination'].includes(step.kind) || r.board[step.cell]) return null;
  const target = step.cell, digit = step.digit;
  const available = candidates(r, target);
  if (digit !== r.grid[target] || !available.includes(digit)) return null;
  remember(r);
  r.hints++;
  applyDigit(r, target, digit);
  r.selected = target;
  return isSolved(r) ? finish(r) : 'hint';
}

/** Fills the selected cell when it is open or wrong, else the first such cell, and selects it. */
export function hint(r) {
  if (r.gameOver) return null;
  let target = (r.selected !== -1 && !r.given[r.selected] && r.board[r.selected] !== r.grid[r.selected]) ? r.selected : -1;
  if (target === -1) {
    for (let i = 0; i < SIZE * SIZE; i++) if (!r.given[i] && r.board[i] !== r.grid[i]) { target = i; break; }
  }
  if (target === -1) return null;
  remember(r);
  r.hints++;
  applyDigit(r, target, r.grid[target]);
  r.selected = target;
  return isSolved(r) ? finish(r) : 'hint';
}

/** clearBoard: the same puzzle with every player digit and mark removed, counters and clock reset. */
export function clearBoard(r) {
  for (let i = 0; i < SIZE * SIZE; i++) if (!r.given[i]) r.board[i] = 0;
  r.notes.clear();
  r.history.length = 0;
  r.future.length = 0;
  r.moves = 0; r.mistakes = 0; r.hints = 0;
  r.timed = r.timerOn;
  r.selected = -1; r.gameOver = false; r.completedElapsed = null;
  r.elapsedMs = 0;
  return 'clear';
}

// ---------------------------------------------------------------------------------------------------
// The save document (buildDoc / restoreRound / platform.mergeSaveDocs): { best, round }.

/** The round as the browser build saved it. */
export function roundDoc(r) {
  return {
    mode: r.mode, difficulty: r.difficulty, puzzleSeed: r.puzzleSeed, moves: r.moves, mistakes: r.mistakes, hints: r.hints,
    gameOver: r.gameOver, board: r.board.slice(), given: r.given.slice(), notes: Array.from(r.notes), elapsed: elapsedSeconds(r), autoCheck: r.autoCheck,
    timerOn: r.timerOn, timed: r.timed, lightBoard: r.lightBoard, season: r.season, seasonIndex: r.seasonIndex,
  };
}

/** A saved round rebuilt from its seed with the player's digits re-applied, or null when it does not validate. */
export function restoreRound(d) {
  if (!d || typeof d !== 'object' || !MODES.includes(d.mode) || !DIFFICULTIES.includes(d.difficulty)) return null;
  if (!Array.isArray(d.board) || d.board.length !== SIZE * SIZE) return null;
  if (!Array.isArray(d.given) || d.given.length !== SIZE * SIZE) return null;
  if (!Number.isFinite(d.puzzleSeed)) return null;
  const r = newRound(d.mode, d.puzzleSeed >>> 0, d.difficulty);
  for (let i = 0; i < SIZE * SIZE; i++) {
    if (r.given[i]) continue;
    const v = d.board[i];
    r.board[i] = (Number.isInteger(v) && v >= 1 && v <= SIZE) ? v : 0;
  }
  for (const entry of Array.isArray(d.notes) ? d.notes : []) {
    const i = Array.isArray(entry) ? entry[0] : entry;
    if (!Number.isInteger(i) || i < 0 || i >= r.board.length || r.board[i]) continue;
    const mask = Array.isArray(entry) ? (Number(entry[1]) & 1022) : candidates(r, i).reduce((set, v) => set | (1 << v), 0);
    if (mask) r.notes.set(i, mask);
  }
  r.autoCheck = d.autoCheck !== false;
  r.timerOn = d.timerOn !== false;
  r.timed = typeof d.timed === 'boolean' ? d.timed : r.timerOn;
  r.lightBoard = d.lightBoard === true;
  if (r.mode === 'season') {
    if (!Number.isInteger(d.season) || !Number.isInteger(d.seasonIndex)) return null;
    const piece = seasonPuzzles(d.season)[d.seasonIndex];
    if (!piece || piece.seed !== r.puzzleSeed || piece.difficulty !== r.difficulty) return null;
    r.season = d.season;
    r.seasonIndex = d.seasonIndex;
  }
  r.moves = Math.max(0, d.moves | 0);
  r.mistakes = Math.max(0, d.mistakes | 0);
  r.hints = Math.max(0, d.hints | 0);
  r.elapsedMs = Math.max(0, d.elapsed | 0) * 1000;
  r.gameOver = !!d.gameOver && isSolved(r);
  r.completedElapsed = r.gameOver ? Math.max(0, d.elapsed | 0) : null;
  return r;
}

function filled(r) { return Array.isArray(r.board) ? r.board.filter(Boolean).length : 0; }

/** Bests keep the higher per difficulty; the same puzzle's further-along round wins (finished first, then more
 * filled cells, ties local); different puzzles keep the local round; a missing round comes from the other side. */
export function mergeSaveDocs(local, remote) {
  const l = local && typeof local === 'object' ? local : {};
  const r = remote && typeof remote === 'object' ? remote : {};
  const best = {};
  const bestSeconds = {};
  const seasonClears = {};
  for (const src of [r.best, l.best]) {
    if (!src || typeof src !== 'object') continue;
    for (const [k, v] of Object.entries(src)) {
      if (DIFFICULTIES.includes(k) && typeof v === 'number' && Number.isFinite(v) && !(best[k] >= v)) best[k] = v;
    }
  }
  for (const source of [r, l]) {
    for (const [difficulty, time] of Object.entries(source.bestSeconds ?? {})) {
      if (DIFFICULTIES.includes(difficulty) && Number.isInteger(time) && time >= 0) {
        bestSeconds[difficulty] = Math.min(time, bestSeconds[difficulty] ?? Infinity);
      }
    }
    for (const [month, mask] of Object.entries(source.seasonClears ?? {})) {
      if (/^\d{4}(0[1-9]|1[0-2])$/.test(month) && Number.isInteger(mask) && mask > 0) {
        seasonClears[month] = (seasonClears[month] ?? 0) | (mask & 31);
      }
    }
  }
  const trophies = (doc) => Array.isArray(doc.dailyTrophies) ? doc.dailyTrophies.filter((value) => Number.isInteger(value) && /^\d{4}(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])$/.test(String(value))) : [];
  const dailyTrophies = [...new Set([...trophies(l), ...trophies(r)])].sort((a, b) => a - b);
  let round = l.round || r.round || null;
  if (l.round && r.round && l.round.mode === r.round.mode && l.round.difficulty === r.round.difficulty
    && l.round.puzzleSeed === r.round.puzzleSeed) {
    const lr = l.round, rr = r.round;
    if (!!rr.gameOver !== !!lr.gameOver) round = rr.gameOver ? rr : lr;
    else round = filled(rr) > filled(lr) ? rr : lr;
  }
  return { best, bestSeconds, dailyTrophies, seasonClears, round };
}

/** A save document normalised: bests (finite numbers) and a round that restores, else null. */
export function normalizeDoc(doc) {
  const merged = mergeSaveDocs(doc, null);
  return { ...merged, round: merged.round && restoreRound(merged.round) ? merged.round : null };
}

/** The browser build's cloud document (the JS SDK's save.json text: JSON { best, round }), or null. */
export function readForeign(text) {
  let doc;
  try { doc = typeof text === 'string' ? JSON.parse(text) : null; } catch { return null; }
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return null;
  return normalizeDoc(doc);
}
