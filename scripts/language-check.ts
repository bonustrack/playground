import { catalog } from '../src/catalog';
import { browserLanguage } from '../src/language';

const slots = (text: string) => (text.match(/\{\d+\}/g) ?? []).sort().join();
for (const [key, translations] of Object.entries(catalog)) {
  if (translations.length !== 3 || translations.some((text) => !text.trim() || slots(text) !== slots(key))) {
    throw new Error(`Invalid translation: ${key}`);
  }
}
if (browserLanguage(['es', 'de-CH', 'fr']) !== 'de' || browserLanguage(['IT_it']) !== 'it' || browserLanguage([]) !== 'en') {
  throw new Error('Browser language selection failed');
}
console.log(`Checked ${Object.keys(catalog).length} interface messages`);
