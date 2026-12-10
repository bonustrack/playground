import { BackSide, Color, Mesh, ShaderMaterial, SphereGeometry, Vector3 } from 'three';
import type { Owned } from '../../race/visuals';

const VERTEX = `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 clip = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = clip.xyww;
}
`;

const FRAGMENT = `
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uGround;
uniform vec3 uSunColor;
uniform vec3 uSunDir;
uniform vec3 uMoonDir;
uniform vec3 uCloudLit;
uniform vec3 uCloudShade;
uniform float uNight;
uniform float uTime;
uniform float uCloud;
uniform float uSunPower;
uniform float uStars;
varying vec3 vDir;

float hash2(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), u.x), mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), u.x), u.y);
}

float fbm(vec2 p) {
  float value = 0.0;
  float amplitude = 0.5;
  for (int octave = 0; octave < 5; octave++) {
    value += amplitude * noise2(p);
    p = p * 2.07 + vec2(13.1, 7.7);
    amplitude *= 0.5;
  }
  return value;
}

void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  float up = max(h, 0.0);
  vec3 sky = mix(uHorizon, uZenith, pow(up, 0.42));
  float toward = max(dot(d, uSunDir), 0.0);
  float band = exp(-abs(h) * 5.0);
  sky += uSunColor * pow(toward, 5.0) * band * 0.55;
  sky += uSunColor * pow(toward, 48.0) * 0.4 * uSunPower;
  float sunDisc = smoothstep(0.99955, 0.99975, toward);
  sky += uSunColor * sunDisc * 18.0 * uSunPower;

  vec3 cell = floor(d * 110.0);
  vec3 local = fract(d * 110.0) - 0.5;
  float seed = fract(sin(dot(cell, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
  float twinkle = 0.7 + 0.3 * sin(uTime * 3.0 + seed * 60.0);
  float star = step(0.986, seed) * smoothstep(0.16, 0.0, length(local)) * twinkle;
  sky += vec3(0.9, 0.95, 1.0) * star * uNight * uStars * smoothstep(0.02, 0.25, h) * 2.2;

  float moon = smoothstep(0.99935, 0.9996, max(dot(d, uMoonDir), 0.0));
  float moonGlow = pow(max(dot(d, uMoonDir), 0.0), 80.0);
  sky += vec3(0.85, 0.9, 1.0) * (moon * 3.0 * uStars + moonGlow * 0.25) * uNight;

  if (h > 0.0) {
    vec2 uv = d.xz / (h + 0.1) * 0.9 + vec2(uTime * 0.0035, uTime * 0.0014);
    float shape = fbm(uv * 1.6);
    float cover = smoothstep(1.0 - uCloud, 1.0 - uCloud + 0.32, shape);
    float lit = fbm(uv * 1.6 + uSunDir.xz * 0.06);
    float light = clamp((shape - lit) * 5.0 + 0.55, 0.0, 1.0);
    vec3 cloud = mix(uCloudShade, uCloudLit, light);
    cloud += uSunColor * pow(toward, 6.0) * 0.6 * uSunPower;
    float fade = smoothstep(0.0, 0.22, h);
    sky = mix(sky, cloud, cover * fade * 0.92);
  }
  sky = mix(sky, uGround, smoothstep(0.0, -0.06, h));
  gl_FragColor = vec4(sky, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export interface SkyLook {
  zenith: Color;
  horizon: Color;
  ground: Color;
  sunColor: Color;
  cloudLit: Color;
  cloudShade: Color;
  sunPower: number;
  night: number;
  cloud: number;
}

export interface SkyDome {
  mesh: Mesh;
  material: ShaderMaterial;
  reflection: ShaderMaterial;
  apply: (look: SkyLook, sun: Vector3, moon: Vector3, time: number) => void;
}

export function createSky(owned: Owned, radius: number): SkyDome {
  const geometry = new SphereGeometry(radius, 48, 24);
  owned.geometries.push(geometry);
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    side: BackSide,
    depthWrite: false,
    depthTest: true,
    fog: false,
    uniforms: {},
  });
  owned.materials.push(material);
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  const zenith = new Color();
  const horizon = new Color();
  const ground = new Color();
  const sunColor = new Color();
  const cloudLit = new Color();
  const cloudShade = new Color();
  const sunDir = new Vector3(0, 1, 0);
  const moonDir = new Vector3(0, 1, 0);
  const night = { value: 0 };
  const time = { value: 0 };
  const cloud = { value: 0.45 };
  const sunPower = { value: 1 };
  Object.assign(material.uniforms, {
    uZenith: { value: zenith },
    uHorizon: { value: horizon },
    uGround: { value: ground },
    uSunColor: { value: sunColor },
    uCloudLit: { value: cloudLit },
    uCloudShade: { value: cloudShade },
    uSunDir: { value: sunDir },
    uMoonDir: { value: moonDir },
    uNight: night,
    uTime: time,
    uCloud: cloud,
    uSunPower: sunPower,
    uStars: { value: 1 },
  });
  const reflection = material.clone();
  reflection.uniforms = { ...material.uniforms, uStars: { value: 0 } };
  owned.materials.push(reflection);
  return {
    mesh,
    material,
    reflection,
    apply: (look, sun, moon, seconds) => {
      zenith.copy(look.zenith);
      horizon.copy(look.horizon);
      ground.copy(look.ground);
      sunColor.copy(look.sunColor);
      cloudLit.copy(look.cloudLit);
      cloudShade.copy(look.cloudShade);
      sunDir.copy(sun);
      moonDir.copy(moon);
      night.value = look.night;
      time.value = seconds;
      cloud.value = look.cloud;
      sunPower.value = look.sunPower;
    },
  };
}
