import { DIFFICULTIES, isBotId, newBot, PHONE_LIMIT, type Bot, type Difficulty } from '../bots/roster';
import { createStore, type Store } from '../core/store';
import { createNet, type Net } from '../net/net';
import { isCharacterId, MAX_ROSTER, type CharacterId, type CityConfig, type CityGo, type CityLobby, type CityPacket } from '../packets';
import { hashText } from '../sim/random';
import { TICK_MS } from '../sim/tick';
import { SALTWORKS } from '../world/saltworks';
import { createLedger, type HitClaim, type Ledger } from './ledger';
import { canMove, FREE_RUN, type MatchConfig, type MatchPhase } from './rules';

export interface Person {
  id: string;
  name: string;
  color: string;
}

export interface Member extends Person {
  bots: Bot[];
  compact: boolean;
  ready: boolean;
  character: CharacterId;
  match: string;
  loaded: string;
  seenAt: number;
  me: boolean;
}

export interface SessionState {
  discovering: boolean;
  phase: MatchPhase;
  members: Member[];
  bots: Bot[];
  botsLeft: boolean;
  host: string;
  config: MatchConfig | null;
  roster: readonly string[];
  startAt: number | null;
  busy: string[];
  character: CharacterId;
  notice: string;
  results: { botsLeft: boolean; rows: ReturnType<Ledger['rows']>; names: Record<string, Person> } | null;
}

export interface Session {
  readonly net: Net;
  readonly myId: string;
  readonly store: Store<SessionState>;
  ledger: () => Ledger | null;
  person: (id: string) => Person;
  addBot: (difficulty?: Difficulty) => string | null;
  removeBot: (id: string) => boolean;
  setDifficulty: (id: string, difficulty: Difficulty) => boolean;
  setReady: (ready: boolean) => void;
  setCharacter: (character: CharacterId) => void;
  start: () => void;
  reportLoaded: () => void;
  matchTick: (now: number) => number;
  onHit: (listener: (shooter: string, hit: HitClaim, origin: readonly [number, number, number], direction: readonly [number, number, number]) => void) => () => void;
  endTick: () => number;
  advance: (now: number) => void;
  clockReady: () => boolean;
  ping: () => number | null;
  backToLobby: () => void;
  dispose: () => void;
}

const BEACON_MS = 2000;
const FORGET_MS = 7000;
const DISCOVERY_MS = 900;
const SYNC_BURST = 5;
const COUNTDOWN_MS = 3000;
const MAX_START_DELAY_MS = 10_000;
const SILENT_MS = 6000;
const FUTURE_TICKS = 30;
const MAX_CLOCK_STEP_MS = 20;
const MAX_PINGS = 8;
const CHARACTER_KEY = 'playground.city.character';

function rememberCharacter(value: CharacterId): void {
  try {
    sessionStorage.setItem(CHARACTER_KEY, value);
  } catch {
    return;
  }
}

function storedCharacter(): CharacterId {
  try {
    const value = sessionStorage.getItem(CHARACTER_KEY);
    return isCharacterId(value) ? value : 'breakwater';
  } catch {
    return 'breakwater';
  }
}

function devLength(): number | null {
  if (!import.meta.env.DEV) return null;
  const seconds = (window as unknown as { __cityMatchSeconds?: unknown }).__cityMatchSeconds;
  return typeof seconds === 'number' && seconds >= 5 && seconds <= 240 ? Math.round(seconds * 60) : null;
}

function matchId(): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let id = '';
  for (let index = 0; index < 8; index++) id += alphabet[Math.floor(Math.random() * alphabet.length)] ?? 'a';
  return id;
}

export function createSession(options: {
  compact: boolean;
  me: () => Person;
  send: (packet: CityPacket) => void;
  subscribe: (listener: (packet: CityPacket) => void) => () => void;
}): Session {
  const myId = options.me().id;
  const { compact } = options;
  let owned: Bot[] = [];
  const net = createNet({
    myId,
    send: options.send,
    subscribe: options.subscribe,
    ownsBot: (sender, bot, match) => {
      const config = ledger?.config;
      return config?.host === sender && config.match === match && config.bots.some((b) => b.id === bot && b.owner === sender) && !ledger?.players.get(bot)?.left;
    },
  });
  const members = new Map<string, Member>();
  const heard = new Map<string, number>();
  const store = createStore<SessionState>({
    discovering: true,
    phase: 'lobby',
    members: [],
    bots: [],
    botsLeft: false,
    host: myId,
    config: null,
    roster: [],
    startAt: null,
    busy: [],
    character: storedCharacter(),
    notice: '',
    results: null,
  });
  const names = new Map<string, Person>();
  let ready = false;
  let character = store.get().character;
  let loaded = '';
  let ledger: Ledger | null = null;
  let offset = 0;
  let bestRtt = Infinity;
  let synced = false;
  let loadTimer = 0;
  const pings = new Set<number>();
  const hitListeners = new Set<Parameters<Session['onHit']>[0]>();
  const timers = new Set<number>();
  const unsubscribes: (() => void)[] = [];

  const later = (ms: number, run: () => void): void => {
    const timer = window.setTimeout(() => {
      timers.delete(timer);
      run();
    }, ms);
    timers.add(timer);
  };

  const meMember = (): Member => {
    const me = options.me();
    const state = store.get();
    return { ...me, id: myId, bots: owned, compact, ready, character, match: state.config && state.phase !== 'lobby' ? state.config.match : '', loaded, seenAt: performance.now(), me: true };
  };

  const person = (id: string): Person => {
    if (id === myId) {
      const me = options.me();
      return { id, name: me.name, color: me.color };
    }
    return names.get(id) ?? { id, name: 'Player', color: '#8a8f98' };
  };

  const refresh = (): void => {
    const now = performance.now();
    for (const [id, member] of members) {
      if (now - member.seenAt <= FORGET_MS) continue;
      members.delete(id);
      if (store.get().roster.includes(id)) continue;
      names.delete(id);
      heard.delete(id);
      net.forget(id);
    }
    const list = [meMember(), ...members.values()];
    const idle = list.filter((member) => member.match === '');
    const host = idle.map((member) => member.id).sort()[0] ?? myId;
    const state = store.get();
    const limit = Math.max(0, MAX_ROSTER - idle.length);
    if (state.phase === 'lobby') owned = host === myId ? owned.slice(0, limit) : [];
    const bots = host === myId ? owned : (members.get(host)?.bots ?? []).slice(0, limit);
    const busy = state.phase === 'lobby' ? [...members.values()].filter((member) => member.match !== '').map((member) => member.id) : [];
    store.patch({
      members: list.sort((a, b) => (a.me ? -1 : b.me ? 1 : a.name.localeCompare(b.name) || a.id.localeCompare(b.id))),
      host,
      ...(state.phase === 'lobby' ? { bots } : {}),
      busy,
    });
  };

  const beacon = (ask = false): void => {
    const me = meMember();
    net.send({ t: 'lobby', compact, ...(me.match === '' && owned.length ? { bots: owned } : {}), name: me.name.slice(0, 28), color: /^#[0-9a-f]{6}$/i.test(me.color) ? me.color : '#8a8f98', ready, m: me.match, loaded, ch: character, ...(ask ? { ask: 1 as const } : {}) });
  };

  let pendingBots = false;
  const editBots = (next: Bot[]): boolean => {
    const state = store.get();
    if (state.discovering || state.phase !== 'lobby' || state.host !== myId) return false;
    if ((compact && next.length > PHONE_LIMIT) || next.length + state.members.filter((member) => !member.match).length > MAX_ROSTER) return false;
    owned = next;
    refresh();
    if (!pendingBots) {
      pendingBots = true;
      later(250, () => {
        pendingBots = false;
        if (store.get().phase === 'lobby') beacon();
      });
    }
    return true;
  };

  const setPhase = (phase: MatchPhase): void => {
    const current = store.get().phase;
    if (!canMove(current, phase)) return;
    store.patch({ phase });
  };

  const resetToLobby = (notice = ''): void => {
    window.clearTimeout(loadTimer);
    const state = store.get();
    const results =
      ledger && (state.phase === 'ended' || state.phase === 'live')
        ? { botsLeft: state.botsLeft, rows: ledger.rows(), names: Object.fromEntries(ledger.rows().map((row) => [row.id, person(row.id)])) }
        : state.results;
    ledger = null;
    ready = false;
    loaded = '';
    synced = false;
    bestRtt = Infinity;
    offset = 0;
    store.patch({ phase: 'lobby', botsLeft: false, config: null, roster: [], startAt: null, notice, results });
    refresh();
    beacon();
  };

  const syncNow = (): void => {
    const config = store.get().config;
    if (!config || config.host === myId) return;
    const q = performance.now();
    if (!net.send({ t: 'sync', to: config.host, q })) return;
    pings.add(q);
    if (pings.size > MAX_PINGS) pings.delete(pings.values().next().value ?? q);
  };
  const tickNow = (): number => {
    const startAt = store.get().startAt;
    return startAt === null ? -Infinity : Math.floor((performance.now() + offset - startAt) / TICK_MS);
  };

  const acceptConfig = (packet: CityConfig): void => {
    refresh();
    const state = store.get();
    const sorted = [...packet.roster].sort();
    const canonical = sorted.every((id, index) => id === packet.roster[index]);
    if ((packet.compact ?? false) !== members.get(packet.id)?.compact) return;
    const known = packet.roster.every((id) => isBotId(id) || id === myId || (members.get(id)?.ready === true && members.get(id)?.match === ''));
    if (packet.id !== state.host || sorted[0] !== packet.id || !canonical || !known || !packet.roster.includes(myId)) return;
    if (state.phase !== 'lobby' || !ready || packet.kills !== FREE_RUN.killLimit || packet.length > FREE_RUN.lengthTicks) return;
    const config: MatchConfig = {
      match: packet.m,
      host: packet.id,
      bots: packet.bots ?? [],
      mode: 'free',
      map: 'saltworks',
      roster: packet.roster,
      looks: Object.fromEntries(packet.roster.map((id, index) => [id, packet.looks[index] ?? 'breakwater'])),
      seed: packet.seed,
      lengthTicks: packet.length,
      killLimit: packet.kills,
    };
    lockConfig(config);
  };

  const lockConfig = (config: MatchConfig): void => {
    for (const bot of config.bots) names.set(bot.id, { id: bot.id, name: `${bot.name} · Bot`, color: bot.look === 'breakwater' ? '#39a6bd' : '#de8549' });
    store.patch({ config, bots: [...config.bots], roster: config.roster, notice: '', phase: 'locked' });
    setPhase('loading');
    pings.clear();
    synced = config.host === myId;
    for (let index = 0; index < SYNC_BURST; index++) later(index * 150, syncNow);
    beacon();
    loadTimer = window.setTimeout(() => {
      if (store.get().phase !== 'loading') return;
      if (config.host === myId && loaded === config.match) sendGo(config);
      else resetToLobby('The match did not start in time.');
    }, FREE_RUN.loadTimeoutMs + (config.host === myId ? 0 : 8000));
  };

  const sendGo = (config: MatchConfig): void => {
    const state = store.get();
    if (state.phase !== 'loading' || state.startAt !== null) return;
    const loadedIds = config.roster.filter((id) => (isBotId(id) || id === myId ? loaded === config.match : members.get(id)?.loaded === config.match));
    if (!loadedIds.includes(myId)) return;
    const now = performance.now();
    const at = now + COUNTDOWN_MS;
    net.send({ t: 'go', m: config.match, at, now, roster: loadedIds });
    beginMatch(config, loadedIds, at);
  };

  const beginMatch = (config: MatchConfig, roster: readonly string[], at: number): void => {
    window.clearTimeout(loadTimer);
    const final = { ...config, roster };
    ledger = createLedger(final, SALTWORKS.spawns.length);
    store.patch({ config: final, roster, startAt: at, phase: 'countdown' });
    beacon();
  };

  const acceptGo = (packet: CityGo): void => {
    const state = store.get();
    const config = state.config;
    if (!config || packet.m !== config.match || packet.id !== config.host || state.phase !== 'loading') return;
    if (!packet.roster.every((id) => config.roster.includes(id)) || packet.at < packet.now || packet.at - packet.now > MAX_START_DELAY_MS) return;
    if (packet.roster[0] !== config.host || config.bots.some((bot) => !packet.roster.includes(bot.id))) return;
    if (packet.roster.some((id, i) => i > 0 && id <= (packet.roster[i - 1] ?? ''))) return;
    if (!packet.roster.includes(myId)) {
      resetToLobby('The match started without you. You can join the next one.');
      return;
    }
    if (!synced) offset = packet.now - performance.now();
    beginMatch(config, packet.roster, packet.at);
  };

  const hostCheckLoaded = (): void => {
    const state = store.get();
    const config = state.config;
    if (!config || config.host !== myId || state.phase !== 'loading') return;
    const all = config.roster.every((id) => (isBotId(id) || id === myId ? loaded === config.match : members.get(id)?.loaded === config.match));
    if (all) sendGo(config);
  };

  const leave = (id: string): void => {
    const state = store.get();
    if (state.phase === 'ended') return;
    ledger?.markLeft(id);
    if (state.config?.host !== id) return;
    if (state.phase === 'loading') {
      resetToLobby('The host left before the match started.');
    } else if (ledger && state.bots.length) {
      for (const bot of state.bots) ledger.markLeft(bot.id);
      store.patch({ botsLeft: true, bots: [], roster: state.roster.filter((member) => !isBotId(member)) });
    }
  };

  unsubscribes.push(
    net.on('lobby', (packet: CityLobby) => {
      const known = members.get(packet.id);
      const member: Member = {
        id: packet.id,
        name: packet.name || 'Player',
        color: packet.color,
        ready: packet.ready,
        compact: packet.compact ?? false,
        bots: packet.bots ?? [],
        match: packet.m,
        loaded: packet.loaded,
        character: packet.ch ?? 'breakwater',
        seenAt: performance.now(),
        me: false,
      };
      members.set(packet.id, member);
      if (ledger && known?.match === ledger.config.match && packet.m !== known.match) leave(packet.id);
      names.set(packet.id, { id: packet.id, name: member.name, color: member.color });
      if (packet.ask || !known) beacon();
      refresh();
      hostCheckLoaded();
    }),
    net.on('cfg', acceptConfig),
    net.on('go', acceptGo),
    net.on('sync', (packet) => {
      if (packet.to !== myId) return;
      const config = store.get().config;
      if (!config) return;
      if (packet.a === undefined) {
        if (config.host === myId && config.roster.includes(packet.id)) net.send({ t: 'sync', to: packet.id, q: packet.q, a: performance.now() });
        return;
      }
      if (packet.id !== config.host || !pings.delete(packet.q)) return;
      const now = performance.now();
      const rtt = now - packet.q;
      if (rtt < 0 || rtt > 5000) return;
      if (rtt <= bestRtt * 1.5 || !synced) {
        const sample = packet.a + rtt / 2 - now;
        const target = synced ? offset + (sample - offset) * (rtt <= bestRtt ? 1 : 0.3) : sample;
        const step = store.get().startAt === null ? Infinity : MAX_CLOCK_STEP_MS;
        offset += Math.max(-step, Math.min(step, target - offset));
        bestRtt = Math.min(bestRtt, rtt);
        synced = true;
      }
    }),
    net.on('bye', (packet) => {
      members.delete(packet.id);
      leave(packet.id);
      refresh();
    }),
    net.onEpoch((id) => {
      if (store.get().roster.includes(id)) leave(id);
    }),
  );
  for (const type of ['lobby', 'st', 'hit', 'die', 'spawn'] as const) {
    unsubscribes.push(
      net.on(type, (packet) => {
        heard.set(packet.id, performance.now());
        ledger?.setAway(packet.id, false);
      }),
    );
  }
  const current = (match: string, tick: number): Ledger | null => (ledger && match === store.get().config?.match && tick <= tickNow() + FUTURE_TICKS ? ledger : null);
  unsubscribes.push(
    net.on('hit', (packet) => {
      const target = current(packet.m, packet.k);
      if (!target?.recordHit(packet.bot ?? packet.id, packet)) return;
      for (const listener of [...hitListeners]) listener(packet.bot ?? packet.id, packet, packet.o, packet.d);
    }),
    net.on('die', (packet) => {
      current(packet.m, packet.k)?.recordDeath(packet.bot ?? packet.id, packet);
    }),
    net.on('spawn', (packet) => {
      current(packet.m, packet.k)?.recordSpawn(packet.bot ?? packet.id, packet, SALTWORKS.spawns.length);
    }),
  );

  const beaconTimer = window.setInterval(() => {
    beacon();
    refresh();
    const state = store.get();
    if (state.config && state.phase !== 'lobby') syncNow();
    if (ledger && state.phase !== 'lobby') {
      const now = performance.now();
      for (const id of state.roster) {
        if (id === myId || isBotId(id) || now - (heard.get(id) ?? 0) <= SILENT_MS) continue;
        if (id === state.config?.host && state.bots.length && !members.has(id)) leave(id);
        else ledger.setAway(id, true);
      }
      ledger.expire(now);
    }
  }, BEACON_MS);
  beacon(true);
  later(DISCOVERY_MS, () => {
    refresh();
    store.patch({ discovering: false });
  });

  return {
    net,
    myId,
    store,
    ledger: () => ledger,
    person,
    addBot: (difficulty = 'Normal') => {
      const bot = newBot(myId, owned, difficulty);
      return bot && editBots([...owned, bot]) ? bot.id : null;
    },
    removeBot: (id) => owned.some((bot) => bot.id === id) && editBots(owned.filter((bot) => bot.id !== id)),
    setDifficulty: (id, difficulty) =>
      DIFFICULTIES.includes(difficulty) && owned.some((bot) => bot.id === id) && editBots(owned.map((bot) => (bot.id === id ? { ...bot, difficulty } : bot))),
    setReady: (next) => {
      ready = next;
      beacon();
      refresh();
    },
    setCharacter: (next) => {
      if (next === character) return;
      character = next;
      rememberCharacter(next);
      store.patch({ character: next });
      beacon();
      refresh();
    },
    start: () => {
      const state = store.get();
      if (state.discovering || state.phase !== 'lobby' || state.host !== myId) return;
      const lobby = state.members.filter((member) => member.match === '');
      if (!lobby.every((member) => member.ready)) return;
      const roster = lobby
        .map((member) => member.id)
        .sort()
        .slice(0, MAX_ROSTER);
      if (roster[0] !== myId || roster.length + owned.length > MAX_ROSTER) return;
      roster.push(...owned.map((bot) => bot.id).sort());
      const config: MatchConfig = {
        match: matchId(),
        host: myId,
        bots: owned,
        mode: 'free',
        map: 'saltworks',
        roster,
        looks: Object.fromEntries(roster.map((id) => [id, id === myId ? character : (owned.find((bot) => bot.id === id)?.look ?? members.get(id)?.character ?? 'breakwater')])),
        seed: hashText(`${myId}:${performance.now()}`),
        lengthTicks: devLength() ?? FREE_RUN.lengthTicks,
        killLimit: FREE_RUN.killLimit,
      };
      const sent = net.send({ t: 'cfg', compact, bots: owned, m: config.match, mode: 'free', map: 'saltworks', roster: [...roster], looks: roster.map((id) => config.looks[id] ?? 'breakwater'), seed: config.seed, length: config.lengthTicks, kills: config.killLimit });
      if (sent) lockConfig(config);
    },
    reportLoaded: () => {
      const config = store.get().config;
      if (!config) return;
      loaded = config.match;
      beacon();
      hostCheckLoaded();
    },
    matchTick: (now) => {
      const startAt = store.get().startAt;
      if (startAt === null) return -Infinity;
      return (now + offset - startAt) / TICK_MS;
    },
    onHit: (listener) => {
      hitListeners.add(listener);
      return () => {
        hitListeners.delete(listener);
      };
    },
    endTick: () => {
      const config = store.get().config;
      const limit = ledger?.endTick;
      return Math.min(config?.lengthTicks ?? Infinity, limit ?? Infinity);
    },
    advance: (now) => {
      const state = store.get();
      if (state.startAt === null || !state.config) return;
      const tick = Math.floor((now + offset - state.startAt) / TICK_MS);
      const end = Math.min(state.config.lengthTicks, ledger?.endTick ?? Infinity);
      if (state.phase === 'countdown' && tick >= 0) setPhase('live');
      if (store.get().phase === 'live' && tick >= end) setPhase('ended');
      if (store.get().phase === 'ended' && tick >= end + FREE_RUN.resultsTicks) resetToLobby();
    },
    clockReady: () => synced,
    ping: () => (Number.isFinite(bestRtt) ? Math.round(bestRtt) : null),
    backToLobby: () => {
      resetToLobby();
    },
    dispose: () => {
      window.clearInterval(beaconTimer);
      window.clearTimeout(loadTimer);
      for (const timer of timers) window.clearTimeout(timer);
      timers.clear();
      net.send({ t: 'bye' });
      for (const unsubscribe of unsubscribes) unsubscribe();
      hitListeners.clear();
      net.dispose();
    },
  };
}
