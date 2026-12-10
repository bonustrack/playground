import type { Participant } from '../meet/types';
import type { Counts, Flow, Game, Member, PendingClaim, Role, Scores, Secret, Settings } from './rules';

export interface SeatView {
  index: number;
  name: string;
  color: string;
  avatar: string;
  person: Participant | null;
  present: boolean;
  active: boolean;
  alive: boolean;
  role: Role | null;
  word: string | null;
  clues: string[];
  acked: boolean;
  voted: boolean;
  isMe: boolean;
}

export interface Player {
  member: Member;
  person: Participant | null;
  isMe: boolean;
}

export interface LobbyModel {
  players: Player[];
  watchers: Participant[];
  joined: boolean;
  counts: Counts;
  settings: Settings;
  scores: Scores;
  canStart: boolean;
  startHint: string;
  starting: boolean;
  keysReady: boolean;
}

export interface LobbyActions {
  onJoin: () => void;
  onLeave: () => void;
  onStart: () => void;
}

interface ClaimAsk {
  claim: PendingClaim;
  person: Participant | null;
}

export interface TableModel {
  game: Game;
  flow: Flow;
  seats: SeatView[];
  mySeat: number;
  secret: Secret | null | undefined;
  myVote: number | null;
  voteReady: boolean;
  offers: SeatView[];
  myClaim: PendingClaim | null;
  asks: ClaimAsk[];
  joinedNext: boolean;
  canEnd: boolean;
}

export interface TableActions {
  onAck: () => void;
  onVote: (seat: number) => void;
  onClue: (text: string) => void;
  onGuess: (text: string) => void;
  onEnd: () => void;
  onClaim: (seat: number) => void;
  onCancelClaim: () => void;
  onConfirm: (claim: PendingClaim) => void;
  onDismiss: (claim: PendingClaim) => void;
  onToggleNext: () => void;
}

export interface ResultsModel {
  game: Game;
  flow: Flow;
  seats: SeatView[];
  mySeat: number;
  scores: Scores;
  civWord: string | null;
  ucWord: string | null;
  canPlayAgain: boolean;
  starting: boolean;
}
