import {
  BackSide,
  BoxGeometry,
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  Mesh,
  PlaneGeometry,
  RepeatWrapping,
  ShaderMaterial,
  type Scene,
  type Texture,
} from 'three';
import type { Owned } from '../../race/visuals';

export interface Environment {
  setShadows: (size: number) => void;
  dispose: () => void;
}

const atmosphere = `
  uniform sampler2D panorama;
  vec3 skyColor(vec3 ray) {
    float u = atan(ray.x, -ray.z) * 0.15915494 + 0.5;
    vec3 clouds = textureLod(panorama, vec2(u, clamp(ray.y, 0.015, 0.998)), 0.0).rgb;
    float glow = pow(max(dot(ray, normalize(vec3(-0.82, 0.77, -1.0))), 0.0), 24.0);
    return clouds * 1.18 + vec3(1.0, 0.77, 0.45) * glow * 0.45;
  }
`;

const output = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;

export function addHarbor(owned: Owned, scene: Scene, sky: Texture, relief: Texture, surface: Texture, reflections: Texture): void {
  sky.wrapS = RepeatWrapping;
  const dome = new BoxGeometry();
  const clouds = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    uniforms: { panorama: { value: sky } },
    vertexShader: `
      varying vec3 direction;
      void main() {
        direction = position;
        gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0)).xyww;
      }
    `,
    fragmentShader: `
      varying vec3 direction;
      ${atmosphere}
      void main() {
        gl_FragColor = vec4(skyColor(normalize(direction)), 1.0);
        ${output}
      }
    `,
  });
  const skybox = new Mesh(dome, clouds);
  skybox.frustumCulled = false;
  skybox.renderOrder = 10;
  const basin = new PlaneGeometry(900, 550);
  const tide = { value: 0 };
  const water = new ShaderMaterial({
    uniforms: { panorama: { value: sky }, detail: { value: relief }, foamAtlas: { value: surface }, skyline: { value: reflections }, tide },
    vertexShader: `
      varying vec3 point;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        point = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: `
      varying vec3 point;
      uniform sampler2D detail;
      uniform sampler2D foamAtlas;
      uniform sampler2D skyline;
      uniform float tide;
      ${atmosphere}
      vec2 ripple(vec2 uv) {
        return textureGrad(detail, vec2(2.05, 4.05) / 6.0 + fract(uv) * 0.15, dFdx(uv) * 0.15, dFdy(uv) * 0.15).rg - 0.5;
      }
      void main() {
        vec3 ray = normalize(point - cameraPosition);
        vec2 waves = ripple(point.xz * vec2(0.07, 0.19) + tide * vec2(0.011, 0.018))
          + ripple(point.zx * vec2(0.11, 0.045) - tide * 0.014);
        waves *= 0.69;
        waves.y += 0.048 * sin(dot(point.xz, vec2(0.74, 2.08)) + tide * 0.9);
        vec3 n = normalize(vec3(waves.x, 1.0, waves.y));
        vec3 r = reflect(ray, n);
        float fresnel = pow(1.0 - clamp(-dot(ray, n), 0.0, 1.0), 5.0);
        vec2 harborUV = vec2(atan(r.x, -r.z) * 0.15915494 + 0.5, (3.5 + clamp(r.y, -0.52, 0.72) * 0.31831) * 0.25);
        vec3 reflected = mix(textureLod(skyline, harborUV, 1.8).rgb, skyColor(r), smoothstep(0.04, 0.32, r.y));
        float tower = abs(82.0 + point.z);
        float hit = tower / max(0.001, -r.z);
        float silhouette = (1.0 - smoothstep(1.68, 2.33, abs(point.x + hit * r.x - 17.0))) * step(0.0, hit) * step(hit * r.y, 18.0) * step(-82.0, point.z);
        reflected = mix(reflected, vec3(0.24, 0.211, 0.174), 0.62 * silhouette * step(0.0, -r.z));
        vec3 sea = mix(vec3(0.006, 0.122, 0.164), reflected, 0.15 + 0.59 * fresnel);
        vec2 edge = abs(point.xz - vec2(0.0, -45.0)) - vec2(6.3, 5.28);
        float distanceToPier = length(max(edge, vec2(0.0)));
        float poles = length(vec2(abs(point.x) - 6.52, point.z - clamp(round((point.z + 46.0) / 4.0) * 4.0 - 46.0, -50.0, -42.0))) - 0.28;
        float rocks = min(distance(point.xz, vec2(17.0, -82.0)), distance(point.xz, vec2(-69.0, -139.0))) - 6.59;
        float surf = min(min(distanceToPier, poles), min(rocks, abs(point.z + 40.3)));
        vec2 wash = point.xz * 0.24 + waves * 0.46 + tide * vec2(0.012, 0.034);
        float foam = textureGrad(foamAtlas, vec2(5.05) / 6.0 + fract(wash) * 0.15, dFdx(wash) * 0.15, dFdy(wash) * 0.15).g;
        sea += vec3(0.71, 0.92, 0.94) * (0.071 + foam) * (1.0 - smoothstep(0.13, 1.36, surf + waves.x * 0.58));
        sea += vec3(1.7, 1.35, 0.86) * pow(max(0.0, dot(r, normalize(vec3(-0.82, 0.77, -1.0)))), 240.0);
        gl_FragColor = vec4(sea, 1.0);
        ${output}
      }
    `,
  });
  const sea = new Mesh(basin, water);
  sea.rotation.x = -Math.PI / 2;
  sea.position.set(0, -1.2, -314.9);
  sea.onBeforeRender = () => {
    tide.value = performance.now() * 0.001;
  };
  owned.geometries.push(dome, basin);
  owned.materials.push(clouds, water);
  scene.add(skybox, sea);
}

export function createEnvironment(scene: Scene): Environment {
  scene.fog = new Fog('#e9d9c4', 32, 290);
  const hemi = new HemisphereLight(new Color('#d9eaff'), new Color('#cdb79a'), 1.8);
  const sun = new DirectionalLight(new Color('#ffe6c6'), 3.65);
  sun.position.set(-82, 77, -100);
  const shadow = sun.shadow.camera;
  shadow.left = -74;
  shadow.right = 74;
  shadow.top = 58;
  shadow.bottom = -58;
  shadow.near = 5;
  shadow.far = 230;
  sun.shadow.bias = -0.00035;
  sun.shadow.normalBias = 0.035;
  scene.add(hemi, sun, sun.target);
  return {
    dispose: () => sun.dispose(),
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
