import { readTheme, type Theme } from './themes';
import { sameOwner } from '../identity';
import type { JsonValue } from '../activities/types';
import { CATEGORIES, type Category, type Lang, type Level } from './words';

export type Mode = 'ffa' | 'teams';
export type Square = Category | 'all';
export type Phase = 'pick' | 'draw' | 'show' | 'over';
export type EndReason = 'time' | 'all' | 'found' | 'left' | 'idle' | 'user' | 'few' | 'done';
export type Team = 0 | 1;

export const MAX_PLAYERS = 12;
export const MIN_PLAYERS: Record<Mode, number> = { ffa: 2, teams: 4 };
export const TIME_CHOICES = [60, 80, 100, 120] as const;
export const ROUND_CHOICES = [1, 2, 3, 4] as const;
export const TURN_CHOICES = [3, 4, 5, 6] as const;
export const PICK_MS = 15_000;
export const TEAM_PICK_MS = 12_000;
export const SPIN_MS = 2600;
export const SHOW_MS = 7000;
export const PICK_GRACE_MS = 4000;
export const MAX_GUESS_LENGTH = 40;
export const LEVEL_MULT: Record<Level, number> = { 0: 1, 1: 1.25, 2: 1.5, 3: 2 };
export const ALL_PLAY_POINTS = 2;
const MAX_EXTRA_WORDS = 2;
export const FRESH_GAME_MS = 15_000;

export const KEYS = { game: 'game', turn: 'turn', score: 'score' } as const;
export const SETTING_KEYS = {
  mode: 's.mode',
  lang: 's.lang',
  theme: 's.theme',
  time: 's.time',
  rounds: 's.rounds',
  turns: 's.turns',
  hints: 's.hints',
} as const;

export const memberKey = (id: string): string => `m:${id}`;
export const sheetKey = (id: string): string => `w:${id}`;

type Rec = Readonly<Record<string, JsonValue>>;

export interface Settings {
  theme: Theme;
  mode: Mode;
  lang: Lang | null;
  time: number;
  rounds: number;
  turns: number;
  hints: boolean;
}

export interface Member {
  id: string;
  n: string;
  c: string;
  a: string;
  at: number;
  t: Team | null;
  j: string | null;
  was: string | null;
}

export interface Player {
  id: string;
  n: string;
  c: string;
  a: string;
  t: Team | -1;
}

export interface Game {
  theme: Theme;
  id: string;
  at: number;
  mode: Mode;
  lang: Lang;
  time: number;
  hints: boolean;
  rounds: number;
  turns: number;
  first: Team;
  players: Player[];
}

export interface Turn {
  g: string;
  n: number;
  phase: Phase;
  at: number;
  ms: number;
  d: string[];
  r: number;
  i: number;
  team: Team | -1;
  sq: Square | null;
  k: [number, number];
  why: EndReason | null;
  pts: Record<string, number>;
  win: Team | -1;
}

export interface Sheet {
  l: Level;
  g: string;
  n: number;
  h: string;
  p: string;
  c: Category;
  go: boolean;
  k: Record<string, string>;
  ok: Record<string, number>;
  times: Record<string, number>;
  dp: number;
  x: number;
  rv: { w: string; s: string } | null;
}

export interface Score {
  g: string;
  n: number;
  p: Record<string, number>;
  t: [number, number];
  f: Record<string, number>;
  w: Record<string, number>;
}

const isRecord = (value: unknown): value is Record<string, JsonValue> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isText = (value: unknown, max: number): value is string => typeof value === 'string' && value.length <= max;
const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const isTeam = (value: unknown): value is Team => value === 0 || value === 1;
const isCategory = (value: unknown): value is Category => typeof value === 'string' && (CATEGORIES as readonly string[]).includes(value);
const isSquare = (value: unknown): value is Square => value === 'all' || isCategory(value);
const isMode = (value: unknown): value is Mode => value === 'ffa' || value === 'teams';
const isLang = (value: unknown): value is Lang => value === 'fr' || value === 'en';
const PHASES: readonly Phase[] = ['pick', 'draw', 'show', 'over'];
const REASONS: readonly EndReason[] = ['time', 'all', 'found', 'left', 'idle', 'user', 'few', 'done'];

function readNumbers(value: unknown, maxKeys = 64): Record<string, number> {
  if (!isRecord(value)) return {};
  const out: Record<string, number> = {};
  for (const [key, item] of Object.entries(value).slice(0, maxKeys))
    if (key.length <= 64 && typeof item === 'number' && Number.isFinite(item)) out[key] = item;
  return out;
}

function pick<T>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

export function browserLang(): Lang {
  try {
    return navigator.language.toLowerCase().startsWith('fr') ? 'fr' : 'en';
  } catch {
    return 'en';
  }
}

export function readSettings(state: Rec): Settings {
  const lang = state[SETTING_KEYS.lang];
  return {
    mode: isMode(state[SETTING_KEYS.mode]) ? (state[SETTING_KEYS.mode] as Mode) : 'ffa',
    lang: isLang(lang) ? lang : null,
    theme: readTheme(state[SETTING_KEYS.theme]),
    time: pick(state[SETTING_KEYS.time], TIME_CHOICES as readonly number[], 80),
    rounds: pick(state[SETTING_KEYS.rounds], ROUND_CHOICES as readonly number[], 2),
    turns: pick(state[SETTING_KEYS.turns], TURN_CHOICES as readonly number[], 4),
    hints: state[SETTING_KEYS.hints] !== false,
  };
}

export function readMembers(state: Rec): Member[] {
  const members: Member[] = [];
  for (const [key, value] of Object.entries(state)) {
    if (!key.startsWith('m:') || !isRecord(value)) continue;
    const id = key.slice(2);
    if (!isText(value.n, 40) || !isText(value.c, 16) || !isText(value.a, 300) || !isCount(value.at)) continue;
    members.push({
      id,
      n: value.n,
      c: value.c,
      a: value.a,
      at: value.at,
      t: isTeam(value.t) ? value.t : null,
      j: isText(value.j, 64) ? value.j : null,
      was: isText(value.was, 64) && sameOwner(id, value.was) ? value.was : null,
    });
  }
  return members.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
}

export function memberValue(member: Omit<Member, 'id'>): JsonValue {
  return { n: member.n, c: member.c, a: member.a, at: member.at, t: member.t, j: member.j, was: member.was };
}

function readPlayer(value: unknown): Player | null {
  if (!isRecord(value) || !isText(value.id, 64) || !isText(value.n, 40) || !isText(value.c, 16) || !isText(value.a, 300)) return null;
  return { id: value.id, n: value.n, c: value.c, a: value.a, t: isTeam(value.t) ? value.t : -1 };
}

export function readGame(value: unknown): Game | null {
  if (!isRecord(value) || !isText(value.id, 64) || !isCount(value.at) || !isMode(value.mode) || !isLang(value.lang)) return null;
  if (!Array.isArray(value.players)) return null;
  const players = value.players.slice(0, MAX_PLAYERS * 2).map(readPlayer);
  if (players.some((player) => player === null)) return null;
  return {
    id: value.id,
    at: value.at,
    mode: value.mode,
    lang: value.lang,
    theme: readTheme(value.theme),
    time: pick(value.time, TIME_CHOICES as readonly number[], 80),
    hints: value.hints !== false,
    rounds: pick(value.rounds, ROUND_CHOICES as readonly number[], 2),
    turns: pick(value.turns, TURN_CHOICES as readonly number[], 4),
    first: isTeam(value.first) ? value.first : 0,
    players: players as Player[],
  };
}

export function readTurn(value: unknown, game: Game | null): Turn | null {
  if (!game || !isRecord(value) || value.g !== game.id || !isCount(value.n) || !isCount(value.at) || !isCount(value.ms)) return null;
  if (!PHASES.includes(value.phase as Phase) || !Array.isArray(value.d)) return null;
  const d = value.d.filter((id): id is string => isText(id, 64)).slice(0, 2);
  const k = Array.isArray(value.k) ? value.k : [];
  return {
    g: game.id,
    n: value.n,
    phase: value.phase as Phase,
    at: value.at,
    ms: value.ms,
    d,
    r: isCount(value.r) ? value.r : 0,
    i: typeof value.i === 'number' ? value.i : -1,
    team: isTeam(value.team) ? value.team : -1,
    sq: isSquare(value.sq) ? value.sq : null,
    k: [isCount(k[0]) ? k[0] : 0, isCount(k[1]) ? k[1] : 0],
    why: REASONS.includes(value.why as EndReason) ? (value.why as EndReason) : null,
    pts: readNumbers(value.pts),
    win: isTeam(value.win) ? value.win : -1,
  };
}

export function readSheet(value: unknown, turn: Turn | null): Sheet | null {
  if (!turn || !isRecord(value) || value.g !== turn.g || value.n !== turn.n) return null;
  if (!isText(value.h, 64) || !isText(value.p, 80) || !isCategory(value.c)) return null;
  const hints: Record<string, string> = {};
  if (isRecord(value.k))
    for (const [index, letter] of Object.entries(value.k).slice(0, 8))
      if (isText(letter, 2) && /^\d{1,2}$/.test(index)) hints[index] = letter;
  const rv = isRecord(value.rv) && isText(value.rv.w, 60) && isText(value.rv.s, 64) ? { w: value.rv.w, s: value.rv.s } : null;
  const level = pick<Level>(value.l, [0, 1, 2, 3], 1);
  const dp = isCount(value.dp) ? Math.min(drawerPoints(1, level), value.dp) : 0;
  const x = isCount(value.x) ? Math.min(MAX_PLAYERS, Math.floor(value.x)) : 0;
  return {
    g: turn.g,
    n: turn.n,
    h: value.h,
    p: value.p,
    c: value.c,
    l: level,
    go: value.go === true,
    k: hints,
    ok: readNumbers(value.ok),
    times: readNumbers(value.times),
    dp,
    x,
    rv,
  };
}

export function sheetValue(sheet: Sheet): JsonValue {
  return {
    g: sheet.g,
    n: sheet.n,
    h: sheet.h,
    p: sheet.p,
    c: sheet.c,
    l: sheet.l,
    go: sheet.go,
    k: sheet.k,
    ok: sheet.ok,
    times: sheet.times,
    dp: sheet.dp,
    x: sheet.x,
    rv: sheet.rv,
  };
}

export function readScore(value: unknown, game: Game | null): Score {
  const empty: Score = { g: game?.id ?? '', n: 0, p: {}, t: [0, 0], f: {}, w: {} };
  if (!game || !isRecord(value) || value.g !== game.id) return empty;
  const t = Array.isArray(value.t) ? value.t : [];
  return {
    g: game.id,
    n: isCount(value.n) ? value.n : 0,
    p: readNumbers(value.p),
    t: [isCount(t[0]) ? t[0] : 0, isCount(t[1]) ? t[1] : 0],
    f: readNumbers(value.f),
    w: readNumbers(value.w),
  };
}

const LEADING = new Set(['le', 'la', 'les', 'l', 'un', 'une', 'des', 'du', 'de', 'd', 'se', 's', 'a', 'an', 'the', 'to']);
const LINKS = new Set([...LEADING, 'and', 'et', 'of', 'with', 'avec', 'sur', 'au', 'aux', 'en', 'dans', 'par', 'pour', 'on', 'in']);

function fold(text: string): string {
  return text
    .toLowerCase()
    .replaceAll('œ', 'oe')
    .replaceAll('æ', 'ae')
    .replaceAll('ß', 'ss')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function tokens(text: string): string[] {
  const parts = fold(text)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter((part) => part !== '');
  while (parts.length > 1 && LEADING.has(parts[0] ?? '')) parts.shift();
  return parts;
}

function verbStems(token: string): string[] {
  const ending = token.length > 5 && token.endsWith('ing') ? 3 : token.length > 4 && token.endsWith('ed') ? 2 : 0;
  if (ending === 0) return [];
  const stem = token.slice(0, -ending);
  const stems = [stem, `${stem}e`];
  if (/([b-df-hj-np-tv-z])\1$/.test(stem)) stems.push(stem.slice(0, -1));
  if (ending === 2 && stem.endsWith('i')) stems.push(`${stem.slice(0, -1)}y`);
  return stems;
}

function singulars(token: string, verbs = false): string[] {
  const forms = verbs ? [token, ...verbStems(token)] : [token];
  if (token.length <= 3) return forms;
  if (token.endsWith('eaux')) forms.push(token.slice(0, -1));
  else if (token.endsWith('aux')) forms.push(`${token.slice(0, -3)}al`, token.slice(0, -1));
  else if (/(eu|ou)x$/.test(token)) forms.push(token.slice(0, -1));
  if (token.endsWith('ies') && token.length > 4) forms.push(`${token.slice(0, -3)}y`);
  if (token.endsWith('es') && token.length > 4) forms.push(token.slice(0, -2));
  if (token.endsWith('s') && !token.endsWith('ss')) forms.push(token.slice(0, -1));
  return forms;
}

function primary(token: string): string {
  if (token.length <= 3) return token;
  if (token.endsWith('eaux') || /(eu|ou)x$/.test(token)) return token.slice(0, -1);
  if (token.endsWith('aux')) return `${token.slice(0, -3)}al`;
  if (token.endsWith('ies') && token.length > 4) return `${token.slice(0, -3)}y`;
  if (/(ss|x|z|ch|sh)es$/.test(token)) return token.slice(0, -2);
  if (token.endsWith('s') && !token.endsWith('ss')) return token.slice(0, -1);
  return token;
}

export function canonical(text: string): string {
  return tokens(text).map(primary).join('');
}

export function forms(text: string, verbs = false): Set<string> {
  let out = [''];
  for (const token of tokens(text).slice(0, 6)) {
    const options = singulars(token, verbs);
    const next: string[] = [];
    for (const head of out) for (const option of options) if (next.length < 64) next.push(head + option);
    out = next;
  }
  return new Set(out.filter((form) => form !== ''));
}

export function sameWord(guess: string, word: string): boolean {
  const a = forms(guess, true);
  if (a.size === 0) return false;
  for (const form of forms(word)) if (a.has(form)) return true;
  return false;
}

function wordRun(said: readonly string[], word: string): number {
  const size = tokens(word).length;
  if (size === 0 || said.length <= size) return -1;
  for (let at = 0; at + size <= said.length; at++) if (sameWord(said.slice(at, at + size).join(' '), word)) return at;
  return -1;
}

export type Verdict = 'ok' | 'close' | 'no';

export function judge(guess: string, word: string, vocab: ReadonlySet<string> = new Set()): Verdict {
  if (sameWord(guess, word)) return 'ok';
  const said = tokens(guess);
  const at = wordRun(said, word);
  if (at >= 0) {
    const size = tokens(word).length;
    const extra = [...said.slice(0, at), ...said.slice(at + size)];
    const other = vocab.has(canonical(guess)) || extra.some((token) => vocab.has(primary(token)));
    return extra.length <= MAX_EXTRA_WORDS && !other ? 'ok' : 'close';
  }
  return isClose(guess, word) ? 'close' : 'no';
}

export function mentions(guess: string, word: string): boolean {
  const answer = canonical(word);
  return answer !== '' && canonical(guess).includes(answer);
}

export function vocabulary(words: readonly string[]): Set<string> {
  return new Set(words.map(canonical));
}

export function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > 3) return 4;
  const rows = a.length + 1;
  const cols = b.length + 1;
  const table: number[][] = Array.from({ length: rows }, (_, i) => Array.from({ length: cols }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const row = table[i] as number[];
      const above = table[i - 1] as number[];
      let best = Math.min((above[j] ?? 0) + 1, (row[j - 1] ?? 0) + 1, (above[j - 1] ?? 0) + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        best = Math.min(best, ((table[i - 2] as number[])[j - 2] ?? 0) + 1);
      row[j] = best;
    }
  }
  return (table[a.length] as number[])[b.length] ?? 4;
}

export function isClose(guess: string, word: string): boolean {
  if (sameWord(guess, word)) return false;
  const a = canonical(guess);
  const b = canonical(word);
  if (a.length < 3 || b.length < 3) return false;
  if (b.length >= 4 && a.includes(b)) return true;
  const said = tokens(guess);
  if (wordRun(said, word) >= 0) return true;
  const limit = b.length <= 5 ? 1 : 2;
  if (editDistance(a, b) <= limit) return true;
  const shorter = Math.min(a.length, b.length);
  if (shorter >= 4 && shorter / Math.max(a.length, b.length) >= 0.5 && b.includes(a)) return true;
  const answerParts = tokens(word)
    .map(primary)
    .filter((part) => part.length >= 3 && !LINKS.has(part));
  if (answerParts.length < 2) return false;
  return said.map(primary).some((part) => answerParts.includes(part));
}

export function puzzleLetters(word: string): string[] {
  return Array.from(word.normalize('NFC').replaceAll('œ', 'oe').replaceAll('Œ', 'OE').replaceAll('æ', 'ae').replaceAll('Æ', 'AE'));
}

export function pattern(word: string): string {
  return puzzleLetters(word)
    .map((char) => (/[\p{L}\p{N}]/u.test(char) ? '_' : char === ' ' ? ' ' : char))
    .join('');
}

export function letterSlots(word: string): number[] {
  return puzzleLetters(word).flatMap((char, index) => (/[\p{L}\p{N}]/u.test(char) ? [index] : []));
}

export function hintCount(word: string): number {
  const letters = letterSlots(word).length;
  if (letters < 4) return 0;
  return Math.min(3, Math.floor(letters / 3));
}

export function hintsDue(elapsed: number, ms: number, total: number): number {
  if (total <= 0 || ms <= 0) return 0;
  const marks = [0.45, 0.65, 0.82].slice(0, total);
  return marks.filter((mark) => elapsed >= mark * ms).length;
}

export function teamReward(turn: Turn): number {
  return turn.team === -1 ? ALL_PLAY_POINTS : 1;
}

export function guessPoints(elapsed: number, ms: number, level: Level): number {
  const left = Math.max(0, Math.min(1, 1 - elapsed / Math.max(1, ms)));
  return Math.round(((50 + 250 * left) * LEVEL_MULT[level]) / 5) * 5;
}

export function drawerPoints(solvers: number, level: Level): number {
  return Math.round((60 * solvers * LEVEL_MULT[level]) / 5) * 5;
}

function hash32(text: string): number {
  let h = 2166136261;
  for (let index = 0; index < text.length; index++) {
    h ^= text.charCodeAt(index);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function squareFor(gameId: string, n: number, last: Square | null): Square {
  if (n <= 1) return CATEGORIES[hash32(`${gameId}:sq:1`) % CATEGORIES.length] ?? 'object';
  const roll = hash32(`${gameId}:sq:${n}`) % 100;
  if (roll < 18 && last !== 'all') return 'all';
  return CATEGORIES[hash32(`${gameId}:cat:${n}`) % CATEGORIES.length] ?? 'object';
}

export function teamOf(game: Game, id: string): Team | -1 {
  return game.players.find((player) => player.id === id)?.t ?? -1;
}

export function totalTurns(game: Game): number {
  return game.mode === 'teams' ? game.turns * 2 : 0;
}

export function canGuess(game: Game, turn: Turn, id: string): boolean {
  if (turn.d.includes(id) || !game.players.some((player) => player.id === id)) return false;
  if (game.mode === 'ffa') return true;
  const team = teamOf(game, id);
  if (team === -1) return false;
  return turn.team === -1 ? turn.d.some((drawer) => teamOf(game, drawer) === team) : turn.team === team;
}

export function drawerFor(game: Game, turn: Turn, id: string): string | null {
  if (game.mode === 'ffa' || turn.team !== -1) return turn.d[0] ?? null;
  const team = teamOf(game, id);
  return turn.d.find((drawer) => teamOf(game, drawer) === team) ?? null;
}

interface PlanInput {
  game: Game;
  present: (id: string) => boolean;
}

function teamDrawer(game: Game, team: Team, count: number, present: (id: string) => boolean): string | null {
  const members = game.players.filter((player) => player.t === team && present(player.id));
  if (members.length === 0) return null;
  return members[count % members.length]?.id ?? null;
}

export function enoughPlayers({ game, present }: PlanInput): boolean {
  const here = game.players.filter((player) => present(player.id));
  if (game.mode === 'ffa') return here.length >= 2;
  return here.filter((player) => player.t === 0).length >= 2 && here.filter((player) => player.t === 1).length >= 2;
}

export function nextTurn({ game, present }: PlanInput, previous: Turn | null, now: number): Turn | null {
  const n = (previous?.n ?? 0) + 1;
  const base = { g: game.id, n, phase: 'pick' as const, at: now, why: null, pts: {}, win: -1 as const };
  if (game.mode === 'ffa') {
    let round = previous ? previous.r : 1;
    let from = previous ? previous.i + 1 : 0;
    for (let guard = 0; guard < 2; guard++) {
      if (round > game.rounds) return null;
      for (let index = from; index < game.players.length; index++) {
        const player = game.players[index];
        if (player && present(player.id))
          return { ...base, ms: PICK_MS, d: [player.id], r: round, i: index, team: -1, sq: null, k: [0, 0] };
      }
      round += 1;
      from = 0;
    }
    return null;
  }
  if (n > totalTurns(game)) return null;
  const k: [number, number] = previous ? [...previous.k] : [0, 0];
  const square = squareFor(game.id, n, previous?.sq ?? null);
  if (square === 'all') {
    const red = teamDrawer(game, 0, k[0], present);
    const blue = teamDrawer(game, 1, k[1], present);
    if (red && blue) return { ...base, ms: TEAM_PICK_MS, d: [red, blue], r: 0, i: -1, team: -1, sq: 'all', k: [k[0] + 1, k[1] + 1] };
  }
  const team = ((game.first + n - 1) % 2) as Team;
  const drawer = teamDrawer(game, team, k[team], present);
  if (!drawer) return null;
  k[team] += 1;
  const category = square === 'all' ? (CATEGORIES[hash32(`${game.id}:alt:${n}`) % CATEGORIES.length] ?? 'object') : square;
  return { ...base, ms: TEAM_PICK_MS, d: [drawer], r: 0, i: -1, team, sq: category, k };
}

export interface RefereeInput {
  game: Game;
  turn: Turn | null;
  score: Score;
  sheets: ReadonlyMap<string, Sheet>;
  members: readonly Member[];
  present: (id: string) => boolean;
  around: (id: string) => boolean;
  now: number;
}

export interface RefereeWrite {
  game?: Game;
  turn?: Turn;
  score?: Score;
}

function renameKeys(map: Record<string, number>, from: string, to: string): Record<string, number> {
  if (!(from in map)) return map;
  const { [from]: value, ...rest } = map;
  return { ...rest, [to]: (value ?? 0) + (rest[to] ?? 0) };
}

export function rosterUpdate(input: RefereeInput): RefereeWrite | null {
  const { game, members, present, score } = input;
  for (const member of members) {
    if (!member.was || !sameOwner(member.id, member.was) || !present(member.id) || game.players.some((player) => player.id === member.id))
      continue;
    const index = game.players.findIndex((player) => player.id === member.was);
    if (index < 0 || present(member.was)) continue;
    const players = game.players.map((player, at) =>
      at === index ? { ...player, id: member.id, n: member.n, c: member.c, a: member.a } : player,
    );
    const from = member.was;
    return {
      game: { ...game, players },
      score: {
        ...score,
        p: renameKeys(score.p, from, member.id),
        f: renameKeys(score.f, from, member.id),
        w: renameKeys(score.w, from, member.id),
      },
    };
  }
  if (game.players.length >= MAX_PLAYERS) return null;
  for (const member of members) {
    if (member.j !== game.id || !present(member.id) || game.players.some((player) => player.id === member.id)) continue;
    let team: Team | -1 = -1;
    if (game.mode === 'teams') {
      const sizes = [0, 1].map((side) => game.players.filter((player) => player.t === side && present(player.id)).length);
      team = member.t ?? ((sizes[0] ?? 0) <= (sizes[1] ?? 0) ? 0 : 1);
    }
    return { game: { ...game, players: [...game.players, { id: member.id, n: member.n, c: member.c, a: member.a, t: team }] } };
  }
  return null;
}

function endTurn(input: RefereeInput, turn: Turn, why: EndReason): RefereeWrite {
  const { game, score, sheets, now } = input;
  const pts: Record<string, number> = {};
  const next: Score = { ...score, g: game.id, p: { ...score.p }, t: [...score.t], f: { ...score.f }, w: { ...score.w } };
  let win: Team | -1 = -1;
  const isPlayer = (id: string): boolean => game.players.some((player) => player.id === id);
  if (game.mode === 'ffa') {
    const drawer = turn.d[0] ?? '';
    const sheet = sheets.get(drawer);
    if (sheet) {
      const solvers = Object.entries(sheet.ok).filter(([id]) => isPlayer(id) && id !== drawer);
      const maxPoints = guessPoints(0, 1, sheet.l);
      for (const [id, points] of solvers) pts[id] = Math.max(0, Math.min(maxPoints, Math.round(points)));
      if (solvers.length > 0) pts[drawer] = sheet.dp * solvers.length;
    }
  } else {
    const finds = turn.d
      .map((drawer) => {
        const sheet = sheets.get(drawer);
        const team = teamOf(game, drawer);
        const solvers = sheet ? Object.entries(sheet.ok).filter(([id]) => teamOf(game, id) === team && id !== drawer) : [];
        const first = solvers.reduce((best, [, elapsed]) => Math.min(best, elapsed), Number.POSITIVE_INFINITY);
        return { drawer, team, solvers, first };
      })
      .filter((find) => find.solvers.length > 0 && find.team !== -1)
      .sort((a, b) => a.first - b.first);
    const best = finds[0];
    if (best && best.team !== -1) {
      win = best.team;
      next.t[best.team] += teamReward(turn);
      next.w[best.drawer] = (next.w[best.drawer] ?? 0) + 1;
      pts[best.drawer] = 1;
      for (const [id] of best.solvers) {
        next.f[id] = (next.f[id] ?? 0) + 1;
        pts[id] = 1;
      }
    }
  }
  if (game.mode === 'ffa') {
    for (const [id, value] of Object.entries(pts)) {
      next.p[id] = (next.p[id] ?? 0) + value;
      if (id !== turn.d[0]) next.f[id] = (next.f[id] ?? 0) + 1;
    }
    const drawer = turn.d[0] ?? '';
    if ((pts[drawer] ?? 0) > 0) next.w[drawer] = (next.w[drawer] ?? 0) + 1;
  }
  next.n = turn.n;
  const shown: Turn = { ...turn, phase: 'show', at: now, ms: SHOW_MS, why, pts, win };
  return turn.n > score.n || score.g !== game.id ? { turn: shown, score: next } : { turn: shown };
}

function over(turn: Turn, why: EndReason, now: number): Turn {
  return { ...turn, phase: 'over', at: now, ms: 0, why };
}

export function referee(input: RefereeInput): RefereeWrite | null {
  const { game, turn, sheets, present, now } = input;
  if (!turn) {
    if (now - game.at > FRESH_GAME_MS) return null;
    const first = nextTurn(input, null, now);
    return first ? { turn: first } : null;
  }
  if (turn.phase === 'over') return null;
  const roster = rosterUpdate(input);
  if (roster) return roster;
  if (turn.phase === 'show') {
    if (now < turn.at + turn.ms) return null;
    if (!enoughPlayers({ game, present: input.around })) return { turn: over(turn, 'few', now) };
    const next = nextTurn(input, turn, now);
    return { turn: next ?? over(turn, 'done', now) };
  }
  if (!enoughPlayers({ game, present: input.around })) return endTurn(input, turn, 'few');
  const here = turn.d.filter((id) => present(id));
  if (here.length === 0) return endTurn(input, turn, 'left');
  const own = turn.d.map((id) => sheets.get(id) ?? null);
  if (turn.phase === 'pick') {
    const ready = own.filter((sheet): sheet is Sheet => sheet !== null);
    if (game.mode === 'ffa') {
      if (ready.some((sheet) => sheet.go)) return { turn: { ...turn, phase: 'draw', at: now, ms: game.time * 1000 } };
      return now > turn.at + turn.ms + PICK_GRACE_MS ? endTurn(input, turn, 'idle') : null;
    }
    const spun = now >= turn.at + SPIN_MS;
    const allReady = ready.length === turn.d.length && ready.every((sheet) => sheet.go);
    const timedOut = now >= turn.at + turn.ms;
    if (spun && ready.length > 0 && (allReady || timedOut)) return { turn: { ...turn, phase: 'draw', at: now, ms: game.time * 1000 } };
    return now > turn.at + turn.ms + PICK_GRACE_MS ? endTurn(input, turn, 'idle') : null;
  }
  if (now >= turn.at + turn.ms) return endTurn(input, turn, 'time');
  if (game.mode === 'ffa') {
    const sheet = own[0];
    const guessers = game.players.filter((player) => player.id !== turn.d[0] && present(player.id));
    if (sheet && guessers.length > 0 && guessers.every((player) => player.id in sheet.ok)) return endTurn(input, turn, 'all');
    return null;
  }
  const found = turn.d.some((drawer) => {
    const sheet = sheets.get(drawer);
    const team = teamOf(game, drawer);
    return sheet !== undefined && Object.keys(sheet.ok).some((id) => id !== drawer && teamOf(game, id) === team);
  });
  return found ? endTurn(input, turn, 'found') : null;
}

export function endedByUser(turn: Turn, now: number): Turn {
  return { ...turn, phase: 'over', at: now, ms: 0, why: 'user' };
}

export function ranking(game: Game, score: Score): { player: Player; points: number; rank: number }[] {
  const rows = game.players.map((player) => ({ player, points: score.p[player.id] ?? 0 }));
  rows.sort((a, b) => b.points - a.points);
  return rows.map((row) => ({ ...row, rank: rows.findIndex((other) => other.points === row.points) + 1 }));
}

export function balanceTeams(members: readonly { id: string; t: Team | null }[], seed: number): Map<string, Team> {
  const result = new Map<string, Team>();
  const counts = [0, 0];
  for (const member of members) {
    if (member.t !== null) {
      result.set(member.id, member.t);
      counts[member.t] = (counts[member.t] ?? 0) + 1;
    }
  }
  const free = members.filter((member) => member.t === null);
  free.forEach((member, index) => {
    const team: Team = (counts[0] ?? 0) < (counts[1] ?? 0) ? 0 : (counts[1] ?? 0) < (counts[0] ?? 0) ? 1 : (seed + index) % 2 === 0 ? 0 : 1;
    result.set(member.id, team);
    counts[team] = (counts[team] ?? 0) + 1;
  });
  for (let guard = 0; guard < MAX_PLAYERS; guard++) {
    const big: Team = (counts[0] ?? 0) > (counts[1] ?? 0) ? 0 : 1;
    if (Math.abs((counts[0] ?? 0) - (counts[1] ?? 0)) <= 1) break;
    const mover = [...members].reverse().find((member) => result.get(member.id) === big);
    if (!mover) break;
    result.set(mover.id, big === 0 ? 1 : 0);
    counts[big] = (counts[big] ?? 0) - 1;
    counts[big === 0 ? 1 : 0] = (counts[big === 0 ? 1 : 0] ?? 0) + 1;
  }
  return result;
}

export function shuffled<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [copy[index], copy[other]] = [copy[other] as T, copy[index] as T];
  }
  return copy;
}

export function newGame(input: {
  id: string;
  now: number;
  settings: Settings;
  lang: Lang;
  members: readonly Member[];
  random?: () => number;
}): Game {
  const { id, now, settings, lang, members, random = Math.random } = input;
  const roster = members.slice(0, MAX_PLAYERS);
  const teams = settings.mode === 'teams' ? balanceTeams(roster, Math.floor(random() * 2)) : null;
  const players: Player[] = shuffled(roster, random).map((member) => ({
    id: member.id,
    n: member.n,
    c: member.c,
    a: member.a,
    t: teams?.get(member.id) ?? -1,
  }));
  return {
    id,
    at: now,
    mode: settings.mode,
    lang,
    theme: settings.theme,
    time: settings.time,
    hints: settings.hints,
    rounds: settings.rounds,
    turns: settings.turns,
    first: random() < 0.5 ? 0 : 1,
    players,
  };
}

export function gameValue(game: Game): JsonValue {
  return {
    id: game.id,
    at: game.at,
    mode: game.mode,
    lang: game.lang,
    theme: game.theme,
    time: game.time,
    hints: game.hints,
    rounds: game.rounds,
    turns: game.turns,
    first: game.first,
    players: game.players.map((player) => ({ id: player.id, n: player.n, c: player.c, a: player.a, t: player.t })),
  };
}

export function turnValue(turn: Turn): JsonValue {
  return {
    g: turn.g,
    n: turn.n,
    phase: turn.phase,
    at: turn.at,
    ms: turn.ms,
    d: turn.d,
    r: turn.r,
    i: turn.i,
    team: turn.team,
    sq: turn.sq,
    k: turn.k,
    why: turn.why,
    pts: turn.pts,
    win: turn.win,
  };
}

export function scoreValue(score: Score): JsonValue {
  return { g: score.g, n: score.n, p: score.p, t: score.t, f: score.f, w: score.w };
}

function hex(bytes: ArrayBuffer | Uint8Array): string {
  return [...(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes))].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function newSalt(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return hex(bytes);
}

export const SHARE_BYTES = 192;

function unhex(text: string): Uint8Array | null {
  if (text.length % 2 !== 0 || !/^[0-9a-f]*$/.test(text)) return null;
  const bytes = new Uint8Array(text.length / 2);
  for (let index = 0; index < bytes.length; index++) bytes[index] = Number.parseInt(text.slice(index * 2, index * 2 + 2), 16);
  return bytes;
}

export function isShare(value: unknown): value is string {
  return typeof value === 'string' && value.length === SHARE_BYTES * 2 && /^[0-9a-f]+$/.test(value);
}

export function splitSecret(
  text: string,
  count: number,
  random: (size: number) => Uint8Array = (size) => crypto.getRandomValues(new Uint8Array(size)),
): string[] | null {
  const data = new TextEncoder().encode(text);
  if (count < 2 || data.length > SHARE_BYTES) return null;
  const last = new Uint8Array(SHARE_BYTES).fill(32);
  last.set(data);
  const shares: Uint8Array[] = [];
  for (let index = 0; index < count - 1; index++) {
    const share = random(SHARE_BYTES);
    for (let at = 0; at < SHARE_BYTES; at++) last[at] = (last[at] ?? 0) ^ (share[at] ?? 0);
    shares.push(share);
  }
  return [...shares, last].map(hex);
}

export function joinSecret(shares: readonly string[]): string | null {
  const out = new Uint8Array(SHARE_BYTES);
  for (const share of shares) {
    const bytes = unhex(share);
    if (!bytes || bytes.length !== SHARE_BYTES) return null;
    for (let at = 0; at < SHARE_BYTES; at++) out[at] = (out[at] ?? 0) ^ (bytes[at] ?? 0);
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(out).trimEnd();
  } catch {
    return null;
  }
}

export async function commitment(gameId: string, n: number, salt: string, word: string): Promise<string> {
  const data = new TextEncoder().encode(`croquis:${gameId}:${n}:${salt}:${word}`);
  return hex(await crypto.subtle.digest('SHA-256', data));
}

export function wordOptions(input: {
  lang: Lang;
  used: ReadonlySet<string>;
  pool: (category: Category, level: Level) => readonly string[];
  categories?: readonly Category[];
  levels: readonly Level[];
  random?: () => number;
}): { w: string; c: Category; l: Level }[] {
  const { used, pool, levels, random = Math.random } = input;
  const categories = input.categories ?? CATEGORIES;
  const picked: { w: string; c: Category; l: Level }[] = [];
  const order = shuffled(categories, random);
  levels.forEach((level, index) => {
    const category = order[index % order.length] ?? 'object';
    const words = pool(category, level).filter((word) => !used.has(canonical(word)) && !picked.some((item) => item.w === word));
    const list = words.length > 0 ? words : pool(category, level);
    const word = list[Math.floor(random() * list.length)] ?? list[0] ?? '';
    picked.push({ w: word, c: category, l: level });
  });
  return picked;
}
