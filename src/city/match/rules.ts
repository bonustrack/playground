import { translate } from '../../language';
import type { Bot } from '../bots/roster';
import type { CharacterId } from '../packets';
import { ticksOf } from '../sim/tick';

export type MatchPhase =
  | 'lobby'
  | 'locked'
  | 'loading'
  | 'warmup'
  | 'countdown'
  | 'buy'
  | 'live'
  | 'objective'
  | 'roundEnd'
  | 'nextRound'
  | 'ended'
  | 'vote';

export const PHASE_FLOW: Record<MatchPhase, readonly MatchPhase[]> = {
  lobby: ['locked'],
  locked: ['loading', 'lobby'],
  loading: ['warmup', 'countdown', 'lobby'],
  warmup: ['countdown', 'lobby'],
  countdown: ['buy', 'live', 'lobby'],
  buy: ['live', 'lobby'],
  live: ['objective', 'roundEnd', 'ended', 'lobby'],
  objective: ['roundEnd', 'lobby'],
  roundEnd: ['nextRound', 'ended', 'lobby'],
  nextRound: ['buy', 'lobby'],
  ended: ['vote', 'lobby'],
  vote: ['lobby'],
};

export function canMove(from: MatchPhase, to: MatchPhase): boolean {
  return from === to || PHASE_FLOW[from].includes(to);
}

export interface ModeRules {
  id: 'free';
  name: string;
  minPlayers: number;
  maxPlayers: number;
  lengthTicks: number;
  killLimit: number;
  respawnTicks: number;
  countdownTicks: number;
  resultsTicks: number;
  loadTimeoutMs: number;
}

export const FREE_RUN: ModeRules = {
  id: 'free',
  get name() { return translate('Free Run'); },
  minPlayers: 1,
  maxPlayers: 8,
  lengthTicks: ticksOf(4 * 60),
  killLimit: 25,
  respawnTicks: ticksOf(1.5),
  countdownTicks: ticksOf(3),
  resultsTicks: ticksOf(12),
  loadTimeoutMs: 45_000,
};

export interface MatchConfig {
  match: string;
  host: string;
  bots: readonly Bot[];
  mode: 'free';
  map: 'saltworks';
  roster: readonly string[];
  looks: Readonly<Record<string, CharacterId>>;
  seed: number;
  lengthTicks: number;
  killLimit: number;
}

export function lookOf(config: MatchConfig, id: string): CharacterId {
  return config.looks[id] ?? 'breakwater';
}

export function looksOf(config: MatchConfig): CharacterId[] {
  return [...new Set(config.roster.map((id) => lookOf(config, id)))];
}

export function rosterSlot(config: MatchConfig, id: string): number {
  return config.roster.indexOf(id);
}

export function firstSpawn(config: MatchConfig, id: string, count: number): number {
  const slot = Math.max(0, rosterSlot(config, id));
  return (slot * 5 + (config.seed % count)) % count;
}
