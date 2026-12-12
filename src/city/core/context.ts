import type { PerspectiveCamera, Scene } from 'three';
import type { FaceInput } from '../../race/faces';
import type { Owned } from '../../race/visuals';
import type { GameAudio } from '../audio';
import type { Ledger } from '../match/ledger';
import type { MatchConfig } from '../match/rules';
import type { Session } from '../match/session';
import type { CharacterAssets } from '../player/characters';
import type { Faces } from '../player/faces';
import type { Effects } from '../render/fx';
import type { CollisionWorld } from '../sim/collision';
import type { MapData } from '../world/saltworks';
import type { HudState } from './hud';
import type { InputDriver } from './input';
import type { Store } from './store';

export interface GameContext {
  session: Session;
  config: MatchConfig;
  ledger: Ledger;
  myId: string;
  map: MapData;
  world: CollisionWorld;
  scene: Scene;
  camera: PerspectiveCamera;
  owned: Owned;
  fx: Effects;
  audio: GameAudio;
  faces: Faces;
  characters: () => CharacterAssets | null;
  input: InputDriver;
  hud: Store<HudState>;
  compact: boolean;
  faceInputs: () => Record<string, FaceInput>;
  tick: () => number;
  live: () => boolean;
}
