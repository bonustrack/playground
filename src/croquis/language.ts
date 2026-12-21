import { createContext, useContext, useMemo } from 'react';
import type { Language } from '../language';
export { browserLanguage, languages, useLanguage, type Language } from '../language';
import { messages } from './messages';

type Message = keyof typeof messages;
const columns = { fr: 0, de: 1, it: 2 } as const;
export const LanguageContext = createContext<Language>('en');

const rules: Partial<Record<Message, string>> = {
  rulesScoring:
    'A correct guess starts at 300 points and drops toward 50 as the clock runs down. The drawer earns 60 points per solver. Both scores use the word multiplier: Easy ×1, Medium ×1.25, Hard ×1.5 or Very hard ×2. Scores round to the nearest 5. Halfway through a Hard word, a correct guess earns 265 points and the drawer earns 90.',
  rulesTeams: 'Red and Blue take turns. A category is drawn, one teammate draws and only their team guesses. Each word found is a point.',
  rulesRace: 'In Everyone plays, one drawer per team draws the same word at the same time. The first team to find it wins {0} points.',
  rulesGuess:
    'Accents are optional: “ecrire” counts for “écrire” and “coeur” for “cœur”. Capitals, plurals and articles don’t matter. You can add a word or two. Only you see “close!” for near misses. Correct guesses stay hidden, and once you find the word you can chat with the others who did.',
  rulesPrivacy:
    'The drawer’s browser judges guesses and shares a fingerprint before drawing. At the reveal, everyone can check that the word matches. If the drawer leaves, the other browsers can pool their pieces to recover the word. The public word list, theme, difficulty and blanks may narrow it down to a single answer.',
};

export function translator(language: Language) {
  return (key: Message, ...values: (string | number)[]): string => {
    const text = language === 'en' ? (rules[key] ?? key) : messages[key][columns[language]];
    return values.length ? text.replace(/\{(\d+)\}/g, (_, index: string) => String(values[Number(index)])) : text;
  };
}
export function useText() {
  return translator(useContext(LanguageContext));
}

export function useNumbers() {
  const locale = useContext(LanguageContext);
  return useMemo(() => {
    const seconds = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    const multiplier = new Intl.NumberFormat(locale);
    return { duration: (ms: number) => `${seconds.format(ms / 1000)} s`, multiplier: (value: number) => multiplier.format(value) };
  }, [locale]);
}
