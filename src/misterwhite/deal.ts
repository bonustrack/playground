import {
  cryptoRandom,
  initialFlow,
  randomHex,
  readLedger,
  readSecret,
  resolveCounts,
  roleCommit,
  secretMatches,
  shuffled,
  wordCommit,
  type Flow,
  type Game,
  type Ledger,
  type Member,
  type Reissue,
  type Role,
  type Secret,
  type Settings,
} from './rules';
import { SEAT_BYTES, ephemeralKeyPair, ledgerBytes, openText, sealText, type KeyPair } from './seal';

interface DealInput {
  players: readonly Member[];
  settings: Settings;
  dealerId: string;
  used: readonly string[];
  now: number;
}

function firstRoundOrder(roles: readonly Role[], random: () => number): number[] {
  const seats = roles.map((_, seat) => seat);
  const openers = seats.filter((seat) => roles[seat] !== 'mw');
  const opener = openers[Math.floor(random() * openers.length)];
  if (opener === undefined) return shuffled(seats, random);
  return [
    opener,
    ...shuffled(
      seats.filter((seat) => seat !== opener),
      random,
    ),
  ];
}

export async function dealGame(input: DealInput): Promise<{ game: Game; flow: Flow; ledger: Ledger } | null> {
  const { drawPair } = await import('./words');
  const seats = input.players.map((player) => ({ id: player.id, n: player.name, c: player.color, a: player.avatar, k: player.pub }));
  const dealer = seats.findIndex((seat) => seat.id === input.dealerId);
  const dealerSeat = seats[dealer];
  if (!dealerSeat) return null;
  const counts = resolveCounts(seats.length, input.settings);
  const pair = drawPair(input.settings.lang, input.settings.cats, input.settings.level, input.used, cryptoRandom);
  const pool: Role[] = [...Array<Role>(counts.civ).fill('civ'), ...Array<Role>(counts.uc).fill('uc'), ...Array<Role>(counts.mw).fill('mw')];
  const roles = shuffled(pool, cryptoRandom);
  const id = randomHex(12);
  const secrets: Secret[] = roles.map((role) => ({
    r: role,
    w: role === 'civ' ? pair.civ : role === 'uc' ? pair.uc : '',
    nr: randomHex(16),
    nw: randomHex(16),
  }));
  const ephemeral = await ephemeralKeyPair();
  const envs = await Promise.all(
    seats.map((seat, index) => sealText(ephemeral.priv, seat.k, id, `seat:${index}`, JSON.stringify(secrets[index] ?? null), SEAT_BYTES)),
  );
  const ledger: Ledger = { seats: secrets, civ: pair.civ, uc: pair.uc, pair: pair.key };
  const game: Game = {
    id,
    at: input.now,
    dealer,
    lang: input.settings.lang,
    clue: input.settings.clue,
    talk: input.settings.talk,
    end: input.settings.end,
    counts,
    seats,
    rc: secrets.map((secret, seat) => roleCommit(id, seat, secret.r, secret.nr)),
    wc: secrets.map((secret, seat) => wordCommit(id, seat, secret.w, secret.nw)),
    epk: ephemeral.pub,
    envs,
    ledger: await sealText(ephemeral.priv, dealerSeat.k, id, 'ledger', JSON.stringify(ledger), ledgerBytes(seats.length)),
    order1: firstRoundOrder(roles, cryptoRandom),
    seed: randomHex(16),
  };
  return { game, flow: initialFlow(game, input.now), ledger };
}

export async function openSecret(game: Game, seat: number, keys: KeyPair, reissued: Reissue | null): Promise<Secret | null> {
  const original = game.seats[seat];
  const envelope = game.envs[seat];
  const source =
    reissued && reissued.k === keys.pub
      ? { epk: reissued.epk, box: { iv: reissued.iv, ct: reissued.ct } }
      : original && envelope && original.k === keys.pub
        ? { epk: game.epk, box: envelope }
        : null;
  if (!source) return null;
  const secret = readSecret(await openText(keys.priv, source.epk, game.id, `seat:${seat}`, source.box));
  return secret && secretMatches(game, seat, secret) ? secret : null;
}

export async function openLedger(game: Game, keys: KeyPair): Promise<Ledger | null> {
  if (game.seats[game.dealer]?.k !== keys.pub) return null;
  return readLedger(await openText(keys.priv, game.epk, game.id, 'ledger', game.ledger), game);
}

export async function reissueSecret(game: Game, seat: number, pub: string, secret: Secret): Promise<Reissue> {
  const ephemeral = await ephemeralKeyPair();
  const box = await sealText(ephemeral.priv, pub, game.id, `seat:${seat}`, JSON.stringify(secret), SEAT_BYTES);
  return { g: game.id, k: pub, epk: ephemeral.pub, iv: box.iv, ct: box.ct };
}
