import type { ComponentType } from 'react';
import { createStore, type Store } from './store';
import type { CrosshairKind, FeedEntry, HudService, HudSlot, HudSlotProps, TouchButton, Vec3 } from './types';

export interface ToastView {
  key: number;
  text: string;
  tone: 'info' | 'good' | 'bad';
  until: number;
}

export interface FeedView extends FeedEntry {
  key: number;
  at: number;
}

export interface MountView {
  id: string;
  slot: HudSlot;
  component: ComponentType<HudSlotProps>;
}

export interface HudStores {
  toast: Store<ToastView | null>;
  feed: Store<FeedView[]>;
  hit: Store<{ key: number; kind: 'hit' | 'kill' | 'head' }>;
  hurt: Store<{ key: number; amount: number; angle: number | null }>;
  crosshair: Store<CrosshairKind>;
  mounts: Store<MountView[]>;
  touch: Store<TouchButton[]>;
}

const FEED_LIFE_MS = 7000;
const TOAST_MS = 2200;

export function createHud(listener: () => Vec3 & { yaw: number }): { service: HudService; stores: HudStores } {
  const stores: HudStores = {
    toast: createStore<ToastView | null>(null),
    feed: createStore<FeedView[]>([]),
    hit: createStore<{ key: number; kind: 'hit' | 'kill' | 'head' }>({ key: 0, kind: 'hit' }),
    hurt: createStore({ key: 0, amount: 0, angle: null as number | null }),
    crosshair: createStore<CrosshairKind>('default'),
    mounts: createStore<MountView[]>([]),
    touch: createStore<TouchButton[]>([]),
  };
  const crosshairs = new Map<string, CrosshairKind>();
  const touchByOwner = new Map<string, readonly TouchButton[]>();
  let key = 0;
  let toastTimer = 0;

  const service: HudService = {
    toast: (text, options) => {
      key += 1;
      const ms = options?.ms ?? TOAST_MS;
      stores.toast.set({ key, text, tone: options?.tone ?? 'info', until: performance.now() + ms });
      window.clearTimeout(toastTimer);
      const shown = key;
      toastTimer = window.setTimeout(() => {
        if (stores.toast.get()?.key === shown) stores.toast.set(null);
      }, ms);
    },
    feed: (entry) => {
      key += 1;
      const now = performance.now();
      stores.feed.set((current) => [...current.filter((item) => now - item.at < FEED_LIFE_MS).slice(-4), { ...entry, key, at: now }]);
    },
    hitMarker: (kind = 'hit') => {
      key += 1;
      stores.hit.set({ key, kind });
    },
    hurt: (amount, from) => {
      key += 1;
      let angle: number | null = null;
      if (from) {
        const me = listener();
        const toward = Math.atan2(-(from.x - me.x), -(from.z - me.z));
        angle = Math.atan2(Math.sin(toward - me.yaw), Math.cos(toward - me.yaw));
      }
      stores.hurt.set({ key, amount, angle });
    },
    setCrosshair: (owner, kind) => {
      if (kind === null) crosshairs.delete(owner);
      else crosshairs.set(owner, kind);
      stores.crosshair.set([...crosshairs.values()].at(-1) ?? 'default');
    },
    mount: (slot, id, component) => {
      stores.mounts.set((current) => [...current.filter((item) => item.id !== id), { id, slot, component }]);
      return () => {
        stores.mounts.set((current) => current.filter((item) => item.id !== id));
      };
    },
    touchButtons: (owner, buttons) => {
      if (buttons.length === 0) touchByOwner.delete(owner);
      else touchByOwner.set(owner, buttons);
      stores.touch.set([...touchByOwner.values()].flat());
    },
  };
  return { service, stores };
}

export function pruneFeed(stores: HudStores, now: number): void {
  const feed = stores.feed.get();
  if (feed.some((entry) => now - entry.at > FEED_LIFE_MS)) stores.feed.set(feed.filter((entry) => now - entry.at <= FEED_LIFE_MS));
}
