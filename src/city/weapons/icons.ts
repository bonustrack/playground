import type { CityWeapon } from '../packets';

const SHAPES: Record<CityWeapon, string> = {
  pistol:
    '<rect x="26" y="16" width="74" height="13" rx="2"/><rect x="29" y="12.5" width="5" height="4.5"/><rect x="93" y="12.5" width="3" height="4.5"/>' +
    '<polygon points="31,28 98,28 98,33 64,33 60,37 31,37"/><polygon points="31,34 51,34 45,57 25,57"/>' +
    '<path d="M51 35 Q53 46 63 43 L65 34" fill="none" stroke="currentColor" stroke-width="3"/><rect x="55" y="35" width="2.5" height="6"/>',
  rifle:
    '<polygon points="3,22 22,21.5 22,33 15,35.5 3,38.5"/><rect x="20" y="24" width="12" height="6"/><rect x="30" y="20" width="36" height="12" rx="1"/>' +
    '<rect x="34" y="17.5" width="42" height="2.5"/><rect x="40" y="11" width="14" height="7" rx="1"/><rect x="66" y="21" width="34" height="10" rx="1.5"/>' +
    '<polygon points="91,21 96,21 95,14 92,14"/><rect x="100" y="24" width="17" height="4"/><rect x="116" y="22.5" width="7" height="7" rx="1"/>' +
    '<polygon points="46,31 56,31 63,51 54,54"/><polygon points="33,31 41,31 38,47 30,46"/><path d="M41 32 Q42 39 48 38" fill="none" stroke="currentColor" stroke-width="2.5"/>',
  smg:
    '<rect x="10" y="17" width="5" height="23" rx="1.5"/><rect x="14" y="21" width="18" height="3"/><rect x="14" y="33" width="18" height="3"/>' +
    '<rect x="30" y="18" width="52" height="13" rx="2"/><rect x="36" y="13.5" width="7" height="5"/><rect x="80" y="19.5" width="22" height="11" rx="4"/>' +
    '<rect x="94" y="13" width="3" height="7"/><rect x="101" y="23" width="13" height="4.5"/><polygon points="60,31 68,31 75,54 66,56"/>' +
    '<polygon points="39,31 48,31 45,48 36,47"/><path d="M48 32 Q49 38 56 37" fill="none" stroke="currentColor" stroke-width="2.5"/>',
  shotgun:
    '<polygon points="2,28 30,22 36,22 36,32 30,34 5,43 2,41"/><rect x="35" y="20" width="26" height="12" rx="1.5"/><rect x="60" y="20" width="64" height="4"/>' +
    '<rect x="60" y="25.5" width="50" height="3.5"/><rect x="74" y="22.5" width="25" height="9" rx="3.5"/><circle cx="122" cy="18.6" r="1.4"/>' +
    '<path d="M40 32 Q42 39 50 37" fill="none" stroke="currentColor" stroke-width="2.5"/>',
  sniper:
    '<polygon points="2,24 10,22 34,26 44,26 44,34 31,36 25,45 16,45 14,37 2,38"/><polygon points="44,26 88,27 88,33 44,34"/>' +
    '<rect x="86" y="28" width="33" height="3"/><rect x="117" y="26.5" width="7" height="6" rx="1"/><rect x="40" y="22.5" width="24" height="5"/>' +
    '<rect x="40" y="12" width="40" height="6" rx="2"/><polygon points="79,12.5 91,9.5 91,20.5 79,17.5"/><polygon points="33,12.8 40,12 40,18 33,17.2"/>' +
    '<rect x="56" y="7.5" width="5" height="5" rx="1"/><rect x="46" y="17.5" width="4" height="5.5"/><rect x="70" y="17.5" width="4" height="5.5"/>' +
    '<circle cx="64" cy="27" r="2.6"/><rect x="50" y="33" width="8" height="5"/>' +
    '<path d="M79 33 L85 48 M83 33 L92 47" fill="none" stroke="currentColor" stroke-width="2"/><path d="M36 34 Q38 40 44 38" fill="none" stroke="currentColor" stroke-width="2.5"/>',
  rocket:
    '<polygon points="2,19 11,24 11,33 2,38"/><rect x="9" y="24" width="96" height="9" rx="2"/><rect x="43" y="20.5" width="27" height="16" rx="3"/>' +
    '<rect x="102" y="22" width="10" height="13" rx="2"/><polygon points="110,19 127,28.5 110,38"/><polygon points="51,36 58,36 55,47 48,47"/>' +
    '<polygon points="77,36 84,36 81,46 74,46"/><rect x="61" y="13" width="4.5" height="8"/>',
  grenade:
    '<ellipse cx="64" cy="39" rx="13.5" ry="16.5"/><rect x="58.5" y="15" width="11" height="8" rx="1.5"/>' +
    '<path d="M69.5 18 Q80 23 77 41" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/>' +
    '<circle cx="52" cy="17.5" r="5.2" fill="none" stroke="currentColor" stroke-width="2.4"/>' +
    '<path d="M51 33 H77 M51 45 H77 M64 23 V55" fill="none" stroke="rgba(0,0,0,0.28)" stroke-width="1.6"/>',
  bat:
    '<polygon points="14.75,53.07 52.5,39.7 110,22.3 105.8,11.1 50.7,34.9 13.25,48.93"/><circle cx="107.9" cy="16.7" r="6"/><circle cx="12.3" cy="51.6" r="3.8"/>' +
    '<path d="M17 50.6 L33 45" fill="none" stroke="rgba(0,0,0,0.3)" stroke-width="4.2"/>',
  fists:
    '<ellipse cx="66" cy="27" rx="18" ry="15.5"/><ellipse cx="53.5" cy="36" rx="7.5" ry="6.5"/><rect x="51" y="39" width="28" height="16" rx="3"/>' +
    '<path d="M51 42.5 H79" fill="none" stroke="rgba(0,0,0,0.3)" stroke-width="2.4"/><path d="M57 31 Q60 37 66 37" fill="none" stroke="rgba(0,0,0,0.3)" stroke-width="2"/>',
};

const cache = new Map<string, string>();

function weaponIconMarkup(id: CityWeapon, color = '#ffffff'): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 64" fill="${color}" color="${color}">${SHAPES[id]}</svg>`;
}

export function weaponIcon(id: CityWeapon, color = '#ffffff'): string {
  const key = `${id}:${color}`;
  const found = cache.get(key);
  if (found) return found;
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(weaponIconMarkup(id, color))}`;
  cache.set(key, url);
  return url;
}
