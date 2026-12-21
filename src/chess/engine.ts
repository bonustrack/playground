import { translate } from '../language';
import engineScript from 'stockfish/bin/stockfish-19-lite-single.js?url';
import engineWasm from 'stockfish/bin/stockfish-19-lite-single.wasm?url';
import { builtSize } from '../loading/chunks';
import { warm } from '../loading/progress';

export const ENGINE_TASK = 'chess-engine';

export interface EngineLine {
  multipv: number;
  depth: number;
  cp: number | null;
  mate: number | null;
  pv: string[];
}

export interface SearchResult {
  bestmove: string;
  lines: EngineLine[];
}

export interface SearchOptions {
  depth?: number;
  movetime?: number;
  multipv?: number;
  skill?: number;
  elo?: number | null;
}

export interface Engine {
  search: (fen: string, options: SearchOptions, onInfo?: (lines: EngineLine[]) => void) => Promise<SearchResult | null>;
  stop: () => void;
  newGame: () => void;
  terminate: () => void;
}

interface Job {
  fen: string;
  options: SearchOptions;
  onInfo?: (lines: EngineLine[]) => void;
  resolve: (result: SearchResult | null) => void;
}

const INFO = /^info .*?\bdepth (\d+).*?\bmultipv (\d+).*?\bscore (cp|mate) (-?\d+)(?: (?:upper|lower)bound)?.*?\bpv (.+)$/;
const READY_TIMEOUT_MS = 20000;

function parseInfo(line: string): EngineLine | null {
  const match = INFO.exec(line);
  if (!match) return null;
  const kind = match[3];
  const value = Number(match[4]);
  return {
    depth: Number(match[1]),
    multipv: Number(match[2]),
    cp: kind === 'cp' ? value : null,
    mate: kind === 'mate' ? value : null,
    pv: (match[5] ?? '').trim().split(/\s+/),
  };
}

const downloadEngine = (): Promise<unknown> =>
  Promise.all([warm(ENGINE_TASK, engineScript, builtSize(engineScript)), warm(ENGINE_TASK, engineWasm, builtSize(engineWasm))]);

function createEngine(): Promise<Engine> {
  return downloadEngine().then(() => bootEngine());
}

function bootEngine(): Promise<Engine> {
  return new Promise((resolveEngine, rejectEngine) => {
    const worker = new Worker(`${engineScript}#${encodeURIComponent(new URL(engineWasm, location.href).href)}`);
    let booted = false;
    let busy: Job | null = null;
    const queue: Job[] = [];
    let lines = new Map<number, EngineLine>();
    let settings = { multipv: 1, skill: 20, elo: null as number | null };
    let terminated = false;

    const send = (command: string): void => {
      if (!terminated) worker.postMessage(command);
    };

    const startNext = (): void => {
      if (busy || terminated) return;
      const job = queue.shift();
      if (!job) return;
      busy = job;
      lines = new Map();
      const multipv = job.options.multipv ?? 1;
      const skill = job.options.skill ?? 20;
      const elo = job.options.elo ?? null;
      if (multipv !== settings.multipv) send(`setoption name MultiPV value ${multipv}`);
      if (skill !== settings.skill) send(`setoption name Skill Level value ${skill}`);
      if (elo !== settings.elo) {
        send(`setoption name UCI_LimitStrength value ${elo === null ? 'false' : 'true'}`);
        if (elo !== null) send(`setoption name UCI_Elo value ${elo}`);
      }
      settings = { multipv, skill, elo };
      send(`position fen ${job.fen}`);
      const limits = [
        job.options.depth === undefined ? '' : `depth ${job.options.depth}`,
        job.options.movetime === undefined ? '' : `movetime ${job.options.movetime}`,
      ]
        .filter(Boolean)
        .join(' ');
      send(`go ${limits || 'depth 12'}`);
    };

    const timeout = setTimeout(() => {
      if (!booted) {
        worker.terminate();
        rejectEngine(new Error(translate('The engine did not start')));
      }
    }, READY_TIMEOUT_MS);

    worker.onerror = () => {
      if (!booted) {
        clearTimeout(timeout);
        rejectEngine(new Error(translate('The engine failed to load')));
      }
    };

    const engine: Engine = {
      search: (fen, options, onInfo) =>
        new Promise((resolve) => {
          if (terminated) {
            resolve(null);
            return;
          }
          for (const waiting of queue.splice(0)) waiting.resolve(null);
          queue.push({ fen, options, onInfo, resolve });
          if (busy) send('stop');
          else startNext();
        }),
      stop: () => {
        for (const waiting of queue.splice(0)) waiting.resolve(null);
        if (busy) send('stop');
      },
      newGame: () => {
        send('ucinewgame');
      },
      terminate: () => {
        terminated = true;
        for (const waiting of queue.splice(0)) waiting.resolve(null);
        busy?.resolve(null);
        busy = null;
        worker.terminate();
      },
    };

    worker.onmessage = (event: MessageEvent<unknown>) => {
      if (typeof event.data !== 'string') return;
      const line = event.data;
      if (!booted) {
        if (line === 'uciok') send('isready');
        if (line === 'readyok') {
          booted = true;
          clearTimeout(timeout);
          resolveEngine(engine);
        }
        return;
      }
      if (line.startsWith('info ')) {
        const info = parseInfo(line);
        if (!info || !busy) return;
        lines.set(info.multipv, info);
        busy.onInfo?.([...lines.values()].sort((left, right) => left.multipv - right.multipv));
        return;
      }
      if (line.startsWith('bestmove')) {
        const job = busy;
        busy = null;
        const bestmove = line.split(/\s+/)[1] ?? '';
        const stale = queue.length > 0;
        job?.resolve(stale ? null : { bestmove, lines: [...lines.values()].sort((left, right) => left.multipv - right.multipv) });
        startNext();
      }
    };

    send('uci');
  });
}

export type EngineSlot = 'play' | 'review';

const shared = new Map<EngineSlot, Promise<Engine>>();

export function sharedEngine(slot: EngineSlot): Promise<Engine> {
  const known = shared.get(slot);
  if (known) return known;
  const created = createEngine().catch((error: unknown) => {
    shared.delete(slot);
    throw error;
  });
  shared.set(slot, created);
  return created;
}

export function releaseEngines(): void {
  for (const engine of shared.values()) void engine.then((instance) => {
    instance.terminate();
  }, () => undefined);
  shared.clear();
}
