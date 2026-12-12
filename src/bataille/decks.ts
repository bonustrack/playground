import { matchingDeck, type Game } from './rules';

export function retainDeck(copies: readonly Game[], next: Game): Game[] {
  return [next, ...copies.filter((game) => game.id === next.id && game !== next)].slice(0, 8);
}

export function confirmedDeck(state: Game | null, copies: readonly Game[], me: string): Game | null {
  if (!state?.hidden || (state.ref !== me && state.backup !== me)) return null;
  return copies.find((deck) => deck.seq === state.seq && matchingDeck(state, deck)) ?? null;
}

export function waitingForDeck(state: Game | null, previous: Game | null, me: string): boolean {
  return (
    !!state?.hidden &&
    state.backup === me &&
    state.ref !== me &&
    previous?.id === state.id &&
    previous.ref === state.ref &&
    previous.digest === state.digest &&
    previous.seq < state.seq
  );
}
