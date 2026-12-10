import { MeshBasicMaterial, Vector3, type Material, type WebGLProgramParametersWithUniforms } from 'three';

export const NOISE_GLSL = `
float cityHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}
float cityNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(cityHash(i), cityHash(i + vec2(1.0, 0.0)), u.x), mix(cityHash(i + vec2(0.0, 1.0)), cityHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
`;

export interface WorldLook {
  uvScale?: number;
  macro?: number;
  joints?: { size: number; width: number; depth: number };
}

type Shader = WebGLProgramParametersWithUniforms;

function injectWorld(
  shader: Shader,
  uniforms: { uCityUv: { value: number }; uCityMacro: { value: number }; uCityJoints: { value: Vector3 } },
): void {
  Object.assign(shader.uniforms, uniforms);
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vCityWorld;\nuniform float uCityUv;')
    .replace(
      '#include <worldpos_vertex>',
      `#include <worldpos_vertex>
      vec4 cityWorldPos = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        cityWorldPos = instanceMatrix * cityWorldPos;
      #endif
      cityWorldPos = modelMatrix * cityWorldPos;
      vCityWorld = cityWorldPos.xyz;
      if (uCityUv > 0.0) {
        #ifdef USE_MAP
          vMapUv = cityWorldPos.xz * uCityUv;
        #endif
        #ifdef USE_NORMALMAP
          vNormalMapUv = cityWorldPos.xz * uCityUv;
        #endif
      }`,
    );
  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <common>',
      `#include <common>\nvarying vec3 vCityWorld;\nuniform float uCityMacro;\nuniform vec3 uCityJoints;\n${NOISE_GLSL}`,
    )
    .replace(
      '#include <map_fragment>',
      `#include <map_fragment>
      if (uCityMacro > 0.0) {
        float cityMacro = cityNoise(vCityWorld.xz * 0.043) * 0.62 + cityNoise(vCityWorld.xz * 0.19 + 7.3) * 0.38;
        diffuseColor.rgb *= mix(1.0 - uCityMacro, 1.0 + uCityMacro * 0.55, cityMacro);
      }
      if (uCityJoints.x > 0.0) {
        vec2 cityCell = abs(fract(vCityWorld.xz / uCityJoints.x + 0.5) - 0.5) * uCityJoints.x;
        float cityJoint = 1.0 - smoothstep(0.0, uCityJoints.y, min(cityCell.x, cityCell.y));
        diffuseColor.rgb *= 1.0 - cityJoint * uCityJoints.z;
      }`,
    );
}

export function worldLook<T extends Material>(material: T, look: WorldLook): T {
  const uniforms = {
    uCityUv: { value: look.uvScale ?? 0 },
    uCityMacro: { value: look.macro ?? 0 },
    uCityJoints: { value: new Vector3(look.joints?.size ?? 0, look.joints?.width ?? 0, look.joints?.depth ?? 0) },
  };
  material.onBeforeCompile = (shader) => {
    injectWorld(shader, uniforms);
  };
  material.customProgramCacheKey = () => 'city-world';
  return material;
}

export function glowMaterial(color: string, base: number, boost: number, uNight: { value: number }): MeshBasicMaterial {
  const material = new MeshBasicMaterial({ color });
  const uniforms = { uGlowBase: { value: base }, uGlowBoost: { value: boost }, uNight };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uNight;\nuniform float uGlowBase;\nuniform float uGlowBoost;')
      .replace('#include <opaque_fragment>', 'outgoingLight *= uGlowBase + uGlowBoost * uNight;\n#include <opaque_fragment>');
  };
  material.customProgramCacheKey = () => 'city-glow';
  return material;
}
