import { BEAT_LOST_MS, type TableClock } from './tableClock';
import { validFlow } from './secretFlows';
import type { AppRecord, JsonValue } from './board';
import { sha256 } from './bataille/sha256';
import { sameOwner } from './identity';

type Obj = Record<string, JsonValue>;
const obj = (v: JsonValue | undefined): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const list = (v: JsonValue | undefined): JsonValue[] => (Array.isArray(v) ? v : []);
const str = (v: JsonValue | undefined): string => (typeof v === 'string' ? v : '');
const equal = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

export const GONE_GRACE_MS = 12000;

export interface Audience {
  clock?: TableClock;
  absentFor?: (sid: string) => number;
  takeover?: typeof import('./backgammon/protocol').validTakeover;
  active: (ns: string) => string[];
  snapshot: boolean;
  members?: () => string[];
}

export function priority({ key }: AppRecord): number {
  if (/^(m[.:]|p\.|j:|s\d)/.test(key)) return 0;
  if (['g', 'game', 'hand'].includes(key)) return 1;
  if (key.startsWith('s.')) return 2;
  if (key === 'rf' || key === 'rn') return 3;
  if (key === 'rd' || key === 'flow') return 4;
  return 5;
}

export function competingStart(record: AppRecord, known: AppRecord | undefined): boolean {
  if (!known || known.rev !== record.rev || known.editorId === record.editorId) return false;
  const field = ['president', 'coinche', 'petanque', 'bataille'].includes(record.ns) ? 'g' : 'game';
  if (record.key !== field) return false;
  const prior = str(obj(known.value).id);
  const next = str(obj(record.value).id);
  return !!prior && !!next && prior !== next;
}

export function discardLosingStart(known: AppRecord, records: Map<string, AppRecord>): void {
  const gid = obj(known.value).id;
  const hand = obj(records.get(known.ns + '/rd')?.value).h;
  for (const [key, record] of records) {
    if (record.ns !== known.ns || record === known) continue;
    const v = obj(record.value);
    if (v.g === gid || (hand && v.h === hand)) records.delete(key);
  }
}

export function canWrite(record: AppRecord, records: ReadonlyMap<string, AppRecord>, audience: Audience): boolean {
  const { ns, key, editorId: id, value } = record;
  const get = (k: string): AppRecord | undefined => records.get(ns + '/' + k);
  const read = (k: string): Obj => obj(get(k)?.value);
  const known = get(key);
  const old = read(key);
  const v = obj(value);
  const own = (sid: unknown): boolean => sameOwner(id, sid);
  const active = audience.active(ns).sort();
  const here = (sid: unknown): boolean => typeof sid === 'string' && active.includes(sid);
  const first = !known && audience.snapshot;
  const gm = active[0] === id;
  if (ns === 'files') {
    if (/^move:[fd]-[a-f0-9]{48}$/.test(key)) return typeof value === 'string' && (value === '' || /^d-[a-f0-9]{48}$/.test(value));
    const owner = id.slice(0, 32);
    return (
      /^[fd]-[a-f0-9]{48}$/.test(key) &&
      key.slice(2, 34) === owner &&
      (value === null || (v.by === owner && v.t === (key.startsWith('f-') ? 'file' : 'dir')))
    );
  }
  if (['chess', 'backgammon', 'fourrow'].includes(ns)) {
    if (key.startsWith('q:')) return key === 'q:' + id;
    if (!/^[gl]:[a-z0-9]+:[abw]$/.test(key)) return false;
    if (known && !own(known.editorId)) {
      if (ns !== 'backgammon' || !here(id) || old.sid !== known.editorId || active.some((sid) => sameOwner(sid, old.sid))) return false;
      const otherSide = get(key.slice(0, -1) + (key.endsWith(':a') ? 'b' : 'a'));
      return (
        !!otherSide &&
        own(otherSide.editorId) &&
        (audience.absentFor?.(known.editorId) ?? 0) >= GONE_GRACE_MS &&
        audience.takeover?.(key, known.value, otherSide.value, value, id) === true
      );
    }
    return value === null
      ? !!known
      : v.sid === id && key === key[0] + ':' + str(v.gid) + ':' + str(v.s) && (!old.sid || old.seat === v.seat);
  }
  if (ns === 'poker') {
    const seats = Array.from({ length: 9 }, (_, i) => read('s' + i));
    const humans = seats.filter((s) => s.sid && !s.lv);
    const authority = humans
      .filter((s) => here(s.sid))
      .map((s) => str(s.pid))
      .sort()[0];
    const leader = humans.some((s) => s.pid === authority && own(s.sid));
    const hand = read('hand');
    const run = read('rn');
    const runner = run.h && run.h === hand.h ? run.sid : hand.rs;
    const handWriter = own(runner);
    const seated = humans.some((s) => own(s.sid));
    if (/^s[0-8]$/.test(key)) {
      if (old.sid && !old.lv && !own(old.sid))
        return value === null && leader && !here(old.sid) && !list(hand.order).includes(Number(key[1]));
      if (value === null) return !!old.sid;
      if (v.lv !== undefined)
        return (
          ['easy', 'normal', 'hard'].includes(str(v.lv)) &&
          v.sid === 'bot' &&
          (!old.sid || !!old.lv) &&
          !humans.some((s) => s.pid === v.pid)
        );
      return v.sid === id && !!str(v.pid) && !humans.some((s) => s.pid === v.pid && !own(s.sid));
    }
    if (key === 'cfg') return true;
    if (key === 'hand') {
      const order = list(v.order);
      const snapshots = list(v.seats).map(obj);
      if (
        order.length < 2 ||
        new Set(order).size !== order.length ||
        !order.every((index) => {
          const seat = typeof index === 'number' ? seats[index] : undefined;
          const snap = snapshots.find((s) => s.s === index);
          return !!seat && !!snap && !!seat.pid && seat.pid === snap.pid && Boolean(seat.lv) === Boolean(snap.lv);
        })
      )
        return false;
      return (
        v.rs === id &&
        humans.some((s) => s.pid === v.rn && own(s.sid)) &&
        (first || leader) &&
        (!known || v.n === (typeof old.n === 'number' ? old.n + 1 : -1))
      );
    }
    if (key === 'rn') {
      if (value === null) return handWriter;
      if (!hand.h || v.h !== hand.h || !humans.some((s) => s.pid === v.pid && sameOwner(s.sid, v.sid))) return false;
      return handWriter || (v.sid === id && (first || !here(runner)));
    }
    if (key === 'bk') return value === null ? handWriter : v.h === hand.h && humans.some((s) => own(s.sid) && s.pid === v.pid);
    if (key === 'hist' || key === 'to' || key === 'ab') return leader || (first && seated) || (value === null && handWriter);
    if (!/^[akxy][0-8]$/.test(key)) return false;
    const index = Number(key[1]);
    const seat = /^[xy]/.test(key) ? list(hand.order)[index] : index;
    if (value === null) return handWriter && !list(hand.order).includes(seat ?? null);
    if (typeof seat !== 'number' || !list(hand.order).includes(seat) || !hand.h || v.h !== hand.h) return false;
    const snap = list(hand.seats)
      .map(obj)
      .find((s) => s.s === seat);
    const current = seats[seat];
    return !!snap && !!current && current.pid === snap.pid && (snap.lv ? !!current.lv && handWriter : !current.lv && own(current.sid));
  }
  if (['president', 'coinche', 'petanque'].includes(ns)) {
    if (key === 'nb' || key === 'cfg') return true;
    if (key.startsWith('m.')) return (!known || own(known.editorId)) && (value === null ? !!known || first : v.sid === id);
    const game = read('g');
    const seats = list(game.seats).map(obj);
    const member = (s: Obj): string | undefined => (s.bot === false && str(s.pid) ? get('m.' + str(s.pid))?.editorId : undefined);
    const owns = (i: unknown): boolean => typeof i === 'number' && own(member(seats[i] ?? {}));
    const ref = read('rf');
    const current = ref.g === game.id ? ref.seat : undefined;
    const referee = owns(current);
    if (key === 'g') {
      if (value === null) return seats.some((s) => own(member(s)));
      if (old.id && read('f').ph !== 'end' && !competingStart(record, known)) return false;
      const roster = list(v.seats).map(obj);
      return (
        !!str(v.id) &&
        roster.some((s) => own(member(s)) && (first || read('m.' + str(s.pid)).sid === id)) &&
        roster.every(
          (s) =>
            !s.pid ||
            s.bot ||
            (!!member(s) && (!s.pub || read('m.' + str(s.pid)).pub === s.pub || (first && get('m.' + str(s.pid))?.value === null))),
        )
      );
    }
    if (!game.id) return false;
    if (key === 'rf') {
      if (v.g !== game.id || typeof v.seat !== 'number' || !member(seats[v.seat] ?? {})) return false;
      if (referee) return true;
      if (first && seats.some((s) => own(member(s)))) return true;
      if (!owns(v.seat)) return false;
      if (current === undefined) return audience.snapshot || own(get('g')?.editorId);
      if (typeof current !== 'number' || typeof game.id !== 'string') return false;
      const gid = game.id;
      const live = read('s.' + current);
      const previous = get('s.' + current);
      const available = (i: number): boolean => {
        const seat = get('s.' + i);
        const entry = read('s.' + i);
        return (
          !!seat &&
          entry.g === gid &&
          !entry.left &&
          !entry.away &&
          here(entry.sid) &&
          (audience.clock?.silent(seat, gid) ?? 0) <= BEAT_LOST_MS
        );
      };
      if (!previous || live.g !== gid) {
        if (here(member(seats[current] ?? {}))) return false;
      } else if (!live.left && here(live.sid)) {
        if ((audience.clock?.remaining(previous, gid) ?? Infinity) > 0) return false;
      }
      const visible = seats.findIndex((_, i) => available(i) && !read('s.' + i).hid);
      const successor = visible < 0 ? seats.findIndex((_, i) => available(i)) : visible;
      return v.seat === successor && read('s.' + successor).sid === id;
    }
    if (key === 'rd' || key === 'f' || key === 'res') {
      const previous = seats.findIndex((s) => own(member(s)));
      if (
        !referee &&
        !(
          first &&
          previous >= 0 &&
          (!here(id) || read('s.' + previous).hid || read('s.' + previous).left || own(get('rf')?.editorId) || own(get('g')?.editorId))
        )
      )
        return false;
      return value === null || (key === 'f' && ns !== 'petanque' ? !!v.h && v.h === read('rd').h : v.g === game.id);
    }
    if (!/^[saxykw]\.\d$/.test(key)) return false;
    const index = Number(key[2]);
    if (key.startsWith('s.')) return owns(index) && v.g === game.id && v.pid === seats[index]?.pid && v.sid === id;
    if (value === null) return owns(index) || (referee && (ns === 'petanque' ? old.g !== game.id : old.h !== read('rd').h));
    const seat = /^[xy]/.test(key) ? list(read('rd').lockers)[index] : index;
    return owns(seat) && (ns === 'petanque' ? v.g === game.id : !!v.h && v.h === read('rd').h);
  }
  if (ns === 'bataille') {
    if (key.startsWith('j:')) return (!known || own(known.editorId)) && (value === null ? !!known : v.sid === id);
    if (key !== 'g') return key === 'cfg' || key === 'bots';
    const seats = list(v.seats).map(obj);
    const seated = seats.some((s) => s.sid === id && s.b === 0);
    if (!v.id || !v.ref || !seats.length) return false;
    if (v.phase === 'play' && (!v.hidden || v.stacks || v.rv || v.initial || v.under || typeof v.digest !== 'string')) return false;
    if (old.id === v.id && old.digest && old.digest !== v.digest) return false;
    if (old.id === v.id && old.phase === 'over') return false;
    if (v.phase === 'commit') {
      const players = seats.filter((s) => s.b === 0);
      if (players.some((s) => !s.p || read('j:' + str(s.p)).sid !== s.sid)) return false;
      if (v.id !== old.id && v.ref !== players.map((s) => str(s.sid)).sort()[0]) return false;
    }
    if (v.id !== old.id)
      return (
        (!known || old.phase === 'over' || (v.phase === 'commit' && competingStart(record, known))) &&
        ((v.phase === 'commit' && seated) || (first && (v.ref === id || seated)))
      );
    if (id === old.ref) return true;
    const candidates = list(old.seats)
      .map(obj)
      .filter((s) => s.b === 0 && here(s.sid))
      .map((s) => str(s.sid))
      .sort();
    return !here(old.ref) && id === v.ref && id === (candidates[0] ?? active[0]);
  }
  const game = read('game');
  if (ns === 'croquis') {
    if (key.startsWith('m:')) return key === 'm:' + id && (!v.was || own(v.was));
    if (key.startsWith('s.')) return true;
    if (key.startsWith('w:')) {
      if (own(key.slice(2))) return true;
      const { rv: prior, ...before } = old;
      const { rv, ...after } = v;
      const reveal = obj(rv);
      return (
        !!known &&
        !prior &&
        !!rv &&
        read('turn').phase === 'show' &&
        equal(before, after) &&
        typeof reveal.s === 'string' &&
        typeof reveal.w === 'string' &&
        typeof v.n === 'number' &&
        sha256(['croquis', str(v.g), v.n, reveal.s, reveal.w].join(':')) === v.h
      );
    }
    const player = (g: Obj): boolean => list(g.players).some((p) => obj(p).id === id);
    if (key === 'game') {
      if (v.id === game.id) return gm;
      const starter = player(v) && !!get('m:' + id)?.value;
      return !!str(v.id) && (first || (starter && (!game.id || read('turn').phase === 'over' || competingStart(record, known))));
    }
    if (key !== 'score' && key !== 'turn') return false;
    return (
      !!game.id &&
      v.g === game.id &&
      (first || gm || (get('game')?.editorId === id && old.g !== game.id) || (key === 'turn' && player(game) && v.phase === 'over'))
    );
  }
  if (ns !== 'piste' && ns !== 'misterwhite') return false;
  if (key.startsWith('set.')) return true;
  const flow = read('flow');
  if (key.startsWith('p.')) {
    if (!own(key.slice(2))) return false;
    if (value === null) return true;
    if (ns === 'piste' && v.pid !== 'p' + id.slice(0, 15)) return false;
    for (const entry of records.values()) {
      if (entry.ns !== ns || !entry.key.startsWith('p.') || own(entry.editorId)) continue;
      const other = obj(entry.value);
      if (ns === 'piste' ? other.pid && other.pid === v.pid : other.k && other.k === v.k) return false;
    }
    return true;
  }
  if (key === 'game') {
    if (value === null) return gm && !flow.g;
    if (game.id && (game.id === v.id || (flow.phase !== 'over' && !competingStart(record, known)))) return false;
    return (
      (!!get('p.' + id)?.value || (first && own(get('p.' + id)?.editorId))) &&
      (ns === 'piste' || (typeof v.dealer === 'number' && obj(list(v.seats)[v.dealer]).id === id))
    );
  }
  if (key === 'flow') {
    if (!game.id || v.g !== game.id || typeof v.step !== 'number') return false;
    const starting = flow.g !== v.g;
    const starter = id === get('game')?.editorId;
    const stopping = ns === 'misterwhite' && v.stop === 'user';
    if (starting) {
      if (!gm && !starter && !first) return false;
    } else {
      if (!gm && !stopping) return false;
      if (flow.phase === 'over' || typeof flow.step !== 'number' || v.step !== flow.step + 1) return false;
    }
    return validFlow(record, records, ns === 'misterwhite' ? (audience.members?.() ?? active) : active, first);
  }
  const idx = Number(key.split('.').at(-1));
  if (ns === 'misterwhite') {
    if (key === 'scores') return gm || value === null || first;
    const index = key === 'dealer' || key === 'used' || key.startsWith('e.') ? game.dealer : idx;
    if (typeof index !== 'number') return false;
    const seat = obj(list(game.seats)[index]);
    const reissue = read('e.' + index);
    return own(seat.id) || (reissue.g === game.id && !!reissue.k && reissue.k === read('p.' + id).k);
  }
  const seat = (i: unknown): boolean => typeof i === 'number' && 'p' + id.slice(0, 15) === obj(list(flow.seats)[i]).pid;
  if (value === null) return !flow.g || flow.phase === 'over';
  if (key === 'box' || key === 'ans') return seat(flow.giver) || (key === 'ans' && list(flow.seats).some((_, i) => seat(i)));
  if (/^r[xyk]\./.test(key)) return seat(list(flow.order)[idx]);
  if (/^[xyk]\./.test(key)) {
    const epoch = list(flow.epochs)
      .map(obj)
      .find((e) => e.slot === Number(key.split('.')[1]));
    return seat(list(epoch?.holders)[idx]);
  }
  return /^[avtql]\./.test(key) && seat(idx);
}
