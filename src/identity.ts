import { callCache } from './history';
import { sha256 } from './bataille/sha256';

const curve = { name: 'ECDSA', namedCurve: 'P-256' };
const algorithm = { name: 'ECDSA', hash: 'SHA-256' };
const encode = (bytes: ArrayBuffer): string => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const decode = (value: string): Uint8Array<ArrayBuffer> => {
  const raw = atob(value);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
};
const encoder = new TextEncoder();
const verificationKeys = callCache(new Map<string, { encoded: string; key: Promise<CryptoKey> }>());
const fingerprint = (key: string): string => sha256(key).slice(0, 32);
const payload = (room: string, domain: string, id: string, value: unknown): Uint8Array<ArrayBuffer> =>
  encoder.encode(JSON.stringify([room, domain, id, value]));

export interface Proof {
  key: string;
  sig: string;
}

export interface Identity {
  id: string;
  sign: (domain: string, value: unknown) => Promise<Proof>;
}

export function sameOwner(a: unknown, b: unknown): boolean {
  return (
    typeof a === 'string' &&
    typeof b === 'string' &&
    (a === b || (/^[a-f0-9]{40}$/.test(a) && /^[a-f0-9]{40}$/.test(b) && a.slice(0, 32) === b.slice(0, 32)))
  );
}

export async function createIdentity(room: string, active: () => boolean = () => true): Promise<Identity> {
  const slot = 'playground.writer.' + room;
  let saved: JsonWebKey | null = null;
  try {
    saved = JSON.parse(sessionStorage.getItem(slot) ?? 'null') as JsonWebKey | null;
  } catch {
    saved = null;
  }
  let secret: CryptoKey | undefined;
  if (saved) {
    try {
      secret = await crypto.subtle.importKey('jwk', saved, curve, false, ['sign']);
    } catch {
      saved = null;
    }
  }
  if (!saved || !secret) {
    const pair = await crypto.subtle.generateKey(curve, true, ['sign', 'verify']);
    secret = pair.privateKey;
    saved = await crypto.subtle.exportKey('jwk', secret);
    if (active()) {
      try {
        sessionStorage.setItem(slot, JSON.stringify(saved));
      } catch {
        return identify(room, saved, secret);
      }
    }
  }
  return identify(room, saved, secret);
}

async function identify(room: string, jwk: JsonWebKey, secret: CryptoKey): Promise<Identity> {
  const pub = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y }, curve, true, ['verify']);
  const key = encode(await crypto.subtle.exportKey('raw', pub));
  const id = fingerprint(key) + crypto.randomUUID().slice(0, 8);
  return {
    id,
    async sign(domain, value) {
      return { key, sig: encode(await crypto.subtle.sign(algorithm, secret, payload(room, domain, id, value))) };
    },
  };
}

export async function verify(room: string, domain: string, id: string, value: unknown, proof?: Proof): Promise<boolean> {
  try {
    if (
      !proof ||
      typeof proof.key !== 'string' ||
      typeof proof.sig !== 'string' ||
      proof.key.length !== 88 ||
      proof.sig.length !== 88 ||
      typeof id !== 'string' ||
      !/^[a-f0-9]{40}$/.test(id)
    )
      return false;
    let cached = verificationKeys.get(id);
    if (!cached || cached.encoded !== proof.key) {
      if (!id.startsWith(fingerprint(proof.key))) return false;
      const key = crypto.subtle.importKey('raw', decode(proof.key), curve, false, ['verify']);
      cached = { encoded: proof.key, key };
      verificationKeys.set(id, cached);
      if (verificationKeys.size > 128) verificationKeys.delete(verificationKeys.keys().next().value ?? '');
      void key.catch(() => {
        if (verificationKeys.get(id)?.key === key) verificationKeys.delete(id);
      });
    }
    return await crypto.subtle.verify(algorithm, await cached.key, decode(proof.sig), payload(room, domain, id, value));
  } catch {
    return false;
  }
}

export interface Contact {
  id: string;
  publicKey: string;
  proof: Proof;
}

export interface PrivateMail {
  sender: Contact;
  to: string;
  iv: Uint8Array<ArrayBuffer>;
  data: ArrayBuffer;
}

export async function mailbox(room: string, identity: Identity) {
  const params = { name: 'ECDH', namedCurve: 'P-256' };
  const pair = await crypto.subtle.generateKey(params, false, ['deriveKey']);
  const publicKey = encode(await crypto.subtle.exportKey('raw', pair.publicKey));
  const contact: Contact = { id: identity.id, publicKey, proof: await identity.sign('contact', publicKey) };
  const shared = async (other: Contact): Promise<CryptoKey> => {
    if (
      typeof other.publicKey !== 'string' ||
      other.publicKey.length !== 88 ||
      !(await verify(room, 'contact', other.id, other.publicKey, other.proof))
    )
      throw new Error('Invalid contact');
    const peer = await crypto.subtle.importKey('raw', decode(other.publicKey), params, false, []);
    return crypto.subtle.deriveKey({ name: 'ECDH', public: peer }, pair.privateKey, { name: 'AES-GCM', length: 256 }, false, [
      'encrypt',
      'decrypt',
    ]);
  };
  return {
    contact,
    async send(to: Contact, message: unknown): Promise<PrivateMail> {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const data = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv, additionalData: payload(room, 'mail', identity.id, to.id) },
        await shared(to),
        new TextEncoder().encode(JSON.stringify(message)),
      );
      return { sender: contact, to: to.id, iv, data };
    },
    async read(mail: PrivateMail): Promise<unknown> {
      if (mail.to !== identity.id || !(mail.data instanceof ArrayBuffer) || mail.data.byteLength > 300000) return null;
      const clear = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: mail.iv, additionalData: payload(room, 'mail', mail.sender.id, identity.id) },
        await shared(mail.sender),
        mail.data,
      );
      return JSON.parse(new TextDecoder().decode(clear)) as unknown;
    },
  };
}
