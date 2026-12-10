const ROOMS_KEY = 'playground.files.rooms';
const MAX_REMEMBERED_ROOMS = 50;

export function cachedRooms(): string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(ROOMS_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((room): room is string => typeof room === 'string') : [];
  } catch {
    return [];
  }
}

export function rememberRoom(room: string, has: boolean): void {
  try {
    const rooms = cachedRooms().filter((known) => known !== room);
    if (has) rooms.push(room);
    localStorage.setItem(ROOMS_KEY, JSON.stringify(rooms.slice(-MAX_REMEMBERED_ROOMS)));
  } catch {
    return;
  }
}
