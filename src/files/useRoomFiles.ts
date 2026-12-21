import { translate } from '../language';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import type { AppRecord, JsonValue } from '../board';
import { hasFilesDb } from '../history';
import type { PresenceSession, UserProfile } from '../presence';
import type { FilesEngine, FilesSnapshot, PlaygroundImage } from './engine';

export const FILES_NS = 'files';

export interface RoomFiles {
  engine: FilesEngine | null;
  ensure: () => Promise<FilesEngine>;
}

export const RoomFilesContext = createContext<RoomFiles>({
  engine: null,
  ensure: () => Promise.reject(new Error(translate('Files are not available here'))),
});

export function useRoomFilesContext(): RoomFiles {
  return useContext(RoomFilesContext);
}

const EMPTY: FilesSnapshot = {
  ready: false,
  settled: false,
  files: [],
  folders: [],
  byKey: new Map(),
  content: new Map(),
  holders: new Map(),
  draft: [],
  outbox: [],
  uploads: [],
};
const noSubscription = (): (() => void) => () => undefined;

export function useFilesValue<T extends string | number | boolean>(engine: FilesEngine | null, select: (snapshot: FilesSnapshot) => T): T {
  return useSyncExternalStore(engine?.subscribe ?? noSubscription, () => select(engine?.getSnapshot() ?? EMPTY));
}

export function useFilesSnapshot(engine: FilesEngine | null): FilesSnapshot {
  return useSyncExternalStore(engine?.subscribe ?? noSubscription, () => engine?.getSnapshot() ?? EMPTY);
}

interface Options {
  sessionRef: RefObject<PresenceSession | null>;
  sessionId: string | null;
  joined: boolean;
  roomId: string;
  profile: UserProfile;
  peerIds: readonly string[];
  records: readonly AppRecord[];
  playground: readonly PlaygroundImage[];
  subscribe: (listener: (body: JsonValue, from: string) => void) => () => void;
  removeAsset: (assetId: string) => void;
}

export function useRoomFiles(
  options: Options,
): RoomFiles & { serve: (key: string, from: string | null) => Promise<ArrayBuffer | null> | null } {
  const { sessionRef, sessionId, joined, roomId, profile, peerIds, records, playground, subscribe, removeAsset } = options;
  const [engine, setEngine] = useState<FilesEngine | null>(null);
  const engineRef = useRef<FilesEngine | null>(null);
  const loadingRef = useRef<Promise<FilesEngine> | null>(null);
  const profileRef = useRef(profile);
  const removeAssetRef = useRef(removeAsset);
  const scope = joined && sessionId ? `${roomId}/${sessionId}` : null;
  const scopeRef = useRef(scope);

  useEffect(() => {
    profileRef.current = profile;
    removeAssetRef.current = removeAsset;
  }, [profile, removeAsset]);

  useEffect(() => {
    scopeRef.current = scope;
    return () => {
      engineRef.current?.destroy();
      engineRef.current = null;
      loadingRef.current = null;
      setEngine(null);
    };
  }, [scope]);

  const ensure = useCallback((): Promise<FilesEngine> => {
    if (engineRef.current) return Promise.resolve(engineRef.current);
    const wanted = scopeRef.current;
    if (!wanted) return Promise.reject(new Error(translate('Join the call to share files')));
    loadingRef.current ??= import('./engine').then(({ createFilesEngine }) => {
      if (scopeRef.current !== wanted) throw new Error(translate('The room changed'));
      const session = sessionRef.current;
      if (!session || wanted !== roomId + '/' + session.sessionId) throw new Error(translate('The room changed'));
      const created = createFilesEngine({
        ownerId: session.sessionId.slice(0, 32),
        roomId,
        me: () => ({ name: profileRef.current.name.slice(0, 28), avatar: profileRef.current.avatar, color: profileRef.current.color }),
        write: (key, value) => session.setAppState(FILES_NS, key, value),
        restore: (restored) => session.restoreAppRecords(restored),
        send: (body, to) => session.sendApp(FILES_NS, body, to),
        request: (clientId, key, request) => session.requestAsset(clientId, key, request) ?? Promise.resolve(null),
        postChat: (text, files) => session.sendChatMessage(text, files),
        removeAsset: (assetId) => {
          removeAssetRef.current(assetId);
        },
      });
      engineRef.current = created;
      setEngine(created);
      return created;
    });
    const loading = loadingRef.current;
    loading.catch(() => {
      if (loadingRef.current === loading) loadingRef.current = null;
    });
    return loading;
  }, [roomId, sessionRef]);

  const cached = useMemo(() => scope !== null && hasFilesDb(), [scope]);
  const needed = scope !== null && (records.length > 0 || cached);
  useEffect(() => {
    if (needed) void ensure().catch(() => undefined);
  }, [ensure, needed]);

  useEffect(() => {
    engine?.setRecords(records);
  }, [engine, records]);

  useEffect(() => {
    engine?.setPeers(peerIds);
  }, [engine, peerIds]);

  useEffect(() => {
    engine?.setPlayground(playground);
  }, [engine, playground]);

  useEffect(() => {
    if (!engine) return;
    return subscribe((body, from) => {
      engine.receive(body, from);
    });
  }, [engine, subscribe]);

  const serve = useCallback(
    (key: string, from: string | null): Promise<ArrayBuffer | null> | null => {
      if (!key.startsWith('f:') || !scopeRef.current) return null;
      return ensure().then(
        (ready) => ready.serve(key, from) ?? null,
        () => null,
      );
    },
    [ensure],
  );

  return useMemo(() => ({ engine, ensure, serve }), [engine, ensure, serve]);
}
