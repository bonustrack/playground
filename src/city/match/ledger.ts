import { isBotId } from '../bots/roster';
import type { HitPartName } from '../packets';
import { FREE_RUN, firstSpawn, type MatchConfig } from './rules';

export interface LedgerPlayer {
  id: string;
  slot: number;
  life: number;
  alive: boolean;
  spawnIndex: number;
  diedAt: number;
  spawnedAt: number;
  lastShot: number;
  left: boolean;
  away: boolean;
}

export interface FeedEntry {
  key: number;
  tick: number;
  killer: string | null;
  victim: string;
  weapon: number;
  head: boolean;
}

export interface ScoreRow {
  id: string;
  kills: number;
  deaths: number;
  headshots: number;
  alive: boolean;
  left: boolean;
  away: boolean;
}

export interface HitClaim {
  k: number;
  l: number;
  seq: number;
  w: number;
  to: string;
  tl: number;
  part: HitPartName;
}

export interface DeathClaim {
  k: number;
  l: number;
  by: string;
  bl: number;
  seq: number;
  w: number;
  part: HitPartName | '';
}

export interface SpawnClaim {
  k: number;
  l: number;
  at: number;
}

interface HitRecord {
  k: number;
  w: number;
  part: HitPartName;
}

interface Pending {
  key: string;
  entry: FeedEntry;
  death: DeathClaim;
  until: number;
}

export interface Ledger {
  readonly config: MatchConfig;
  readonly players: ReadonlyMap<string, LedgerPlayer>;
  readonly feed: readonly FeedEntry[];
  readonly endTick: number | null;
  readonly version: number;
  recordHit: (shooter: string, hit: HitClaim) => boolean;
  recordDeath: (victim: string, death: DeathClaim) => boolean;
  recordSpawn: (id: string, spawn: SpawnClaim, spawnCount: number) => boolean;
  markLeft: (id: string) => void;
  setAway: (id: string, away: boolean) => void;
  rows: () => ScoreRow[];
  expire: (now: number) => void;
  subscribe: (listener: () => void) => () => void;
}

const MAX_HITS = 6000;
const MAX_ELIMINATIONS = 4000;
const CREDIT_WAIT_MS = 10_000;
const SPAWN_SLACK_TICKS = 12;
const KILL_WINDOW_TICKS = 120;
const CLOCK_SLACK_TICKS = 15;
const FEED_SIZE = 6;

export function hitKey(shooter: string, shooterLife: number, victim: string, victimLife: number, seq: number): string {
  return `${shooter}:${shooterLife}>${victim}:${victimLife}:${seq}`;
}

export function createLedger(config: MatchConfig, spawnCount: number): Ledger {
  const players = new Map<string, LedgerPlayer>();
  for (const [slot, id] of config.roster.entries()) {
    players.set(id, {
      id,
      slot,
      life: 1,
      alive: true,
      spawnIndex: firstSpawn(config, id, spawnCount),
      diedAt: -Infinity,
      spawnedAt: -FREE_RUN.countdownTicks,
      lastShot: 0,
      left: false,
      away: false,
    });
  }
  const hits = new Map<string, HitRecord>();
  const pending: Pending[] = [];
  const eliminations: FeedEntry[] = [];
  const feed: FeedEntry[] = [];
  const listeners = new Set<() => void>();
  let endTick: number | null = null;
  let version = 0;
  let feedKey = 0;

  const changed = (): void => {
    version += 1;
    for (const listener of [...listeners]) listener();
  };
  const cutoff = (): number => Math.min(config.lengthTicks, endTick ?? Infinity);
  const open = (tick: number): boolean => tick <= cutoff();
  const evidence = (record: HitRecord | undefined, death: DeathClaim): record is HitRecord =>
    record !== undefined && record.w === death.w && death.k - record.k >= -CLOCK_SLACK_TICKS && death.k - record.k <= KILL_WINDOW_TICKS;
  const settleEnd = (): void => {
    const byKiller = new Map<string, number[]>();
    for (const entry of eliminations) {
      if (!entry.killer) continue;
      const list = byKiller.get(entry.killer) ?? [];
      list.push(entry.tick);
      byKiller.set(entry.killer, list);
    }
    let earliest: number | null = null;
    for (const ticks of byKiller.values()) {
      if (ticks.length < config.killLimit) continue;
      ticks.sort((a, b) => a - b);
      const reached = ticks[config.killLimit - 1] ?? Infinity;
      if (earliest === null || reached < earliest) earliest = reached;
    }
    endTick = earliest;
  };
  const credit = (entry: FeedEntry, killer: string, record: HitRecord): void => {
    entry.killer = killer;
    entry.head = record.part === 'head';
    settleEnd();
  };

  return {
    config,
    players,
    feed,
    get endTick() {
      return endTick;
    },
    get version() {
      return version;
    },
    recordHit: (shooter, hit) => {
      const from = players.get(shooter);
      const target = players.get(hit.to);
      if (!from || !target || shooter === hit.to || from.left || hit.k < 0 || !open(hit.k)) return false;
      if (!from.alive || hit.l !== from.life || hit.seq <= from.lastShot || hit.tl > target.life + 1) return false;
      from.lastShot = hit.seq;
      const key = hitKey(shooter, hit.l, hit.to, hit.tl, hit.seq);
      const record: HitRecord = { k: hit.k, w: hit.w, part: hit.part };
      hits.set(key, record);
      if (hits.size > MAX_HITS) {
        const oldest = hits.keys().next();
        if (!oldest.done) hits.delete(oldest.value);
      }
      const waiting = pending.findIndex((item) => item.key === key);
      if (waiting >= 0) {
        const [item] = pending.splice(waiting, 1);
        if (item && evidence(record, item.death)) {
          credit(item.entry, shooter, record);
          changed();
        }
      }
      return true;
    },
    recordDeath: (victim, death) => {
      const player = players.get(victim);
      if (!player || !player.alive || death.l !== player.life || death.k < player.spawnedAt || death.k < 0 || !open(death.k)) return false;
      player.alive = false;
      player.diedAt = death.k;
      const entry: FeedEntry = { key: ++feedKey, tick: death.k, killer: null, victim, weapon: death.w, head: false };
      eliminations.push(entry);
      if (eliminations.length > MAX_ELIMINATIONS) eliminations.shift();
      feed.push(entry);
      while (feed.length > FEED_SIZE) feed.shift();
      if (death.by && death.by !== victim && players.has(death.by)) {
        const key = hitKey(death.by, death.bl, victim, death.l, death.seq);
        const record = hits.get(key);
        if (evidence(record, death)) credit(entry, death.by, record);
        else if (!record) pending.push({ key, entry, death, until: performance.now() + CREDIT_WAIT_MS });
      }
      changed();
      return true;
    },
    recordSpawn: (id, spawn, count) => {
      const player = players.get(id);
      if (!player || player.left || spawn.at >= count || !open(spawn.k)) return false;
      if (player.alive || spawn.l !== player.life + 1 || spawn.k < player.diedAt + FREE_RUN.respawnTicks - SPAWN_SLACK_TICKS) return false;
      player.life = spawn.l;
      player.alive = true;
      player.spawnIndex = spawn.at;
      player.spawnedAt = spawn.k;
      player.lastShot = 0;
      changed();
      return true;
    },
    markLeft: (id) => {
      const player = players.get(id);
      if (!player || player.left) return;
      player.left = true;
      player.alive = false;
      changed();
    },
    setAway: (id, away) => {
      const player = players.get(id);
      if (!player || player.away === away) return;
      player.away = away;
      changed();
    },
    rows: () => {
      const limit = cutoff();
      const counts = new Map<string, { kills: number; deaths: number; headshots: number }>();
      for (const id of players.keys()) counts.set(id, { kills: 0, deaths: 0, headshots: 0 });
      for (const entry of eliminations) {
        if (entry.tick > limit) continue;
        const victim = counts.get(entry.victim);
        if (victim) victim.deaths += 1;
        const killer = entry.killer ? counts.get(entry.killer) : undefined;
        if (!killer) continue;
        killer.kills += 1;
        if (entry.head) killer.headshots += 1;
      }
      return [...players.values()]
        .filter((player) => !player.left || !isBotId(player.id))
        .map((player) => ({ id: player.id, alive: player.alive, left: player.left, away: player.away, kills: 0, deaths: 0, headshots: 0, ...counts.get(player.id) }))
        .sort((a, b) => b.kills - a.kills || a.deaths - b.deaths || (players.get(a.id)?.slot ?? 0) - (players.get(b.id)?.slot ?? 0));
    },
    expire: (now) => {
      for (let index = pending.length - 1; index >= 0; index--) if ((pending[index]?.until ?? 0) < now) pending.splice(index, 1);
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
