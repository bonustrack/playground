import { useCallback, useEffect, useRef, useState } from 'react';
import type { Activity, RemotePeer } from '../presence';

const SETTLE_MS = 6000;
const SHOW_MS = 12000;
const AGAIN_AFTER_MS = 60000;

interface Invite {
  activity: Activity;
  startedBy: string;
  at: number;
}

export interface ShownInvite {
  activity: Activity;
  startedBy: string;
  people: RemotePeer[];
}

export interface ActivityInvites {
  invite: ShownInvite | null;
  unread: boolean;
  dismiss: () => void;
  hold: (held: boolean) => void;
}

export function useActivityInvites(peers: RemotePeer[], joined: boolean, mine: Activity | null, looking: boolean): ActivityInvites {
  const [invite, setInvite] = useState<Invite | null>(null);
  const [unread, setUnread] = useState<Activity | null>(null);
  const [held, setHeld] = useState(false);
  const seenRef = useRef(new Map<string, { activity: Activity | null; since: number }>());
  const shownRef = useRef(new Map<Activity, number>());
  const inviteRef = useRef(invite);
  const mineRef = useRef(mine);
  const lookingRef = useRef(looking);

  useEffect(() => {
    inviteRef.current = invite;
    mineRef.current = mine;
    lookingRef.current = looking;
  });

  useEffect(() => {
    const now = Date.now();
    const seen = seenRef.current;
    const present = new Set<string>();
    let started: { activity: Activity; by: string } | null = null;
    for (const peer of peers) {
      present.add(peer.id);
      const before = seen.get(peer.id);
      seen.set(peer.id, { activity: peer.activity, since: before?.since ?? now });
      if (!joined || !before || !peer.activity || before.activity === peer.activity || now - before.since < SETTLE_MS) continue;
      started = { activity: peer.activity, by: peer.id };
    }
    for (const id of [...seen.keys()]) if (!present.has(id)) seen.delete(id);
    if (!started || started.activity === mineRef.current) return;
    const current = inviteRef.current;
    if (current?.activity === started.activity) {
      setInvite({ ...current, at: now });
      return;
    }
    if (now - (shownRef.current.get(started.activity) ?? -Infinity) < AGAIN_AFTER_MS) {
      if (!lookingRef.current) setUnread(started.activity);
      return;
    }
    shownRef.current.set(started.activity, now);
    setInvite({ activity: started.activity, startedBy: started.by, at: now });
  }, [joined, peers]);

  const people = invite ? peers.filter((peer) => peer.activity === invite.activity) : [];
  const stale = invite !== null && (!joined || mine === invite.activity || people.length === 0);
  if (stale) setInvite(null);
  if (unread !== null && (looking || mine === unread || !joined)) setUnread(null);

  useEffect(() => {
    if (!invite || held) return;
    const timer = setTimeout(() => {
      setInvite(null);
      if (!lookingRef.current) setUnread(invite.activity);
    }, SHOW_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [held, invite]);

  const dismiss = useCallback((): void => {
    setInvite(null);
    setUnread(null);
    setHeld(false);
  }, []);

  const shown =
    invite && !stale
      ? {
          activity: invite.activity,
          startedBy: invite.startedBy,
          people: [...people].sort((a, b) => Number(b.id === invite.startedBy) - Number(a.id === invite.startedBy)),
        }
      : null;

  return {
    invite: shown,
    unread: unread !== null && !looking && mine !== unread && peers.some((peer) => peer.activity === unread),
    dismiss,
    hold: setHeld,
  };
}
