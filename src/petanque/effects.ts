import {
  AdditiveBlending,
  BufferGeometry,
  Float32BufferAttribute,
  Points,
  InstancedBufferAttribute,
  InstancedMesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
  type Camera,
  type Material,
  type Scene,
  type Texture,
  type WebGLProgramParametersWithUniforms,
} from 'three';
import { rng, WALL_X, WALL_Y, type SimEvent } from './physics';
import { BOULE_R, JACK_R } from './rules';

export const SUN = new Vector3(-0.69, 0.94, -0.83).normalize();
const groundAngle = -Math.PI / 2;
const azimuth = Math.atan2(-SUN.z, SUN.x);
const markLimit = 24;
const dustLimit = 4;
const DUST_BASE = 0.14;
const DIRECTIONAL = [
  [0, 0.5],
  [0.5, 0],
] as const;
const SPREAD = [
  [0.5, 0.5],
  [0, 0],
] as const;
const MARK_CELLS = [
  [0, 0.5, 0],
  [0.5, 0.5, Math.PI],
  [0, 0, Math.PI],
  [0.5, 0, -0.25],
] as const;

export const sunlight = `
uniform sampler2D canopyMap;
uniform vec2 penumbra;
vec2 sunUV(vec3 p) {
  return .5+(p.xz-p.y*vec2(${(SUN.x / SUN.y).toFixed(6)},${(SUN.z / SUN.y).toFixed(6)}))/vec2(48.,32.);
}
float blocker(vec2 uv) {
  return texture2D(canopyMap,uv).g*12.75;
}
float visibilityAt(vec3 p){
  vec2 uv=sunUV(p);
  float shade=texture2D(canopyMap,uv).r;
  if(p.y<.18)return shade;
  vec2 radius=penumbra*.67;
  vec4 depth=vec4(blocker(uv+radius),blocker(uv-radius),blocker(uv+vec2(radius.x,-radius.y)),blocker(uv+vec2(-radius.x,radius.y)));
  return mix(shade,dot(vec4(.25),1.-smoothstep(p.y+.035,p.y+.145,depth)),smoothstep(.18,1.45,p.y));
}
`;

const CANOPY_GLSL = `
${sunlight}
varying vec3 vLeafPos;
float leafShade() {
  return visibilityAt(vLeafPos);
}
`;

export function withCanopy(
  material: MeshStandardMaterial,
  canopy: Texture,
  key: string,
  extra?: (shader: WebGLProgramParametersWithUniforms) => void,
): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.penumbra = { value: canopy.userData.texel };
    shader.uniforms.canopyMap = { value: canopy };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLeafPos;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvLeafPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\n#ifdef USE_INSTANCING\nvLeafPos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;\n#endif');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${CANOPY_GLSL}`)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nfloat leafLight = leafShade();\nreflectedLight.directDiffuse *= leafLight;\nreflectedLight.directSpecular *= leafLight;');
    extra?.(shader);
  };
  material.customProgramCacheKey = () => key;
}

function sprites(shader: WebGLProgramParametersWithUniforms): void {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute vec4 sprite;\nvarying float vSpriteAlpha;')
    .replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_MAP\nvMapUv = vec2(sprite.w < 0.0 ? 1.0 - uv.x : uv.x, uv.y) * 0.5 + sprite.xy;\n#endif\nvSpriteAlpha = sprite.z;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying float vSpriteAlpha;')
    .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.a *= vSpriteAlpha;');
}

function atlas(material: Material, limit: number, base: number): InstancedMesh {
  const geometry = new PlaneGeometry().translate(0, base, 0);
  geometry.setAttribute('sprite', new InstancedBufferAttribute(new Float32Array(limit * 4), 4));
  const mesh = new InstancedMesh(geometry, material, limit);
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.visible = false;
  return mesh;
}

interface Puff {
  start: number;
  life: number;
  x: number;
  y: number;
  width: number;
  alpha: number;
  cell: readonly [number, number];
  heading: number;
  directional: boolean;
}

export class CourtEffects {
  private readonly shape = new InstancedBufferAttribute(new Float32Array(48 * 2), 2);
  private readonly shadows = new InstancedMesh(
    new PlaneGeometry().setAttribute('shape', this.shape),
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: `
        attribute vec2 shape;
        varying vec2 profile;
        varying vec2 offset;
        void main() {
          profile = shape;
          offset = position.xy * 2.0;
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        varying vec2 profile;
        varying vec2 offset;
        void main() {
          float radius = length(offset);
          float shade = profile.x < 0.0 ? 1.0 : 1.0 - smoothstep(profile.x, 1.0, radius);
          float transmission = 1.0 - shade * profile.y;
          gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0 - transmission);
        }`,
    }),
    48,
  );
  private readonly transform = new Object3D();
  private readonly dust: InstancedMesh;
  private readonly marks: InstancedMesh;
  private markIndex = 0;
  private readonly puffs: Puff[] = [];
  private readonly time = { value: 0 };
  private readonly right = new Vector3();

  constructor(scene: Scene, canopy: Texture) {
    const random = rng(17641);
    const motes = new BufferGeometry();
    const points = [];
    for (let i = 0; i < 2050; i++) points.push(random() * 30 - 15, random() * 6, random() * 16 - 8);
    motes.setAttribute('position', new Float32BufferAttribute(points, 3));
    scene.add(
      new Points(
        motes,
        new ShaderMaterial({
          depthWrite: false,
          transparent: true,
          blending: AdditiveBlending,
          uniforms: { time: this.time, canopyMap: { value: canopy }, penumbra: { value: canopy.userData.texel } },
          vertexShader: `
        uniform float time;
        varying float power;
        ${sunlight}
        void main(){
          vec3 p=position+.16*vec3(sin(position.x+time),sin(position.z*13.+time*.4),cos(position.y+time*.5));
          vec4 view=modelViewMatrix*vec4(p,1.);
          power=step(blocker(sunUV(p)),p.y+.02)*smoothstep(.5,1.6,-view.z)*(1.-smoothstep(3.,15.,-view.z));
          gl_PointSize=clamp(10./max(1.,-view.z),1.,3.);
          gl_Position=projectionMatrix*view;
        }`,
          fragmentShader: `
        varying float power;
        void main(){
          gl_FragColor=vec4(1.,.81,.44,power*.48*(1.-smoothstep(.1,.5,length(gl_PointCoord-.5))));
        }`,
        }),
      ),
    );
    const dustMaterial = new MeshBasicMaterial({ color: '#ffffff', transparent: true, depthWrite: false, fog: false });
    dustMaterial.onBeforeCompile = sprites;
    dustMaterial.customProgramCacheKey = () => 'pq-dust';
    this.dust = atlas(dustMaterial, dustLimit, 0.5 - DUST_BASE);
    const markMaterial = new MeshStandardMaterial({ color: '#d8c9b6', roughness: 0.96, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    withCanopy(markMaterial, canopy, 'pq-marks', sprites);
    this.marks = atlas(markMaterial, markLimit, 0);
    scene.add(this.dust, this.marks, this.shadows);
    this.shadows.count = 0;
    this.shadows.frustumCulled = false;
    this.dust.renderOrder = 3;
    this.marks.renderOrder = 1;
    this.shadows.renderOrder = 2;
    const dx = (-0.13 * SUN.x) / SUN.y;
    const dz = (-0.13 * SUN.z) / SUN.y;
    for (const sign of [-1, 1]) {
      this.shadow(dx / 2, sign * (WALL_Y + 0.025) + dz / 2, 2 * WALL_X, Math.abs(dz) + 0.05, 0, -1, 0.54);
      this.shadow(sign * (WALL_X + 0.025) + dx / 2, dz / 2, Math.abs(dx) + 0.05, 2 * WALL_Y, 0, -1, 0.54);
    }
  }

  attach(dust: Texture, marks: Texture): void {
    for (const [mesh, map] of [
      [this.dust, dust],
      [this.marks, marks],
    ] as const) {
      const material = mesh.material as MeshBasicMaterial | MeshStandardMaterial;
      material.map = map;
      material.needsUpdate = true;
      mesh.visible = true;
    }
  }

  private shadow(x: number, z: number, width: number, depth: number, angle: number, edge: number, opacity: number): void {
    const item = this.transform;
    item.position.set(x, 0.0008, z);
    item.rotation.set(groundAngle, 0, angle);
    item.scale.set(width, depth, 1);
    item.updateMatrix();
    this.shape.setXY(this.shadows.count, edge, opacity);
    this.shadows.setMatrixAt(this.shadows.count++, item.matrix);
  }

  project(actors: Iterable<{ mesh: Object3D; jack: boolean }>): void {
    this.shadows.count = 4;
    for (const { mesh, jack } of actors) {
      const { x, y, z } = mesh.position;
      const r = (jack ? JACK_R : BOULE_R) * mesh.scale.x;
      const lift = Math.max(0, y - r);
      const contact = Math.max(0, 1 - lift / 0.021);
      if (contact > 0) this.shadow(x, z, 3.2 * r, 3.2 * r, 0, 0, 0.87 * contact * contact);
      const blur = 0.003 + 0.009 * lift;
      const edge = Math.max(0, (r - blur) / (r + blur));
      const alpha = (0.56 * mesh.scale.x) / (1 + 0.42 * lift);
      this.shadow(x - (y * SUN.x) / SUN.y, z - (y * SUN.z) / SUN.y, 2 * (r / SUN.y + blur), 2 * (r + blur), azimuth, edge, alpha);
    }
    this.shape.needsUpdate = true;
    this.shadows.instanceMatrix.needsUpdate = true;
  }

  clearMarks(): void {
    this.markIndex = 0;
    this.marks.count = 0;
  }

  impact(event: SimEvent, seed: number, start: number, limit: number): void {
    const jack = event.id === 0;
    const land = event.k === 'land';
    const speed = event.s / 100;
    const grounded = event.z <= (jack ? JACK_R : BOULE_R) * 1000 + 6;
    if (!this.dust.visible || !(land || (event.k === 'hit' && grounded)) || speed < (jack ? 2.4 : land ? 1.4 : 1.8)) return;
    const x = event.x / 1000;
    const y = event.y / 1000;
    const flat = Math.hypot(event.vx, event.vy) / 1000;
    const heading = Math.atan2(event.vy, event.vx);
    const random = rng(seed ^ event.tick ^ (event.id << 16));
    if (land && !jack && speed > 2.2) {
      const index = this.markIndex++ % markLimit;
      const size = 0.12 + Math.min(0.04, speed * 0.004);
      const cell = MARK_CELLS[Math.floor(random() * MARK_CELLS.length)] ?? MARK_CELLS[0];
      const item = this.transform;
      item.position.set(x, 0.001, -y);
      item.rotation.set(groundAngle, 0, heading - cell[2] + (random() - 0.5) * 0.3);
      item.scale.set(size, size, 1);
      item.updateMatrix();
      this.marks.setMatrixAt(index, item.matrix);
      this.marks.count = Math.min(markLimit, this.markIndex);
      this.marks.instanceMatrix.needsUpdate = true;
      const sprite = this.marks.geometry.getAttribute('sprite') as InstancedBufferAttribute;
      sprite.setXYZW(index, cell[0], cell[1], Math.min(0.8, 0.35 + speed * 0.05), 1);
      sprite.needsUpdate = true;
    }
    if (this.puffs.length >= Math.min(limit, dustLimit)) this.puffs.shift();
    const strength = Math.min(1, speed / (land ? 9 : 14)) * (jack ? 0.45 : 1);
    const directional = !land || flat > speed * 0.9;
    const cells = directional ? DIRECTIONAL : SPREAD;
    this.puffs.push({
      start,
      life: 320 + 520 * strength + random() * 120,
      x,
      y,
      width: (jack ? 0.14 : 0.24) + 0.42 * strength,
      alpha: 0.55 + 0.4 * strength,
      cell: cells[Math.floor(random() * cells.length)] ?? cells[0],
      heading,
      directional,
    });
  }

  update(now: number, camera: Camera, limit: number): boolean {
    const sprite = this.dust.geometry.getAttribute('sprite') as InstancedBufferAttribute;
    this.time.value = now * 0.00043;
    this.right.set(1, 0, 0).applyQuaternion(camera.quaternion);
    let count = 0;
    for (const puff of this.puffs) {
      const t = (now - puff.start) / puff.life;
      if (t >= 1 || count >= Math.min(limit, dustLimit)) continue;
      const grow = 1 - (1 - Math.max(0, t)) ** 2.4;
      const width = puff.width * (0.5 + 0.62 * grow);
      const forward = Math.cos(puff.heading) * this.right.x - Math.sin(puff.heading) * this.right.z;
      const flip = forward < 0 ? -1 : 1;
      const lead = puff.directional ? 0.22 * width * flip : 0;
      const item = this.transform;
      item.position.set(puff.x + this.right.x * lead, -0.004 + 0.012 * grow, -puff.y + this.right.z * lead);
      item.rotation.set(0, Math.atan2(camera.position.x - item.position.x, camera.position.z - item.position.z), 0);
      item.scale.set(width, width, 1);
      item.updateMatrix();
      sprite.setXYZW(count, puff.cell[0], puff.cell[1], puff.alpha * Math.min(1, t / 0.06) * (1 - t) ** 1.7, flip);
      this.dust.setMatrixAt(count, item.matrix);
      this.puffs[count++] = puff;
    }
    this.puffs.length = count;
    this.dust.count = count;
    sprite.needsUpdate = count > 0;
    this.dust.instanceMatrix.needsUpdate = count > 0;
    return count > 0;
  }
}
