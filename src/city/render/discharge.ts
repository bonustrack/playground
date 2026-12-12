import {
  AdditiveBlending, CylinderGeometry, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, PointLight, Vector3, type Scene, type Texture,
} from 'three';
import type { Owned } from '../../race/visuals';
import { raycast, type CollisionWorld } from '../sim/collision';
import type { Vec3 } from '../core/math';
import { flashFrame, flashSprite } from './burst';

export function discharge(owned: Owned, scene: Scene, world: CollisionWorld, compact: boolean, atlas: Texture, glow: Texture) {
  const brass = new CylinderGeometry(0.005, 0.0055, 0.026, 7);
  const metal = new MeshStandardMaterial({ color: '#d6ab57', roughness: 0.35, metalness: 0.52 });
  owned.geometries.push(brass);
  owned.materials.push(metal);
  const pool = Array.from({ length: compact ? 5 : 14 }, () => {
    const casing = new Mesh(brass, metal);
    const burst = flashSprite(owned, atlas);
    casing.visible = false;
    scene.add(casing, burst);
    return { casing, burst, velocity: new Vector3(), floor: 0, life: 0, flashTime: 0, follow: null as (() => Vec3) | null };
  });
  const light = new PointLight('#ffb15a', 0, 3);
  if (!compact) scene.add(light);
  const plane = new PlaneGeometry(1, 1);
  owned.geometries.push(plane);
  const spill = Array.from({ length: compact ? 0 : 4 }, () => {
    const material = new MeshBasicMaterial({ map: glow, color: '#ffc473', blending: AdditiveBlending, transparent: true, depthWrite: false });
    const patch = new Mesh(plane, material);
    owned.materials.push(material);
    patch.visible = false;
    scene.add(patch);
    return { patch, ray: new Vector3(), power: 0 };
  });
  let cursor = 0;
  let lightTime = 0;
  return {
    fire: (x: number, y: number, z: number, yaw: number, pitch: number, follow: (() => Vec3) | null) => {
      const item = pool[cursor];
      cursor = (cursor + 1) % pool.length;
      if (!item) return;
      const { casing, burst, velocity } = item;
      const s = Math.sin(yaw);
      const c = Math.cos(yaw);
      const back = 0.28 * Math.cos(pitch);
      item.life = 1.2;
      casing.visible = true;
      casing.position.set(x + s * back, y - 0.28 * Math.sin(pitch), z + c * back);
      velocity.set(1.4 * c + 0.3 * s, 1.05 + Math.random() * 0.8, -1.4 * s + 0.3 * c);
      const floor = raycast(world, x, y, z, 0, -1, 0, 5);
      item.floor = y - (floor?.t ?? 5) + 0.008;
      burst.position.set(x, y, z);
      item.follow = follow;
      item.flashTime = 0;
      burst.visible = !!follow;
      burst.material.rotation = Math.random() * Math.PI * 2;
      burst.scale.setScalar(0.38 + Math.random() * 0.12);
      light.position.set(x, y, z);
      lightTime = 0.085;
      spill.forEach((surface, i) => {
        const { ray, patch } = surface;
        if (i === 0) ray.set(0, -1, 0);
        if (i === 1) ray.set(-s, 0, -c);
        if (i === 2) ray.set(c, 0, -s);
        if (i === 3) ray.set(-c, 0, s);
        const hit = raycast(world, x, y, z, ray.x, ray.y, ray.z, 2.2);
        patch.visible = !!hit;
        if (!hit) return;
        patch.position.copy(light.position).addScaledVector(ray, hit.t);
        patch.position.setComponent(hit.axis, patch.position.getComponent(hit.axis) + hit.sign * 0.007);
        ray.set(0, 0, 0).setComponent(hit.axis, hit.sign);
        patch.lookAt(ray.add(patch.position));
        const box = hit.box;
        const extent = Math.min(
          hit.axis === 0 ? 2 : Math.min(patch.position.x - box.minX, box.maxX - patch.position.x),
          hit.axis === 1 ? 2 : Math.min(patch.position.y - box.minY, box.maxY - patch.position.y),
          hit.axis === 2 ? 2 : Math.min(patch.position.z - box.minZ, box.maxZ - patch.position.z),
        );
        patch.scale.setScalar(Math.max(0, Math.min(extent * 2, 1.2 + hit.t)));
        surface.power = 0.52 / (1 + hit.t * hit.t);
      });
    },
    update: (dt: number) => {
      if (lightTime > 0) {
        lightTime = Math.max(0, lightTime - dt);
        const pulse = lightTime * (8 + 6 * Math.random());
        light.intensity = pulse * 4;
        for (const { patch, power } of spill) {
          patch.material.opacity = pulse * power;
          if (!lightTime) patch.visible = false;
        }
      }
      for (const item of pool) {
        const { casing, burst, velocity } = item;
        if (item.follow) {
          if (item.flashTime >= 0.08) {
            burst.visible = false;
            item.follow = null;
          } else {
            if (item.flashTime > 0) burst.position.copy(item.follow());
            flashFrame(burst, item.flashTime / 0.08);
            item.flashTime += dt;
          }
        }
        if (item.life <= 0) continue;
        item.life -= dt;
        velocity.y -= dt * 9.81;
        casing.position.addScaledVector(velocity, dt);
        casing.rotation.x += dt * 19;
        casing.rotation.z += dt * 12;
        if (casing.position.y < item.floor) {
          casing.position.y = item.floor;
          velocity.y *= -0.32;
          velocity.multiplyScalar(0.75);
          if (velocity.y < 0.25) item.life = 0;
        }
        casing.visible = item.life > 0;
      }
    },
  };
}
