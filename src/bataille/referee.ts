import type { JsonValue } from '../activities/types';
import { BOT_PROFILES, botFlipDelay, botReaction } from './bots';
import {
  award,
  AWAY_MS,
  bindSeat,
  canPlay,
  canSlap,
  CLAIM_BUDGET_MS,
  CLAIM_MS,
  collectMs,
  commitOf,
  DEAL_MS,
  flip,
  forfeit,
  MIN_REACTION_MS,
  penalize,
  pidHash,
  setAway,
  slapRule,
  slapRuleAt,
  startPlay,
  THROW_MS,
  toReveal,
  TURN_MS,
  type Deal,
  type Game,
  type SlapRule,
} from './rules';

const TICK_MS = 250;
const PING_MS = 1000;
export const QUIET_MS = 3000;
const COMMIT_MS = 6000;
const REVEAL_MS = 8000;
const MAX_WINDOW_MS = 1500;
const UNKNOWN_RTT_MS = 300;
const RENDER_MS = 80;
const SLACK_MS = 80;
const MAX_SLACK_MS = 400;
const LOCAL_SLACK_MS = 60;
const MAX_LAG_MS = 2000;
const BOT_WAIT_MS = 300;
const RTT_SAMPLES = 5;
const LAG_SAMPLES = 6;
const TAKEOVER_GRACE_MS = 400;
const MAX_EARLY = 16;
const HEX64 = /^[0-9a-f]{64}$/;

export interface RefereeIO {
  me: string;
  now: () => number;
  schedule: (ms: number, run: () => void) => () => void;
  publish: (game: Game) => void;
  send: (body: JsonValue, to: string) => void;
  broadcast: (body: JsonValue) => void;
  present: (sid: string) => boolean;
  random: () => number;
  speed: () => number;
  rig: () => Deal | null;
}

interface SlapWindow {
  k: number;
  why: SlapRule;
  claims: Map<number, { r: number; at: number }>;
  opened: number;
}

interface EarlyClaim {
  seat: number;
  k: number;
  r: number;
}

interface HeldFlip {
  seat: number;
  k: number;
  d: number;
  auto: boolean;
  slappable: boolean;
  at: number;
  deadline: number;
}

interface BotPlan {
  gid: string;
  k: number;
  list: { seat: number; r: number }[];
  start: number | null;
  fallback: number;
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const num = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

export class Referee {
  private game: Game;
  private commits = new Map<number, string>();
  private reveals = new Map<number, string>();
  private window: SlapWindow | null = null;
  private held: HeldFlip | null = null;
  private early: EarlyClaim[] = [];
  private judged = new Set<string>();
  private topAt = 0;
  private resumeAt = 0;
  private phaseSince = 0;
  private phaseKey = '';
  private lastPing = 0;
  private pingId = 0;
  private rtt = new Map<string, number[]>();
  private lags = new Map<string, number[]>();
  private seen = new Map<number, Map<number, number>>();
  private shownTop: { gid: string; k: number; at: number } | null = null;
  private heard = new Map<string, number>();
  private bots: BotPlan | null = null;
  private awaySince = new Map<number, number>();
  private timers = new Map<string, () => void>();
  private botTimers: (() => void)[] = [];
  private turnKey = '';
  private stopTick: () => void;
  private disposed = false;

  constructor(
    private readonly io: RefereeIO,
    game: Game,
  ) {
    this.game = game;
    this.adopt(game);
    const loop = (): void => {
      this.tick();
      this.stopTick = this.io.schedule(TICK_MS, loop);
    };
    this.stopTick = this.io.schedule(TICK_MS, loop);
  }

  get current(): Game {
    return this.game;
  }

  windowMs(): number {
    let worst = LOCAL_SLACK_MS;
    this.game.seats.forEach((seat, index) => {
      if (seat.b !== 0 || !seat.sid || seat.sid === this.io.me || !this.io.present(seat.sid) || !canSlap(this.game, index)) return;
      worst = Math.max(worst, this.expectLag(seat.sid) - this.expectLag(this.io.me) + this.slack(seat.sid));
    });
    return Math.min(MAX_WINDOW_MS, Math.round(worst));
  }

  quiet(): number[] {
    const now = this.io.now();
    const game = this.game;
    const quiet: number[] = [];
    game.seats.forEach((seat, index) => {
      if (seat.b !== 0 || !seat.sid || seat.sid === this.io.me || game.out.includes(index) || !this.io.present(seat.sid)) return;
      if (now - (this.heard.get(seat.sid) ?? now) > QUIET_MS) quiet.push(index);
    });
    return quiet;
  }

  shown(k: number): void {
    if (this.disposed) return;
    const now = this.io.now();
    this.shownTop = { gid: this.game.id, k, at: now };
    const seat = this.game.seats.findIndex((entry) => entry.b === 0 && entry.sid === this.io.me);
    if (seat >= 0) this.see(seat, k, now);
    this.startBots(k, now);
  }

  rttOf(sid: string): number | null {
    const samples = this.rtt.get(sid) ?? [];
    return samples.length > 0 ? Math.max(...samples) : null;
  }

  dispose(): void {
    this.disposed = true;
    this.stopTick();
    for (const cancel of this.timers.values()) cancel();
    this.timers.clear();
    this.cancelBots();
  }

  handOff(to: string): void {
    if (this.disposed) return;
    this.io.publish({ ...this.game, ref: to });
    this.dispose();
  }

  sync(game: Game): void {
    if (this.disposed) return;
    const mine = this.game;
    if (game.id !== mine.id) {
      if (game.phase === 'commit' || mine.phase === 'over') this.adopt(game);
      else this.restate(game.seq);
    } else if (game.seq > mine.seq) this.restate(game.seq);
    this.progress();
  }

  message(body: JsonValue, from: string): void {
    if (!isObject(body) || this.disposed) return;
    const game = this.game;
    this.heard.set(from, this.io.now());
    if (body.t === 'pong' && num(body.a)) {
      const sample = this.io.now() - body.a;
      if (sample >= 0 && sample < 10_000) this.rtt.set(from, [...(this.rtt.get(from) ?? []), sample].slice(-RTT_SAMPLES));
      return;
    }
    if (body.g !== game.id) return;
    if (body.t === 'claim' && typeof body.pid === 'string' && body.pid.length <= 64) {
      const hash = pidHash(body.pid);
      const seat = game.seats.findIndex((entry) => entry.p === hash);
      if (seat >= 0 && game.seats[seat]?.sid !== from) this.apply(bindSeat(game, seat, from));
      return;
    }
    const seat = game.seats.findIndex((entry) => entry.b === 0 && entry.sid === from);
    if (seat < 0) return;
    if (body.t === 'commit' && typeof body.c === 'string' && HEX64.test(body.c)) this.commit(seat, body.c);
    else if (body.t === 'reveal' && typeof body.r === 'string' && HEX64.test(body.r)) this.reveal(seat, body.r);
    else if (body.t === 'flip' && num(body.n) && num(body.k) && num(body.d)) this.flip(seat, body.n, body.k, body.d);
    else if (body.t === 'slap' && body.s === seat && num(body.k) && num(body.r)) this.slap(seat, body.k, body.r);
    else if (body.t === 'seen' && num(body.k)) this.see(seat, body.k, this.io.now());
    else if (body.t === 'quit') this.apply(forfeit(game, seat, Date.now()));
  }

  slap(seat: number, k: number, r: number): void {
    const game = this.game;
    if (this.disposed || game.phase !== 'play' || !canSlap(game, seat)) return;
    if (this.held && k === game.n + 1) {
      if (this.early.length < MAX_EARLY) this.early.push({ seat, k, r });
      return;
    }
    const key = `${game.id}:${seat}:${k}`;
    if (game.pile.length === 0 && k === game.n && r >= MIN_REACTION_MS && !this.judged.has(key) && this.wonOn(k)) {
      this.judged.add(key);
      this.tellLate(seat, k, 'claim');
      return;
    }
    if (game.pile.length === 0 || k < game.k0 || k > game.n) return;
    if (this.judged.has(key)) return;
    this.judged.add(key);
    const why = slapRuleAt(game, k);
    if (!why || r < MIN_REACTION_MS) {
      this.apply(penalize(game, seat, Date.now()));
      return;
    }
    if (k < game.n || (game.cl && r >= CLAIM_BUDGET_MS)) {
      this.tellLate(seat, k, k < game.n ? 'cover' : 'claim');
      return;
    }
    const now = this.io.now();
    if (!this.window || this.window.k !== k) this.window = { k, why, claims: new Map(), opened: now };
    this.window.claims.set(seat, { r, at: now });
    this.reschedule();
  }

  flip(seat: number, n: number, k: number, d: number, auto = false): void {
    const game = this.game;
    if (this.disposed || game.phase !== 'play' || game.cl || game.turn !== seat || n !== game.n + 1 || !canPlay(game, seat) || this.held)
      return;
    const now = this.io.now();
    const top = game.pile.length > 0 ? game.n : -1;
    const slappable = top >= 0 && slapRuleAt(game, top) !== null;
    if (!this.window && !slappable && now >= this.resumeAt) {
      this.applyFlip(seat, auto);
      return;
    }
    this.held = { seat, k: top, d: k === top ? Math.max(0, d) : 0, auto, slappable, at: now, deadline: now };
    this.reschedule();
  }

  tick(): void {
    if (this.disposed) return;
    const now = this.io.now();
    this.progress();
    const game = this.game;
    if (game.phase !== 'play') return;
    for (const seat of game.seats) if (seat.b === 0 && seat.sid && !this.heard.has(seat.sid)) this.heard.set(seat.sid, now);
    if (now - this.lastPing >= PING_MS) {
      this.lastPing = now;
      this.pingId += 1;
      this.io.broadcast({ t: 'ping', i: this.pingId, a: now, q: this.quiet() });
    }
    const away: number[] = [];
    let next = game;
    game.seats.forEach((seat, index) => {
      if (seat.b !== 0 || next.out.includes(index)) {
        this.awaySince.delete(index);
        return;
      }
      if (seat.sid && (seat.sid === this.io.me || this.io.present(seat.sid))) {
        this.awaySince.delete(index);
        return;
      }
      const since = this.awaySince.get(index) ?? now;
      this.awaySince.set(index, since);
      if (now - since > AWAY_MS) next = forfeit(next, index, Date.now());
      else away.push(index);
    });
    if (next.phase === 'play') next = setAway(next, away, Date.now());
    if (next !== game) this.apply(next);
  }

  private see(seat: number, k: number, at: number): void {
    const game = this.game;
    if (game.phase !== 'play' || k < game.n || k > game.n + 1) return;
    const seen = this.seen.get(k) ?? new Map<number, number>();
    if (seen.has(seat)) return;
    seen.set(seat, at);
    this.seen.set(k, seen);
    const sid = game.seats[seat]?.sid;
    const lag = at - this.topAt;
    if (sid && k === game.n && game.k0 <= k && lag >= 0 && lag < MAX_LAG_MS)
      this.lags.set(sid, [...(this.lags.get(sid) ?? []), lag].slice(-LAG_SAMPLES));
    this.reschedule();
  }

  private expectLag(sid: string): number {
    const lags = this.lags.get(sid) ?? [];
    if (lags.length > 0) return Math.max(...lags);
    const trip = sid === this.io.me ? 0 : (this.rttOf(sid) ?? UNKNOWN_RTT_MS);
    return trip + THROW_MS / this.io.speed() + RENDER_MS;
  }

  private slack(sid: string): number {
    if (sid === this.io.me) return LOCAL_SLACK_MS;
    const samples = this.rtt.get(sid) ?? [];
    const spread = samples.length > 1 ? Math.max(...samples) - Math.min(...samples) : 0;
    return Math.min(MAX_SLACK_MS, SLACK_MS + spread);
  }

  private latest(k: number, r: number, skip: number): number {
    const game = this.game;
    const seen = this.seen.get(k);
    const plan = this.bots?.k === k && this.bots.gid === game.id ? this.bots : null;
    let latest = Number.NEGATIVE_INFINITY;
    game.seats.forEach((seat, index) => {
      if (index === skip || this.judged.has(`${game.id}:${index}:${k}`) || !canSlap(game, index)) return;
      if (seat.b !== 0) {
        const bot = plan?.list.find((entry) => entry.seat === index);
        if (plan && bot && bot.r < r) latest = Math.max(latest, (plan.start ?? plan.fallback) + bot.r / this.io.speed() + 1);
        return;
      }
      if (!seat.sid || (seat.sid !== this.io.me && !this.io.present(seat.sid))) return;
      const at = seen?.get(index) ?? this.topAt + this.expectLag(seat.sid);
      latest = Math.max(latest, at + r + this.slack(seat.sid));
    });
    return latest;
  }

  private wonOn(k: number): boolean {
    const won = this.game.log.findLast((event) => event.k === 'w');
    if (won?.k !== 'w') return false;
    const start = this.game.k0 - won.c.length;
    return k >= start && slapRule(won.c.slice(0, k - start + 1), this.game.cfg) !== null;
  }

  private windowEnd(slapWindow: SlapWindow): number {
    const held = this.held?.k === slapWindow.k ? this.held : null;
    const best = Math.min(...[...slapWindow.claims.values()].map((claim) => claim.r));
    const r = Math.min(best, held ? held.d + THROW_MS : Number.POSITIVE_INFINITY);
    return Math.min(slapWindow.opened + MAX_WINDOW_MS, this.latest(slapWindow.k, r, held ? held.seat : -1));
  }

  private heldEnd(held: HeldFlip): number {
    const waitFor = held.slappable ? this.latest(held.k, held.d + THROW_MS, held.seat) : Number.NEGATIVE_INFINITY;
    return Math.max(this.resumeAt, Math.min(held.at + MAX_WINDOW_MS, waitFor));
  }

  private claimEnd(): number {
    const game = this.game;
    const speed = this.io.speed();
    const beat = this.topAt + CLAIM_MS / speed;
    const budget = slapRuleAt(game, game.n) ? CLAIM_BUDGET_MS : CLAIM_BUDGET_MS / speed;
    return Math.max(this.resumeAt, beat, Math.min(beat + MAX_WINDOW_MS, this.latest(game.n, budget, -1)));
  }

  private reschedule(): void {
    if (this.disposed) return;
    const now = this.io.now();
    const slapWindow = this.window;
    if (slapWindow) {
      this.cancel('held');
      this.later('window', this.windowEnd(slapWindow) - now, () => {
        this.resolve();
      });
    } else if (this.held) {
      this.held.deadline = this.heldEnd(this.held);
      this.later('held', this.held.deadline - now, () => {
        this.release();
      });
    }
    if (this.game.cl && this.timers.has('claim'))
      this.later('claim', this.claimEnd() - now, () => {
        this.collect();
      });
  }

  private tellLate(seat: number, k: number, why: 'cover' | 'claim'): void {
    const sid = this.game.seats[seat]?.sid;
    if (sid && this.game.seats[seat]?.b === 0) this.io.send({ t: 'late', g: this.game.id, k, why }, sid);
  }

  private commit(seat: number, commit: string): void {
    if (this.game.phase !== 'commit') return;
    this.commits.set(seat, commit);
    this.progress();
  }

  private reveal(seat: number, seed: string): void {
    const game = this.game;
    if (game.phase !== 'reveal' || game.cm[seat] !== commitOf(game.id, seat, seed)) return;
    this.reveals.set(seat, seed);
    this.progress();
  }

  private restate(seen: number): void {
    this.apply({ ...this.game, seq: Math.max(this.game.seq, seen) + 1 });
  }

  private adopt(game: Game): void {
    for (const cancel of this.timers.values()) cancel();
    this.timers.clear();
    this.cancelBots();
    this.window = null;
    this.held = null;
    this.early = [];
    this.turnKey = '';
    if (game.id !== this.game.id) {
      this.judged.clear();
      this.awaySince.clear();
      this.commits.clear();
      this.reveals.clear();
      this.seen.clear();
    }
    const now = this.io.now();
    this.topAt = now - THROW_MS;
    this.resumeAt = now + TAKEOVER_GRACE_MS;
    this.game = game;
    if (game.ref !== this.io.me) this.apply({ ...game, ref: this.io.me });
    else this.after(false, false);
  }

  private progress(): void {
    const game = this.game;
    if (game.phase !== 'commit' && game.phase !== 'reveal') return;
    const now = this.io.now();
    const key = `${game.id}:${game.phase}`;
    if (this.phaseKey !== key) {
      this.phaseKey = key;
      this.phaseSince = now;
    }
    const waited = now - this.phaseSince;
    if (game.phase === 'commit') {
      const waiting = game.seats.some(
        (seat, index) =>
          seat.b === 0 && !this.commits.has(index) && seat.sid !== null && (seat.sid === this.io.me || this.io.present(seat.sid)),
      );
      if (!waiting || waited > COMMIT_MS)
        this.apply(
          toReveal(
            game,
            game.seats.map((_, index) => this.commits.get(index) ?? null),
          ),
        );
      return;
    }
    const reveals = game.seats.map((_, index) => this.reveals.get(index) ?? null);
    const missing = game.cm.some((commit, index) => commit !== null && reveals[index] === null);
    if (missing && waited <= REVEAL_MS) return;
    const rigged = this.io.rig();
    const dealt = startPlay(game, reveals, Date.now(), rigged && rigged.stacks.length === game.seats.length ? rigged : null);
    this.resumeAt = now + DEAL_MS / this.io.speed();
    this.apply(dealt);
  }

  private apply(next: Game, flipped = false): void {
    if (this.disposed) return;
    const before = this.game;
    const game = next.ref === this.io.me ? next : { ...next, ref: this.io.me };
    this.game = game;
    this.io.publish(game);
    const awarded = game.k0 > before.k0 && game.id === before.id;
    if (awarded) {
      const won = game.log.findLast((event) => event.k === 'w');
      this.resumeAt = this.io.now() + collectMs(won?.k === 'w' ? won.how : 'slap') / this.io.speed();
      this.held = null;
      this.early = [];
      this.cancel('held');
      this.cancel('claim');
      this.cancelBots();
    }
    this.after(flipped, awarded);
  }

  private after(flipped: boolean, awarded: boolean): void {
    const game = this.game;
    if (game.phase !== 'play') {
      this.cancel('turn');
      this.cancel('claim');
      return;
    }
    if (flipped) {
      this.topAt = this.io.now();
      for (const k of this.seen.keys()) if (k < game.n) this.seen.delete(k);
      this.planBots();
    }
    if (awarded || (game.cl === null && this.timers.has('claim'))) this.cancel('claim');
    if (game.cl && !this.timers.has('claim'))
      this.later('claim', this.claimEnd() - this.io.now(), () => {
        this.collect();
      });
    this.planTurn();
  }

  private applyFlip(seat: number, auto: boolean): void {
    const next = flip(this.game, seat, Date.now(), auto);
    const early = this.early;
    this.early = [];
    if (!next) return;
    this.apply(next, true);
    for (const claim of early) if (claim.k === this.game.n) this.slap(claim.seat, claim.k, claim.r);
  }

  private release(): void {
    const held = this.held;
    if (!held || this.window) return;
    this.held = null;
    if (this.game.turn === held.seat && (this.game.pile.length === 0 ? held.k === -1 : held.k === this.game.n))
      this.applyFlip(held.seat, held.auto);
    else this.early = [];
  }

  private resolve(): void {
    const slapWindow = this.window;
    this.window = null;
    this.cancel('window');
    if (!slapWindow) return;
    const game = this.game;
    const cover = this.held && this.held.k === slapWindow.k ? this.held.d + THROW_MS : Number.POSITIVE_INFINITY;
    const claims = [...slapWindow.claims.entries()].map(([seat, claim]) => ({ seat, ...claim })).sort((a, b) => a.r - b.r || a.at - b.at);
    const valid = claims.filter((claim) => claim.r < cover && canSlap(game, claim.seat));
    const winner = valid[0];
    if (winner && game.n === slapWindow.k && game.k0 <= slapWindow.k) {
      this.held = null;
      this.cancel('held');
      const listed = claims.map((claim): [number, number] => [claim.seat, Math.round(claim.r)]);
      this.apply(award(game, winner.seat, { how: 'slap', why: slapWindow.why, r: Math.round(winner.r), claims: listed }, Date.now()));
      return;
    }
    for (const claim of claims) if (claim.r >= cover) this.tellLate(claim.seat, slapWindow.k, 'cover');
    if (this.held) {
      this.reschedule();
      return;
    }
    if (game.cl && !this.timers.has('claim')) this.collect();
  }

  private collect(): void {
    this.cancel('claim');
    const game = this.game;
    if (!game.cl || game.phase !== 'play') return;
    if (this.window) {
      this.later('claim', this.windowEnd(this.window) - this.io.now() + 1, () => {
        this.collect();
      });
      return;
    }
    this.apply(award(game, game.cl.s, { how: game.cl.how, why: null, r: 0, claims: [] }, Date.now()));
  }

  private humansHere(): boolean {
    return this.game.seats.some(
      (seat, index) =>
        seat.b === 0 && !this.game.out.includes(index) && seat.sid !== null && (seat.sid === this.io.me || this.io.present(seat.sid)),
    );
  }

  private planBots(): void {
    this.cancelBots();
    const game = this.game;
    if (!this.humansHere() || game.pile.length === 0) return;
    const k = game.n;
    const why = slapRuleAt(game, k);
    const list: BotPlan['list'] = [];
    game.seats.forEach((seat, index) => {
      if (seat.b === 0 || !canSlap(game, index)) return;
      const profile = BOT_PROFILES[seat.b];
      if (why ? this.io.random() < profile.miss : this.io.random() >= profile.falseRate) return;
      const reaction = botReaction(seat.b, this.io.random);
      list.push({ seat: index, r: why ? reaction : Math.max(MIN_REACTION_MS + 40, reaction * 0.7) });
    });
    if (list.length === 0) return;
    const wait = (THROW_MS + BOT_WAIT_MS) / this.io.speed();
    this.bots = { gid: game.id, k, list, start: null, fallback: this.topAt + wait };
    if (this.shownTop?.k === k && this.shownTop.gid === game.id) this.startBots(k, this.shownTop.at);
    else
      this.botTimers.push(
        this.io.schedule(wait, () => {
          this.startBots(k, this.io.now());
        }),
      );
  }

  private startBots(k: number, from: number): void {
    const plan = this.bots;
    if (!plan || plan.k !== k || plan.start !== null || plan.gid !== this.game.id) return;
    plan.start = from;
    const now = this.io.now();
    const speed = this.io.speed();
    for (const bot of plan.list)
      this.botTimers.push(
        this.io.schedule(Math.max(0, from + bot.r / speed - now), () => {
          if (this.disposed || this.game.id !== plan.gid || this.game.n !== k || this.game.k0 > k) return;
          this.io.broadcast({ t: 'slap', g: plan.gid, s: bot.seat, k, r: bot.r });
          this.slap(bot.seat, k, bot.r);
        }),
      );
    this.reschedule();
  }

  private cancelBots(): void {
    for (const cancel of this.botTimers) cancel();
    this.botTimers = [];
    this.bots = null;
  }

  private planTurn(): void {
    const game = this.game;
    if (game.phase !== 'play' || game.cl) {
      this.turnKey = '';
      this.cancel('turn');
      return;
    }
    const seat = game.seats[game.turn];
    const key = `${game.id}:${game.n}:${game.k0}:${game.turn}:${game.aw.join()}`;
    if (!seat || key === this.turnKey) return;
    this.turnKey = key;
    this.cancel('turn');
    if (!canPlay(game, game.turn)) return;
    const now = this.io.now();
    const speed = this.io.speed();
    const visible = Math.max(this.resumeAt, game.pile.length > 0 ? this.topAt + THROW_MS / speed : now);
    if (seat.b !== 0) {
      if (!this.humansHere()) {
        this.turnKey = '';
        return;
      }
      const delay = botFlipDelay(seat.b, this.io.random);
      const n = game.n;
      this.later('turn', Math.max(0, visible - now) + delay / speed, () => {
        if (this.game.n === n && this.game.turn === game.turn) this.flip(game.turn, n + 1, n, delay);
      });
      return;
    }
    const n = game.n;
    this.later('turn', Math.max(0, visible - now) + TURN_MS / speed, () => {
      if (this.game.n === n && this.game.turn === game.turn) this.flip(game.turn, n + 1, n, TURN_MS, true);
    });
  }

  private later(name: string, ms: number, run: () => void): void {
    this.cancel(name);
    const cancel = this.io.schedule(Math.max(0, ms), () => {
      this.timers.delete(name);
      if (!this.disposed) run();
    });
    this.timers.set(name, cancel);
  }

  private cancel(name: string): void {
    this.timers.get(name)?.();
    this.timers.delete(name);
  }
}
