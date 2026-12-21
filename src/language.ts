import { useSyncExternalStore } from 'react';
import { catalog } from './catalog';

export const languages = { en: 'English', fr: 'Français', de: 'Deutsch', it: 'Italiano' };
export type Language = keyof typeof languages;
type Preference = Language | 'auto';
const storageKey = 'playground.uiLanguage';
const listeners = new Set<() => void>();

export function browserLanguage(preferences: readonly string[]): Language {
  for (const tag of preferences) {
    const base = tag.toLowerCase().split(/[-_]/)[0];
    if (base && Object.hasOwn(languages, base)) return base as Language;
  }
  return 'en';
}

function savedPreference(): Preference {
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved && Object.hasOwn(languages, saved)) return saved as Language;
  } catch {
    return 'auto';
  }
  return 'auto';
}

function resolve(preference: Preference) {
  const browser = typeof navigator === 'undefined' ? 'en' : browserLanguage(navigator.languages?.length ? navigator.languages : [navigator.language || 'en']);
  const language = preference === 'auto' ? browser : preference;
  if (typeof document !== 'undefined') document.documentElement.lang = language;
  return { browser, preference, language, choose };
}

let current = resolve(savedPreference());
function update(preference: Preference): void {
  current = resolve(preference);
  for (const listener of listeners) listener();
}

function choose(preference: Preference): void {
  update(preference);
  try {
    localStorage.setItem(storageKey, preference);
  } catch {
    return;
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('languagechange', () => update(current.preference));
  window.addEventListener('storage', (event) => {
    if (!event.key || event.key === storageKey) update(savedPreference());
  });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useLanguage() {
  return useSyncExternalStore(subscribe, () => current);
}

const columns = { fr: 0, de: 1, it: 2 } as const;
export function translate(key: string, ...values: unknown[]): string {
  const { language } = current;
  const text = language === 'en' ? key : catalog[key]?.[columns[language]] ?? key;
  return values.length ? text.replace(/\{(\d+)\}/g, (_, index: string) => String(values[Number(index)])) : text;
}
