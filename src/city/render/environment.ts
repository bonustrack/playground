import {
  BackSide,
  BoxGeometry,
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  Mesh,
  PlaneGeometry,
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
    float glow = pow(max(dot(ray, normalize(vec3(-0.39, 0.365, -1.0))), 0.0), 24.0);
    vec3 sun = normalize(vec3(-0.39, 0.365, -1.0));
    float radius = length(ray - sun);
    float angle = atan(ray.y - sun.y, ray.x - sun.x);
    float spokes = pow(abs(cos(6.0 * angle)), 22.0) * exp(-radius * 15.0);
    float disk = 1.0 - smoothstep(0.013, 0.017, radius);
    float veil = exp(-max(0.0, ray.y) * 4.15);
    vec3 sky = mix(clouds * vec3(0.85, 0.94, 1.15), vec3(1.7, 0.78, 0.31) * (0.65 + clouds.r), veil);
    return sky + vec3(1.0, 0.57, 0.225) * (glow * 1.46 + 5.4 * spokes + 48.0 * disk + 4.1 * exp(-radius * 22.0));
  }
`;

const output = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;

export function addHarbor(owned: Owned, scene: Scene, sky: Texture, relief: Texture, surface: Texture, reflections: Texture): void {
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
      vec2 filteredSlope(vec2 uv) {
        vec2 dx = dFdx(uv);
        vec2 dy = dFdy(uv);
        float footprint = max(length(dx), length(dy));
        float weight = 1.0 - smoothstep(0.041, 0.12, footprint);
        float gradient = min(0.15, 0.005 / max(footprint, 0.00001));
        vec2 slope = textureGrad(detail, vec2(2.05, 4.05) / 6.0 + fract(uv) * 0.15, dx * gradient, dy * gradient).rg - 0.5;
        return slope * weight * vec2(0.72, 1.0);
      }

      vec2 swell(vec2 p, vec2 axis, vec2 scale, vec2 velocity) {
        mat2 rotation = mat2(axis, vec2(-axis.y, axis.x));
        vec2 uv = rotation * p * scale + tide * velocity;
        return transpose(rotation) * filteredSlope(uv);
      }

      void main() {
        vec3 offset = point - cameraPosition;
        float rangeToEye = length(offset);
        vec3 ray = offset / rangeToEye;
        float fine = 1.0 - smoothstep(5.0, 37.0, rangeToEye);
        float medium = 1.0 - smoothstep(20.0, 91.0, rangeToEye);
        vec2 p = point.xz;
        vec2 drift = p * 0.031 + vec2(0.008, -0.005) * tide;
        vec2 current = textureGrad(foamAtlas, vec2(2.05, 4.05) / 6.0 + fract(drift) * 0.15,
          clamp(dFdx(drift) * 0.15, -0.005, 0.005), clamp(dFdy(drift) * 0.15, -0.005, 0.005)).gb;
        vec2 flow = p + (current - vec2(0.167, 0.198)) * 0.19;
        vec2 a = swell(p, vec2(0.96, 0.28), vec2(0.021, 0.035), vec2(-0.004, 0.013));
        vec2 b = swell(p, vec2(0.6, -0.8), vec2(0.042, 0.089), vec2(0.017, -0.019));
        vec2 c = swell(flow, vec2(0.8, 0.6), vec2(0.091, 0.21), vec2(-0.022, 0.034));
        vec2 d = swell(flow, vec2(-0.28, 0.96), vec2(0.26, 0.37), vec2(0.043, 0.016));
        vec2 waves = a * 0.64 + b * (0.35 + 0.37 * medium) + c * 0.68 * medium + d * 0.46 * fine;
        waves += (current - vec2(0.167, 0.198)) * vec2(0.061, -0.081) * (1.0 - smoothstep(38.0, 120.0, rangeToEye));
        vec3 n = normalize(vec3(waves.x, 1.0, waves.y));
        vec3 r = reflect(ray, n);
        float fresnel = pow(1.0 - clamp(-dot(ray, n), 0.0, 1.0), 5.0);
        float elevation = asin(clamp(r.y, -0.9, 0.9));
        vec2 harborUV = vec2(atan(r.x, -r.z) * 0.15915494 + 0.5, (3.5 + elevation * 0.31831) * 0.25);
        vec3 reflected = mix(textureLod(skyline, harborUV, 2.7 - 1.2 * medium).rgb, skyColor(r), smoothstep(0.02, 0.34, r.y));
        float hit = (point.z + 82.0) / max(0.001, -r.z);
        float tower = (1.0 - smoothstep(1.5, 2.5, abs(point.x + hit * r.x - 17.0))) * step(0.0, hit) * step(0.0, -r.z);
        reflected = mix(reflected, vec3(0.24, 0.211, 0.174), 0.47 * tower * (1.0 - smoothstep(17.0, 19.0, hit * r.y)));
        vec3 sea = mix(vec3(0.007, 0.122, 0.158), reflected, 0.115 + 0.52 * fresnel);
        vec2 edge = abs(p - vec2(0.0, -45.0)) - vec2(6.3, 5.28);
        float distanceToPier = length(max(edge, vec2(0.0)));
        float poles = length(vec2(abs(p.x) - 6.52, p.y - clamp(round((p.y + 46.0) / 4.0) * 4.0 - 46.0, -50.0, -42.0))) - 0.28;
        float rocks = min(distance(p, vec2(17.0, -82.0)), distance(p, vec2(-69.0, -139.0))) - 6.59;
        float quay = length(vec2(max(abs(p.x) - 52.5, 0.0), p.y + 40.3));
        float surf = min(min(distanceToPier, poles), min(rocks, quay));
        vec2 wash = p * 0.211 + (a + b) * 0.22 + tide * vec2(0.017, 0.029);
        vec2 dx = dFdx(p) * 0.03165;
        vec2 dy = dFdy(p) * 0.03165;
        float foam = textureGrad(foamAtlas, vec2(5.05) / 6.0 + fract(wash) * 0.15, clamp(dx, -0.005, 0.005), clamp(dy, -0.005, 0.005)).g;
        float fringe = 1.0 - smoothstep(-0.19, 1.41, surf + waves.x * 1.3 - 0.33 * foam);
        sea = mix(sea, vec3(0.69, 0.84, 0.82), fringe * (0.06 + 0.86 * foam));
        float sparkle = max(0.0, dot(r, normalize(vec3(-0.39, 0.365, -1.0))));
        sea += vec3(1.85, 1.42, 0.88) * pow(sparkle, mix(100.0, 290.0, medium));
        sea = mix(sea, vec3(0.53, 0.64, 0.69), smoothstep(78.0, 410.0, rangeToEye) * 0.82);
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
  const sun = new DirectionalLight(new Color('#ffcc91'), 3.65);
  sun.position.set(-39, 36.5, -100);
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
      if (sun.shadow.mapSize.x !== size) {
        sun.shadow.mapSize.set(size, size);
        sun.shadow.map?.dispose();
        sun.shadow.map = null;
      }
    },
  };
}
