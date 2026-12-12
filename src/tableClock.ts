import type { AppRecord, JsonValue } from './board';

export const BEAT_LOST_MS = 5000;
export const REF_GRACE_MS = 4000;
export const HIDDEN_HANDOFF_MS = 5000;

export function tableBeat(ns: string, body: JsonValue): string | undefined {
  if (ns !== 'president' && ns !== 'coinche' && ns !== 'petanque') return;
  if (!body || typeof body !== 'object' || Array.isArray(body)) return;
  return typeof body.beat === 'string' && body.beat.length <= 64 ? body.beat : undefined;
}

export class TableClock {
  private beats = new Map<string, { game: string; at: number }>();
  private joined = new WeakMap<AppRecord, number>();
  private now: () => number;

  constructor(now = () => performance.now()) {
    this.now = now;
  }

  beat(ns: string, game: string, sid: string): void {
    const key = ns + '/' + sid;
    this.beats.delete(key);
    this.beats.set(key, { game, at: this.now() });
    if (this.beats.size > 512) this.beats.delete(this.beats.keys().next().value ?? '');
  }

  observe(record: AppRecord): void {
    if (record.key.startsWith('s.')) this.joined.set(record, this.now());
  }

  age(record: AppRecord): number {
    return this.now() - (this.joined.get(record) ?? this.now());
  }

  remaining(record: AppRecord, game: string): number {
    const value = record.value;
    if (!value || typeof value !== 'object' || Array.isArray(value) || value.g !== game || value.left === true) return 0;
    const quiet = BEAT_LOST_MS + REF_GRACE_MS - this.silent(record, game);
    const away = typeof value.away === 'number' && value.away > 0 ? REF_GRACE_MS - this.age(record) : Infinity;
    const hidden = value.hid === true ? HIDDEN_HANDOFF_MS - this.age(record) : Infinity;
    return Math.min(quiet, away, hidden);
  }

  silent(record: AppRecord, game: string): number {
    const beat = this.beats.get(record.ns + '/' + record.editorId);
    return beat?.game === game ? this.now() - beat.at : this.age(record);
  }
}
