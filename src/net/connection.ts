import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useNewerBuild } from '../components/Guard';
import { FAILED_TTL_MS, loadIceServers, netStore, onServerTime, PENDING_DELAY_MS, type NetSnapshot } from './ice';
import {
  clockRejections,
  getClockOffset,
  getSignalingHealth,
  measureClockOffset,
  onClockRejection,
  setClockOffset,
  subscribeSignalingHealth,
  type SignalingHealth,
} from './signaling';
import {
  buildConnectionReport,
  checkSupport,
  copyText,
  probeCandidates,
  type CandidateProbe,
  type ConnectionPhase,
  type ConnectionStatus,
  type PeerReport,
  type StatusPerson,
} from './support';

export interface SessionSignals {
  phase: 'connecting' | 'ready' | 'failed';
  since: number;
  joinedAt: number;
  webrtcPeers: number;
  failedPeers: number;
  reconnecting: readonly StatusPerson[];
  errors: readonly string[];
}

export interface SessionDetails {
  peers: PeerReport[];
  errors: readonly string[];
}

export const INITIAL_SESSION_SIGNALS: SessionSignals = {
  phase: 'connecting',
  since: 0,
  joinedAt: 0,
  webrtcPeers: 0,
  failedPeers: 0,
  reconnecting: [],
  errors: [],
};

const ICE_WAIT_MS = 1500;
const CLOCK_WAIT_MS = 1000;
const CLOCK_FIX_MIN_MS = 10_000;
const CLOCK_CHANGE_MIN_MS = 2000;
const CLOCK_RETRY_MS: readonly number[] = [3000, 10_000, 30_000, 120_000];
const CLOCK_MIN_GAP_MS = 5000;
const CLOCK_REJECTIONS_TO_WARN = 2;
const ALONE_AFTER_MS = 5000;
const OFFLINE_AFTER_MS = 12_000;
const PROBE_DELAY_MS = 1500;
const PROBE_SERVERS: RTCIceServer[] = [{ urls: 'stun:stun.cloudflare.com:3478' }];

const listeners = new Set<() => void>();
let version = 0;
let networkReady: Promise<void> | null = null;
let iceSettled = false;
let clockSample: number | null = null;
let clockAttempts = 0;
let clockTimer: ReturnType<typeof setTimeout> | undefined;
let clockInflight: Promise<void> | null = null;
let lastClockAttemptAt = 0;
let probe: CandidateProbe | null = null;
let probeRun: AbortController | null = null;
let probeTimer: ReturnType<typeof setTimeout> | undefined;
let usableSince = 0;
let unusableSince = Date.now();

function changed(): void {
  version += 1;
  listeners.forEach((listener) => listener());
}

function trackUsable(health: SignalingHealth): void {
  const usable = health.subscribedRelays > 0;
  if (usable === usableSince > 0) return;
  usableSince = usable ? Date.now() : 0;
  unusableSince = usable ? 0 : Date.now();
  changed();
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function applyClockSample(offset: number): void {
  clockSample = offset;
  clockAttempts = 0;
  clearTimeout(clockTimer);
  const desired = Math.abs(offset) >= CLOCK_FIX_MIN_MS ? offset : 0;
  if (Math.abs(desired - getClockOffset()) >= CLOCK_CHANGE_MIN_MS) setClockOffset(desired);
  changed();
}

function measureClock(): Promise<void> {
  if (clockInflight) return clockInflight;
  lastClockAttemptAt = Date.now();
  clockInflight = measureClockOffset({ apply: false }).then((offset) => {
    clockInflight = null;
    if (offset !== null) {
      applyClockSample(offset);
      return;
    }
    if (clockSample !== null) return;
    clockAttempts += 1;
    clearTimeout(clockTimer);
    clockTimer = setTimeout(
      () => {
        void measureClock();
      },
      CLOCK_RETRY_MS[Math.min(clockAttempts, CLOCK_RETRY_MS.length) - 1],
    );
    changed();
  });
  return clockInflight;
}

function remeasureClock(): void {
  if (clockInflight || Date.now() - lastClockAttemptAt < CLOCK_MIN_GAP_MS) return;
  void measureClock();
}

function remeasureIfUnknown(): void {
  if (clockSample === null && document.visibilityState !== 'hidden') remeasureClock();
}

async function runProbe(): Promise<void> {
  if (checkSupport().details.webrtc !== 'ok' || !navigator.onLine) return;
  probeRun?.abort();
  const run = new AbortController();
  probeRun = run;
  const result = await probeCandidates(PROBE_SERVERS, run.signal);
  if (!result || probeRun !== run) return;
  probeRun = null;
  probe = result;
  changed();
}

function scheduleProbe(): void {
  clearTimeout(probeTimer);
  probeTimer = setTimeout(() => {
    void runProbe();
  }, PROBE_DELAY_MS);
}

export function prepareNetwork(): Promise<void> {
  networkReady ??= (async () => {
    subscribeSignalingHealth(trackUsable);
    onServerTime(applyClockSample);
    onClockRejection(() => {
      remeasureClock();
      changed();
    });
    window.addEventListener('online', remeasureIfUnknown);
    window.addEventListener('online', scheduleProbe);
    (navigator as Navigator & { connection?: EventTarget }).connection?.addEventListener('change', scheduleProbe);
    document.addEventListener('visibilitychange', remeasureIfUnknown);
    await Promise.all([
      loadIceServers({ timeoutMs: ICE_WAIT_MS }).catch(() => undefined),
      Promise.race([measureClock(), wait(CLOCK_WAIT_MS)]),
    ]);
    iceSettled = true;
    changed();
    scheduleProbe();
  })();
  return networkReady;
}

function subscribeLocal(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function subscribeOnline(listener: () => void): () => void {
  window.addEventListener('online', listener);
  window.addEventListener('offline', listener);
  return () => {
    window.removeEventListener('online', listener);
    window.removeEventListener('offline', listener);
  };
}

const subscribeNet = (listener: () => void): (() => void) => netStore.subscribe(listener);
const readTurn = (): boolean => netStore.getSnapshot().turn;
const readIceAnswered = (): boolean => netStore.getSnapshot().iceAnswered;
const readVersion = (): number => version;
const readOnline = (): boolean => navigator.onLine;
const readSubscribed = (): number => getSignalingHealth().subscribedRelays;
const readOpen = (): number => getSignalingHealth().openRelays;

function countPending(net: NetSnapshot, since: number): number {
  if (since <= 0) return 0;
  return net.connections.filter(
    (connection) =>
      connection.createdAt >= since &&
      connection.createdAt > net.lastConnectedAt &&
      connection.phase === 'connecting' &&
      net.at - connection.remoteAt >= PENDING_DELAY_MS,
  ).length;
}

function hasStalled(net: NetSnapshot, since: number): boolean {
  if (since <= 0) return false;
  return net.connections.some(
    (connection) =>
      connection.createdAt >= since &&
      connection.createdAt > net.lastConnectedAt &&
      connection.phase === 'failed' &&
      connection.state !== 'closed' &&
      net.at - (connection.endedAt || net.at) < FAILED_TTL_MS,
  );
}

interface ConnectionInputs {
  session: SessionSignals;
  roomId: string;
  lobbyPeople: readonly StatusPerson[];
}

export function useConnectionStatus({ session, roomId, lobbyPeople }: ConnectionInputs): ConnectionStatus {
  const subscribedRelays = useSyncExternalStore(subscribeSignalingHealth, readSubscribed);
  const openRelays = useSyncExternalStore(subscribeSignalingHealth, readOpen);
  const turnOn = useSyncExternalStore(subscribeNet, readTurn);
  const iceAnswered = useSyncExternalStore(subscribeNet, readIceAnswered);
  const online = useSyncExternalStore(subscribeOnline, readOnline);
  useSyncExternalStore(subscribeLocal, readVersion);
  const [now, setNow] = useState(Date.now);
  const { since } = session;
  const peersConnecting = useSyncExternalStore(subscribeNet, () => countPending(netStore.getSnapshot(), since));
  const stalled = useSyncExternalStore(subscribeNet, () => hasStalled(netStore.getSnapshot(), since));
  const joined = session.phase === 'ready' && session.joinedAt > 0;
  const aloneAt = joined && usableSince ? Math.max(usableSince, session.joinedAt) + ALONE_AFTER_MS : 0;
  const offlineAt = joined && unusableSince ? Math.max(unusableSince, session.joinedAt) + OFFLINE_AFTER_MS : 0;

  useEffect(() => {
    const current = Date.now();
    const next = [aloneAt, offlineAt].filter((at) => at > 0 && at > now).sort((a, b) => a - b)[0];
    if (next === undefined) return;
    const timer = setTimeout(
      () => {
        setNow(Date.now());
      },
      Math.max(0, next - current + 50),
    );
    return () => {
      clearTimeout(timer);
    };
  }, [aloneAt, offlineAt, now]);

  const peersFailed = Math.max(session.failedPeers, stalled ? 1 : 0);
  const support = checkSupport();

  let phase: ConnectionPhase;
  if (!online) phase = 'offline';
  else if (session.webrtcPeers > 0) phase = 'connected';
  else if (session.phase === 'failed') phase = 'failed';
  else if (!joined) phase = 'starting';
  else if (offlineAt > 0 && now >= offlineAt && subscribedRelays === 0) phase = 'offline';
  else if (aloneAt > 0 && now >= aloneAt && peersConnecting === 0) phase = 'alone';
  else phase = 'looking';

  const turn = turnOn ? 'on' : iceSettled && iceAnswered ? 'off' : 'unknown';
  const localBlock = support.details.webrtc !== 'ok' ? 'no-webrtc' : (probe?.block ?? null);
  const clockOffsetMs = clockSample === null ? null : -clockSample;
  const clockWrong = clockSample === null && clockRejections() >= CLOCK_REJECTIONS_TO_WARN;
  const updated = useNewerBuild(phase === 'alone') && phase === 'alone';
  const { reconnecting } = session;
  return useMemo(
    () => ({
      phase,
      openRelays,
      peersConnecting,
      peersFailed,
      reconnecting,
      turn,
      localBlock,
      clockOffsetMs,
      clockWrong,
      updated,
      lobbyPeople,
      roomId,
    }),
    [
      phase,
      openRelays,
      peersConnecting,
      peersFailed,
      reconnecting,
      turn,
      localBlock,
      clockOffsetMs,
      clockWrong,
      updated,
      lobbyPeople,
      roomId,
    ],
  );
}

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

export async function copyConnectionDetails(status: ConnectionStatus, details: SessionDetails | null): Promise<boolean> {
  const health = getSignalingHealth();
  const net = netStore.getSnapshot();
  const relays = health.relays.map((relay) => {
    const note = relay.state === 'open' ? (relay.subscribed ? '' : 'not subscribed') : relay.state;
    const reason = relay.lastError && relay.state !== 'open' ? `, ${relay.lastError}` : '';
    return { url: `${hostOf(relay.url)}${note ? ` (${note}${reason})` : ''}`, open: relay.state === 'open' };
  });
  const report = buildConnectionReport({
    status,
    support: checkSupport(),
    relays,
    candidates: probe?.candidates,
    peers: details?.peers ?? [],
    errors: details?.errors ?? [],
  });
  const applied = getClockOffset();
  const extra = [
    `Clock correction: ${applied === 0 ? 'none' : `${Math.round(applied / 1000)} s`}, relays rejecting the time: ${clockRejections()}`,
    `Signaling: ${health.subscribedRelays} subscribed, ${health.meshPeers} mesh peers, fast announce ${health.fastAnnounce ? 'on' : 'off'}`,
    `Connections: ${net.connected} connected (${net.relayed} relayed), ${net.pending} pending, ${net.failed} failed, servers ${net.iceSource}`,
    `Gathered: ${Object.entries(net.localCandidateTypes)
      .map(([type, count]) => `${type} ${count}`)
      .join(', ')}`,
  ];
  return copyText(`${report}\n${extra.join('\n')}`);
}
