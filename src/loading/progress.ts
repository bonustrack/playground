import { translate } from '../language';
import { useSyncExternalStore } from 'react';

export interface Loading {
  fraction: number | null;
}

interface Part {
  got: number;
  size: number | null;
  done: boolean;
  failed: boolean;
}

interface Task {
  parts: Set<Part>;
  shown: boolean;
  timer: number;
  snapshot: Loading | null;
}

type Bytes = Uint8Array<ArrayBuffer>;

const SHOW_AFTER_MS = 300;
const BRIDGE_MS = 600;
const FLUSH_MS = 100;

const tasks = new Map<string, Task>();
const shownUntil = new Map<string, number>();
const finished = new Map<string, boolean>();
const running = new Map<string, { part: Part; bytes: Promise<Bytes> }>();
const warmed = new Set<string>();
const listeners = new Set<() => void>();
let flushTimer: number | null = null;

function fractionOf(task: Task): number | null {
  let got = 0;
  let size = 0;
  for (const part of task.parts) {
    if (part.size === null) continue;
    got += Math.min(part.got, part.size);
    size += part.size;
  }
  return size > 0 ? Math.floor((got / size) * 1000) / 1000 : null;
}

function measure(task: Task): Loading | null {
  if (!task.shown) return null;
  const fraction = fractionOf(task);
  return task.snapshot?.fraction === fraction ? task.snapshot : { fraction };
}

function flush(): void {
  if (flushTimer !== null) window.clearTimeout(flushTimer);
  flushTimer = null;
  let changed = false;
  for (const [name, task] of tasks) {
    if ([...task.parts].every((part) => part.done)) {
      window.clearTimeout(task.timer);
      tasks.delete(name);
      if (task.shown) {
        shownUntil.set(name, performance.now() + BRIDGE_MS);
        finished.set(name, ![...task.parts].some((part) => part.failed));
      }
      changed ||= task.snapshot !== null;
      continue;
    }
    const next = measure(task);
    if (next === task.snapshot) continue;
    task.snapshot = next;
    changed = true;
  }
  if (changed) for (const listener of listeners) listener();
}

function soon(): void {
  flushTimer ??= window.setTimeout(flush, FLUSH_MS);
}

function taskFor(name: string): Task {
  const known = tasks.get(name);
  if (known) return known;
  finished.delete(name);
  const task: Task = { parts: new Set(), shown: (shownUntil.get(name) ?? 0) > performance.now(), timer: 0, snapshot: null };
  if (!task.shown)
    task.timer = window.setTimeout(() => {
      task.shown = true;
      flush();
    }, SHOW_AFTER_MS);
  tasks.set(name, task);
  return task;
}

async function pull(url: string, part: Part, keep: boolean): Promise<Bytes> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(translate('Failed to fetch {0} ({1})', url, response.status));
  const length = Number(response.headers.get('content-length'));
  if (part.size === null && length > 0 && !response.headers.has('content-encoding')) part.size = length;
  const pieces: Bytes[] = [];
  const reader = response.body?.getReader();
  if (reader) {
    for (let read = await reader.read(); !read.done; read = await reader.read()) {
      part.got += read.value.byteLength;
      if (keep) pieces.push(read.value);
      soon();
    }
  } else {
    const whole = new Uint8Array(await response.arrayBuffer());
    part.got = whole.byteLength;
    pieces.push(whole);
  }
  if (!keep) return new Uint8Array();
  if (pieces.length === 1 && pieces[0]) return pieces[0];
  const bytes = new Uint8Array(part.got);
  let offset = 0;
  for (const piece of pieces) {
    bytes.set(piece, offset);
    offset += piece.byteLength;
  }
  return bytes;
}

function download(name: string, url: string, size: number | null, keep: boolean): Promise<Bytes> {
  const key = keep ? `keep ${url}` : url;
  let job = running.get(key);
  if (!job) {
    const part: Part = { got: 0, size, done: false, failed: false };
    const settle = (failed: boolean): void => {
      part.done = true;
      part.failed = failed;
      running.delete(key);
      queueMicrotask(flush);
    };
    const bytes = pull(url, part, keep).then(
      (value) => {
        settle(false);
        return value;
      },
      (error: unknown) => {
        settle(true);
        throw error;
      },
    );
    job = { part, bytes };
    running.set(key, job);
  }
  job.part.size ??= size;
  taskFor(name).parts.add(job.part);
  queueMicrotask(flush);
  return job.bytes;
}

export const hrefOf = (url: string): string => new URL(url, document.baseURI).href;

export function versioned(url: string, versions: Record<string, string>): string {
  const version = versions[url.replace(/^\.\//, '')];
  return version ? `${url}?v=${version}` : url;
}

export function warm(name: string, url: string, size: number | null = null): Promise<void> {
  const href = hrefOf(url);
  if (warmed.has(href) || (!running.has(href) && performance.getEntriesByName(href).length > 0)) return Promise.resolve();
  return download(name, href, size, false).then(() => {
    warmed.add(href);
  });
}

export function fetchBytes(name: string, url: string, size: number | null = null): Promise<Bytes> {
  return download(name, hrefOf(url), size, true);
}

export async function fetchPicture(name: string, url: string, size: number | null = null): Promise<string> {
  const bytes = await fetchBytes(name, url, size);
  return URL.createObjectURL(new Blob([bytes]));
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const subscribeLoading = subscribe;

export function progressOf(name: string): number | null {
  const task = tasks.get(name);
  return task ? fractionOf(task) : null;
}

export function loadingOf(name: string): Loading | null {
  return tasks.get(name)?.snapshot ?? null;
}

export function useLoading(name: string | null): Loading | null {
  return useSyncExternalStore(subscribe, () => (name ? loadingOf(name) : null));
}

export function useLoaded(name: string | null): boolean {
  return useSyncExternalStore(subscribe, () => (name ? finished.get(name) === true : false));
}
