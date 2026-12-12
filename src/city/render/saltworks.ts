import { ShaderMaterial, UniformsLib, UniformsUtils, type Texture } from 'three';

interface SurfaceMaps {
  surface: Texture;
  relief: Texture;
  light: Texture;
  reflections: Texture;
}

const varyings = `
  varying vec3 point;
  varying vec3 planeNormal;
  varying vec2 repeatUV;
  varying vec2 bakedUV;
  varying vec4 finish;
  varying float layerId;
`;

const vertexShader = `
  #include <common>
  #include <shadowmap_pars_vertex>
  attribute vec2 lightUV;
  attribute vec4 tint;
  attribute float tile;
  ${varyings}
  void main() {
    point = position;
    planeNormal = normal;
    repeatUV = uv / 512.0;
    bakedUV = lightUV;
    finish = vec4(3.0 * tint.rgb * tint.rgb, tint.a);
    layerId = tile;
    vec4 worldPosition = vec4(position, 1.0);
    vec4 mvPosition = viewMatrix * worldPosition;
    vec3 transformedNormal = normalMatrix * normal;
    #include <shadowmap_vertex>
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const fragmentShader = `
  #include <common>
  #include <packing>
  #include <shadowmap_pars_fragment>
  uniform bool receiveShadow;
  #include <shadowmask_pars_fragment>
  uniform sampler2D albedoAtlas;
  uniform sampler2D packedAtlas;
  uniform sampler2D irradiance;
  uniform sampler2D captures;
  ${varyings}

  vec2 address(float id, vec2 coord) {
    return vec2(mod(id, 4.0), floor(id * 0.25)) * 0.25 + 0.0125 + fract(coord) * 0.225;
  }

  vec2 footprint(vec2 d) {
    return d * min(0.225, 0.009 / max(length(d), 0.00001));
  }

  float weather(float id, vec2 coord) {
    return textureGrad(albedoAtlas, address(id, coord), footprint(dFdx(coord)), footprint(dFdy(coord))).g;
  }

  vec3 reflectionColor(vec3 r, float roughness) {
    float zone = point.z < -24.0 ? 3.0 : 0.0;
    if (point.x < -26.0 && point.z < 8.0 && point.y < 9.0) zone = 1.0;
    if (abs(point.x) < 12.0 && point.z > 14.0 && point.z < 26.0 && point.y < 5.0) zone = 2.0;
    float u = atan(r.x, -r.z) * 0.15915494 + 0.5;
    float v = asin(clamp(r.y, -1.0, 1.0)) * 0.31830989 + 0.5;
    return textureLod(captures, vec2(u, (zone + clamp(v, 0.075, 0.925)) * 0.25), roughness * 4.5).rgb;
  }

  void main() {
    float id = floor(layerId + 0.5);
    vec2 st = address(id, repeatUV);
    vec2 dx = footprint(dFdx(repeatUV));
    vec2 dy = footprint(dFdy(repeatUV));
    vec3 base = textureGrad(albedoAtlas, st, dx, dy).rgb;
    vec3 detail = textureGrad(packedAtlas, st, dx, dy).rgb;
    vec3 light = texture2D(irradiance, bakedUV).rgb;
    light = mix(vec3(1.0), 3.0 * light * light + vec3(0.042, 0.054, 0.067), finish.a);

    vec3 n = normalize(planeNormal);
    vec3 tangent = abs(n.y) > 0.98 ? vec3(1.0, 0.0, 0.0) : normalize(cross(vec3(0.0, 1.0, 0.0), n));
    vec3 bitangent = cross(n, tangent);
    vec2 slope = (detail.rg - 0.5) * 1.55;
    vec3 normalWS = normalize(n + tangent * slope.x + bitangent * slope.y);
    vec3 eye = normalize(cameraPosition - point);
    vec3 sun = normalize(vec3(-0.62, 0.88, 0.73));
    float rough = clamp(detail.b, 0.16, 0.98);
    float wet = weather(13.0, point.xz * 0.113 + point.y * 0.062);
    float streak = weather(12.0, vec2((point.x + point.z) * 0.31, 0.997 - abs(point.y) * 0.35));
    float masonry = 1.0 - step(3.5, id);
    float floorMask = smoothstep(0.95, 1.0, n.y) * masonry;
    float stain = masonry * (1.0 - abs(n.y)) * (1.0 - streak) * 0.42 * exp(-abs(point.y) * 0.87);
    float damp = 1.0 - smoothstep(0.04, 0.37, wet);
    base *= 1.0 - stain - 0.24 * damp * floorMask;
    rough -= 0.26 * damp * floorMask;
    vec2 joint = abs(fract(point.xz * 0.25 + 0.5) - 0.5);
    float width = max(0.001, fwidth(min(joint.x, joint.y)));
    float seam = 1.0 - smoothstep(0.0, 0.002 + width, min(joint.x, joint.y));
    if (id == 2.0 && abs(point.y) < 0.01) base *= 1.0 - 0.42 * seam * min(1.0, 0.005 / width);

    float unblocked = smoothstep(0.33, 0.86, light.r);
    float shadow = getShadowMask();
    float relief = dot(normalWS - n, sun) * mix(0.26, 0.84, unblocked);
    vec3 diffuse = base * finish.rgb * light * (1.0 + relief) * mix(0.52, 1.0, shadow);
    vec3 r = reflect(-eye, normalWS);
    float fresnel = pow(1.0 - clamp(dot(normalWS, eye), 0.0, 1.0), 5.0);
    float sheen = (1.0 - rough) * (1.0 - rough);
    float glint = pow(max(0.0, dot(r, sun)), mix(12.0, 174.0, sheen)) * unblocked * shadow;
    vec3 reflection = reflectionColor(r, rough);
    float exposure = clamp(light.g * 1.45, 0.1, 1.0);
    vec3 color = diffuse + sheen * (reflection * (0.22 + fresnel) * exposure + vec3(1.0, 0.82, 0.64) * glint * 0.58);
    float distanceToEye = length(cameraPosition - point);
    float haze = 1.0 - exp(-0.000029 * distanceToEye * distanceToEye);
    gl_FragColor = vec4(mix(color, vec3(0.78, 0.75, 0.69), haze), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function depotMaterial(maps: SurfaceMaps): ShaderMaterial {
  return new ShaderMaterial({
    lights: true,
    uniforms: {
      ...UniformsUtils.clone(UniformsLib.lights),
      albedoAtlas: { value: maps.surface },
      packedAtlas: { value: maps.relief },
      irradiance: { value: maps.light },
      captures: { value: maps.reflections },
    },
    vertexShader,
    fragmentShader,
  });
}
