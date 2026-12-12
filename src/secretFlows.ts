import type { AppRecord, JsonValue } from './board';
import { sha256 } from './bataille/sha256';
import { sameOwner } from './identity';
import * as white from './misterwhite/rules';
import * as piste from './piste/rules';
import { MARKER, unlock } from './piste/lock';
import { wordCommit } from './piste/secret';

type State = Record<string, JsonValue>;
const approved = new WeakSet<object>();
const equal = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

export const mayReveal = (value: JsonValue | undefined): boolean => typeof value === 'object' && value !== null && approved.has(value);

function whiteStep(state: State, next: white.Flow, game: white.Game, flow: white.Flow, active: string[], id: string): boolean {
  const dealer = white.readDealerReveals(state, game);
  const roles = game.seats.map(
    (_, i) => white.verifiedRole(game, i, white.readSelfReveal(state, game, i)) ?? white.verifiedRole(game, i, dealer[i] ?? null),
  );
  const { holders } = white.resolveSeats({
    game,
    members: white.readMembers(state),
    present: (sid) => active.includes(sid),
    out: flow.out,
    reissues: game.seats.map((_, i) => white.readReissue(state, game, i)),
    confirms: game.seats.map((_, i) => white.readConfirm(state, game, i)),
  });
  const present = holders.map((sid) => active.includes(sid));
  if (next.stop === 'user') {
    const alive = holders.filter((_, i) => !flow.out.includes(i));
    if (!alive.some((sid) => sameOwner(sid, id)) && alive.some((sid) => active.includes(sid))) return false;
    return equal(next, { ...flow, phase: 'over', win: null, stop: 'user', ms: 0, step: flow.step + 1, at: next.at });
  }
  let verdict: boolean | null = null;
  for (let i = 0; i < roles.length; i++) {
    if (i !== game.dealer && !(flow.out.includes(i) && roles[i] === 'civ' && i !== flow.elim)) continue;
    verdict = white.readVerdict(state, game, i, flow.step);
    if (verdict !== null) break;
  }
  const expected = white.referee({
    game,
    flow,
    present,
    roles,
    now: next.at,
    verdict,
    acks: game.seats.map((_, i) => white.readAck(state, game, i)),
    ballots: game.seats.map((_, i) => white.readBallot(state, game, i, white.voteStep(flow))),
    guess: white.readGuess(state, game, flow.elim, flow.step),
  });
  return equal(expected, next);
}

function pisteStep(state: State, next: piste.Flow, game: piste.Game, flow: piste.Flow, active: string[]): boolean {
  const members = piste.readMembers(state);
  const present = flow.seats.map((s) => members.some((m) => s.pid === m.pid && active.includes(m.id)));
  const quits = next.out.filter((i) => !flow.out.includes(i));
  if (quits.some((i) => present[i])) return false;
  const joiners = next.seats.slice(flow.seats.length);
  if (joiners.some((s) => !members.some((m) => m.pid === s.pid))) return false;
  const cards = new Map<string, number>();
  for (const [, slot, pos, card] of next.table) {
    const epoch = flow.epochs.find((e) => e.slot === slot);
    if (epoch && pos !== undefined && card !== undefined) cards.set(piste.cardKey(epoch.id, pos), card);
  }
  const plays = flow.seats.map((_, i) => {
    const permitted = [...(flow.hands[i] ?? []), ...flow.table.filter((e) => e[0] === i).map((e) => e.slice(1, 3))];
    const result: number[][] = [];
    for (const p of piste.readPlays(state, game, flow.rid, i)) {
      const index = permitted.findIndex(([slot, pos]) => slot === p.s && pos === p.p);
      if (index < 0) break;
      permitted.splice(index, 1);
      result.push([p.s, p.p]);
    }
    return result;
  });
  const answer = piste.readAnswer(state.ans, flow.rid);
  const box = piste.readBox(state.box, flow.rid, flow.order.length - 2);
  const word = answer && box && wordCommit(game.id, flow.rid, answer.w, answer.n) === box.c ? answer.w : null;
  let roleReady = false;
  if (flow.phase === 'pick' || (next.bluffer >= 0 && flow.bluffer < 0)) {
    const size = flow.order.length - 1;
    const sealed = piste.readPass(state[piste.roleRekeyKey(size - 1)], flow.rid, size);
    const releases = flow.order.map((_, i) => piste.readRelease(state[piste.roleReleaseKey(i)], flow.rid, size));
    roleReady = !!box && sealed?.length === size && sealed.every((_, pos) => releases.every((keys, i) => i === pos + 1 || keys.has(pos)));
    if (next.bluffer >= 0) {
      const pos = flow.order.indexOf(next.bluffer) - 1;
      const marker = sealed?.[pos];
      const keys = releases.flatMap((map) => map.get(pos) ?? []);
      if (!marker || keys.length !== releases.length || unlock(marker, keys) !== MARKER) return false;
    }
  }
  const dealt =
    flow.phase === 'deal' &&
    flow.hands.every((hand, seat) =>
      hand.every(([slot, pos]) => {
        const epoch = flow.epochs.find((entry) => entry.slot === slot);
        if (!epoch || pos === undefined) return false;
        const tag = game.id + '/' + epoch.id;
        const count = epoch.holders.length;
        const sealed = piste.readPass(
          state[count === 1 ? piste.passKey(epoch.slot, 0) : piste.rekeyKey(epoch.slot, count - 2)],
          tag,
          epoch.cards.length,
        );
        return (
          !!sealed?.[pos] &&
          epoch.holders.every(
            (holder, i) => holder === seat || piste.readRelease(state[piste.releaseKey(epoch.slot, i)], tag, epoch.cards.length).has(pos),
          )
        );
      }),
    );
  const expected = piste.referee({
    game,
    flow,
    present,
    quits,
    joiners,
    cards,
    word,
    plays,
    now: next.at,
    returning: flow.out.filter((i) => !next.out.includes(i) && present[i]),
    away: present.map((here) => (here ? 0 : piste.SKIP_AWAY_MS)),
    roleReady,
    dealt,
    bluffer: next.bluffer,
    acks: flow.seats.map((_, i) => piste.readAck(state, game, i)),
    ballots: flow.seats.map((_, i) => piste.readBallot(state, game, flow.rid, i, flow.seats.length)),
    guess: piste.readGuess(state, game, flow.rid, flow.bluffer),
  });
  return equal(expected, next);
}

export function validFlow(record: AppRecord, records: ReadonlyMap<string, AppRecord>, active: string[], snapshot: boolean): boolean {
  const { ns, editorId: id, value } = record;
  if (!value || typeof value !== 'object') return false;
  const state: State = {};
  for (const entry of records.values()) if (entry.ns === ns) state[entry.key] = entry.value;
  const slot = 'playground.verified.' + ns;
  const fingerprint = (): string => sha256(JSON.stringify([state.game, value]));
  const resume = (): boolean => {
    try {
      if (sessionStorage.getItem(slot) === fingerprint()) approved.add(value);
    } catch {
      return true;
    }
    return true;
  };
  let valid = false;
  let release = false;
  if (ns === 'misterwhite') {
    const game = white.readGame(state.game);
    const next = white.readFlow(value, game);
    if (!game || !next || next.at > Date.now() + 5000) return false;
    const flow = white.readFlow(state.flow, game);
    if (flow && next.at < flow.at - 5000) return false;
    if (!flow) {
      if (next.step === 1) valid = equal(next, white.initialFlow(game, next.at));
      else if (snapshot) return resume();
      release = valid;
    } else {
      valid = whiteStep(state, next, game, flow, active, id);
      release = mayReveal(state.flow) || (flow.phase === 'vote' && !flow.out.length);
    }
  } else {
    const game = piste.readGame(state.game);
    const next = piste.readFlow(value, game);
    if (!game || !next || next.at > Date.now() + 5000) return false;
    const flow = piste.readFlow(state.flow, game);
    if (flow && next.at < flow.at - 5000) return false;
    if (!flow) {
      if (next.step === 1) {
        const members = piste.readMembers(state);
        valid =
          next.seats.length >= piste.MIN_PLAYERS &&
          next.seats.every((s) => members.some((m) => m.pid === s.pid)) &&
          new Set(next.seats.map((s) => s.pid)).size === next.seats.length &&
          equal(next, piste.initialFlow(game, next.seats, next.queue, next.at));
      } else if (snapshot) return resume();
      release = valid;
    } else {
      valid = pisteStep(state, next, game, flow, active);
      release = mayReveal(state.flow) || flow.phase === 'vote' || next.phase === 'deal';
    }
  }
  if (valid && release) {
    approved.add(value);
    try {
      sessionStorage.setItem(slot, fingerprint());
    } catch {
      return valid;
    }
  }
  return valid;
}
