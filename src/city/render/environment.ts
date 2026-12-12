import {
  BoxGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  Mesh,
  MeshLambertMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  type Scene,
} from 'three';
import type { Owned } from '../../race/visuals';

export interface Environment {
  setShadows: (size: number) => void;
  dispose: () => void;
}

const SKY_TOP = '#5f9fd6';
const SKY_HORIZON = '#f3dcc0';
const FOG = '#e9d9c4';

function skyTexture(owned: Owned): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 4;
  canvas.height = 256;
  const context = canvas.getContext('2d');
  if (context) {
    const gradient = context.createLinearGradient(0, 0, 0, 256);
    gradient.addColorStop(0, SKY_TOP);
    gradient.addColorStop(0.62, '#a9cbe6');
    gradient.addColorStop(1, SKY_HORIZON);
    context.fillStyle = gradient;
    context.fillRect(0, 0, 4, 256);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  owned.textures.push(texture);
  return texture;
}

export function createEnvironment(owned: Owned, scene: Scene): Environment {
  scene.background = skyTexture(owned);
  scene.fog = new Fog(FOG, 120, 520);
  const hemi = new HemisphereLight(new Color('#e3eef9'), new Color('#cdb79a'), 2.1);
  scene.add(hemi);
  const sun = new DirectionalLight(new Color('#fff1dc'), 3.1);
  sun.position.set(-38, 70, 46);
  sun.target.position.set(0, 0, -2);
  const shadow = sun.shadow.camera;
  shadow.left = -64;
  shadow.right = 64;
  shadow.top = 56;
  shadow.bottom = -56;
  shadow.near = 10;
  shadow.far = 190;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);
  const seaGeometry = new PlaneGeometry(900, 600);
  const seaMaterial = new MeshStandardMaterial({ color: '#2f8ea3', roughness: 0.18, metalness: 0.1 });
  owned.geometries.push(seaGeometry);
  owned.materials.push(seaMaterial);
  const sea = new Mesh(seaGeometry, seaMaterial);
  sea.rotation.x = -Math.PI / 2;
  sea.position.set(0, -1.2, -320);
  sea.matrixAutoUpdate = false;
  sea.updateMatrix();
  scene.add(sea);
  const islandGeometry = new BoxGeometry(1, 1, 1);
  const islandMaterial = new MeshLambertMaterial({ color: '#8fa7a0' });
  owned.geometries.push(islandGeometry);
  owned.materials.push(islandMaterial);
  for (const [x, z, w, h, d] of [
    [-160, -300, 120, 18, 40],
    [40, -360, 180, 26, 50],
    [230, -280, 90, 12, 30],
  ] as const) {
    const island = new Mesh(islandGeometry, islandMaterial);
    island.scale.set(w, h, d);
    island.position.set(x, h / 2 - 2, z);
    island.matrixAutoUpdate = false;
    island.updateMatrix();
    scene.add(island);
  }
  return {
    dispose: () => {
      sun.dispose();
    },
    setShadows: (size) => {
      sun.castShadow = size > 0;
      if (size > 0 && sun.shadow.mapSize.x !== size) {
        sun.shadow.mapSize.set(size, size);
        sun.shadow.map?.dispose();
        sun.shadow.map = null;
      }
    },
  };
}
