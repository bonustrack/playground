import { Color, MeshStandardMaterial, Vector3, Vector4, type Texture } from 'three';

export const SKIN_MEAN = new Color(0.73, 0.386, 0.231);
export const VIDEO_XFORM = new Vector4(0.5, 0.5, 1 / 1.5, 1 / 1.5);

export interface FaceUniforms {
  uVideo: { value: Texture | null };
  uFallback: { value: Texture | null };
  uVideoXform: { value: Vector4 };
  uFallbackXform: { value: Vector4 };
  uVideoWeight: { value: number };
  uExposure: { value: number };
  uFaceLight: { value: Vector3 };
}

export interface FaceMaterial {
  material: MeshStandardMaterial;
  uniforms: FaceUniforms;
}

const VERTEX_HEAD = `#include <common>
attribute vec2 faceUv;
varying vec2 vFaceUv;
varying float vFacing;`;

const VERTEX_NORMAL = `#include <beginnormal_vertex>
vFaceUv = vec2(faceUv.x, 1.0 - faceUv.y);
vFacing = normalize(objectNormal).z;`;

const FRAGMENT_HEAD = `#include <common>
uniform sampler2D uVideo;
uniform sampler2D uFallback;
uniform vec4 uVideoXform;
uniform vec4 uFallbackXform;
uniform float uVideoWeight;
uniform float uExposure;
uniform vec3 uFaceLight;
varying vec2 vFaceUv;
varying float vFacing;
float faceMask = 0.0;
vec3 faceAlbedo = vec3(0.0);`;

const FRAGMENT_MAP = `#include <map_fragment>
{
  vec2 ellipse = (vFaceUv - vec2(0.5, 0.565)) / vec2(0.4, 0.53);
  faceMask = (1.0 - smoothstep(0.74, 1.0, length(ellipse))) * smoothstep(0.18, 0.55, vFacing);
  vec3 fallback = texture2D(uFallback, uFallbackXform.xy + (vFaceUv - 0.5) * uFallbackXform.zw).rgb;
  vec3 video = texture2D(uVideo, uVideoXform.xy + (vFaceUv - 0.5) * uVideoXform.zw).rgb * uExposure;
  faceAlbedo = mix(fallback, video, uVideoWeight);
  diffuseColor.rgb = mix(diffuseColor.rgb, faceAlbedo, faceMask);
}`;

const FRAGMENT_ROUGHNESS = `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, 0.92, faceMask);`;

const FRAGMENT_LIGHT = `{
  vec3 shade = min(totalDiffuse / max(diffuseColor.rgb, vec3(0.02)), vec3(2.0));
  outgoingLight = mix(outgoingLight, faceAlbedo * mix(uFaceLight, shade, 0.65) + totalSpecular * 0.25, faceMask);
}
#include <opaque_fragment>`;

export function createFaceMaterial(skin: Texture | null, fallback: Texture, fallbackXform: Vector4, video: Texture): FaceMaterial {
  const uniforms: FaceUniforms = {
    uVideo: { value: video },
    uFallback: { value: fallback },
    uVideoXform: { value: VIDEO_XFORM.clone() },
    uFallbackXform: { value: fallbackXform.clone() },
    uVideoWeight: { value: 0 },
    uExposure: { value: 1 },
    uFaceLight: { value: new Vector3(0.86, 0.84, 0.82) },
  };
  const material = new MeshStandardMaterial({ map: skin, roughness: 0.62, metalness: 0 });
  material.name = 'Face';
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', VERTEX_HEAD)
      .replace('#include <beginnormal_vertex>', VERTEX_NORMAL);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', FRAGMENT_HEAD)
      .replace('#include <map_fragment>', FRAGMENT_MAP)
      .replace('#include <roughnessmap_fragment>', FRAGMENT_ROUGHNESS)
      .replace('#include <opaque_fragment>', FRAGMENT_LIGHT);
  };
  material.customProgramCacheKey = () => 'city-face-v1';
  return { material, uniforms };
}

export function skinTint(target: Color, faceColor: Color): Color {
  return target.setRGB(faceColor.r / SKIN_MEAN.r, faceColor.g / SKIN_MEAN.g, faceColor.b / SKIN_MEAN.b);
}
