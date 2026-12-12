import { createFace, disposeFace, refreshFace, setFaceSource, type Face, type FaceInput } from '../../race/faces';
import { trackFace, type FaceBox } from '../../race/faceTracker';
import type { Owned } from '../../race/visuals';

const RELEASE_HIDDEN_MS = 3000;

export interface Faces {
  get: (id: string, name: string, color: string) => Face;
  setCrop: (id: string, crop: readonly [number, number, number] | null) => void;
  myCrop: () => [number, number, number] | null;
  update: (dt: number, inputs: Record<string, FaceInput>, names: (id: string) => { name: string; color: string }, visible: (id: string) => boolean) => void;
  dispose: () => void;
}

export function createFaces(owned: Owned, myId: string, refreshMs: number): Faces {
  const faces = new Map<string, Face>();
  const crops = new Map<string, FaceBox | null>();
  const hiddenFor = new Map<string, number>();
  let tracked: MediaStream | null = null;
  let stopTracking: (() => void) | null = null;
  let myBox: FaceBox | null = null;
  let timer = 0;

  return {
    get: (id, name, color) => {
      let face = faces.get(id);
      if (!face) {
        face = createFace(1, name, color);
        owned.textures.push(face.texture);
        faces.set(id, face);
      }
      return face;
    },
    setCrop: (id, crop) => {
      crops.set(id, crop ? { x: crop[0] / 1000, y: crop[1] / 1000, size: Math.max(0.05, crop[2] / 1000) } : null);
    },
    myCrop: () => (myBox ? [Math.round(myBox.x * 1000), Math.round(myBox.y * 1000), Math.round(myBox.size * 1000)] : null),
    update: (dt, inputs, names, visible) => {
      const stream = inputs[myId]?.stream ?? null;
      if (stream !== tracked) {
        stopTracking?.();
        stopTracking = null;
        tracked = stream;
        myBox = null;
        if (stream)
          stopTracking = trackFace(stream, (box) => {
            if (box) myBox = box;
          });
      }
      timer -= dt * 1000;
      if (timer > 0) return;
      const elapsed = refreshMs - timer;
      timer = refreshMs;
      for (const [id, face] of faces) {
        if (id === myId) continue;
        const person = names(id);
        if (!visible(id)) {
          const hidden = (hiddenFor.get(id) ?? 0) + elapsed;
          hiddenFor.set(id, hidden);
          if (face.video && hidden > RELEASE_HIDDEN_MS) setFaceSource(face, { stream: null, image: inputs[id]?.image ?? null }, person.name, person.color);
          continue;
        }
        hiddenFor.set(id, 0);
        face.target = crops.get(id) ?? null;
        setFaceSource(face, inputs[id], person.name, person.color);
        refreshFace(face);
      }
    },
    dispose: () => {
      stopTracking?.();
      stopTracking = null;
      for (const face of faces.values()) disposeFace(face);
      faces.clear();
    },
  };
}
