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
  varying vec2 corners;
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
    int corner = gl_VertexID % 4;
    corners = tint.a > 0.5 ? vec2(float(corner == 1 || corner == 2), float(corner >= 2)) : lightUV;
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
    return (vec2(mod(id, 6.0), floor(id / 6.0)) + 0.05) / 6.0 + fract(coord) * 0.15;
  }

  vec2 footprint(vec2 d) {
    return d * min(0.15, 0.006 / max(length(d), 0.00001));
  }

  float weather(float id, vec2 coord) {
    return textureGrad(albedoAtlas, address(id, coord), footprint(dFdx(coord)), footprint(dFdy(coord))).g;
  }

  float randomCell(vec2 cell) {
    vec3 q = fract(vec3(cell.xyx) * vec3(0.1031, 0.1030, 0.0973));
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }

  float grime(vec2 coord) {
    return 1.0 - weather(12.0, vec2(coord.x, clamp(0.985 - coord.y, 0.02, 0.985)));
  }

  vec3 reflectionColor(vec3 r, float roughness) {
    float zone = point.z < -24.0 ? 3.0 : 0.0;
    if (point.x < -26.0 && point.z < 8.0 && point.z > -40.0 && point.y < 9.0) zone = 1.0;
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
    light = mix(vec3(1.0), 3.0 * light * light + vec3(0.032, 0.041, 0.053), finish.a);

    vec3 n = normalize(planeNormal);
    vec3 tangent = abs(n.y) > 0.98 ? vec3(1.0, 0.0, 0.0) : normalize(cross(vec3(0.0, 1.0, 0.0), n));
    vec3 bitangent = cross(n, tangent);
    vec2 slope = (detail.rg - 0.5) * 1.55;
    vec3 normalWS = normalize(n + tangent * slope.x + bitangent * slope.y);
    vec3 eye = normalize(cameraPosition - point);
    vec3 sun = normalize(vec3(-0.82, 0.77, -1.0));
    float rough = clamp(detail.b, 0.16, 0.98);
    float puddle = 0.0;
    float glass = id == 13.0 && abs(n.y) < 0.2 ? 1.0 : 0.0;
    vec2 plane = vec2(abs(n.x) > 0.5 ? point.z : point.x, point.y);
    vec2 macroUV = abs(n.y) < 0.5 ? plane : point.xz;
    float mottling = weather(13.0, macroUV * 0.086);
    float damp = 1.0 - smoothstep(0.038, 0.29, mottling);
    float casing = (finish.a < 0.5 || abs(n.y) < 0.2) && id != 14.0 ? 1.0 : 0.0;
    vec2 border = min(corners, 1.0 - corners) / clamp(fwidth(corners), vec2(0.0005), vec2(0.035));
    float chipped = (1.0 - smoothstep(0.0, 0.55 + detail.r, min(border.x, border.y))) * casing;
    base *= 1.05 - damp * 0.19 + chipped * (0.2 + detail.r * 0.42);
    if (n.y > 0.96 && abs(point.y) < 0.001) {
      vec2 surface = point.xz;
      vec2 slab = surface * vec2(0.258, 0.324) + vec2(0.07, 0.44);
      vec2 joint = abs(fract(slab + 0.5) - 0.5);
      float width = max(0.001, fwidth(min(joint.x, joint.y)));
      float key = randomCell(floor(slab));
      float seam = 1.0 - smoothstep(0.0, 0.003 + width, min(joint.x, joint.y));
      bool paved = id == 2.0 || id == 17.0 || id == 23.0;
      float crack = 1.0 - weather(29.0, surface * 0.172 + 0.08 * mottling);
      vec2 scarUV = surface * 0.139;
      float oil = 1.0 - weather(30.0, scarUV);
      float spill = smoothstep(0.58, 0.69, oil) * smoothstep(0.29, 0.81, randomCell(floor(scarUV)));
      float grit = weather(31.0, surface.yx * 0.36);
      float lanes = min(abs(surface.y - 33.8), abs(surface.y + 31.5));
      vec2 tracks = vec2(surface.y + sin(surface.x * 0.19) * 0.66, surface.x) * vec2(0.34, 0.32);
      float tread = (1.0 - weather(28.0, tracks)) * (1.0 - smoothstep(1.5, 3.6, lanes));
      float residue = smoothstep(0.32, 0.42, mottling) * smoothstep(0.33, 0.9, weather(11.0, surface * 0.47));
      vec3 repair = textureGrad(albedoAtlas, address(paved ? 2.0 : 18.0, surface * 0.39), footprint(dFdx(surface * 0.39)), footprint(dFdy(surface * 0.39))).rgb;
      base = mix(base, repair, 0.54 * smoothstep(0.82, 0.89, key));
      if (paved) base *= (0.93 + key * 0.15) * (1.0 - 0.58 * seam * min(1.0, 0.005 / width));
      base *= 1.0 - 0.55 * crack - 0.24 * (1.0 - grit);
      base *= 1.0 - 0.39 * tread;
      base = mix(base, base * vec3(0.61, 0.31, 0.17), damp * spill);
      base += vec3(0.28, 0.26, 0.21) * residue;
      puddle = smoothstep(0.76, 0.92, damp) * (0.12 + 0.88 * spill);
      rough = mix(rough, 0.115, puddle);
      base *= 1.0 - 0.32 * damp - 0.21 * spill;
      normalWS = normalize(mix(normalWS, n, puddle * 0.91));
    } else if (abs(n.y) < 0.18 && (id <= 2.0 || id == 19.0 || id == 4.0)) {
      float roof = 3.5;
      if (abs(point.x) < 12.2 && point.z > 13.9 && point.z < 26.1) roof = 5.0;
      if (point.x < -25.94 && point.z < 8.2) roof = point.z < -22.0 ? 6.5 : 9.0;
      if (abs(point.x) > 52.1 || point.z > 42.0 || (point.x > 26.5 && point.z < 5.0)) roof = 7.0;
      float below = roof - point.y;
      float baseDirt = exp(-abs(point.y) * 2.1) * (0.3 + damp * 0.47);
      float drip = grime(vec2(plane.x * 0.45, below * 0.39)) * step(0.0, below);
      float sill = below - (below > 4.32 && roof > 7.0 ? 4.32 : 2.27);
      drip += grime(vec2(plane.x * 0.62, sill * 0.66)) * step(0.0, sill) * step(4.8, roof);
      base *= vec3(1.0) - vec3(0.74, 0.9, 0.93) * min(0.86, baseDirt + 0.34 * drip);
    }
    if (id == 13.0 && n.y > 0.9 && point.y < -1.0) puddle = 1.0 - smoothstep(0.035, 0.17, base.g);
    rough = mix(rough, 0.26, glass);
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
    color = mix(color, reflection * vec3(0.71, 0.84, 0.94), clamp(0.26 * glass + puddle * (0.24 + 0.52 * fresnel), 0.0, 0.9));
    float distanceToEye = length(cameraPosition - point);
    float haze = 1.0 - exp(-0.000011 * distanceToEye * distanceToEye);
    color *= mix(vec3(0.94, 1.0, 1.07), vec3(1.04, 1.0, 0.95), unblocked);
    color = max(vec3(0.0), color * 1.045 - 0.0007);
    gl_FragColor = vec4(mix(color, vec3(0.56, 0.67, 0.73), haze), 1.0);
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
