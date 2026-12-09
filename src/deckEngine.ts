import { unlockKey, type BoardDelta, type CanvasItem, type CardItem, type DeckRecords, type DeckUnlock } from './board';
import {
  cardFromValue,
  createLockerKey,
  lockAndShuffle,
  PLAIN_DECK,
  proveUnlock,
  unlock,
  verifyUnlock,
  type LockerKey,
} from './cardCrypto';

export type CardFace = number | 'invalid';

export interface DeckView {
  deckId: string;
  dealId: string;
  ready: boolean;
  lockers: string[];
  waitingFor: string | null;
  faces: Record<number, CardFace>;
}

export interface DeckEngine {
  poke: () => void;
  stop: () => void;
}

interface DeckEngineOptions {
  sessionId: string;
  records: () => DeckRecords;
  items: () => CanvasItem[];
  publish: (delta: BoardDelta) => void;
  onViewChange: (view: DeckView | null) => void;
}

export function cardInDeal(card: CardItem, dealId: string): CardItem {
  return card.dealId === dealId ? card : { ...card, dealId, holder: '', opener: '', faceUp: false };
}

export function cardsOfDeck(items: readonly CanvasItem[], deckId: string, dealId: string): CardItem[] {
  return items.filter((item) => item.kind === 'card' && item.deckId === deckId).map((card) => cardInDeal(card as CardItem, dealId));
}

function cardOpener(card: CardItem, lockers: readonly string[]): string {
  if (card.holder) return card.holder;
  return lockers.includes(card.opener) ? card.opener : (lockers[0] ?? '');
}

export function createDeckEngine(options: DeckEngineOptions): DeckEngine {
  const me = options.sessionId;
  const myKeys = new Map<string, LockerKey>();
  const opened = new Map<number, { chain: string; face: CardFace }>();
  let openedDealId = '';
  let running = false;
  let pokedWhileRunning = false;
  let stopped = false;

  const advance = async (): Promise<void> => {
    const { deal, commits, mixes, unlocks } = options.records();
    const items = options.items();
    if (!deal || !items.some((item) => item.kind === 'deck' && item.id === deal.deckId)) {
      options.onViewChange(null);
      return;
    }
    const { dealId, deckId, lockers } = deal;
    const dealChanged = (): boolean => stopped || options.records().deal?.dealId !== dealId;
    if (openedDealId !== dealId) {
      opened.clear();
      openedDealId = dealId;
      for (const knownDealId of myKeys.keys()) {
        if (knownDealId !== dealId) myKeys.delete(knownDealId);
      }
    }
    const emit = (ready: boolean, waitingFor: string | null): void => {
      const faces: Record<number, CardFace> = {};
      for (const [card, { face }] of opened) faces[card] = face;
      options.onViewChange({ deckId, dealId, ready, lockers, waitingFor, faces });
    };

    if (lockers.includes(me) && !commits.has(me)) {
      const key = myKeys.get(dealId) ?? createLockerKey();
      myKeys.set(dealId, key);
      emit(false, me);
      options.publish({ deal, deckKeys: [{ dealId, lockerId: me, commit: key.commit }] });
      return;
    }
    const lockerWithoutKey = lockers.find((locker) => !commits.has(locker));
    if (lockerWithoutKey) {
      emit(false, lockerWithoutKey);
      return;
    }

    const myKey = myKeys.get(dealId);
    let passes = 0;
    while (mixes.has(passes)) passes += 1;
    if (passes < lockers.length) {
      const mixer = lockers[passes] ?? '';
      emit(false, mixer);
      if (mixer !== me || !myKey || commits.get(me) !== myKey.commit) return;
      const values = await lockAndShuffle(passes === 0 ? PLAIN_DECK : (mixes.get(passes - 1) ?? []), myKey);
      if (!dealChanged()) options.publish({ deal, deckMixes: [{ dealId, pass: passes, values }] });
      return;
    }

    const sealed = mixes.get(lockers.length - 1) ?? [];
    const myUnlocks: DeckUnlock[] = [];
    for (const card of cardsOfDeck(items, deckId, dealId)) {
      const opener = cardOpener(card, lockers);
      if ((!card.faceUp && !card.holder) || !lockers.includes(opener)) continue;
      const order = [...lockers.filter((locker) => locker !== opener), opener];
      const publicSteps = card.faceUp ? order.length : order.length - 1;
      const chain: DeckUnlock[] = [];
      for (let step = 0; step < publicSteps; step++) {
        const record = unlocks.get(unlockKey(card.card, opener, step));
        if (!record) break;
        chain.push(record);
      }
      const reached = chain.at(-1)?.value ?? sealed[card.card] ?? '';

      if (chain.length < publicSteps) {
        if (order[chain.length] !== me || !myKey) continue;
        const value = unlock(reached, myKey);
        const proof = await proveUnlock(reached, value, myKey);
        if (dealChanged()) return;
        myUnlocks.push({ dealId, card: card.card, opener, step: chain.length, value, proof });
        continue;
      }

      if (!card.faceUp && card.holder !== me) continue;
      const chainId = `${opener}:${card.faceUp}:${chain.map((record) => record.value).join(':')}`;
      if (opened.get(card.card)?.chain === chainId) continue;
      let input = sealed[card.card] ?? '';
      let honest = true;
      for (const [step, record] of chain.entries()) {
        honest = await verifyUnlock(input, record.value, commits.get(order[step] ?? '') ?? '', record.proof);
        if (dealChanged()) return;
        if (!honest) break;
        input = record.value;
      }
      const lastValue = card.faceUp ? input : myKey ? unlock(input, myKey) : '';
      const face = honest && lastValue ? cardFromValue(lastValue) : null;
      opened.set(card.card, { chain: chainId, face: face ?? 'invalid' });
      emit(true, null);
    }

    emit(true, null);
    if (myUnlocks.length > 0) options.publish({ deal, deckUnlocks: myUnlocks });
  };

  const run = async (): Promise<void> => {
    running = true;
    do {
      pokedWhileRunning = false;
      await advance().catch(() => undefined);
    } while (pokedWhileRunning && !stopped);
    running = false;
  };

  return {
    poke() {
      if (stopped) return;
      if (running) pokedWhileRunning = true;
      else void run();
    },
    stop() {
      stopped = true;
    },
  };
}
