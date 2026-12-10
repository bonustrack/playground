export type CandidateType = 'host' | 'srflx' | 'prflx' | 'relay';
export type CandidateCounts = Record<CandidateType, number>;
export type IceSource = 'default' | 'cache' | 'network' | 'test';
export type ConnectionPhase = 'idle' | 'connecting' | 'connected' | 'interrupted' | 'failed' | 'closed';

export interface IceState {
  iceServers: RTCIceServer[];
  turn: boolean;
  source: IceSource;
  expiresAt: number;
}

export interface SelectedPair {
  local: CandidateType;
  remote?: CandidateType;
  protocol?: string;
  relayProtocol?: string;
}

export interface ConnectionInfo {
  id: number;
  phase: ConnectionPhase;
  createdAt: number;
  remoteAt: number;
  connectedAt: number;
  endedAt: number;
  gathering: RTCIceGatheringState;
  iceState: RTCIceConnectionState;
  state: RTCPeerConnectionState;
  candidates: CandidateCounts;
  pair?: SelectedPair;
}

export interface NetSnapshot {
  at: number;
  turn: boolean;
  iceAnswered: boolean;
  iceSource: IceSource;
  pending: number;
  connected: number;
  failed: number;
  relayed: number;
  lastFailureAt: number;
  lastConnectedAt: number;
  localCandidateTypes: CandidateCounts;
  connections: readonly ConnectionInfo[];
}

const DEFAULT_ICE_SERVERS: readonly RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

const ENDPOINT = '/api/ice';
const CACHE_KEY = 'playground.ice';
const TEST_KEY = 'playground.ice.test';
const HOUR_MS = 3_600_000;
const MAX_CACHE_MS = 48 * HOUR_MS;
const FETCH_TIMEOUT_MS = 10_000;
const MIN_REFRESH_MS = 60_000;
const RETRY_MS = 600_000;
const AUTH_RETRY_MS = 300_000;
const FAILED_RETRY_MS: readonly number[] = [5000, 30_000, 120_000];
const MIN_ATTEMPT_GAP_MS = 5000;
const UNCONFIGURED_RECHECK_MS = 600_000;
export const PENDING_DELAY_MS = 1500;
export const STALL_MS = 15_000;
export const FAILED_TTL_MS = 75_000;
const CLOSE_FAILED_MS = 1000;
const RETAIN_MS = 120_000;
const MAX_CONNECTIONS = 64;
const ICE_URL = /^(stuns?|turns?):\S+$/i;
const TURN_URL = /^turns?:/i;
const CANDIDATE_TYPE = /\styp\s(host|srflx|prflx|relay)\b/;

interface Fetched {
  iceServers: RTCIceServer[];
  expiresAt: number;
}

type FetchResult = { kind: 'ok'; fetched: Fetched } | { kind: 'none' } | { kind: 'error' };

interface Tracked {
  info: ConnectionInfo;
  closedAt: number;
}

interface StatsRow {
  type?: string;
  selectedCandidatePairId?: string;
  localCandidateId?: string;
  remoteCandidateId?: string;
  selected?: boolean;
  nominated?: boolean;
  state?: string;
  candidateType?: string;
  protocol?: string;
  relayProtocol?: string;
}

const iceServers: RTCIceServer[] = [...DEFAULT_ICE_SERVERS];
let iceState: IceState = { iceServers, turn: false, source: 'default', expiresAt: 0 };
let inflight: Promise<IceState> | undefined;
let refreshTimer: ReturnType<typeof setTimeout> | undefined;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let lastAuthRetry = 0;
let failStreak = 0;
let lastAttemptAt = 0;
let lastNoneAt = 0;
let onlineWatched = false;
let iceAnswered = false;
const serverTimeListeners = new Set<(offsetMs: number) => void>();

const records = new Map<RTCPeerConnection, Tracked>();
const totals = emptyCounts();
const listeners = new Set<() => void>();
let nextId = 1;
let lastFailureAt = 0;
let lastConnectedAt = 0;
let queued = false;
let snapshot = buildSnapshot();
let trackedClass: typeof RTCPeerConnection | null | undefined;

function emptyCounts(): CandidateCounts {
  return { host: 0, srflx: 0, prflx: 0, relay: 0 };
}

function asCandidateType(value: unknown): CandidateType | undefined {
  return value === 'host' || value === 'srflx' || value === 'prflx' || value === 'relay' ? value : undefined;
}

function candidateType(candidate: RTCIceCandidate): CandidateType | undefined {
  return asCandidateType(candidate.type ?? CANDIDATE_TYPE.exec(candidate.candidate)?.[1]);
}

const urlsOf = (server: RTCIceServer): string[] => [server.urls].flat();

function hasTurn(servers: readonly RTCIceServer[]): boolean {
  return servers.some((server) => urlsOf(server).some((url) => TURN_URL.test(url)));
}

function cleanServers(value: unknown): RTCIceServer[] | null {
  if (!Array.isArray(value)) return null;
  return value.flatMap((entry: unknown): RTCIceServer[] => {
    if (typeof entry !== 'object' || entry === null) return [];
    const { urls, username, credential } = entry as Record<string, unknown>;
    const auth = typeof username === 'string' && typeof credential === 'string';
    const list = [urls]
      .flat()
      .filter((url): url is string => typeof url === 'string' && ICE_URL.test(url) && (auth || !TURN_URL.test(url)));
    if (list.length === 0) return [];
    return [auth ? { urls: list, username, credential } : { urls: list }];
  });
}

function withDefaults(extra: readonly RTCIceServer[]): RTCIceServer[] {
  const seen = new Set(DEFAULT_ICE_SERVERS.flatMap(urlsOf));
  return [
    ...DEFAULT_ICE_SERVERS,
    ...extra.flatMap((server) => {
      const urls = urlsOf(server).filter((url) => !seen.has(url));
      return urls.length > 0 ? [{ ...server, urls }] : [];
    }),
  ];
}

function accepted(servers: RTCIceServer[]): boolean {
  if (typeof RTCPeerConnection !== 'function') return true;
  try {
    new RTCPeerConnection({ iceServers: servers }).close();
    return true;
  } catch {
    return false;
  }
}

function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    return;
  }
}

function freshUntil(expiresAt: unknown): expiresAt is number {
  const now = Date.now();
  return typeof expiresAt === 'number' && expiresAt - HOUR_MS > now && expiresAt < now + MAX_CACHE_MS;
}

function readCache(): Fetched | null {
  try {
    const raw = JSON.parse(readStorage(CACHE_KEY) ?? 'null') as { iceServers?: unknown; expiresAt?: unknown } | null;
    const servers = cleanServers(raw?.iceServers);
    return servers && hasTurn(servers) && freshUntil(raw?.expiresAt) ? { iceServers: servers, expiresAt: raw.expiresAt } : null;
  } catch {
    return null;
  }
}

function readTestServers(): RTCIceServer[] | null {
  try {
    const raw = new URLSearchParams(location.search).get('ice') ?? readStorage(TEST_KEY);
    if (raw === null) return null;
    const parsed: unknown = raw === 'none' ? [] : JSON.parse(raw);
    return cleanServers(Array.isArray(parsed) ? parsed : (parsed as { iceServers?: unknown } | null)?.iceServers);
  } catch {
    return null;
  }
}

async function fetchIce(): Promise<FetchResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const sentAt = Date.now();
    const startedAt = performance.now();
    const res = await fetch(ENDPOINT, {
      signal: controller.signal,
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json', 'X-Playground': '1' },
    });
    const serverNow = Date.parse(res.headers.get('date') ?? '');
    if (Number.isFinite(serverNow)) {
      const offset = Math.round(serverNow + 500 - (sentAt + (performance.now() - startedAt) / 2));
      serverTimeListeners.forEach((listener) => listener(offset));
    }
    if (res.status === 404) return { kind: 'none' };
    if (!res.ok) return { kind: 'error' };
    const body = (await res.json()) as { iceServers?: unknown; expiresAt?: unknown };
    const servers = cleanServers(body.iceServers);
    if (!servers || !hasTurn(servers) || !accepted(withDefaults(servers))) return { kind: 'none' };
    if (typeof body.expiresAt !== 'number') return { kind: 'error' };
    const expiresAt = Number.isFinite(serverNow) ? Date.now() + body.expiresAt - serverNow : body.expiresAt;
    return freshUntil(expiresAt) ? { kind: 'ok', fetched: { iceServers: servers, expiresAt } } : { kind: 'error' };
  } catch {
    return { kind: 'error' };
  } finally {
    clearTimeout(timer);
  }
}

export function onServerTime(listener: (offsetMs: number) => void): () => void {
  serverTimeListeners.add(listener);
  return () => {
    serverTimeListeners.delete(listener);
  };
}

function reconfigure(pc: RTCPeerConnection, servers: RTCIceServer[]): void {
  try {
    pc.setConfiguration({ ...pc.getConfiguration(), iceServers: servers });
  } catch {
    return;
  }
}

function scheduleRefresh(delay = iceState.expiresAt - HOUR_MS - Date.now()): void {
  clearTimeout(refreshTimer);
  refreshTimer = undefined;
  if (iceState.source !== 'cache' && iceState.source !== 'network') return;
  refreshTimer = setTimeout(
    () => {
      void refreshIceServers().then((state) => {
        if (state.expiresAt - HOUR_MS <= Date.now()) scheduleRefresh(RETRY_MS);
      });
    },
    Math.max(delay, MIN_REFRESH_MS),
  );
}

function apply(extra: readonly RTCIceServer[], source: IceSource, expiresAt: number): IceState {
  const next = withDefaults(extra);
  const changed = JSON.stringify(next) !== JSON.stringify(iceServers);
  iceServers.splice(0, iceServers.length, ...next);
  iceState = { iceServers, turn: hasTurn(next), source, expiresAt };
  iceAnswered = true;
  if (changed) for (const [pc, tracked] of records) if (!tracked.closedAt) reconfigure(pc, next);
  scheduleRefresh();
  emit();
  return iceState;
}

export function getIceState(): IceState {
  return iceState;
}

function scheduleFailedRetry(): void {
  clearTimeout(retryTimer);
  const delay = FAILED_RETRY_MS[Math.min(failStreak, FAILED_RETRY_MS.length) - 1] ?? RETRY_MS;
  retryTimer = setTimeout(() => {
    retryTimer = undefined;
    if (!iceState.turn) void refreshIceServers();
  }, delay);
}

function watchOnline(): void {
  if (onlineWatched || typeof window === 'undefined') return;
  onlineWatched = true;
  window.addEventListener('online', requestIceRetry);
}

export function refreshIceServers(): Promise<IceState> {
  if (iceState.source === 'test') return Promise.resolve(iceState);
  watchOnline();
  inflight ??= fetchIce()
    .then((result) => {
      lastAttemptAt = Date.now();
      if (!iceAnswered) {
        iceAnswered = true;
        emit();
      }
      if (result.kind === 'error') {
        failStreak += 1;
        if (!iceState.turn) scheduleFailedRetry();
        return iceState;
      }
      failStreak = 0;
      clearTimeout(retryTimer);
      retryTimer = undefined;
      if (result.kind === 'none') {
        lastNoneAt = Date.now();
        return iceState;
      }
      writeStorage(CACHE_KEY, JSON.stringify(result.fetched));
      return apply(result.fetched.iceServers, 'network', result.fetched.expiresAt);
    })
    .finally(() => {
      inflight = undefined;
    });
  return inflight;
}

export function requestIceRetry(): void {
  if (iceState.turn || iceState.source === 'test' || inflight) return;
  const now = Date.now();
  if (now - lastAttemptAt < MIN_ATTEMPT_GAP_MS) return;
  if (failStreak === 0 && lastNoneAt > 0 && now - lastNoneAt < UNCONFIGURED_RECHECK_MS) return;
  void refreshIceServers();
}

export async function loadIceServers({ timeoutMs = 1500 }: { timeoutMs?: number } = {}): Promise<IceState> {
  const test = import.meta.env.DEV ? readTestServers() : null;
  if (test) return apply(test, 'test', 0);
  if ((iceState.source === 'network' || iceState.source === 'cache') && freshUntil(iceState.expiresAt)) return iceState;
  const cached = readCache();
  if (cached && accepted(withDefaults(cached.iceServers))) return apply(cached.iceServers, 'cache', cached.expiresAt);
  if (!inflight) {
    const now = Date.now();
    if (failStreak > 0 && now - lastAttemptAt < MIN_ATTEMPT_GAP_MS) return iceState;
    if (failStreak === 0 && lastNoneAt > 0 && now - lastNoneAt < UNCONFIGURED_RECHECK_MS) return iceState;
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<IceState>((resolve) => {
    timer = setTimeout(() => resolve(iceState), timeoutMs);
  });
  try {
    return await Promise.race([refreshIceServers(), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

function onTurnAuthError(): void {
  if (iceState.source !== 'cache' && iceState.source !== 'network') return;
  if (Date.now() - lastAuthRetry < AUTH_RETRY_MS) return;
  lastAuthRetry = Date.now();
  writeStorage(CACHE_KEY, null);
  void refreshIceServers();
}

function phaseOf({ info, closedAt }: Tracked, now: number): ConnectionPhase {
  if (closedAt) return info.connectedAt || !info.remoteAt ? 'closed' : 'failed';
  if (info.connectedAt) return info.state === 'connected' ? 'connected' : 'interrupted';
  if (info.state === 'failed' || info.iceState === 'failed') return 'failed';
  if (!info.remoteAt) return 'idle';
  return now - info.remoteAt > STALL_MS ? 'failed' : 'connecting';
}

function prune(now: number): void {
  for (const [pc, tracked] of records) if (tracked.closedAt && now - tracked.closedAt > RETAIN_MS) records.delete(pc);
  for (const [pc] of records) {
    if (records.size <= MAX_CONNECTIONS) break;
    records.delete(pc);
  }
}

function buildSnapshot(): NetSnapshot {
  const now = Date.now();
  prune(now);
  const connections = [...records.values()].map((tracked) => {
    const phase = phaseOf(tracked, now);
    const { info } = tracked;
    if (phase !== info.phase) {
      info.phase = phase;
      if (phase === 'failed' || phase === 'closed') info.endedAt ||= now;
      if (phase === 'failed') {
        lastFailureAt = now;
        setTimeout(emit, FAILED_TTL_MS + 100);
      }
    }
    return { ...info, candidates: { ...info.candidates } };
  });
  const count = (phase: ConnectionPhase) => connections.filter((info) => info.phase === phase).length;
  return {
    at: now,
    turn: iceState.turn,
    iceAnswered,
    iceSource: iceState.source,
    pending: count('connecting'),
    connected: count('connected'),
    failed: count('failed'),
    relayed: connections.filter((info) => info.phase === 'connected' && (info.pair?.local === 'relay' || info.pair?.remote === 'relay'))
      .length,
    lastFailureAt,
    lastConnectedAt,
    localCandidateTypes: { ...totals },
    connections,
  };
}

function emit(): void {
  if (queued) return;
  queued = true;
  queueMicrotask(() => {
    queued = false;
    snapshot = buildSnapshot();
    for (const listener of listeners) listener();
  });
}

export function describeConnection(pc: RTCPeerConnection | null | undefined): ConnectionInfo | undefined {
  const tracked = pc ? records.get(pc) : undefined;
  return tracked ? { ...tracked.info, candidates: { ...tracked.info.candidates } } : undefined;
}

export const netStore = {
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  getSnapshot(): NetSnapshot {
    return snapshot;
  },
};

function readPair(pc: RTCPeerConnection, info: ConnectionInfo, retry: boolean): void {
  pc.getStats()
    .then((stats) => {
      const rows = new Map<string, StatsRow>();
      stats.forEach((row: StatsRow, id: string) => rows.set(id, row));
      const all = [...rows.values()];
      const selectedId = all.find((row) => row.type === 'transport' && row.selectedCandidatePairId)?.selectedCandidatePairId;
      const pair =
        (selectedId ? rows.get(selectedId) : undefined) ??
        all.find((row) => row.type === 'candidate-pair' && (row.selected || (row.nominated && row.state === 'succeeded')));
      const local = pair?.localCandidateId ? rows.get(pair.localCandidateId) : undefined;
      const remote = pair?.remoteCandidateId ? rows.get(pair.remoteCandidateId) : undefined;
      const localType = asCandidateType(local?.candidateType);
      if (localType) {
        info.pair = {
          local: localType,
          remote: asCandidateType(remote?.candidateType),
          protocol: local?.protocol,
          relayProtocol: local?.relayProtocol,
        };
        emit();
      } else if (retry) {
        setTimeout(() => readPair(pc, info, false), 1000);
      }
    })
    .catch(() => undefined);
}

function track(pc: RTCPeerConnection): void {
  const info: ConnectionInfo = {
    id: nextId++,
    phase: 'idle',
    createdAt: Date.now(),
    remoteAt: 0,
    connectedAt: 0,
    endedAt: 0,
    gathering: pc.iceGatheringState,
    iceState: pc.iceConnectionState,
    state: pc.connectionState,
    candidates: emptyCounts(),
  };
  records.set(pc, { info, closedAt: 0 });
  pc.addEventListener('icecandidate', ({ candidate }) => {
    const type = candidate ? candidateType(candidate) : undefined;
    if (!type) return;
    info.candidates[type] += 1;
    totals[type] += 1;
    emit();
  });
  pc.addEventListener('icegatheringstatechange', () => {
    info.gathering = pc.iceGatheringState;
    emit();
  });
  pc.addEventListener('signalingstatechange', () => {
    if (!info.remoteAt && pc.remoteDescription) {
      info.remoteAt = Date.now();
      setTimeout(emit, PENDING_DELAY_MS + 50);
      setTimeout(emit, STALL_MS + 100);
    }
    emit();
  });
  const onState = () => {
    info.iceState = pc.iceConnectionState;
    info.state = pc.connectionState;
    if (info.state === 'connected' && !info.connectedAt) {
      info.connectedAt = Date.now();
      lastConnectedAt = info.connectedAt;
      readPair(pc, info, true);
    }
    if (info.state === 'failed') {
      setTimeout(() => {
        if (pc.connectionState === 'failed') pc.close();
      }, CLOSE_FAILED_MS);
    }
    emit();
  };
  pc.addEventListener('iceconnectionstatechange', onState);
  pc.addEventListener('connectionstatechange', onState);
  pc.addEventListener('icecandidateerror', (event) => {
    if (event.errorCode === 401 && TURN_URL.test(event.url)) onTurnAuthError();
  });
  emit();
}

function untrack(pc: RTCPeerConnection): void {
  const tracked = records.get(pc);
  if (!tracked || tracked.closedAt) return;
  tracked.closedAt = Date.now();
  tracked.info.state = 'closed';
  tracked.info.iceState = 'closed';
  setTimeout(emit, RETAIN_MS + 100);
  emit();
}

export function trackedPeerConnection(): typeof RTCPeerConnection | undefined {
  if (trackedClass === undefined) {
    trackedClass =
      typeof RTCPeerConnection === 'function'
        ? class TrackedPeerConnection extends RTCPeerConnection {
            constructor(configuration?: RTCConfiguration) {
              super(configuration);
              track(this);
            }

            override close(): void {
              super.close();
              untrack(this);
            }
          }
        : null;
  }
  return trackedClass ?? undefined;
}
