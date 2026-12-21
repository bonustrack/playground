const pending = new Set<Promise<void>>();

async function drawings<Result>(
  room: string,
  mode: IDBTransactionMode,
  request: (store: IDBObjectStore) => IDBRequest<Result>,
): Promise<Result> {
  const database = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open(`croquis:${room}`, 1);
    open.onupgradeneeded = () => open.result.createObjectStore('drawings');
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  try {
    return await new Promise<Result>((resolve, reject) => {
      const transaction = database.transaction('drawings', mode);
      const result = request(transaction.objectStore('drawings'));
      transaction.oncomplete = () => resolve(result.result);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}

export function saveDrawing(room: string, game: string, turn: number, drawer: string, canvas: HTMLCanvasElement): Promise<void> {
  const task = new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('PNG encoding failed'))), 'image/png');
  }).then(async (png) => {
    await drawings(room, 'readwrite', (store) => store.put({ game, turn, png }, [game, turn, drawer]));
  });
  pending.add(task);
  return task.finally(() => pending.delete(task));
}

export async function downloadDrawings(room: string, game?: string): Promise<number> {
  await Promise.allSettled([...pending]);
  const items: { game: string; turn: number; png: Blob }[] = await drawings(room, 'readonly', (store) =>
    store.getAll(game ? IDBKeyRange.bound([game], [game, []]) : undefined),
  );
  if (!items.length) return 0;
  const { zipSync } = await import('fflate');
  const files: Record<string, Uint8Array> = {};
  const games = new Set<string>();
  for (const [index, item] of items.entries()) {
    games.add(item.game);
    files[`game-${games.size}/turn-${item.turn}-${index + 1}.png`] = new Uint8Array(await item.png.arrayBuffer());
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([new Uint8Array(zipSync(files, { level: 0 }))], { type: 'application/zip' }));
  link.download = game ? 'croquis-game.zip' : 'croquis-room.zip';
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  return items.length;
}
