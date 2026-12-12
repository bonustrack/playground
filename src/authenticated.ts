import { type BoardDelta, isAppRecord } from './board';
import { type Identity, type Proof, verify } from './identity';

const domains = ['apps', 'messages', 'transcript', 'raceFinishes'] as const;
type Domain = (typeof domains)[number];
type Entry = NonNullable<BoardDelta[Domain]>[number];
const limits = { apps: 2000, messages: 200, transcript: 3000, raceFinishes: 64 };

function author(entry: Entry): string {
  if ('editorId' in entry) return entry.editorId;
  if ('authorId' in entry) return entry.authorId;
  if ('by' in entry) return entry.by;
  return entry.playerId;
}

function content(entry: Entry): unknown {
  const { proof: _proof, ...data } = entry;
  return data;
}

function singleApp(delta: BoardDelta): boolean {
  return (
    Array.isArray(delta.apps) &&
    delta.apps.length === 1 &&
    delta.messages === undefined &&
    delta.transcript === undefined &&
    delta.raceFinishes === undefined
  );
}

export async function signDelta(identity: Identity, delta: BoardDelta): Promise<void> {
  const app = singleApp(delta) && delta.apps?.[0];
  if (app) {
    if (app.editorId !== identity.id) throw new Error('Wrong writer');
    app.proof = await identity.sign('apps', content(app));
    return;
  }
  await Promise.all(
    domains.flatMap((domain) =>
      (delta[domain] ?? []).map(async (entry) => {
        if (author(entry) !== identity.id) throw new Error('Wrong writer');
        entry.proof = await identity.sign(domain, content(entry));
      }),
    ),
  );
}

export async function authenticate(room: string, delta: BoardDelta, from: string, snapshot: boolean): Promise<BoardDelta> {
  if (singleApp(delta)) {
    const app = delta.apps?.[0];
    if (isAppRecord(app) && (snapshot || app.editorId === from) && (await verify(room, 'apps', app.editorId, content(app), app.proof)))
      return delta;
    return { ...delta, apps: [] };
  }
  const result = { ...delta };
  for (const domain of domains) {
    const entries = delta[domain];
    delete result[domain];
    if (!Array.isArray(entries) || entries.length > limits[domain]) continue;
    const accepted: Entry[] = [];
    for (let offset = 0; offset < entries.length; offset += 32) {
      const batch = entries.slice(offset, offset + 32);
      const valid = await Promise.all(
        batch.map(async (entry) => {
          if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return false;
          if (domain === 'apps' ? !isAppRecord(entry) : JSON.stringify(entry).length > 8192) return false;
          const id = author(entry);
          if (!snapshot && id !== from) return false;
          if (domain === 'transcript' && (!('speakerId' in entry) || entry.speakerId !== id || entry.by !== id)) return false;
          if (domain === 'messages' && (!('authorId' in entry) || entry.authorId !== id)) return false;
          if (domain === 'raceFinishes' && (!('playerId' in entry) || entry.playerId !== id)) return false;
          return verify(room, domain, id, content(entry), entry.proof as Proof);
        }),
      );
      accepted.push(...batch.filter((_, i) => valid[i]));
    }
    Object.assign(result, { [domain]: accepted });
  }
  return result;
}
