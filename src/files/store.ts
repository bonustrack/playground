import { translate } from '../language';
import type { AppRecord } from '../board';
import { filesDb } from '../history';

const DB_VERSION = 1;
const META = 'meta';
const CONTENT = 'content';
const RECORDS = 'records';

export interface StoredMeta {
  id: string;
  room: string;
  hash: string;
  size: number;
  used: number;
  manifest: Uint8Array<ArrayBuffer>;
}

interface StoredRecord {
  id: string;
  room: string;
  record: AppRecord;
}

function done(request: IDBRequest): Promise<unknown> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => {
      resolve(request.result);
    };
    request.onerror = () => {
      reject(request.error ?? new Error(translate('Storage failed')));
    };
  });
}

function finished(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => {
      resolve();
    };
    transaction.onerror = () => {
      reject(transaction.error ?? new Error(translate('Storage failed')));
    };
    transaction.onabort = () => {
      reject(transaction.error ?? new Error(translate('Storage aborted')));
    };
  });
}

export interface FileStore {
  listMeta: (room: string | null) => Promise<StoredMeta[]>;
  readContent: (room: string, hash: string) => Promise<Blob | null>;
  writeContent: (meta: StoredMeta, blob: Blob) => Promise<void>;
  touch: (meta: StoredMeta) => Promise<void>;
  removeContent: (ids: string[]) => Promise<void>;
  listRecords: (room: string) => Promise<AppRecord[]>;
  writeRecords: (room: string, put: AppRecord[], remove: string[]) => Promise<void>;
}

export function contentId(room: string, hash: string): string {
  return `${room}/${hash}`;
}

export async function openStore(): Promise<FileStore | null> {
  const name = await filesDb();
  if (!name) return null;
  let db: IDBDatabase;
  try {
    const request = indexedDB.open(name, DB_VERSION);
    request.onupgradeneeded = () => {
      const upgrade = request.result;
      upgrade.createObjectStore(META, { keyPath: 'id' }).createIndex('room', 'room');
      upgrade.createObjectStore(CONTENT);
      upgrade.createObjectStore(RECORDS, { keyPath: 'id' }).createIndex('room', 'room');
    };
    db = (await done(request)) as IDBDatabase;
  } catch {
    return null;
  }
  db.onversionchange = () => {
    db.close();
  };
  const tx = (stores: string[], mode: IDBTransactionMode): IDBTransaction => db.transaction(stores, mode);

  return {
    async listMeta(room) {
      const store = tx([META], 'readonly').objectStore(META);
      const all = room === null ? store.getAll() : store.index('room').getAll(room);
      return (await done(all)) as StoredMeta[];
    },
    async readContent(room, hash) {
      const value = await done(tx([CONTENT], 'readonly').objectStore(CONTENT).get(contentId(room, hash)));
      return value instanceof Blob ? value : null;
    },
    async writeContent(meta, blob) {
      const transaction = tx([META, CONTENT], 'readwrite');
      transaction.objectStore(CONTENT).put(blob, meta.id);
      transaction.objectStore(META).put(meta);
      await finished(transaction);
    },
    async touch(meta) {
      const transaction = tx([META], 'readwrite');
      transaction.objectStore(META).put(meta);
      await finished(transaction);
    },
    async removeContent(ids) {
      if (ids.length === 0) return;
      const transaction = tx([META, CONTENT], 'readwrite');
      for (const id of ids) {
        transaction.objectStore(META).delete(id);
        transaction.objectStore(CONTENT).delete(id);
      }
      await finished(transaction);
    },
    async listRecords(room) {
      const rows = (await done(tx([RECORDS], 'readonly').objectStore(RECORDS).index('room').getAll(room))) as StoredRecord[];
      return rows.map((row) => row.record);
    },
    async writeRecords(room, put, remove) {
      if (put.length + remove.length === 0) return;
      const transaction = tx([RECORDS], 'readwrite');
      const store = transaction.objectStore(RECORDS);
      for (const record of put) store.put({ id: `${room}/${record.key}`, room, record } satisfies StoredRecord);
      for (const key of remove) store.delete(`${room}/${key}`);
      await finished(transaction);
    },
  };
}
