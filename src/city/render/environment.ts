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
    float glow = pow(max(dot(ray, normalize(vec3(-0.62, 0.88, 0.73))), 0.0), 24.0);
    return clouds * 1.18 + vec3(1.0, 0.77, 0.45) * glow * 0.45;
  }
`;

const output = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;

export function addHarbor(owned: Owned, scene: Scene, sky: Texture, relief: Texture): void {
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
    uniforms: { panorama: { value: sky }, detail: { value: relief }, tide },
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
      uniform float tide;
      ${atmosphere}
      vec2 ripple(vec2 uv) {
        return textureGrad(detail, vec2(0.2625, 0.5125) + fract(uv) * 0.225, dFdx(uv) * 0.225, dFdy(uv) * 0.225).rg - 0.5;
      }
      void main() {
        vec3 ray = normalize(point - cameraPosition);
        vec2 waves = ripple(point.xz * vec2(0.07, 0.19) + tide * vec2(0.011, 0.018))
          + ripple(point.zx * vec2(0.11, 0.045) - tide * 0.014);
        vec3 n = normalize(vec3(waves.x, 1.0, waves.y));
        vec3 r = reflect(ray, n);
        float fresnel = pow(1.0 - clamp(-dot(ray, n), 0.0, 1.0), 5.0);
        vec3 sea = mix(vec3(0.009, 0.17, 0.21), skyColor(r), 0.08 + 0.39 * fresnel);
        sea += vec3(1.7, 1.35, 0.86) * pow(max(0.0, dot(r, normalize(vec3(-0.62, 0.88, 0.73)))), 240.0);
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
  sun.position.set(-62, 88, 73);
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
