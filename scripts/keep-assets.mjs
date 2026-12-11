import { readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const DIST = 'dist';
const ASSETS = join(DIST, 'assets');
const LIST = 'assets-kept.json';
const KEEP_MS = 7 * 86_400_000;
const MAX_BYTES = 400 * 1024 * 1024;
const MAX_FILES = 3000;
const PARALLEL = 8;
const NAME = /^[\w-][\w.-]*$/;
const REFERENCE = /[\w.-]+-[\w-]{8}\.(?:js|css|wasm)\b/g;

if (process.env.NETLIFY !== 'true' && process.env.KEEP_ASSETS !== '1') process.exit(0);

const site = (process.env.KEEP_ASSETS_FROM || process.env.URL || 'https://meet.metro.box').replace(/\/+$/, '');
const now = Date.now();
const current = new Set(readdirSync(ASSETS));
const safe = (name) => typeof name === 'string' && NAME.test(name) && !name.includes('..');

async function get(path) {
  try {
    const response = await fetch(`${site}/${path}`, { signal: AbortSignal.timeout(30_000), headers: { 'cache-control': 'no-cache' } });
    return response.ok ? response : null;
  } catch {
    return null;
  }
}

async function readList() {
  const response = await get(`${LIST}?at=${now}`);
  if (!response) return null;
  try {
    const list = await response.json();
    const live = Array.isArray(list.live) ? list.live.filter(safe) : [];
    const kept = Object.entries(list.kept ?? {}).filter(([name, time]) => safe(name) && typeof time === 'number');
    return { live, kept };
  } catch {
    return null;
  }
}

async function crawlLive() {
  const page = await get(`?at=${now}`);
  if (!page) return [];
  const found = new Set([...(await page.text()).matchAll(/\/assets\/([\w.-]+)/g)].map((match) => match[1]).filter(safe));
  const queue = [...found];
  while (queue.length > 0 && found.size < MAX_FILES) {
    const name = queue.shift();
    if (!/\.(?:js|css)$/.test(name)) continue;
    const response = await get(`assets/${name}`);
    if (!response) {
      found.delete(name);
      continue;
    }
    for (const match of (await response.text()).matchAll(REFERENCE)) {
      const reference = match[0].replace(/^.*\//, '');
      if (safe(reference) && !found.has(reference)) {
        found.add(reference);
        queue.push(reference);
      }
    }
  }
  return [...found];
}

const previous = (await readList()) ?? { live: await crawlLive(), kept: [] };
const wanted = new Map();
for (const [name, retired] of previous.kept) if (now - retired < KEEP_MS) wanted.set(name, retired);
for (const name of previous.live) wanted.set(name, now);
for (const name of current) wanted.delete(name);

const kept = {};
let bytes = 0;
let failed = 0;
const names = [...wanted.keys()].slice(0, MAX_FILES);
for (let index = 0; index < names.length; index += PARALLEL) {
  await Promise.all(
    names.slice(index, index + PARALLEL).map(async (name) => {
      const response = await get(`assets/${name}`);
      if (!response) {
        failed += 1;
        return;
      }
      const body = Buffer.from(await response.arrayBuffer());
      if (bytes + body.length > MAX_BYTES) return;
      bytes += body.length;
      writeFileSync(join(ASSETS, name), body);
      kept[name] = wanted.get(name);
    }),
  );
}

writeFileSync(join(DIST, LIST), JSON.stringify({ builtAt: now, live: [...current].sort((a, b) => a.localeCompare(b)), kept }));
console.log(`keep-assets: kept ${Object.keys(kept).length} older files (${(bytes / 1048576).toFixed(1)} MB) from ${site}, ${failed} missing`);
