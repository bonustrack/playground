import { fontName } from '@stage-labs/kit/tokens';
import calibreMedium from '../fonts/Calibre-Medium-Custom.woff2';
import calibreSemibold from '../fonts/Calibre-Semibold-Custom.woff2';

const STYLE_ID = 'stage-kit-fonts';

const KIT_FONTS: Record<string, string> = {
  [fontName.sans]: calibreMedium,
  [fontName.head]: calibreSemibold,
};

function addFontFaces(doc: Document): void {
  if (doc.getElementById(STYLE_ID)) return;
  const style = doc.createElement('style');
  style.id = STYLE_ID;
  style.textContent = Object.entries(KIT_FONTS)
    .map(([family, source]) => `@font-face { font-family: '${family}'; src: url('${source}') format('woff2'); }`)
    .join('\n');
  doc.head.appendChild(style);
}

export function loadKitFonts(): void {
  if (typeof document !== 'undefined') addFontFaces(document);
}
