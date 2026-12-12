import { AdditiveBlending, Sprite, SpriteMaterial, type Texture } from 'three';
import type { Owned } from '../../race/visuals';

export function flashSprite(owned: Owned, atlas: Texture): Sprite {
  const map = atlas.clone();
  map.repeat.set(0.49, -0.49);
  owned.textures.push(map);
  const material = new SpriteMaterial({ map, blending: AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false });
  owned.materials.push(material);
  const sprite = new Sprite(material);
  sprite.visible = false;
  return sprite;
}

export function flashFrame(sprite: Sprite, time: number): void {
  const index = time < 0.34 ? 1 : time < 0.61 ? 2 : time < 0.78 ? 0 : 3;
  sprite.material.opacity = time < 0.34 ? 1 : Math.min(1, (1 - time) * 1.65);
  sprite.material.map?.offset.set(0.005 + (index % 2) * 0.5, 0.495 + Math.floor(index / 2) * 0.5);
}
