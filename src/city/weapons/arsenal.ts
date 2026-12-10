import type { WeaponView } from '../core/types';
import { isCityWeapon, type CityWeapon } from '../packets';
import { ALWAYS_OWNED, hasMagazine, SLOT_ORDER, WEAPONS } from './specs';

export interface Arsenal {
  owned: Set<CityWeapon>;
  loaded: Map<CityWeapon, number>;
  spare: Map<CityWeapon, number>;
  has: (id: string) => boolean;
  rounds: (id: CityWeapon) => number;
  canFire: (id: CityWeapon) => boolean;
  give: (id: string, ammo: number) => { added: boolean; fresh: boolean };
  refill: (id: CityWeapon) => number;
  usable: () => CityWeapon[];
  view: (id: CityWeapon) => WeaponView;
  snapshot: () => Record<string, { loaded: number; spare: number }>;
}

export function createArsenal(): Arsenal {
  const owned = new Set<CityWeapon>(ALWAYS_OWNED);
  const loaded = new Map<CityWeapon, number>([['pistol', WEAPONS.pistol.clip]]);
  const spare = new Map<CityWeapon, number>();

  const has = (id: string): boolean => isCityWeapon(id) && owned.has(id);

  const rounds = (id: CityWeapon): number => {
    const spec = WEAPONS[id];
    if (spec.kind === 'melee') return 0;
    if (spec.kind === 'throw') return spare.get(id) ?? 0;
    return (loaded.get(id) ?? 0) + (spec.infinite ? 0 : (spare.get(id) ?? 0));
  };

  const canFire = (id: CityWeapon): boolean => {
    const spec = WEAPONS[id];
    if (!owned.has(id)) return false;
    if (spec.kind === 'melee') return true;
    if (spec.infinite) return true;
    return rounds(id) > 0;
  };

  const give = (id: string, ammo: number): { added: boolean; fresh: boolean } => {
    if (!isCityWeapon(id)) return { added: false, fresh: false };
    const spec = WEAPONS[id];
    const fresh = !owned.has(id);
    owned.add(id);
    if (spec.kind === 'melee') return { added: fresh, fresh };
    const amount = Math.max(0, Math.round(ammo));
    if (spec.kind === 'throw') {
      const before = spare.get(id) ?? 0;
      spare.set(id, Math.min(spec.max, before + amount));
      return { added: fresh || (spare.get(id) ?? 0) > before, fresh };
    }
    if (spec.infinite) {
      if (fresh || (loaded.get(id) ?? 0) === 0) loaded.set(id, spec.clip);
      return { added: fresh, fresh };
    }
    const inClip = loaded.get(id) ?? 0;
    const room = spec.clip - inClip;
    const toClip = fresh ? Math.min(room, amount) : 0;
    loaded.set(id, inClip + toClip);
    const before = spare.get(id) ?? 0;
    spare.set(id, Math.min(spec.max, before + amount - toClip));
    return { added: fresh || toClip > 0 || (spare.get(id) ?? 0) > before, fresh };
  };

  const refill = (id: CityWeapon): number => {
    const spec = WEAPONS[id];
    if (!hasMagazine(spec)) return 0;
    const inClip = loaded.get(id) ?? 0;
    const need = spec.clip - inClip;
    if (need <= 0) return 0;
    const available = spec.infinite ? need : Math.min(need, spare.get(id) ?? 0);
    loaded.set(id, inClip + available);
    if (!spec.infinite) spare.set(id, (spare.get(id) ?? 0) - available);
    return available;
  };

  const usable = (): CityWeapon[] => SLOT_ORDER.filter((id) => owned.has(id) && canFire(id));

  const view = (id: CityWeapon): WeaponView => {
    const spec = WEAPONS[id];
    if (spec.kind === 'melee') return { id, label: spec.label, ammo: 0, clip: 0, reserve: 0 };
    if (spec.kind === 'throw') return { id, label: spec.label, ammo: 0, clip: spare.get(id) ?? 0, reserve: 0 };
    return { id, label: spec.label, ammo: 0, clip: loaded.get(id) ?? 0, reserve: spec.infinite ? -1 : (spare.get(id) ?? 0) };
  };

  return {
    owned,
    loaded,
    spare,
    has,
    rounds,
    canFire,
    give,
    refill,
    usable,
    view,
    snapshot: () => {
      const result: Record<string, { loaded: number; spare: number }> = {};
      for (const id of owned) result[id] = { loaded: loaded.get(id) ?? 0, spare: spare.get(id) ?? 0 };
      return result;
    },
  };
}
