import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const DIST = 'dist';
const SIGNALING = 'src/net/signaling';

const html = readFileSync(`${DIST}/index.html`, 'utf8');
const inline = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(
  (match) => `'sha256-${createHash('sha256').update(match[1]).digest('base64')}'`,
);

const originOf = (url) => {
  const parsed = new URL(url);
  return `${parsed.protocol}//${parsed.host}`;
};
const relays = readdirSync(SIGNALING)
  .filter((name) => name.endsWith('.ts'))
  .flatMap((name) => [...readFileSync(`${SIGNALING}/${name}`, 'utf8').matchAll(/['"`](wss:\/\/[\w.-]+(?::\d+)?)[^'"`]*['"`]/g)])
  .map((match) => originOf(match[1]));
if (relays.length === 0) {
  console.error('headers: no signaling relays found');
  process.exit(1);
}
const signals = String(process.env.VITE_SIGNAL_URL ?? '')
  .split(/[\s,]+/)
  .filter((url) => /^wss?:\/\/\S+$/.test(url))
  .map(originOf);

const policy = [
  "default-src 'self'",
  `script-src 'self' 'wasm-unsafe-eval' ${inline.join(' ')}`.trim(),
  "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://cdn.stamp.fyi https://i.ytimg.com",
  "media-src 'self' data: blob:",
  "font-src 'self' data:",
  `connect-src 'self' data: blob: https: ${[...new Set([...relays, ...signals])].join(' ')}`,
  "frame-src 'self' blob: https://www.youtube-nocookie.com",
  "object-src 'self' blob:",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const headers = {
  'Content-Security-Policy': policy,
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy':
    'camera=(self), microphone=(self), display-capture=(self), geolocation=(), payment=(), usb=(), serial=(), hid=(), bluetooth=(), browsing-topics=()',
};

writeFileSync(
  `${DIST}/_headers`,
  `/*\n${Object.entries(headers)
    .map(([name, value]) => `  ${name}: ${value}`)
    .join('\n')}\n`,
);
console.log(
  `headers: wrote ${DIST}/_headers with ${inline.length} inline script hash(es) and ${relays.length + signals.length} relay origin(s)`,
);
