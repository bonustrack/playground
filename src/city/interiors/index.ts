import { HemisphereLight, Mesh, MeshBasicMaterial, PlaneGeometry, PointLight, Vector3, type Group, type Material } from 'three';
import type {
  Floor,
  GameContext,
  Interaction,
  InteractionConfirm,
  InteriorInfo,
  InteriorService,
  MapMarker,
  Solid,
  System,
  SystemFactory,
} from '../core/types';
import { CITY_WEAPONS } from '../packets';
import {
  ARMOR_PRICE,
  ATM_AMOUNTS,
  BANK_CAP,
  BANK_PER_MINUTE,
  BANK_START,
  BAR_DRINKS,
  KO_REWARD,
  MARKET_FOOD,
  NPC_REWARD,
  REGISTER_COOLDOWN_MS,
  VAULT_COOLDOWN_MS,
  VAULT_REWARD,
  VAULT_SECONDS,
  weaponDeals,
  type FoodItem,
  type MenuKind,
} from './catalog';
import type { RoomDraft, RoomSpot } from './draft';
import { buildExterior, type Exterior, type Rooftop } from './exterior';
import { createClerk, type Clerk } from './clerks';
import { createGarage, type Garage } from './garage';
import { createInteriorMaterials, type InteriorMaterials } from './materials';
import { choosePlaces, FLOOR_Y, toLocal, toWorld, worldBox, type Place } from './placement';
import { draftRoom } from './rooms';
import { loadSignFonts } from './signs';
import { decodeHair, DYE_PRICE, encodeHair, HAIR_COLORS, HAIR_STYLES } from '../player/facialhair';
import { createFadeLayer, createInteriorStores, createMenuPanel, createTaskList, type Glyph, type MenuRow, type TaskView } from './ui';

const FADE_OUT_MS = 240;
const FADE_IN_MS = 420;
const DOOR_REACH = 2.4;
const WALK_IN_SPEED = 1.1;
const INSIDE_FAR = 90;
const POOL: Record<string, number> = { low: 1, medium: 2, high: 3, ultra: 4 };
const BOOST_FACTOR = 1.18;
const GLYPH_OF: Record<string, Glyph> = {
  pistol: 'pistol',
  smg: 'smg',
  shotgun: 'shotgun',
  rifle: 'rifle',
  sniper: 'sniper',
  grenade: 'grenade',
  launcher: 'launcher',
  bat: 'bat',
  ammo: 'ammo',
};

interface WorldSpot extends RoomSpot {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

interface Room {
  place: Place;
  group: Group;
  draft: RoomDraft;
  solids: Solid[];
  floors: Floor[];
  spots: WorldSpot[];
  anchors: Map<string, { x: number; z: number }>;
  animate: ((time: number, dt: number) => void)[];
  clerk: Clerk | null;
}

interface Transition {
  kind: 'enter' | 'exit' | 'up' | 'down' | 'drive';
  place: Place;
  at: number;
  phase: 'out' | 'in';
  ready: boolean;
  extra?: number;
}

interface Job {
  x: number;
  z: number;
  name: string;
  until: number;
  total: number;
  reward: number;
}

function info(place: Place): InteriorInfo {
  return {
    id: place.id,
    name: place.spec.name,
    kind: place.kind,
    buildingId: place.building.id,
    door: { x: place.entrance.x, z: place.entrance.z, yaw: place.entrance.yaw },
  };
}

function money(value: number): string {
  return `$${Math.round(value).toLocaleString('en-US')}`;
}

export function createInteriorsSystem(): System {
  let ctx: GameContext;
  let places: Place[] = [];
  let infos: InteriorInfo[] = [];
  const byId = new Map<string, Place>();
  const rooms = new Map<string, Room>();
  const building = new Map<string, Promise<Room | null>>();
  let materials: InteriorMaterials | null = null;
  let exterior: Exterior | null = null;
  let garage: Garage | null = null;
  let current: Room | null = null;
  let transition: Transition | null = null;
  let onRoof: Rooftop | null = null;
  let roofCleanup: (() => void)[] = [];
  let roomCleanup: (() => void)[] = [];
  let savedFar: number | null = null;
  const stores = createInteriorStores();
  const pool: PointLight[] = [];
  const hemi = new HemisphereLight('#ffffff', '#444444', 0);
  const unsubscribes: (() => void)[] = [];
  const remoteRooms = new Map<string, string | null>();
  const cooldowns = new Map<string, number>();
  let bank = BANK_START;
  let job: Job | null = null;
  let boostUntil = 0;
  let heist: { place: Place; progress: number } | null = null;
  let menuKind: MenuKind | null = null;
  let menuPlace: Place | null = null;
  let menuListeners: (() => void)[] = [];
  let lockedWhenOpened = false;
  let walkIn: { id: string; since: number } | null = null;
  let queued: { kind: 'enter' | 'exit'; place: Place } | null = null;
  let markersAt = 0;
  let tasksAt = 0;
  let prefetchAt = 0;
  let nightApplied = -1;
  let lastCash = 0;
  const blobs: Mesh[] = [];
  const clerkTarget = new Vector3();
  const clerkLocal = new Vector3();
  const lightOrder: { index: number; distance: number }[] = [];

  const me = (): string => ctx.me().id;

  const roomOf = async (place: Place): Promise<Room | null> => {
    const found = rooms.get(place.id);
    if (found) return found;
    const pending = building.get(place.id);
    if (pending) return pending;
    const promise = (async (): Promise<Room | null> => {
      const kit = materials;
      if (!kit) return null;
      const draft = draftRoom(place.kind, place.width, place.depth, place.height);
      for (const item of draft.shadows) {
        draft.kit.plane(
          item.strength < 0.95 ? 'decal-soft' : 'decal',
          (item.x0 + item.x1) / 2,
          0.008,
          (item.z0 + item.z1) / 2,
          item.x1 - item.x0,
          item.z1 - item.z0,
          '+y',
        );
      }
      await kit.ensure(draft.kit.keys());
      const group = draft.kit.build(ctx.owned, (key) =>
        key === 'decal' ? kit.decal(1) : key === 'decal-soft' ? kit.decal(0.5) : kit.get(key),
      );
      const decals = new Set<Material>([kit.decal(1), kit.decal(0.5)]);
      group.traverse((object) => {
        if (object instanceof Mesh && decals.has(object.material as Material)) object.renderOrder = -1;
      });
      const animate: ((time: number, dt: number) => void)[] = [];
      for (const extra of draft.extras) {
        const made = extra(kit, ctx.owned);
        group.add(made.object);
        if (made.animate) animate.push(made.animate);
      }
      group.position.set(place.originX, FLOOR_Y, place.originZ);
      group.rotation.y = place.yaw;
      group.visible = false;
      ctx.three.scene.add(group);
      const solids: Solid[] = draft.solids.map((item) => {
        const box = worldBox(place, item.x0, item.x1, item.z0, item.z1);
        return {
          ...box,
          minY: FLOOR_Y + item.y0,
          maxY: FLOOR_Y + item.y1,
          kind: 'wall',
          id: place.id,
          surface: item.surface ?? 'concrete',
        };
      });
      const floors: Floor[] = draft.floors.map((item) => ({
        ...worldBox(place, item.x0, item.x1, item.z0, item.z1),
        y: FLOOR_Y + item.y,
        surface: item.surface,
        indoor: true,
      }));
      const spots: WorldSpot[] = draft.spots.map((item) => ({ ...item, ...worldBox(place, item.x0, item.x1, item.z0, item.z1) }));
      const anchors = new Map(draft.anchors.map((anchor) => [anchor.id, toWorld(place, anchor.x, anchor.z)]));
      const clerkAt = draft.anchors.find((anchor) => anchor.id === 'clerk');
      const clerkLook = draft.anchors.find((anchor) => anchor.id === 'clerk-look');
      const clerk = clerkAt && clerkLook ? createClerk(ctx.owned, place.kind, clerkAt, clerkLook, place.id) : null;
      if (clerk) group.add(clerk.rig.root);
      const room: Room = { place, group, draft, solids, floors, spots, anchors, animate, clerk };
      rooms.set(place.id, room);
      return room;
    })().catch((error: unknown) => {
      console.error('city interior failed to build', error);
      building.delete(place.id);
      return null;
    });
    building.set(place.id, promise);
    return promise;
  };

  const compile = async (room: Room): Promise<void> => {
    room.group.visible = true;
    try {
      await ctx.three.renderer.compileAsync(room.group, ctx.three.camera, ctx.three.scene);
    } catch {
      return;
    }
  };

  const fade = (opacity: number, ms: number, label: string | null = null): void => {
    stores.fade.set({ opacity, ms, label });
  };

  const setLights = (): void => {
    const camera = ctx.three.camera.position;
    if (current) {
      const { draft, place } = current;
      lightOrder.length = 0;
      for (const [index, item] of draft.lights.entries()) {
        const at = toWorld(place, item.x, item.z);
        lightOrder.push({ index, distance: Math.hypot(at.x - camera.x, FLOOR_Y + item.y - camera.y, at.z - camera.z) });
      }
      lightOrder.sort((a, b) => a.distance - b.distance);
      for (const [slot, light] of pool.entries()) {
        const pick = lightOrder[slot];
        const item = pick ? draft.lights[pick.index] : undefined;
        if (!item) {
          light.intensity = 0;
          continue;
        }
        const at = toWorld(place, item.x, item.z);
        light.position.set(at.x, FLOOR_Y + item.y, at.z);
        light.color.copy(item.color);
        light.intensity = item.intensity;
        light.distance = item.distance;
      }
      return;
    }
    if (onRoof && ctx.env.night > 0.05) {
      for (const [slot, light] of pool.entries()) {
        const spot = onRoof.lights[slot];
        if (!spot) {
          light.intensity = 0;
          continue;
        }
        light.position.set(spot.x, spot.y, spot.z);
        light.color.set('#ffc98a');
        light.intensity = ctx.env.night * 16;
        light.distance = 9;
      }
      return;
    }
    for (const light of pool) light.intensity = 0;
  };

  const leaveRoomState = (): void => {
    if (!current) return;
    const room = current;
    for (const cleanup of roomCleanup) cleanup();
    roomCleanup = [];
    room.group.visible = false;
    current = null;
    heist = null;
    closeMenu();
    garage?.clear();
    ctx.env.setOverride('interiors', null);
    ctx.camera.setRig('interiors', null);
    hemi.intensity = 0;
    const camera = ctx.three.camera;
    if (savedFar !== null && camera.far === INSIDE_FAR) {
      camera.far = savedFar;
      camera.updateProjectionMatrix();
    }
    savedFar = null;
    ctx.three.renderer.shadowMap.autoUpdate = true;
    delete ctx.player.extras.room;
    ctx.audio.loop('interiors:room', null);
    for (const blob of blobs) blob.visible = false;
    setLights();
    ctx.events.emit('interior:exit', { id: room.place.id });
  };

  const enterRoomState = (room: Room): void => {
    current = room;
    room.group.visible = true;
    for (const solid of room.solids) roomCleanup.push(ctx.world.addSolid(solid));
    for (const floor of room.floors) roomCleanup.push(ctx.world.addFloor(floor));
    nightApplied = -1;
    applyNight(room);
    ctx.camera.setRig('interiors', { distance: 3.3, shoulder: 0.8, priority: 0 });
    hemi.color.set(room.draft.ambient.sky);
    hemi.groundColor.set(room.draft.ambient.ground);
    hemi.intensity = room.draft.ambient.intensity * (ctx.env.quality === 'low' ? 1.35 : 1);
    const camera = ctx.three.camera;
    if (camera.far !== INSIDE_FAR) {
      savedFar = camera.far;
      camera.far = INSIDE_FAR;
      camera.updateProjectionMatrix();
    }
    ctx.three.renderer.shadowMap.autoUpdate = false;
    ctx.player.extras.room = room.place.id;
    const outside = materials?.get('outside');
    if (outside instanceof MeshBasicMaterial) {
      const day = ctx.env.daylight;
      outside.color.setRGB(0.12 + day * 1.35, 0.15 + day * 1.42, 0.24 + day * 1.5);
    }
    if (room.place.kind === 'club') ctx.audio.loop('interiors:room', 'crowd', { volume: 0.5, variant: 'club' });
    else ctx.audio.loop('interiors:room', 'ambience', { volume: 0.35, variant: room.place.kind });
    if (room.place.kind === 'garage') {
      const bays: { x: number; z: number }[] = [];
      for (let index = 0; room.anchors.has(`bay-${index}`); index++) {
        const bay = room.anchors.get(`bay-${index}`);
        if (bay) bays.push(bay);
      }
      garage?.open(room.place, bays);
    }
    setLights();
    ctx.events.emit('interior:enter', { id: room.place.id });
  };

  const applyNight = (room: Room): void => {
    const night = ctx.env.night;
    if (Math.abs(night - nightApplied) < 0.02) return;
    nightApplied = night;
    ctx.env.setOverride('interiors', { sun: 0, ambient: 0.05, exposure: room.draft.exposure / (1 + 0.16 * night) });
    materials?.dim(1 - 0.28 * night);
  };

  const enterRoof = (roof: Rooftop): void => {
    onRoof = roof;
    ctx.world.setBuildingSolid(roof.place.building.id, false);
    roofCleanup.push(() => {
      ctx.world.setBuildingSolid(roof.place.building.id, true);
    });
    roofCleanup.push(ctx.world.addFloor({ ...roof.floor, surface: 'concrete' }));
    for (const part of roof.solids) roofCleanup.push(ctx.world.addSolid({ ...part, kind: 'wall', surface: 'glass' }));
  };

  const leaveRoof = (): void => {
    if (!onRoof) return;
    for (const cleanup of roofCleanup) cleanup();
    roofCleanup = [];
    onRoof = null;
    setLights();
  };

  const startTransition = (next: Omit<Transition, 'at' | 'phase' | 'ready'>, label: string | null): void => {
    if (transition) return;
    closeMenu();
    transition = { ...next, at: performance.now(), phase: 'out', ready: next.kind !== 'enter' && next.kind !== 'down' };
    ctx.player.setFrozen('interiors', true);
    fade(1, FADE_OUT_MS, label);
    if (next.kind === 'enter' || next.kind === 'exit') {
      exterior?.open(next.place.id);
      ctx.audio.play('door', { position: { x: next.place.facadeX, y: 1, z: next.place.facadeZ } });
    }
    if (next.kind === 'enter' || next.kind === 'down') {
      const started = transition;
      void roomOf(next.place).then(async (room) => {
        if (room) await compile(room);
        if (transition === started) transition.ready = true;
      });
    }
  };

  const finishTransition = (): void => {
    const active = transition;
    if (!active) return;
    const { place } = active;
    if (active.kind === 'enter') {
      const room = rooms.get(place.id);
      if (!room) {
        fade(0, FADE_IN_MS);
        ctx.hud.toast('The door is stuck. Try again in a moment.', { tone: 'bad' });
        return;
      }
      leaveRoof();
      enterRoomState(room);
      const spawn = toWorld(place, room.draft.spawn.x, room.draft.spawn.z);
      ctx.player.teleport(spawn.x, spawn.z, place.yaw + Math.PI, FLOOR_Y);
      ctx.player.state.pitch = -0.1;
    } else if (active.kind === 'exit') {
      leaveRoomState();
      ctx.player.teleport(place.outX, place.outZ, place.yaw);
      ctx.player.state.pitch = -0.06;
    } else if (active.kind === 'up') {
      const roof = exterior?.rooftop;
      leaveRoomState();
      if (roof) {
        enterRoof(roof);
        ctx.player.teleport(roof.exit.x, roof.exit.z, roof.exit.yaw, roof.floor.y);
        ctx.player.state.pitch = 0.02;
      }
    } else if (active.kind === 'down') {
      const room = rooms.get(place.id);
      leaveRoof();
      if (room) {
        enterRoomState(room);
        const at = room.anchors.get('elevator') ?? toWorld(place, 0, place.depth - 1.2);
        ctx.player.teleport(at.x, at.z, place.yaw, FLOOR_Y);
      }
    } else if (active.kind === 'drive') {
      const index = active.extra ?? 0;
      const deal = garage?.deal(index) ?? null;
      const vehicle = garage?.take(index) ?? null;
      leaveRoomState();
      if (vehicle) {
        ctx.player.teleport(place.outX, place.outZ, place.yaw);
        ctx.vehicles.enter(vehicle.id);
        ctx.player.state.yaw = place.yaw;
        ctx.player.state.pitch = -0.12;
        if (deal) ctx.hud.toast(`Enjoy the ${deal.label.toLowerCase()}`, { tone: 'good' });
      } else ctx.player.teleport(place.outX, place.outZ, place.yaw);
    }
    fade(0, FADE_IN_MS);
  };

  const enter = (place: Place): void => {
    if (ctx.life.wanted > 0) {
      ctx.hud.toast('The doors are locked while the police are after you', { tone: 'bad' });
      return;
    }
    startTransition({ kind: 'enter', place }, place.spec.name);
  };

  const withdraw = (amount: number): boolean => {
    const value = Math.min(Math.floor(bank), amount);
    if (value <= 0) return false;
    bank -= value;
    ctx.economy.add(value, 'atm');
    return true;
  };

  const foodRows = (items: readonly FoodItem[]): MenuRow[] => {
    const state = ctx.player.state;
    return items.map((item) => {
      const full = state.hp >= 100 && !item.boost;
      return {
        id: item.id,
        label: item.label,
        detail: item.detail,
        price: item.price,
        action: full ? 'Full health' : 'Buy',
        photo: item.id,
        disabled: full,
      };
    });
  };

  const menuRows = (kind: MenuKind): { title: string; subtitle: string; rows: MenuRow[] } => {
    if (kind === 'guns') {
      const deals = weaponDeals(CITY_WEAPONS, (id) => ctx.weapons.label(id));
      const rows: MenuRow[] = deals.map((deal) => {
        const owned = ctx.weapons.has(deal.weapon);
        const ammoOnly = owned && deal.ammoPrice > 0;
        const unit = deal.weapon === 'grenade' ? 'grenades' : deal.weapon === 'rocket' ? 'rockets' : 'rounds';
        return {
          id: deal.weapon,
          label: ammoOnly ? (unit === 'rounds' ? `${deal.label} ammo` : `More ${unit}`) : deal.label,
          detail: ammoOnly ? `+${deal.rounds} ${unit}` : deal.detail,
          price: ammoOnly ? deal.ammoPrice : deal.price,
          action: owned && deal.ammoPrice === 0 ? 'Owned' : 'Buy',
          glyph: GLYPH_OF[deal.thumb] ?? 'ammo',
          disabled: owned && deal.ammoPrice === 0,
        };
      });
      const armored = ctx.player.state.armor >= 99;
      rows.push({
        id: 'armor',
        label: 'Body armor',
        detail: 'Stops most of the damage you take',
        price: ARMOR_PRICE,
        action: armored ? 'Full' : 'Buy',
        glyph: 'armor',
        disabled: armored,
      });
      return { title: 'Sunset Arms', subtitle: 'Guns, ammo and armor', rows };
    }
    if (kind === 'market') {
      const robbedAt = cooldowns.get(`register:${menuPlace?.id ?? ''}`) ?? 0;
      const empty = performance.now() < robbedAt;
      return {
        title: '24/7 Market',
        subtitle: 'Food heals you right away',
        rows: [
          ...foodRows(MARKET_FOOD),
          {
            id: 'rob',
            label: 'Empty the register',
            detail: empty ? 'Nothing left in the till' : 'The police will come after you',
            price: null,
            action: empty ? 'Empty' : 'Rob',
            photo: 'cash',
            disabled: empty,
            danger: true,
          },
        ],
      };
    }
    if (kind === 'bar') return { title: 'Club Flamingo', subtitle: 'Drinks at the bar', rows: foodRows(BAR_DRINKS) };
    if (kind === 'barber') {
      const worn = decodeHair(ctx.player.extras.beard ?? 0);
      return {
        title: 'Sunset Barbers',
        subtitle: 'Everyone in the city sees your new look',
        rows: [
          ...HAIR_STYLES.map((style, index) => ({
            id: `style-${index}`,
            label: style.label,
            detail: index === worn.style ? 'You have this look now' : style.detail,
            price: style.price,
            action: index === worn.style ? 'Wearing' : 'Buy',
            glyph: (index === 0 ? 'razor' : index <= 5 ? 'mustache' : 'beard') as Glyph,
            disabled: index === worn.style,
          })),
          ...HAIR_COLORS.map((color, index) => ({
            id: `color-${index}`,
            label: `Dye it ${color.label.toLowerCase()}`,
            detail: worn.style === 0 ? 'Grow some hair first' : index === worn.color ? 'Your color now' : 'Mustache and beard color',
            price: DYE_PRICE,
            action: index === worn.color && worn.style !== 0 ? 'Current' : 'Dye',
            swatch: color.color,
            disabled: worn.style === 0 || index === worn.color,
          })),
        ],
      };
    }
    const balance = Math.floor(bank);
    return {
      title: menuPlace?.kind === 'bank' ? 'Pacific Bank' : 'ATM',
      subtitle: `Balance ${money(balance)} · grows ${money(BANK_PER_MINUTE)} a minute`,
      rows: [
        ...ATM_AMOUNTS.map((amount) => ({
          id: `atm-${amount}`,
          label: `Withdraw ${money(amount)}`,
          detail: 'Cash in hand',
          price: null,
          action: balance >= amount ? 'Withdraw' : 'Not enough',
          photo: 'cash',
          disabled: balance < amount,
        })),
        {
          id: 'atm-all',
          label: 'Withdraw everything',
          detail: money(balance),
          price: null,
          action: balance > 0 ? 'Withdraw' : 'Empty',
          photo: 'cash',
          disabled: balance <= 0,
        },
      ],
    };
  };

  const refreshMenu = (note: string | null = stores.menu.get().note, tone: 'good' | 'bad' = stores.menu.get().noteTone): void => {
    if (!menuKind) return;
    const view = menuRows(menuKind);
    const previous = stores.menu.get();
    stores.menu.set({ open: true, ...view, selected: Math.min(previous.selected, view.rows.length - 1), note, noteTone: tone });
  };

  const choose = (index: number): void => {
    const kind = menuKind;
    if (!kind) return;
    const row = stores.menu.get().rows[index];
    if (!row) return;
    stores.menu.patch({ selected: index });
    if (row.disabled) {
      ctx.audio.play('ui', { volume: 0.4, pitch: 0.7 });
      return;
    }
    const spend = (price: number): boolean => {
      if (ctx.economy.spend(price)) {
        ctx.audio.play('cash', { volume: 0.6 });
        return true;
      }
      refreshMenu(`You need ${money(price - ctx.economy.cash)} more`, 'bad');
      ctx.audio.play('ui', { volume: 0.4, pitch: 0.6 });
      return false;
    };
    if (kind === 'guns') {
      if (row.id === 'armor') {
        if (!spend(ARMOR_PRICE)) return;
        ctx.player.addArmor(100);
        refreshMenu('Armor on. You can take a lot more hits.', 'good');
        return;
      }
      const deal = weaponDeals(CITY_WEAPONS, (id) => ctx.weapons.label(id)).find((item) => item.weapon === row.id);
      if (!deal || row.price === null || !spend(row.price)) return;
      const fresh = !ctx.weapons.has(deal.weapon);
      ctx.weapons.give(deal.weapon, deal.rounds);
      ctx.audio.play('pickup', { volume: 0.8 });
      if (fresh) ctx.weapons.select(deal.weapon);
      refreshMenu(
        fresh ? `${deal.label} is yours. It is in your hands now.` : `+${deal.rounds} for the ${deal.label.toLowerCase()}`,
        'good',
      );
      return;
    }
    if (kind === 'market' || kind === 'bar') {
      if (row.id === 'rob') {
        const place = menuPlace;
        if (!place) return;
        const amount = 120 + Math.floor(Math.random() * 140);
        cooldowns.set(`register:${place.id}`, performance.now() + REGISTER_COOLDOWN_MS);
        ctx.economy.add(amount, 'robbery');
        const state = ctx.player.state;
        ctx.life.reportCrime('robbery', { x: state.x, y: state.y, z: state.z }, me());
        refreshMenu(`You grabbed ${money(amount)}. Run before the police show up.`, 'bad');
        return;
      }
      const item = (kind === 'market' ? MARKET_FOOD : BAR_DRINKS).find((food) => food.id === row.id);
      if (!item || !spend(item.price)) return;
      ctx.player.heal(item.heal);
      if (item.boost) {
        boostUntil = Math.max(boostUntil, performance.now()) + item.boost * 1000;
        ctx.player.setSpeedFactor('interiors-boost', BOOST_FACTOR);
      }
      ctx.audio.play('pickup', { volume: 0.5, pitch: 1.2 });
      refreshMenu(item.boost ? `${item.label}. You feel faster.` : `${item.label}. ${item.detail}`, 'good');
      return;
    }
    if (kind === 'barber') {
      if (row.price === null || !spend(row.price)) return;
      const worn = decodeHair(ctx.player.extras.beard ?? 0);
      const index = Number(row.id.split('-')[1]);
      const style = row.id.startsWith('style-') ? index : worn.style;
      const color = row.id.startsWith('color-') ? index : style === 12 && worn.style !== 12 ? 7 : worn.color;
      const code = encodeHair(style, color);
      if (code > 0) ctx.player.extras.beard = code;
      else delete ctx.player.extras.beard;
      current?.clerk?.greet();
      ctx.audio.play('ui', { volume: 0.5, pitch: 1.3 });
      refreshMenu(style === 0 ? 'Clean shaven. Looking sharp.' : 'Fresh look. Everyone can see it now.', 'good');
      return;
    }
    const amount = row.id === 'atm-all' ? Math.floor(bank) : Number(row.id.slice(4));
    if (withdraw(amount)) refreshMenu(`Here is ${money(amount)}`, 'good');
  };

  const moveSelection = (step: number): void => {
    const view = stores.menu.get();
    if (!view.open || view.rows.length === 0) return;
    const next = (view.selected + step + view.rows.length) % view.rows.length;
    if (next !== view.selected) {
      stores.menu.patch({ selected: next });
      ctx.audio.play('ui', { volume: 0.25 });
    }
  };

  function closeMenu(): void {
    if (!menuKind) return;
    menuKind = null;
    menuPlace = null;
    for (const cleanup of menuListeners) cleanup();
    menuListeners = [];
    ctx.input.setEnabled('interiors-menu', true);
    stores.menu.patch({ open: false, note: null });
  }

  const openMenu = (kind: MenuKind, place: Place | null): void => {
    menuKind = kind;
    menuPlace = place;
    lockedWhenOpened = document.pointerLockElement !== null;
    stores.menu.set({ open: true, ...menuRows(kind), selected: 0, note: null, noteTone: 'good' });
    ctx.input.setEnabled('interiors-menu', false);
    ctx.audio.play('ui', { volume: 0.4 });
    current?.clerk?.greet();
    const timer = window.setTimeout(() => {
      if (!menuKind) return;
      let travel = 0;
      const onKey = (event: KeyboardEvent): void => {
        if (event.repeat && event.code !== 'ArrowUp' && event.code !== 'ArrowDown') return;
        const code = event.code;
        if (code === 'ArrowUp' || code === 'KeyW') moveSelection(-1);
        else if (code === 'ArrowDown' || code === 'KeyS') moveSelection(1);
        else if (code === 'Enter' || code === 'NumpadEnter' || code === 'Space') choose(stores.menu.get().selected);
        else if (code === 'KeyE' || code === 'KeyF' || code === 'Escape' || code === 'Backspace' || code === 'KeyQ') closeMenu();
        else if (/^Digit[1-9]$/.test(code)) choose(Number(code.slice(5)) - 1);
        else return;
        event.preventDefault();
      };
      const onWheel = (event: WheelEvent): void => {
        if (!document.pointerLockElement || Math.abs(event.deltaY) < 4) return;
        moveSelection(event.deltaY > 0 ? 1 : -1);
      };
      const onMove = (event: MouseEvent): void => {
        if (!document.pointerLockElement) return;
        travel += event.movementY;
        while (Math.abs(travel) > 42) {
          moveSelection(travel > 0 ? 1 : -1);
          travel -= Math.sign(travel) * 42;
        }
      };
      const onDown = (event: MouseEvent): void => {
        if (!document.pointerLockElement) return;
        if (event.button === 0) choose(stores.menu.get().selected);
        if (event.button === 2) closeMenu();
      };
      window.addEventListener('keydown', onKey, { capture: true });
      document.addEventListener('wheel', onWheel, { passive: true });
      document.addEventListener('mousemove', onMove);
      document.addEventListener('mousedown', onDown);
      menuListeners.push(() => {
        window.removeEventListener('keydown', onKey, { capture: true });
        document.removeEventListener('wheel', onWheel);
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mousedown', onDown);
      });
    }, 0);
    menuListeners.push(() => {
      window.clearTimeout(timer);
    });
  };

  const startJob = (place: Place): void => {
    if (job) {
      ctx.hud.toast('Finish the delivery you already have first');
      return;
    }
    const startX = place.outX;
    const startZ = place.outZ;
    const options: { x: number; z: number; distance: number }[] = [];
    for (const target of ctx.world.layout.buildings) {
      if (target.id === place.building.id) continue;
      for (const entrance of target.entrances) {
        const distance = Math.hypot(entrance.x - startX, entrance.z - startZ);
        if (distance > 110 && distance < 280) options.push({ x: entrance.x, z: entrance.z, distance });
      }
    }
    const pick = options[Math.floor(Math.random() * options.length)];
    if (!pick) {
      ctx.hud.toast('No deliveries right now');
      return;
    }
    const seconds = Math.round(32 + pick.distance / 4.2);
    job = {
      x: pick.x,
      z: pick.z,
      name: 'Delivery',
      until: performance.now() + seconds * 1000,
      total: seconds,
      reward: Math.round((60 + pick.distance * 0.6) / 5) * 5,
    };
    ctx.audio.play('pickup', { volume: 0.6 });
    ctx.hud.toast(`Deliver the parcel for ${money(job.reward)}. Follow the marker.`, { tone: 'good', ms: 3200 });
    markersAt = 0;
  };

  const runAction = (spot: WorldSpot, place: Place): void => {
    if (transition) return;
    const action = spot.action;
    if (action === 'exit') startTransition({ kind: 'exit', place }, null);
    else if (action === 'shop:guns') openMenu('guns', place);
    else if (action === 'shop:market') openMenu('market', place);
    else if (action === 'shop:bar') openMenu('bar', place);
    else if (action === 'shop:barber') openMenu('barber', place);
    else if (action === 'atm') openMenu('atm', place);
    else if (action === 'elevator') {
      if (!exterior?.rooftop) {
        ctx.hud.toast('The elevator is out of order');
        return;
      }
      ctx.audio.play('ui', { volume: 0.5, pitch: 1.4 });
      startTransition({ kind: 'up', place }, 'Going up');
    } else if (action === 'job') startJob(place);
    else if (action === 'vault') {
      if (heist) return;
      const until = cooldowns.get(`vault:${place.id}`) ?? 0;
      if (performance.now() < until) {
        ctx.hud.toast('The vault is empty. Come back later.');
        return;
      }
      heist = { place, progress: 0 };
      const state = ctx.player.state;
      ctx.life.reportCrime('heist', { x: state.x, y: state.y, z: state.z }, me());
      ctx.hud.toast('Cracking the vault. Stay close.', { tone: 'bad' });
    } else if (action.startsWith('car:')) {
      const index = Number(action.slice(4));
      const deal = garage?.deal(index);
      if (!deal) return;
      if (!ctx.economy.spend(deal.price)) {
        ctx.hud.toast(`You need ${money(deal.price)} for the ${deal.label.toLowerCase()}`, { tone: 'bad' });
        return;
      }
      ctx.audio.play('cash', { volume: 0.6 });
      startTransition({ kind: 'drive', place, extra: index }, null);
    }
  };

  const carConfirm = (label: string, price: number): InteractionConfirm => ({
    title: `Buy the ${label.toLowerCase()}?`,
    detail: `It costs ${money(price)} and you drive it straight out onto the street.`,
    action: `Buy for ${money(price)}`,
  });

  const spotLabel = (spot: WorldSpot): { label: string; touchLabel: string; confirm?: InteractionConfirm } => {
    if (spot.action.startsWith('car:')) {
      const deal = garage?.deal(Number(spot.action.slice(4)));
      if (deal)
        return {
          label: `Take the ${deal.label.toLowerCase()} · ${money(deal.price)}`,
          touchLabel: 'Take',
          confirm: carConfirm(deal.label, deal.price),
        };
    }
    if (spot.action === 'job' && job) return { label: 'You already have a delivery', touchLabel: 'Job' };
    if (spot.action === 'vault')
      return {
        label: spot.label,
        touchLabel: spot.touchLabel,
        confirm: {
          title: 'Crack the vault?',
          detail: `It takes ${VAULT_SECONDS} seconds next to the vault, and the police come after you.`,
          action: 'Crack it',
        },
      };
    return { label: spot.label, touchLabel: spot.touchLabel };
  };

  const findInteraction = (): Interaction | null => {
    if (transition || menuKind) return null;
    const state = ctx.player.state;
    if (state.car >= 0 || state.downAt) return null;
    if (current?.place.kind === 'garage') {
      const near = garage?.nearest(state.x, state.z, 3.6);
      const deal = near ? garage?.deal(near.index) : null;
      const spot = near ? current.spots.find((item) => item.action === `car:${near.index}`) : undefined;
      if (near && deal && spot) {
        const room = current;
        return {
          id: `interior:${spot.id}`,
          label: `Take the ${deal.label.toLowerCase()} · ${money(deal.price)}`,
          touchLabel: 'Take',
          confirm: carConfirm(deal.label, deal.price),
          distance: near.distance,
          priority: 1,
          run: () => {
            runAction(spot, room.place);
          },
        };
      }
    }
    if (current) {
      let best: WorldSpot | null = null;
      let bestScore = Infinity;
      for (const spot of current.spots) {
        if (state.x < spot.minX || state.x > spot.maxX || state.z < spot.minZ || state.z > spot.maxZ) continue;
        if (spot.action.startsWith('car:') && !garage?.deal(Number(spot.action.slice(4)))) continue;
        const score = Math.hypot(state.x - (spot.minX + spot.maxX) / 2, state.z - (spot.minZ + spot.maxZ) / 2) - (spot.priority ?? 1) * 10;
        if (score < bestScore) {
          bestScore = score;
          best = spot;
        }
      }
      if (!best) return null;
      const chosen = best;
      const room = current;
      return {
        id: `interior:${chosen.id}`,
        ...spotLabel(chosen),
        distance: 0,
        priority: chosen.priority ?? 1,
        run: () => {
          runAction(chosen, room.place);
        },
      };
    }
    if (onRoof) {
      const roof = onRoof;
      const distance = Math.hypot(state.x - roof.door.x, state.z - roof.door.z);
      if (distance > 2.6 || Math.abs(state.y - roof.floor.y) > 1.5) return null;
      return {
        id: 'interior:roof-elevator',
        label: 'Take the elevator down',
        touchLabel: 'Down',
        distance,
        priority: 1,
        run: () => {
          ctx.audio.play('ui', { volume: 0.5, pitch: 1.2 });
          startTransition({ kind: 'down', place: roof.place }, 'Going down');
        },
      };
    }
    let best: Place | null = null;
    let bestDistance = DOOR_REACH;
    for (const place of places) {
      const distance = Math.hypot(state.x - place.entrance.x, state.z - place.entrance.z);
      if (distance < bestDistance && Math.abs(state.y - 0.14) < 1.6) {
        bestDistance = distance;
        best = place;
      }
    }
    if (!best) return null;
    const target = best;
    const locked = ctx.life.wanted > 0;
    return {
      id: `interior:door:${target.id}`,
      label: locked ? `${target.spec.name} is locked while the police are after you` : `Enter ${target.spec.name}`,
      touchLabel: locked ? 'Locked' : 'Enter',
      ...(locked ? { disabled: true } : {}),
      distance: bestDistance,
      priority: 0.5,
      run: () => {
        enter(target);
      },
    };
  };

  const checkWalkIn = (now: number): void => {
    const state = ctx.player.state;
    if (transition || menuKind || state.car >= 0 || state.downAt) {
      walkIn = null;
      return;
    }
    if (current) {
      const { place, draft } = current;
      const local = toLocal(place, state.x, state.z);
      const outward = -(state.vx * place.inX + state.vz * place.inZ);
      if (local.z < 0.85 && Math.abs(local.x) < draft.door.width / 2 && outward > WALK_IN_SPEED) {
        if (walkIn?.id !== `out:${place.id}`) walkIn = { id: `out:${place.id}`, since: now };
        else if (now - walkIn.since > 160) {
          walkIn = null;
          startTransition({ kind: 'exit', place }, null);
        }
        return;
      }
      walkIn = null;
      return;
    }
    if (onRoof || Math.abs(state.y - 0.14) > 1.2) {
      walkIn = null;
      return;
    }
    for (const place of places) {
      const dx = state.x - place.facadeX;
      const dz = state.z - place.facadeZ;
      const depth = -(dx * place.inX + dz * place.inZ);
      if (depth > 0.85 || depth < -0.2) continue;
      const along = Math.abs(dx * place.inZ - dz * place.inX);
      const doorHalf = place.kind === 'garage' ? 2.6 : 0.9;
      if (along > doorHalf) continue;
      const inward = state.vx * place.inX + state.vz * place.inZ;
      if (inward < WALK_IN_SPEED) continue;
      if (walkIn?.id !== `in:${place.id}`) walkIn = { id: `in:${place.id}`, since: now };
      else if (now - walkIn.since > 160) {
        walkIn = null;
        enter(place);
      }
      return;
    }
    walkIn = null;
  };

  const updateRemotes = (): void => {
    const mine = current?.place.id ?? null;
    for (const avatar of ctx.players.avatars()) {
      if (avatar.isMe) continue;
      const remote = ctx.players.get(avatar.id);
      const room = remote?.state.room ?? null;
      avatar.visible = room === mine;
      const before = remoteRooms.get(avatar.id);
      if (before !== undefined && before !== room) {
        for (const id of [before, room]) {
          const place = id ? byId.get(id) : undefined;
          if (!place) continue;
          exterior?.open(place.id);
          const near = mine === place.id || Math.hypot(ctx.player.state.x - place.facadeX, ctx.player.state.z - place.facadeZ) < 25;
          if (near && remote)
            ctx.audio.play('door', { position: { x: remote.position.x, y: remote.position.y + 1, z: remote.position.z } });
        }
      }
      remoteRooms.set(avatar.id, room);
    }
  };

  const updateBlobs = (): void => {
    if (!current) return;
    let index = 0;
    const mine = current.place.id;
    for (const avatar of ctx.players.avatars()) {
      const blob = blobs[index];
      if (!blob) break;
      const position = avatar.isMe ? ctx.player.state : ctx.players.get(avatar.id)?.position;
      const room = avatar.isMe ? mine : (ctx.players.get(avatar.id)?.state.room ?? null);
      if (!position || room !== mine) continue;
      const floor = ctx.world.floorAt(position.x, position.z, position.y);
      const lift = Math.max(0, position.y - floor);
      blob.visible = lift < 3;
      blob.position.set(position.x, floor + 0.012, position.z);
      blob.scale.setScalar(Math.max(0.4, 1.15 - lift * 0.25));
      index += 1;
    }
    for (; index < blobs.length; index++) {
      const blob = blobs[index];
      if (blob) blob.visible = false;
    }
  };

  const updateTasks = (now: number): void => {
    const tasks: TaskView[] = [];
    if (job) {
      const left = (job.until - now) / 1000;
      const distance = Math.hypot(job.x - ctx.player.state.x, job.z - ctx.player.state.z);
      tasks.push({
        title: `Delivery · ${money(job.reward)}`,
        detail: `${Math.round(distance)} m · follow the marker`,
        seconds: left,
        progress: null,
        tone: 'job',
      });
    }
    if (heist) {
      tasks.push({
        title: 'Cracking the vault',
        detail: 'Stay next to the vault door',
        seconds: null,
        progress: heist.progress,
        tone: 'heist',
      });
    }
    if (boostUntil > now) {
      tasks.push({ title: 'Energy boost', detail: 'You run faster', seconds: (boostUntil - now) / 1000, progress: null, tone: 'boost' });
    }
    const previous = stores.tasks.get();
    if (JSON.stringify(previous) !== JSON.stringify(tasks)) stores.tasks.set(tasks);
  };

  const updateMarkers = (now: number): void => {
    if (now - markersAt < 400) return;
    markersAt = now;
    const markers: MapMarker[] = places.map((place) => ({
      id: `interior-${place.id}`,
      x: place.entrance.x,
      z: place.entrance.z,
      kind: place.kind === 'lobby' || place.kind === 'garage' ? 'door' : 'shop',
      color: place.spec.color,
      label: place.spec.name,
    }));
    if (job) markers.push({ id: 'interior-job', x: job.x, z: job.z, kind: 'objective', color: '#ffd23f', label: 'Delivery' });
    ctx.map.set('interiors', markers);
  };

  const service: InteriorService = {
    get current() {
      return current ? (infos.find((item) => item.id === current?.place.id) ?? null) : null;
    },
    list: () => infos,
    enter: (id) => {
      const place = byId.get(id);
      if (!place) return;
      if (transition) queued = { kind: 'enter', place };
      else if (!current) enter(place);
    },
    exit: () => {
      if (transition && current) queued = { kind: 'exit', place: current.place };
      else if (current) startTransition({ kind: 'exit', place: current.place }, null);
    },
  };

  return {
    name: 'interiors',
    init: (context) => {
      ctx = context;
      ctx.provide('interiors', service);
      places = choosePlaces(ctx.world.layout.buildings);
      infos = places.map(info);
      for (const place of places) byId.set(place.id, place);
      materials = createInteriorMaterials(ctx);
      garage = createGarage(ctx);
      const count = POOL[ctx.env.quality] ?? 3;
      for (let index = 0; index < count; index++) {
        const light = new PointLight('#ffffff', 0, 10, 2);
        light.castShadow = false;
        pool.push(light);
        ctx.three.scene.add(light);
      }
      ctx.three.scene.add(hemi);
      const blobGeometry = new PlaneGeometry(1.1, 1.1).rotateX(-Math.PI / 2);
      ctx.owned.geometries.push(blobGeometry);
      for (let index = 0; index < 8; index++) {
        const blob = new Mesh(blobGeometry, materials.blob() as Material);
        blob.visible = false;
        blob.renderOrder = -1;
        blobs.push(blob);
        ctx.three.scene.add(blob);
      }
      lastCash = ctx.economy.cash;
      unsubscribes.push(
        ctx.interact.register('interiors', findInteraction),
        ctx.economy.store.subscribe(() => {
          const cash = ctx.economy.cash;
          if (cash === lastCash) return;
          lastCash = cash;
          if (menuKind) refreshMenu();
        }),
        ctx.events.on('vehicle:enter', ({ id, by }) => {
          if (by !== me() || current?.place.kind !== 'garage' || transition) return;
          const index = garage?.indexOf(id) ?? -1;
          const spot = current.spots.find((item) => item.action === `car:${index}`);
          if (index < 0 || !spot) return;
          ctx.vehicles.exit();
          runAction(spot, current.place);
        }),
        ctx.events.on('knockout', ({ victim, by }) => {
          if (by !== me() || victim === me()) return;
          ctx.economy.add(ctx.players.get(victim) ? KO_REWARD : NPC_REWARD, 'knockout');
        }),
        ctx.ui.subscribe(() => {
          if (menuKind && lockedWhenOpened && !ctx.ui.get().locked) closeMenu();
        }),
        ctx.hud.mount(
          'overlay',
          'interiors-menu',
          createMenuPanel(stores, { choose, select: (index) => stores.menu.patch({ selected: index }), close: closeMenu }),
        ),
        ctx.hud.mount('overlay', 'interiors-fade', createFadeLayer(stores)),
        ctx.hud.mount('bottom-center', 'interiors-tasks', createTaskList(stores)),
      );
      ctx.expose('interiors', () =>
        places.map((place) => ({
          id: place.id,
          kind: place.kind,
          name: place.spec.name,
          building: place.building.id,
          door: { x: place.entrance.x, z: place.entrance.z, yaw: place.entrance.yaw },
          outside: { x: place.outX, z: place.outZ },
          size: [place.width, place.depth, place.height],
        })),
      );
      ctx.expose('interior', () => (current ? current.place.id : onRoof ? 'roof' : null));
      ctx.expose('interiorBusy', () => transition !== null || queued !== null);
      ctx.expose('enterInterior', (id: string) => {
        service.enter(id);
      });
      ctx.expose('exitInterior', () => {
        service.exit();
      });
      ctx.expose('interiorSpots', () =>
        (current?.spots ?? []).map((spot) => ({
          id: spot.id,
          action: spot.action,
          x: (spot.minX + spot.maxX) / 2,
          z: (spot.minZ + spot.maxZ) / 2,
          label: spot.label,
        })),
      );
      ctx.expose('interiorAnchors', () => Object.fromEntries(current?.anchors ?? []));
      ctx.expose('interiorClerk', () => {
        const root = current?.clerk?.rig.root;
        if (!root) return null;
        const at = root.getWorldPosition(new Vector3());
        return { x: at.x, y: at.y, z: at.z, visible: root.visible, face: current?.clerk?.rig.face.shown ?? '' };
      });
      ctx.expose('interiorAction', (id: string) => {
        const spot = current?.spots.find((item) => item.id === id);
        if (spot && current) runAction(spot, current.place);
      });
      ctx.expose('menu', () => stores.menu.get());
      ctx.expose('menuChoose', (index: number) => {
        choose(index);
      });
      ctx.expose('menuClose', () => {
        closeMenu();
      });
      ctx.expose('bank', () => Math.floor(bank));
      ctx.expose('job', () => job);
      ctx.expose('roof', () => (exterior?.rooftop ? { ...exterior.rooftop.exit, y: exterior.rooftop.floor.y } : null));
      ctx.expose('personalCar', () => garage?.personal()?.id ?? null);
      const load = ctx.textures.load;
      return Promise.all([
        load('../interiors/shutter.jpg'),
        load('../interiors/elevator.jpg', { repeat: false }),
        load('../interiors/front-guns.jpg'),
        load('storefront-market.jpg'),
        load('../interiors/front-club.jpg'),
        load('../interiors/front-bank.jpg'),
        load('../interiors/front-lobby.jpg'),
        load('../interiors/front-garage.jpg'),
        load('../interiors/front-barber.jpg'),
        loadSignFonts(),
      ]).then(([shutter, elevator, guns, market, club, bank, lobby, garage, barber]) => {
        exterior = buildExterior(ctx, places, { shutter, elevator, fronts: { guns, market, club, bank, lobby, garage, barber } });
      });
    },
    update: (dt) => {
      const now = performance.now();
      const state = ctx.player.state;
      if (transition) {
        if (transition.phase === 'out' && transition.ready && now - transition.at >= FADE_OUT_MS) {
          finishTransition();
          if (transition) {
            transition.phase = 'in';
            transition.at = now;
          }
        } else if (transition.phase === 'in' && now - transition.at >= FADE_IN_MS * 0.6) {
          transition = null;
          ctx.player.setFrozen('interiors', false);
          const next = queued;
          queued = null;
          if (next?.kind === 'enter' && !current) enter(next.place);
          else if (next?.kind === 'exit' && current?.place.id === next.place.id) startTransition({ kind: 'exit', place: next.place }, null);
        }
      }
      if (current && !transition && state.y < FLOOR_Y - 3) {
        const spawn = toWorld(current.place, current.draft.spawn.x, current.draft.spawn.z);
        ctx.player.teleport(spawn.x, spawn.z, current.place.yaw + Math.PI, FLOOR_Y);
      }
      if (current && !transition) {
        const local = toLocal(current.place, state.x, state.z);
        const inside =
          Math.abs(state.y - FLOOR_Y) < 6 &&
          local.z > -1 &&
          local.z < current.place.depth + 1 &&
          Math.abs(local.x) < current.place.width / 2 + 1;
        if (!inside) {
          const place = current.place;
          leaveRoomState();
          if (state.y < -10 && !state.downAt) ctx.player.teleport(place.outX, place.outZ, place.yaw);
        }
      }
      if (onRoof && !transition) {
        const roof = onRoof;
        const off =
          state.y < roof.floor.y - 2.5 ||
          state.x < roof.floor.minX - 3 ||
          state.x > roof.floor.maxX + 3 ||
          state.z < roof.floor.minZ - 3 ||
          state.z > roof.floor.maxZ + 3;
        if (off) leaveRoof();
      }
      if (!current && !transition && !onRoof && state.y < -10 && !state.downAt) {
        const nearest = places.reduce<Place | null>(
          (best, place) =>
            !best || Math.hypot(state.x - place.outX, state.z - place.outZ) < Math.hypot(state.x - best.outX, state.z - best.outZ)
              ? place
              : best,
          null,
        );
        if (nearest) ctx.player.teleport(nearest.outX, nearest.outZ, nearest.yaw);
      }
      checkWalkIn(now);
      if (current) {
        applyNight(current);
        for (const animate of current.animate) animate(ctx.clock.elapsed, dt);
        const room = current;
        clerkTarget.set(state.x, state.y, state.z);
        room.clerk?.update(dt, state.downAt ? null : clerkTarget, (point) => {
          const local = toLocal(room.place, point.x, point.z);
          return clerkLocal.set(local.x, 0, local.z);
        });
      }
      if (heist) {
        const spot = current?.spots.find((item) => item.action === 'vault');
        const near =
          spot && current?.place.id === heist.place.id && !state.downAt
            ? state.x > spot.minX - 0.8 && state.x < spot.maxX + 0.8 && state.z > spot.minZ - 0.8 && state.z < spot.maxZ + 0.8
            : false;
        if (!near) {
          heist = null;
          ctx.hud.toast('You left the vault. The heist is off.', { tone: 'bad' });
        } else {
          heist.progress = Math.min(1, heist.progress + dt / VAULT_SECONDS);
          if (heist.progress >= 1) {
            cooldowns.set(`vault:${heist.place.id}`, now + VAULT_COOLDOWN_MS);
            heist = null;
            ctx.economy.add(VAULT_REWARD, 'heist');
            ctx.life.reportCrime('robbery', { x: state.x, y: state.y, z: state.z }, me());
            ctx.hud.toast(`You took ${money(VAULT_REWARD)}. Get out before the police arrive.`, { tone: 'good', ms: 3600 });
          }
        }
      }
      if (job) {
        if (Math.hypot(job.x - state.x, job.z - state.z) < 3.2 && Math.abs(state.y - 0.14) < 3) {
          const reward = job.reward;
          job = null;
          ctx.economy.add(reward, 'delivery');
          ctx.hud.toast(`Delivered. ${money(reward)} for you.`, { tone: 'good' });
          markersAt = 0;
        } else if (now > job.until) {
          job = null;
          ctx.hud.toast('The delivery is late. No pay this time.', { tone: 'bad' });
          markersAt = 0;
        }
      }
      if (boostUntil > 0 && now > boostUntil) {
        boostUntil = 0;
        ctx.player.setSpeedFactor('interiors-boost', null);
      }
      bank = Math.min(BANK_CAP, bank + (dt * BANK_PER_MINUTE) / 60);
      if (menuKind && (!current || state.downAt)) closeMenu();
      if (materials && now - prefetchAt > 500) {
        prefetchAt = now;
        for (const place of places) {
          if (rooms.has(place.id) || building.has(place.id)) continue;
          if (Math.hypot(state.x - place.entrance.x, state.z - place.entrance.z) < 30) void roomOf(place);
        }
      }
      updateRemotes();
      garage?.update(dt);
      exterior?.update(dt);
      if (now - tasksAt > 250) {
        tasksAt = now;
        updateTasks(now);
      }
      updateMarkers(now);
    },
    lateUpdate: () => {
      setLights();
      updateBlobs();
    },
    dispose: () => {
      closeMenu();
      if (current) leaveRoomState();
      leaveRoof();
      for (const unsubscribe of unsubscribes) unsubscribe();
      garage?.dispose();
      materials?.dispose();
      for (const room of rooms.values()) room.clerk?.dispose();
      ctx.player.setFrozen('interiors', false);
      ctx.player.setSpeedFactor('interiors-boost', null);
      for (const avatar of ctx.players.avatars()) avatar.visible = true;
      ctx.map.set('interiors', []);
    },
  };
}

export const INTERIOR_SYSTEMS: readonly SystemFactory[] = [createInteriorsSystem];
