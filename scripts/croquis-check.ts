import {
  drawerPoints,
  guessPoints,
  judge,
  letterSlots,
  pattern,
  puzzleLetters,
  readSheet,
  sheetValue,
  teamReward,
  type Turn,
} from '../src/croquis/rules';
import { allWords } from '../src/croquis/words';
import { browserLanguage, translator } from '../src/croquis/language';
import { messages } from '../src/croquis/messages';

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

check(browserLanguage(['es-MX', 'de-CH', 'it']) === 'de', 'First supported browser language');
check(browserLanguage(['fr-CA']) === 'fr' && browserLanguage(['it-IT']) === 'it', 'Regional language tags');
check(browserLanguage(['ja-JP']) === 'en' && browserLanguage([]) === 'en', 'English fallback');
check(translator('fr')('{0} guessed it!', 'Red') === 'Red a trouvé !', 'Keep player names unchanged');
for (const key of Object.keys(messages) as (keyof typeof messages)[]) {
  const slots = (text: string) => (text.match(/\{\d+\}/g) ?? []).sort().join();
  const english = translator('en')(key);
  for (const language of ['fr', 'it', 'de'] as const) {
    const text = translator(language)(key);
    check(Boolean(text.trim()) && slots(text) === slots(english), `Incomplete ${language} message: ${key}`);
  }
}

for (const word of allWords('fr')) {
  const plain = word.normalize('NFD').replace(/\p{M}/gu, '').replaceAll('œ', 'oe');
  check(judge(plain, word) === 'ok', `Unaccented guess rejected: ${word}`);
}
check(judge('ECRIRE', 'écrire') === 'ok', 'Uppercase unaccented guess');
check(judge('ecrire', 'écrire') === 'ok', 'Unaccented guess');
check(judge('coeur', 'cœur') === 'ok', 'Ligature');
check(pattern('cœur') === '_____', 'Five blanks for cœur');
check(pattern('Œuf à la coque') === '____ _ __ _____', 'Uppercase ligature and accents');
const letters = puzzleLetters('cœur');
check(
  letterSlots('cœur')
    .map((index) => letters[index])
    .join('') === 'coeur',
  'Hint positions for cœur',
);
check(judge('voiture', 'écrire') !== 'ok', 'Unrelated word accepted');

const turn: Turn = {
  g: 'test',
  n: 1,
  phase: 'draw',
  at: 0,
  ms: 80000,
  d: ['drawer'],
  r: 1,
  i: 0,
  team: -1,
  sq: null,
  k: [0, 0],
  why: null,
  pts: {},
  win: -1,
};
check(teamReward(turn) === 2 && teamReward({ ...turn, team: 0 }) === 1, 'Team scoring');
check(guessPoints(40000, turn.ms, 2) === 265, 'Halfway Hard score');
check(drawerPoints(1, 2) === 90, 'Hard drawer reward');
for (const level of [0, 1, 2, 3] as const) {
  const points = guessPoints(0, turn.ms, level);
  check(points === [300, 375, 450, 600][level], 'Starting points');
  for (let elapsed = 100; elapsed <= turn.ms; elapsed += 100) {
    check(guessPoints(elapsed, turn.ms, level) <= guessPoints(elapsed - 100, turn.ms, level), 'Score increased');
  }
  const sheet = readSheet(
    sheetValue({
      g: turn.g,
      n: 1,
      h: 'hash',
      p: '___',
      c: 'action',
      l: level,
      go: true,
      k: {},
      ok: { solver: points },
      times: { solver: 123 },
      dp: drawerPoints(1, level),
      x: 0,
      rv: null,
    }),
    turn,
  );
  check(sheet?.times.solver === 123 && sheet.ok.solver === points && sheet.dp === drawerPoints(1, level), 'Score and timing round trip');
}
