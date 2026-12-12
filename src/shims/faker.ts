import names from './first-names.json';

const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)] as T;

function firstName(): string {
  const own = Math.random() < 0.5 ? names.female : names.male;
  const ownWeight = 3 * Math.sqrt(own.length);
  const genericWeight = Math.sqrt(names.generic.length);
  return pick(Math.random() * (ownWeight + genericWeight) < ownWeight ? own : names.generic);
}

export const faker = { person: { firstName } };
