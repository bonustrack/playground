import { Color, DirectionalLight, Fog, HemisphereLight, Mesh, PMREMGenerator, Scene, Vector3, type WebGLRenderTarget } from 'three';
import { clamp, hashText, lerp } from '../core/math';
import { TIME_HOURS, type QualityLevel } from '../core/settings';
import type { EnvOverride, EnvService, GameContext, System } from '../core/types';
import { QUALITY } from './renderer';
import { createSky, type SkyLook } from './sky';
import { shared } from './uniforms';

const CYCLE_MINUTES = 32;
const SUNRISE = 6.2;
const SUNSET = 19.3;
const MAX_ELEVATION = (68 * Math.PI) / 180;
const SHADOW_HALF = 60;
const ENV_REFRESH_HOURS = 0.12;

interface Key {
  hour: number;
  zenith: string;
  horizon: string;
  ground: string;
  light: string;
  lightIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemi: number;
  fog: string;
  fogNear: number;
  fogFar: number;
  exposure: number;
  night: number;
  cloudLit: string;
  cloudShade: string;
  cloud: number;
  env: number;
  sunPower: number;
}

const NIGHT: Omit<Key, 'hour'> = {
  zenith: '#040815',
  horizon: '#2a2a46',
  ground: '#0d0f18',
  light: '#8aa0ee',
  lightIntensity: 0.42,
  hemiSky: '#34477e',
  hemiGround: '#1a1720',
  hemi: 1.0,
  fog: '#191d33',
  fogNear: 60,
  fogFar: 560,
  exposure: 1.12,
  night: 1,
  cloudLit: '#3a3a5c',
  cloudShade: '#11131f',
  cloud: 0.36,
  env: 0.55,
  sunPower: 0,
};

const KEYS: Key[] = [
  { hour: 0, ...NIGHT },
  { hour: 5.2, ...NIGHT, horizon: '#1d2843', fog: '#141d33' },
  {
    hour: 6.2,
    zenith: '#2a3b6c',
    horizon: '#eba07a',
    ground: '#3c2d31',
    light: '#ff9862',
    lightIntensity: 1.0,
    hemiSky: '#6b7eb6',
    hemiGround: '#3e3036',
    hemi: 0.62,
    fog: '#c99685',
    fogNear: 70,
    fogFar: 620,
    exposure: 1.06,
    night: 0.55,
    cloudLit: '#ffb48c',
    cloudShade: '#5a4e6b',
    cloud: 0.42,
    env: 0.5,
    sunPower: 0.9,
  },
  {
    hour: 7.6,
    zenith: '#3d79c8',
    horizon: '#f0d4ba',
    ground: '#8a7a6a',
    light: '#ffd8ae',
    lightIntensity: 2.4,
    hemiSky: '#a9c6f0',
    hemiGround: '#7a6e62',
    hemi: 0.85,
    fog: '#d8d6d2',
    fogNear: 90,
    fogFar: 820,
    exposure: 1,
    night: 0,
    cloudLit: '#fff3e4',
    cloudShade: '#9da8b9',
    cloud: 0.44,
    env: 0.8,
    sunPower: 1,
  },
  {
    hour: 12.5,
    zenith: '#2c6bcf',
    horizon: '#bfd9f2',
    ground: '#8d8577',
    light: '#fff3e0',
    lightIntensity: 3.1,
    hemiSky: '#b6d2ff',
    hemiGround: '#8a8274',
    hemi: 0.95,
    fog: '#cadcee',
    fogNear: 120,
    fogFar: 1000,
    exposure: 0.95,
    night: 0,
    cloudLit: '#ffffff',
    cloudShade: '#aab7c9',
    cloud: 0.46,
    env: 1,
    sunPower: 1,
  },
  {
    hour: 16.8,
    zenith: '#3970c6',
    horizon: '#e8d3b4',
    ground: '#8a7a68',
    light: '#ffe2b2',
    lightIntensity: 2.8,
    hemiSky: '#b3c8ee',
    hemiGround: '#857766',
    hemi: 0.9,
    fog: '#ddd4c4',
    fogNear: 100,
    fogFar: 900,
    exposure: 0.97,
    night: 0,
    cloudLit: '#fff1da',
    cloudShade: '#a3a4b2',
    cloud: 0.46,
    env: 0.9,
    sunPower: 1,
  },
  {
    hour: 18.4,
    zenith: '#3a4f9c',
    horizon: '#ffb173',
    ground: '#6e5049',
    light: '#ffa365',
    lightIntensity: 2.3,
    hemiSky: '#e6a991',
    hemiGround: '#6a4d4c',
    hemi: 0.8,
    fog: '#efaa86',
    fogNear: 80,
    fogFar: 760,
    exposure: 1,
    night: 0.12,
    cloudLit: '#ffb58a',
    cloudShade: '#7a5b7b',
    cloud: 0.48,
    env: 0.75,
    sunPower: 1,
  },
  {
    hour: 19.25,
    zenith: '#272d68',
    horizon: '#ff7656',
    ground: '#48303a',
    light: '#ff6a4a',
    lightIntensity: 1.05,
    hemiSky: '#9c6f92',
    hemiGround: '#3f2f3a',
    hemi: 0.66,
    fog: '#c3696c',
    fogNear: 70,
    fogFar: 660,
    exposure: 1.05,
    night: 0.6,
    cloudLit: '#ff8f79',
    cloudShade: '#4a3a5f',
    cloud: 0.46,
    env: 0.55,
    sunPower: 0.85,
  },
  {
    hour: 19.95,
    zenith: '#10183c',
    horizon: '#57477e',
    ground: '#1d1927',
    light: '#8899ee',
    lightIntensity: 0.34,
    hemiSky: '#384170',
    hemiGround: '#17131d',
    hemi: 0.5,
    fog: '#2c2949',
    fogNear: 60,
    fogFar: 560,
    exposure: 1.12,
    night: 1,
    cloudLit: '#47477a',
    cloudShade: '#19192f',
    cloud: 0.4,
    env: 0.4,
    sunPower: 0,
  },
  { hour: 20.9, ...NIGHT },
  { hour: 24, ...NIGHT },
];

const scratchA = new Color();
const scratchB = new Color();

function mixColor(out: Color, a: string, b: string, t: number): Color {
  return out.copy(scratchA.set(a)).lerp(scratchB.set(b), t);
}

function liveHour(seed: number): number {
  const minutes = Date.now() / 60000;
  const offset = (seed % 1000) / 1000;
  return ((((minutes / CYCLE_MINUTES + offset) % 1) + 1) * 24) % 24;
}

export function sunDirection(hour: number, out: Vector3): Vector3 {
  const progress = (hour - SUNRISE) / (SUNSET - SUNRISE);
  const elevation =
    progress >= 0 && progress <= 1
      ? Math.sin(Math.PI * progress) * MAX_ELEVATION
      : -Math.min(0.6, Math.abs(progress < 0 ? progress : progress - 1) * 2.4);
  const azimuth = Math.PI * (1 - clamp(progress, -0.3, 1.3));
  return out
    .set(Math.cos(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.sin(azimuth) * Math.cos(elevation) * 0.55 + 0.25)
    .normalize();
}

export function createEnvironmentSystem(): System {
  let ctx: GameContext;
  let hour = 18.4;
  let fixedHour: number | null = null;
  let daylight = 1;
  let night = 0;
  let quality: QualityLevel = 'medium';
  const sunDir = new Vector3(1, 0.3, 0.3).normalize();
  const moonDir = new Vector3(-0.4, 0.62, -0.5).normalize();
  const lightDir = new Vector3();
  const overrides = new Map<string, EnvOverride>();
  const look: SkyLook = {
    zenith: new Color(),
    horizon: new Color(),
    ground: new Color(),
    sunColor: new Color(),
    cloudLit: new Color(),
    cloudShade: new Color(),
    sunPower: 1,
    night: 0,
    cloud: 0.45,
  };
  const fogColor = new Color();
  const sun = new DirectionalLight('#ffffff', 2);
  const hemi = new HemisphereLight('#ffffff', '#444444', 1);
  let pmrem: PMREMGenerator | null = null;
  let envTarget: WebGLRenderTarget | null = null;
  let envHour = -100;
  let envAt = 0;
  const envScene = new Scene();
  const right = new Vector3();
  const upward = new Vector3();
  const focus = new Vector3();
  let hooks: { tick: () => void; follow: () => void } | null = null;

  const env: EnvService = {
    get hour() {
      return hour;
    },
    get daylight() {
      return daylight;
    },
    get night() {
      return night;
    },
    sunDirection: sunDir,
    get quality() {
      return quality;
    },
    setHour: (value) => {
      fixedHour = value === null ? null : ((value % 24) + 24) % 24;
    },
    setOverride: (owner, override) => {
      if (override) overrides.set(owner, override);
      else overrides.delete(owner);
    },
  };

  const evaluate = (): Key => {
    let index = 0;
    while (index < KEYS.length - 2 && (KEYS[index + 1]?.hour ?? 24) <= hour) index += 1;
    const a = KEYS[index] ?? KEYS[0];
    const b = KEYS[index + 1] ?? KEYS[0];
    if (!a || !b) return { hour, ...NIGHT };
    const t = clamp((hour - a.hour) / Math.max(0.001, b.hour - a.hour), 0, 1);
    const s = t * t * (3 - 2 * t);
    mixColor(look.zenith, a.zenith, b.zenith, s);
    mixColor(look.horizon, a.horizon, b.horizon, s);
    mixColor(look.ground, a.ground, b.ground, s);
    mixColor(look.cloudLit, a.cloudLit, b.cloudLit, s);
    mixColor(look.cloudShade, a.cloudShade, b.cloudShade, s);
    mixColor(fogColor, a.fog, b.fog, s);
    mixColor(sun.color, a.light, b.light, s);
    mixColor(hemi.color, a.hemiSky, b.hemiSky, s);
    mixColor(hemi.groundColor, a.hemiGround, b.hemiGround, s);
    look.sunColor.copy(sun.color);
    look.sunPower = lerp(a.sunPower, b.sunPower, s);
    look.night = lerp(a.night, b.night, s);
    look.cloud = lerp(a.cloud, b.cloud, s);
    return {
      ...a,
      lightIntensity: lerp(a.lightIntensity, b.lightIntensity, s),
      hemi: lerp(a.hemi, b.hemi, s),
      fogNear: lerp(a.fogNear, b.fogNear, s),
      fogFar: lerp(a.fogFar, b.fogFar, s),
      exposure: lerp(a.exposure, b.exposure, s),
      night: lerp(a.night, b.night, s),
      env: lerp(a.env, b.env, s),
    };
  };

  const refreshEnvironment = (force: boolean): void => {
    const now = performance.now();
    if (quality === 'low') {
      if (ctx.three.scene.environment) {
        ctx.three.scene.environment = null;
        envTarget?.dispose();
        envTarget = null;
        envHour = -100;
      }
      return;
    }
    if (!pmrem || (!force && (Math.abs(hour - envHour) < ENV_REFRESH_HOURS || now - envAt < 2500))) return;
    envHour = hour;
    envAt = now;
    const next = pmrem.fromScene(envScene, 0, 0.1, 1000);
    envTarget?.dispose();
    envTarget = next;
    ctx.three.scene.environment = next.texture;
  };

  return {
    name: 'environment',
    init: (context) => {
      ctx = context;
      ctx.provide('env', env);
      const { scene, renderer } = ctx.three;
      ctx.onDispose(
        ctx.three.onQuality((level) => {
          quality = level;
          const preset = QUALITY[level];
          sun.castShadow = preset.shadowSize > 0;
          if (preset.shadowSize > 0 && sun.shadow.mapSize.x !== preset.shadowSize) {
            sun.shadow.mapSize.setScalar(preset.shadowSize);
            sun.shadow.map?.dispose();
            sun.shadow.map = null;
          }
          sun.shadow.radius = preset.shadowRadius;
          sun.shadow.blurSamples = level === 'low' ? 6 : 12;
        }),
      );
      const sky = createSky(ctx.owned, 900);
      scene.add(sky.mesh);
      envScene.add(new Mesh(sky.mesh.geometry, sky.reflection));
      sun.shadow.bias = -0.0004;
      sun.shadow.normalBias = 0.035;
      Object.assign(sun.shadow.camera, {
        left: -SHADOW_HALF,
        right: SHADOW_HALF,
        top: SHADOW_HALF,
        bottom: -SHADOW_HALF,
        near: 1,
        far: 520,
      });
      scene.add(sun, sun.target, hemi);
      scene.fog = new Fog(fogColor, 80, 800);
      pmrem = new PMREMGenerator(renderer);
      const seed = hashText(ctx.roomId);
      const settingsHour = (): number | null => {
        const time = ctx.settings.get().time;
        return time === 'live' ? null : TIME_HOURS[time];
      };
      fixedHour = settingsHour();
      ctx.onDispose(
        ctx.settings.subscribe(() => {
          fixedHour = settingsHour();
        }),
      );
      const tick = (): void => {
        hour = fixedHour ?? liveHour(seed);
        sunDirection(hour, sunDir);
        moonDir.set(-sunDir.x * 0.6, Math.max(0.45, -sunDir.y + 0.3), -sunDir.z * 0.6 - 0.3).normalize();
        const key = evaluate();
        const sunUp = sunDir.y > -0.02;
        lightDir.copy(sunUp ? sunDir : moonDir);
        let sunFactor = 1;
        let ambientFactor = 1;
        let exposureFactor = 1;
        let fogFactor = 1;
        for (const override of overrides.values()) {
          sunFactor *= override.sun ?? 1;
          ambientFactor *= override.ambient ?? 1;
          exposureFactor *= override.exposure ?? 1;
          fogFactor *= override.fog ?? 1;
        }
        sun.intensity = key.lightIntensity * sunFactor;
        hemi.intensity = key.hemi * (quality === 'low' ? 1.15 : 0.6) * ambientFactor;
        scene.environmentIntensity = key.env * ambientFactor;
        renderer.toneMappingExposure = key.exposure * exposureFactor;
        const fog = scene.fog as Fog;
        fog.color.copy(fogColor);
        fog.near = key.fogNear * fogFactor;
        fog.far = key.fogFar * fogFactor;
        night = key.night;
        daylight = clamp(1 - key.night, 0, 1);
        shared.uNight.value = night;
        shared.uDaylight.value = daylight;
        shared.uSunDir.value.copy(sunDir);
        sky.apply(look, sunDir, moonDir, ctx.clock.elapsed);
        refreshEnvironment(false);
      };
      tick();
      refreshEnvironment(true);
      ctx.onDispose(() => {
        envTarget?.dispose();
        pmrem?.dispose();
        scene.environment = null;
      });
      const follow = (): void => {
        const camera = ctx.camera.camera;
        if (camera) sky.mesh.position.copy(camera.position);
        const anchor = ctx.player.state;
        focus.set(anchor.x, anchor.y, anchor.z);
        const texel = (SHADOW_HALF * 2) / Math.max(256, sun.shadow.mapSize.x);
        right.set(-lightDir.z, 0, lightDir.x).normalize();
        upward.crossVectors(lightDir, right).normalize();
        const along = Math.round(focus.dot(right) / texel) * texel;
        const vertical = Math.round(focus.dot(upward) / texel) * texel;
        const depth = focus.dot(lightDir);
        focus.copy(right).multiplyScalar(along).addScaledVector(upward, vertical).addScaledVector(lightDir, depth);
        sun.target.position.copy(focus);
        sun.position.copy(focus).addScaledVector(lightDir, 260);
        sun.target.updateMatrixWorld();
      };
      hooks = { tick, follow };
    },
    update: () => {
      hooks?.tick();
    },
    lateUpdate: () => {
      hooks?.follow();
    },
    dispose: () => {
      hooks = null;
    },
  };
}
