// Typed facade over the pure round module (src/round.js, shared with the node
// tests and tools/gen-plays.mjs), so the engine client reads it through
// hand-written interfaces instead of allowJs's inference.
import * as R from "../src/round.js";

export type Mode = "learn" | "journey" | "daily" | "practice" | "challenge" | "season";
export type Difficulty = "quick" | "easy" | "medium" | "hard" | "expert" | "master";
/** What an action did (the client answers with sound and colour). */
export type RoundEvent = "select" | "place" | "invalid" | "mistake" | "erase" | "none" | "note" | "hint" | "solve" | "clear" | "undo" | "redo" | null;
export type HintStep = { kind: "naked"; cell: number; digit: number }
  | { kind: "hidden"; cell: number; digit: number; house: "row" | "column" | "box"; number: number }
  | { kind: "elimination"; cell: number; digit: number; ruledOut: number[] }
  | { kind: "review"; cell: number } | { kind: "stuck" };
export interface Round {
  mode: Mode; difficulty: Difficulty; puzzleSeed: number;
  grid: number[]; board: number[]; given: boolean[]; notes: Map<number, number>;
  history: unknown[]; future: unknown[];
  selected: number; mistakes: number; moves: number; hints: number; autoCheck: boolean;
  elapsedMs: number; gameOver: boolean; completedElapsed: number | null;
  timerOn: boolean; timed: boolean; lightBoard: boolean; season: number | null; seasonIndex: number | null;
}
export interface ScoreParts { placed: number; mistakePenalty: number; hintPenalty: number; solveBonus: number; timeBonus: number; total: number }
export interface Records { bestSeconds: Record<string, number>; dailyTrophies: number[]; seasonClears: Record<string, number> }
export interface Doc extends Records { best: Record<string, number>; round: unknown }

interface Api {
  SIZE: number;
  MODES: Mode[];
  DIFFICULTIES: Difficulty[];
  makeRng(seed: number): () => number;
  nextSeed(mode: Mode, rand: () => number, nowMs: number): number;
  newRound(mode: Mode, seed: number, difficulty?: Difficulty): Round;
  seasonMonth(ms: number): number;
  seasonPuzzles(month: number): { difficulty: Difficulty; seed: number }[];
  setTimer(r: Round, on: boolean): void;
  recordClear(records: Records, r: Round): void;
  sharesHouse(cell: number, other: number): boolean;
  conflictingCells(r: Round): Set<number>;
  noteDigits(r: Round, cell: number): number[];
  elapsedSeconds(r: Round): number;
  scoreParts(r: Round): ScoreParts;
  computeScore(r: Round): number;
  computeProgress(r: Round): number;
  filledCount(r: Round): number;
  digitCount(r: Round, d: number): number;
  select(r: Round, idx: number): RoundEvent;
  moveSelection(r: Round, dr: number, dc: number): RoundEvent;
  enterDigit(r: Round, d: number): RoundEvent;
  eraseCell(r: Round): RoundEvent;
  toggleNote(r: Round, digit?: number): RoundEvent;
  undo(r: Round): RoundEvent;
  redo(r: Round): RoundEvent;
  explainNext(r: Round): HintStep | null;
  applyHintStep(r: Round, step: HintStep): RoundEvent;
  hint(r: Round): RoundEvent;
  clearBoard(r: Round): RoundEvent;
  roundDoc(r: Round): unknown;
  restoreRound(d: unknown): Round | null;
  mergeSaveDocs(local: unknown, remote: unknown): Doc;
}
export const Game = R as unknown as Api;
