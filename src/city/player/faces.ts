import { disposeFace, refreshFace, setFaceSource } from '../../race/faces';
import { trackFace, type FaceBox } from '../../race/faceTracker';
import { round } from '../core/math';
import type { GameContext, System } from '../core/types';
import type { LocalPlayerDriver } from './local';

const FACE_REFRESH_MS = 66;

export function createFacesSystem(): System {
  let ctx: GameContext;
  let trackedStream: MediaStream | null = null;
  let stopTracking: (() => void) | null = null;
  let myBox: FaceBox | null = null;
  let timer = 0;

  const refresh = (): void => {
    const player = ctx.player as LocalPlayerDriver;
    const inputs = ctx.faces();
    const me = ctx.me();
    const mine = inputs[me.id];
    const stream = mine?.stream ?? null;
    const rig = player.rig;
    if (stream !== trackedStream) {
      stopTracking?.();
      stopTracking = null;
      trackedStream = stream;
      myBox = null;
      rig.face.target = null;
      if (stream) {
        stopTracking = trackFace(stream, (box) => {
          if (box) myBox = box;
          rig.face.target = myBox;
        });
      }
    }
    player.faceBox = trackedStream && myBox ? [round(myBox.x, 1000), round(myBox.y, 1000), round(myBox.size, 1000)] : null;
    setFaceSource(rig.face, mine, me.name, player.state.color);
    refreshFace(rig.face);
    for (const remote of ctx.players.list()) {
      const [x = 0.5, y = 0.5, size = 1] = remote.state.face ?? [];
      remote.rig.face.target = remote.state.face ? { x, y, size } : null;
      setFaceSource(remote.rig.face, inputs[remote.id], remote.state.name, remote.state.color);
      refreshFace(remote.rig.face);
    }
  };

  return {
    name: 'faces',
    init: (context) => {
      ctx = context;
    },
    update: (dt) => {
      timer -= dt * 1000;
      if (timer > 0) return;
      timer = FACE_REFRESH_MS;
      refresh();
    },
    dispose: () => {
      stopTracking?.();
      disposeFace(ctx.player.rig.face);
    },
  };
}
