import type { BoardDelta, Roll } from './board';

const SECRET_BYTES = 32;
const MAX_REMEMBERED_ROLLS = 64;

export interface RollView {
  rollId: string;
  seq: number;
  by: string;
  sides: number;
  value: number | null;
  invalid: boolean;
  waitingFor: string | null;
}

export interface RollEngine {
  poke: () => void;
  stop: () => void;
}

interface RollEngineOptions {
  sessionId: string;
  rolls: () => Roll[];
  publish: (delta: BoardDelta) => void;
  onViewsChange: (views: Record<string, RollView>) => void;
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function randomSecret(): string {
  return [...crypto.getRandomValues(new Uint8Array(SECRET_BYTES))].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function sealOf(roll: Roll, participant: string, secret: string): Promise<string> {
  return sha256Hex(`${roll.rollId}|${participant}|${secret}`);
}

async function outcomeOf(roll: Roll): Promise<number | null> {
  for (const participant of roll.participants) {
    if ((await sealOf(roll, participant, roll.reveals[participant] ?? '')) !== roll.commits[participant]) return null;
  }
  const mixed = await sha256Hex(`${roll.rollId}|${roll.participants.map((participant) => roll.reveals[participant]).join('|')}`);
  return Number(BigInt(`0x${mixed}`) % BigInt(roll.sides));
}

export function createRollEngine(options: RollEngineOptions): RollEngine {
  const me = options.sessionId;
  const mySecrets = new Map<string, string>();
  const outcomes = new Map<string, number | null>();
  let running = false;
  let pokedWhileRunning = false;
  let stopped = false;

  const remember = <V>(store: Map<string, V>, rollId: string, value: V): void => {
    store.set(rollId, value);
    const oldest = store.keys().next().value;
    if (store.size > MAX_REMEMBERED_ROLLS && oldest !== undefined) store.delete(oldest);
  };

  const advance = async (): Promise<void> => {
    const views: Record<string, RollView> = {};
    for (const roll of options.rolls()) {
      const { itemId, rollId, seq, by, sides, participants } = roll;
      const identity = { itemId, rollId, seq, by, sides, participants };
      const missingCommit = participants.find((participant) => !roll.commits[participant]);
      const missingReveal = participants.find((participant) => !roll.reveals[participant]);

      if (participants.includes(me) && !roll.commits[me]) {
        const secret = mySecrets.get(rollId) ?? randomSecret();
        remember(mySecrets, rollId, secret);
        options.publish({ rolls: [{ ...identity, commits: { [me]: await sealOf(roll, me, secret) }, reveals: {} }] });
      } else if (participants.includes(me) && !missingCommit && !roll.reveals[me]) {
        const secret = mySecrets.get(rollId);
        if (secret && (await sealOf(roll, me, secret)) === roll.commits[me]) {
          options.publish({ rolls: [{ ...identity, commits: {}, reveals: { [me]: secret } }] });
        }
      }

      if (!missingCommit && !missingReveal && !outcomes.has(rollId)) remember(outcomes, rollId, await outcomeOf(roll));
      const settled = outcomes.has(rollId);
      const value = outcomes.get(rollId) ?? null;
      views[itemId] = {
        rollId,
        seq,
        by,
        sides,
        value,
        invalid: settled && value === null,
        waitingFor: missingCommit ?? missingReveal ?? null,
      };
    }
    if (!stopped) options.onViewsChange(views);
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
