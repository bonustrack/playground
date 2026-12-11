interface IceServer {
  urls: string[];
  username?: string;
  credential?: string;
}

type Env = (name: string) => string | undefined;
type Fetch = (url: string, init: RequestInit) => Promise<Response>;
type Provider = [name: string, load: (fetchImpl: Fetch) => Promise<unknown>];

const TTL_SECONDS = 21_600;
const PROVIDER_TIMEOUT_MS = 2000;
const STUN_HOST = 'stun.cloudflare.com';
const ALLOWED_HOSTNAMES = new Set(['meet.metro.box', 'localhost', '127.0.0.1', '[::1]']);
const APP_HEADER = 'x-playground';
const ICE_URL = /^(stuns?|turns?):(\[[^\]\s]+\]|[^:?\s]+)(?::(\d+))?(\?\S*)?$/i;

export const config = { path: '/api/ice', rateLimit: { windowLimit: 120, windowSize: 60, aggregateBy: ['ip', 'domain'] } };

export default (req: Request): Promise<Response> => handleIce(req, readEnv, fetch);

function readEnv(name: string): string | undefined {
  const scope = globalThis as {
    Netlify?: { env: { get(key: string): string | undefined } };
    process?: { env: Record<string, string | undefined> };
  };
  return scope.Netlify?.env.get(name) ?? scope.process?.env[name];
}

function reply(status: number, body: object, cacheControl: string, headers: Record<string, string> = {}): Response {
  return Response.json(body, { status, headers: { 'Cache-Control': cacheControl, 'X-Content-Type-Options': 'nosniff', ...headers } });
}

function hostOf(value: string | null | undefined): URL | null {
  if (!value) return null;
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

function fromApp(req: Request, env: Env): boolean {
  if (req.headers.get(APP_HEADER) === '1') return true;
  const self = new URL(req.url).host;
  const site = hostOf(env('URL'))?.host;
  const check = (value: string | null): boolean | undefined => {
    if (!value) return undefined;
    const url = hostOf(value);
    return !!url && (url.host === self || url.host === site || ALLOWED_HOSTNAMES.has(url.hostname));
  };
  return check(req.headers.get('origin')) ?? check(req.headers.get('referer')) ?? req.headers.get('sec-fetch-site') === 'same-origin';
}

function keepUrl(url: string, auth: boolean): boolean {
  const match = ICE_URL.exec(url);
  const scheme = match?.[1]?.toLowerCase();
  if (!match || !scheme) return false;
  const turn = scheme.startsWith('turn');
  const port = match[3] ? Number(match[3]) : scheme.endsWith('s') ? 5349 : 3478;
  if (!turn) return scheme === 'stun' && match[2]?.toLowerCase() === STUN_HOST && port === 3478;
  if (port === 53 || !auth) return false;
  return scheme !== 'turns' || port === 443;
}

export function usableServers(raw: unknown): IceServer[] {
  return (Array.isArray(raw) ? raw : [raw]).flatMap((entry: unknown): IceServer[] => {
    if (typeof entry !== 'object' || entry === null) return [];
    const { urls, username, credential } = entry as Record<string, unknown>;
    const auth = typeof username === 'string' && typeof credential === 'string';
    const list = [urls].flat().filter((url): url is string => typeof url === 'string' && keepUrl(url, auth));
    if (list.length === 0) return [];
    return [auth ? { urls: list, username, credential } : { urls: list }];
  });
}

const isTurn = (server: IceServer): boolean => server.urls.some((url) => /^turns?:/i.test(url));

async function readJson(res: Response): Promise<unknown> {
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

function providers(env: Env): Provider[] {
  const list: Provider[] = [];
  const keyId = env('CF_TURN_KEY_ID');
  const token = env('CF_TURN_KEY_API_TOKEN');
  if (keyId && token) {
    list.push([
      'cloudflare',
      async (fetchImpl) => {
        const res = await fetchImpl(
          `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(keyId)}/credentials/generate-ice-servers`,
          {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ ttl: TTL_SECONDS }),
            signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
          },
        );
        return ((await readJson(res)) as { iceServers?: unknown } | null)?.iceServers;
      },
    ]);
  }
  const domain = env('METERED_DOMAIN')
    ?.trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/+$/, '');
  const apiKey = env('METERED_API_KEY');
  if (domain && apiKey && /^[a-z0-9.-]+$/i.test(domain)) {
    list.push([
      'metered',
      async (fetchImpl) =>
        readJson(
          await fetchImpl(`https://${domain}/api/v1/turn/credentials?apiKey=${encodeURIComponent(apiKey)}`, {
            headers: { Accept: 'application/json' },
            signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
          }),
        ),
    ]);
  }
  return list;
}

export async function handleIce(req: Request, env: Env, fetchImpl: Fetch, now = Date.now()): Promise<Response> {
  if (req.method !== 'GET') return reply(405, { error: 'method not allowed' }, 'no-store', { Allow: 'GET' });
  if (!fromApp(req, env)) return reply(403, { error: 'forbidden' }, 'no-store');
  const configured = providers(env);
  for (const [name, load] of configured) {
    try {
      const iceServers = usableServers(await load(fetchImpl));
      if (iceServers.some(isTurn)) return reply(200, { iceServers, expiresAt: now + TTL_SECONDS * 1000 }, 'private, max-age=3600');
      console.warn(`ice: ${name} returned no usable TURN servers`);
    } catch (error) {
      console.warn(`ice: ${name} failed: ${error instanceof Error ? `${error.name} ${error.message}`.replace(/https?:\/\/\S+/g, '<url>').slice(0, 120) : 'error'}`);
    }
  }
  return reply(200, { iceServers: [], expiresAt: 0 }, configured.length > 0 ? 'no-store' : 'private, max-age=300');
}
