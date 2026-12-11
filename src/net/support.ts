export type SupportProblem = 'no-webrtc' | 'old-browser' | 'in-app' | 'insecure';
export type LocalBlock = 'no-webrtc' | 'no-candidates' | 'udp-blocked' | null;
export type ConnectionPhase = 'starting' | 'looking' | 'alone' | 'connected' | 'offline' | 'failed';

export interface SupportDetails {
  browser: string;
  version: string;
  os: string;
  platform: 'ios' | 'android' | 'desktop';
  inApp: string | null;
  brave: boolean;
  secure: boolean;
  webrtc: 'ok' | 'missing' | 'blocked';
  camera: boolean;
  missing: string[];
  patched: string[];
  userAgent: string;
}

export interface SupportResult {
  ok: boolean;
  problem: SupportProblem | null;
  details: SupportDetails;
}

export interface StatusPerson {
  id: string;
  name: string;
  color: string;
  avatar: string;
}

export interface ConnectionStatus {
  phase: ConnectionPhase;
  openRelays: number;
  peersConnecting: number;
  peersFailed: number;
  reconnecting: readonly StatusPerson[];
  turn: 'on' | 'off' | 'unknown';
  localBlock: LocalBlock;
  clockOffsetMs: number | null;
  clockWrong: boolean;
  updated: boolean;
  lobbyPeople: readonly StatusPerson[];
  roomId: string;
}

export interface CandidateProbe {
  candidates: string[];
  block: LocalBlock;
}

export interface PeerReport {
  id: string;
  name?: string;
  state: string;
  route?: string;
  seconds?: number;
}

export interface ConnectionReportInput {
  status: ConnectionStatus;
  support: SupportResult;
  relays?: readonly { url: string; open: boolean }[];
  candidates?: readonly string[];
  peers?: readonly PeerReport[];
  errors?: readonly string[];
  appVersion?: string;
}

export const INITIAL_CONNECTION_STATUS: ConnectionStatus = {
  phase: 'starting',
  openRelays: 0,
  peersConnecting: 0,
  peersFailed: 0,
  reconnecting: [],
  turn: 'unknown',
  localBlock: null,
  clockOffsetMs: null,
  clockWrong: false,
  updated: false,
  lobbyPeople: [],
  roomId: '',
};

const IN_APP_BROWSERS: readonly (readonly [RegExp, string])[] = [
  [/FBAN\/Messenger|MessengerForiOS|Orca-Android|MessengerLite/, 'Messenger'],
  [/FBAN|FBAV|FB_IAB|FBIOS|FB4A/, 'Facebook'],
  [/Instagram/, 'Instagram'],
  [/musical_ly|BytedanceWebview|TikTok|ByteLocale/, 'TikTok'],
  [/LinkedInApp/, 'LinkedIn'],
  [/\bLine\//, 'LINE'],
  [/Snapchat/, 'Snapchat'],
  [/WhatsApp/, 'WhatsApp'],
  [/MicroMessenger/, 'WeChat'],
  [/\bTwitter/, 'X'],
  [/Pinterest/, 'Pinterest'],
  [/Telegram/, 'Telegram'],
  [/; wv\)/, 'this app'],
];

const BROWSERS: readonly (readonly [string, RegExp])[] = [
  ['Edge', /Edg(?:e|A|iOS)?\/(\d+)/],
  ['Opera', /(?:OPR|OPT)\/(\d+)/],
  ['Samsung Internet', /SamsungBrowser\/(\d+)/],
  ['Firefox', /(?:Firefox|FxiOS)\/(\d+)/],
  ['Chrome', /(?:Chrome|CriOS)\/(\d+)/],
  ['Safari', /Version\/(\d+(?:\.\d+)?).*Safari\//],
];

const patched = new Set<string>();
let checked: SupportResult | null = null;

function hasFunction(target: object | undefined, key: string): boolean {
  return typeof (target as Record<string, unknown> | undefined)?.[key] === 'function';
}

function patch(target: object, key: string, name: string, value: unknown): void {
  if (hasFunction(target, key)) return;
  Object.defineProperty(target, key, { configurable: true, writable: true, value });
  patched.add(name);
}

export function installPolyfills(): void {
  patch(Promise, 'withResolvers', 'Promise.withResolvers', <T>() => {
    let resolve: (value: T) => void = () => undefined;
    let reject: (reason?: unknown) => void = () => undefined;
    const promise = new Promise<T>((done, fail) => {
      resolve = done;
      reject = fail;
    });
    return { promise, resolve, reject };
  });
  patch(Set.prototype, 'difference', 'Set.prototype.difference', function difference<T>(this: Set<T>, other: { has(value: T): boolean }) {
    const result = new Set<T>();
    for (const value of this) if (!other.has(value)) result.add(value);
    return result;
  });
  if (typeof AbortSignal === 'function') {
    patch(AbortSignal, 'any', 'AbortSignal.any', (signals: Iterable<AbortSignal>) => {
      const controller = new AbortController();
      const list = [...signals];
      const aborted = list.find((signal) => signal.aborted);
      if (aborted) {
        controller.abort(aborted.reason);
        return controller.signal;
      }
      for (const signal of list) {
        signal.addEventListener(
          'abort',
          () => {
            controller.abort(signal.reason);
          },
          { once: true },
        );
      }
      return controller.signal;
    });
  }
}

function describeDevice(ua: string, brave: boolean): Pick<SupportDetails, 'browser' | 'version' | 'os' | 'platform'> {
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const android = /Android/.test(ua);
  const iosVersion = /OS (\d+)[_.](\d+)/.exec(ua);
  const os = ios
    ? iosVersion
      ? `iOS ${iosVersion[1]}.${iosVersion[2]}`
      : 'iPadOS'
    : android
      ? `Android ${/Android ([\d.]+)/.exec(ua)?.[1] ?? ''}`.trim()
      : /Windows/.test(ua)
        ? 'Windows'
        : /CrOS/.test(ua)
          ? 'ChromeOS'
          : /Mac OS X|Macintosh/.test(ua)
            ? 'macOS'
            : /Linux/.test(ua)
              ? 'Linux'
              : 'unknown';
  const match = BROWSERS.map(([name, pattern]) => [name, pattern.exec(ua)?.[1]] as const).find(([, version]) => version !== undefined);
  return {
    browser: brave ? 'Brave' : (match?.[0] ?? 'unknown'),
    version: match?.[1] ?? '',
    os,
    platform: ios ? 'ios' : android ? 'android' : 'desktop',
  };
}

function detectInApp(ua: string, platform: SupportDetails['platform']): string | null {
  const known = IN_APP_BROWSERS.find(([pattern]) => pattern.test(ua));
  if (known) return known[1];
  const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return platform === 'ios' && !standalone && !/Safari\//.test(ua) ? 'this app' : null;
}

function probeWebRtc(): SupportDetails['webrtc'] {
  const Peer = (globalThis as { RTCPeerConnection?: typeof RTCPeerConnection }).RTCPeerConnection;
  if (typeof Peer !== 'function') return 'missing';
  try {
    new Peer().close();
    return 'ok';
  } catch {
    return 'blocked';
  }
}

function missingFeatures(): string[] {
  const checks: readonly (readonly [string, boolean])[] = [
    ['Promise.withResolvers', hasFunction(Promise, 'withResolvers')],
    ['Set.prototype.difference', hasFunction(Set.prototype, 'difference')],
    ['AbortSignal.any', typeof AbortSignal === 'function' && hasFunction(AbortSignal, 'any')],
    ['Object.hasOwn', hasFunction(Object, 'hasOwn')],
    ['Array.prototype.at', hasFunction(Array.prototype, 'at')],
    ['Array.prototype.findLast', hasFunction(Array.prototype, 'findLast')],
    ['AbortController', hasFunction(globalThis, 'AbortController')],
    ['TextEncoder', hasFunction(globalThis, 'TextEncoder')],
  ];
  return checks.filter(([, present]) => !present).map(([name]) => name);
}

export function checkSupport(): SupportResult {
  checked ??= detectSupport();
  return checked;
}

function detectSupport(): SupportResult {
  installPolyfills();
  const userAgent = navigator.userAgent;
  const brave = 'brave' in navigator;
  const device = describeDevice(userAgent, brave);
  const details: SupportDetails = {
    ...device,
    inApp: detectInApp(userAgent, device.platform),
    brave,
    secure: window.isSecureContext,
    webrtc: probeWebRtc(),
    camera: hasFunction(navigator.mediaDevices as MediaDevices | undefined, 'getUserMedia'),
    missing: missingFeatures(),
    patched: [...patched],
    userAgent,
  };
  const problem: SupportProblem | null = !details.secure
    ? 'insecure'
    : details.inApp !== null
      ? 'in-app'
      : details.missing.length > 0
        ? 'old-browser'
        : details.webrtc === 'ok'
          ? null
          : 'no-webrtc';
  return { ok: problem === null, problem, details };
}

export async function probeCandidates(
  iceServers: RTCIceServer[],
  signal?: AbortSignal,
  { emptyAfterMs = 3000, timeoutMs = 45_000 } = {},
): Promise<CandidateProbe | null> {
  if (signal?.aborted) return null;
  let peer: RTCPeerConnection;
  try {
    peer = new RTCPeerConnection({ iceServers });
  } catch {
    return { candidates: [], block: 'no-webrtc' };
  }
  const found = new Set<string>();
  const failedUrls = new Set<string>();
  await new Promise<void>((resolve) => {
    const timers = [
      setTimeout(() => {
        if (found.size === 0) finish();
      }, emptyAfterMs),
      setTimeout(finish, timeoutMs),
    ];
    function finish(): void {
      timers.forEach(clearTimeout);
      signal?.removeEventListener('abort', finish);
      resolve();
    }
    signal?.addEventListener('abort', finish);
    peer.onicecandidate = (event): void => {
      if (!event.candidate) {
        finish();
        return;
      }
      const line = event.candidate.candidate;
      const type = / typ (\w+)/.exec(line)?.[1];
      const relayProtocol = (event.candidate as RTCIceCandidate & { relayProtocol?: string | null }).relayProtocol;
      const protocol = type === 'relay' && relayProtocol ? relayProtocol : (line.split(' ')[2]?.toLowerCase() ?? '');
      if (type) found.add(`${type}/${protocol}`);
    };
    peer.addEventListener('icecandidateerror', (event) => {
      if (event.url.startsWith('stun:')) failedUrls.add(event.url);
    });
    peer.createDataChannel('probe');
    peer
      .createOffer()
      .then((offer) => peer.setLocalDescription(offer))
      .catch(finish);
  });
  const stunUrls = peer
    .getConfiguration()
    .iceServers?.flatMap((server) => [server.urls].flat())
    .filter((url) => url.startsWith('stun:'));
  peer.close();
  if (signal?.aborted) return null;
  const candidates = [...found].sort();
  const stunFailed = !!stunUrls?.length && stunUrls.every((url) => failedUrls.has(url));
  const block: LocalBlock =
    candidates.length === 0
      ? 'no-candidates'
      : stunFailed && !candidates.some((candidate) => candidate.startsWith('srflx/'))
        ? 'udp-blocked'
        : null;
  return { candidates, block };
}

function appBuild(): string {
  const entry = [...document.querySelectorAll<HTMLScriptElement>('script[type="module"][src]')].at(-1);
  return entry?.src.split('/').pop() ?? 'unknown';
}

function roomFingerprint(roomId: string): string {
  return roomId ? `set (${roomId.length} characters)` : 'none';
}

function signedSeconds(ms: number): string {
  return `${ms >= 0 ? '+' : ''}${(ms / 1000).toFixed(1)} s`;
}

export function buildConnectionReport({
  status,
  support,
  relays,
  candidates,
  peers = [],
  errors = [],
  appVersion,
}: ConnectionReportInput): string {
  const { details } = support;
  const counts = new Map<string, number>();
  for (const error of errors) counts.set(error, (counts.get(error) ?? 0) + 1);
  const lines = [
    'Playground connection details',
    `Time: ${new Date().toISOString()}`,
    `App: ${appVersion ?? appBuild()}`,
    `Room: ${roomFingerprint(status.roomId)}`,
    `Browser: ${details.browser} ${details.version} on ${details.os}`.replace(/\s+/g, ' '),
    `Support: ${support.problem ?? 'ok'}${details.inApp ? ` (${details.inApp})` : ''}`,
    `Secure page: ${details.secure ? 'yes' : 'no'}, peer connections: ${details.webrtc}, camera access: ${details.camera ? 'yes' : 'no'}`,
    `Patched: ${details.patched.join(', ') || 'none'}, missing: ${details.missing.join(', ') || 'none'}`,
    `Phase: ${status.phase}`,
    `Relays open: ${relays ? `${relays.filter((relay) => relay.open).length} of ${relays.length}` : status.openRelays}`,
    ...(relays ?? []).map((relay) => `  ${relay.open ? 'open  ' : 'closed'} ${relay.url}`),
    `TURN: ${status.turn}`,
    `Local candidates: ${candidates ? candidates.join(', ') || 'none' : 'not checked'}`,
    `Local block: ${status.localBlock ?? 'none'}`,
    `Clock offset: ${status.clockOffsetMs === null ? 'not checked' : signedSeconds(status.clockOffsetMs)}${status.clockWrong ? ', relays reject the time' : ''}`,
    `Lobby: ${status.lobbyPeople.length}, connecting: ${status.peersConnecting}, failed: ${status.peersFailed}, reconnecting: ${status.reconnecting.length}`,
    `Peers: ${peers.length}`,
    ...peers.map(
      (peer) =>
        `  ${peer.name ? `${peer.name} ` : ''}(${peer.id.slice(0, 8)}): ${[peer.state, peer.route, peer.seconds === undefined ? undefined : `${Math.round(peer.seconds)} s`].filter(Boolean).join(', ')}`,
    ),
    `Errors: ${[...counts].map(([error, count]) => (count > 1 ? `${error} x${count}` : error)).join(', ') || 'none'}`,
    `User agent: ${details.userAgent}`,
  ];
  return lines.join('\n');
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    Object.assign(area.style, { position: 'fixed', top: '0', left: '0', opacity: '0' });
    document.body.append(area);
    area.select();
    const copied = document.execCommand('copy');
    area.remove();
    return copied;
  }
}
