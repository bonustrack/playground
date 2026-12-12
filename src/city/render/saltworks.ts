import { ShaderMaterial, UniformsLib, UniformsUtils, Vector4, type Texture } from 'three';

interface SurfaceMaps {
  plate: Texture;
  micro: Texture;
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
  uniform vec4 viewport;
  attribute vec2 lightUV;
  attribute vec4 tint;
  ${varyings}
  void main() {
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    point = worldPosition.xyz;
    float encoded = normal.x + 32768.0;
    float oct = floor(encoded * 0.25);
    vec2 xy = (vec2(mod(oct, 128.0), floor(oct / 128.0)) - 63.0) / 63.0;
    vec3 axis = vec3(xy, 1.0 - abs(xy.x) - abs(xy.y));
    if (axis.z < 0.0) axis.xy = (1.0 - abs(axis.yx)) * (step(vec2(0.0), xy) * 2.0 - 1.0);
    planeNormal = normalize(axis);
    repeatUV = uv / 512.0;
    bakedUV = lightUV;
    float code = floor(tint.a * 255.0 + 0.5);
    finish = vec4(3.0 * tint.rgb * tint.rgb, step(160.0, code));
    int corner = gl_VertexID % 4;
    corners = vec2(mod(encoded, 2.0), mod(floor(encoded * 0.5), 2.0));
    if (code >= 80.0) corners = vec2(0.5);
    if (code >= 160.0) corners = vec2(float(corner == 1 || corner == 2), float(corner >= 2));
    layerId = mod(code, 80.0);
    vec4 mvPosition = viewMatrix * worldPosition;
    vec3 transformedNormal = mat3(viewMatrix) * planeNormal;
    #include <shadowmap_vertex>
    gl_Position = projectionMatrix * mvPosition;
    if (layerId == 36.0) {
      vec3 tangent = mat3(viewMatrix) * planeNormal;
      vec2 projected = tangent.xy * mvPosition.z - mvPosition.xy * tangent.z;
      vec2 side = vec2(-projected.y, projected.x) / max(length(projected), 0.0001);
      gl_Position.xy += side * repeatUV.y * gl_Position.w * 1.32 / max(viewport.zw, vec2(1.0));
    }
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
  uniform sampler2D plateAtlas;
  uniform sampler2D microAtlas;
  uniform sampler2D irradiance;
  uniform sampler2D captures;
  ${varyings}

  vec2 address(float id, vec2 coord) {
    return (vec2(mod(id, 6.0), floor(id / 6.0)) + 0.05) / 6.0 + fract(coord) * 0.15;
  }

  vec2 footprint(vec2 d) {
    return d * min(0.15, 0.006 / max(length(d), 0.00001));
  }

  vec2 finishUV(float id, vec2 coord) {
    float cell = id - 37.0;
    return (vec2(mod(cell, 4.0), floor(cell / 4.0)) + 0.05 + fract(coord) * 0.9) / vec2(4.0, 8.0);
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
    if (id == 36.0) {
      gl_FragColor = vec4(0.094, 0.107, 0.116, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      return;
    }
    vec2 st = address(id, repeatUV);
    vec2 dx = footprint(dFdx(repeatUV));
    vec2 dy = footprint(dFdy(repeatUV));
    vec3 base;
    vec3 detail;
    if (id >= 37.0) {
      st = finishUV(id, repeatUV);
      dx *= vec2(1.5, 0.75);
      dy *= vec2(1.5, 0.75);
      base = textureGrad(plateAtlas, st, dx, dy).rgb;
      detail = textureGrad(microAtlas, st, dx, dy).rgb;
    } else {
      base = textureGrad(albedoAtlas, st, dx, dy).rgb;
      detail = textureGrad(packedAtlas, st, dx, dy).rgb;
    }
    vec3 light = texture2D(irradiance, bakedUV).rgb;
    light = mix(vec3(1.0), 3.0 * light * light + vec3(0.077, 0.088, 0.117), finish.a);

    vec3 n = normalize(planeNormal);
    vec3 tangent = abs(n.y) > 0.98 ? vec3(1.0, 0.0, 0.0) : normalize(cross(vec3(0.0, 1.0, 0.0), n));
    vec3 bitangent = cross(n, tangent);
    vec2 slope = (detail.rg - 0.5) * 1.55;
    vec3 normalWS = normalize(n + tangent * slope.x + bitangent * slope.y);
    vec3 eye = normalize(cameraPosition - point);
    vec3 sun = normalize(vec3(-0.39, 0.365, -1.0));
    float rough = clamp(detail.b, 0.16, 0.98);
    vec3 tintColor = finish.rgb;
    float puddle = 0.0;
    float rim = 0.0;
    bool trench = id == 13.0 && n.y > 0.96 && point.y < -1.55;
    float glass = (id == 13.0 || id == 45.0 || id == 46.0) && finish.a < 0.5 && abs(n.y) < 0.2 ? 1.0 : 0.0;
    vec2 plane = vec2(abs(n.x) > 0.5 ? point.z : point.x, point.y);
    vec2 macroUV = abs(n.y) < 0.5 ? plane : point.xz;
    float mottling = weather(13.0, macroUV * 0.086);
    float damp = 1.0 - smoothstep(0.038, 0.27, mottling);
    float casing = (finish.a < 0.5 || abs(n.y) < 0.2) && id != 14.0 ? 1.0 : 0.0;
    vec2 border = min(corners, 1.0 - corners) / clamp(fwidth(corners), vec2(0.0005), vec2(0.035));
    float chipped = (1.0 - smoothstep(0.0, 0.55 + detail.r, min(border.x, border.y))) * casing;
    base *= 1.05 - damp * 0.19 + chipped * (0.2 + detail.r * 0.42);
    if (id == 13.0 && finish.a > 0.5 && !trench) {
      base = mix(base, vec3(0.158, 0.165, 0.156), 0.54);
      rough = 0.84;
    }
    if (trench) {
      float channel = 1.0 - smoothstep(0.43, 1.94, abs(point.z - 17.5));
      float basin = 0.28 * channel + 0.53 * damp + 0.19 * (1.0 - smoothstep(0.065, 0.34, base.g));
      puddle = smoothstep(0.48, 0.79, basin);
      rim = smoothstep(0.29, 0.58, basin);
      base = mix(vec3(0.163, 0.179, 0.173), base, 0.36);
      light += vec3(0.13, 0.15, 0.17);
      tintColor = vec3(0.68, 0.75, 0.76);
      rough = 0.89;
    } else if (n.y > 0.96 && abs(point.y) < 0.001) {
      vec2 surface = point.xz;
      vec2 slab = surface * vec2(0.258, 0.324) + vec2(0.07, 0.44);
      vec2 joint = abs(fract(slab + 0.5) - 0.5);
      float edgeDistance = min(joint.x, joint.y);
      float width = max(0.001, fwidth(edgeDistance));
      float key = randomCell(floor(slab));
      float seam = 1.0 - smoothstep(0.0, 0.003 + width, edgeDistance);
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
      base = mix(base, repair, (paved ? 0.42 : 0.24) * smoothstep(0.82, 0.89, key));
      if (paved) base *= (0.93 + key * 0.15) * (1.0 - 0.58 * seam * min(1.0, 0.005 / width));
      base *= 1.0 - 0.55 * crack - 0.24 * (1.0 - grit);
      base *= 1.0 - 0.39 * tread;
      base = mix(base, base * vec3(0.66, 0.43, 0.28), damp * spill * 0.57);
      base *= 1.0 + 0.12 * residue;
      bool covered = (point.x < -26.3 && point.z < 7.6) || (abs(point.x) < 11.7 && point.z > 14.3 && point.z < 25.7);
      float trough = 1.0 - smoothstep(0.012, 0.23, edgeDistance);
      float depression = 0.55 * damp + 0.21 * trough + 0.14 * spill + 0.06 * (1.0 - grit);
      puddle = smoothstep(0.456, 0.664, depression);
      rim = smoothstep(0.38, 0.64, depression);
      if (covered) {
        puddle = smoothstep(0.365, 0.585, depression);
        rim *= 0.88;
      }
      base *= 1.0 - 0.14 * damp - 0.13 * spill;
      if (id == 17.0) {
        vec3 stone = base * tintColor;
        float value = dot(stone, vec3(0.29, 0.59, 0.12));
        base = mix(stone, vec3(value), 0.72);
        tintColor = vec3(0.96, 0.965, 1.035);
      }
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
    if (abs(n.y) < 0.2 && (id < 8.0 || id == 19.0) && dot(cameraPosition - point, cameraPosition - point) < 2500.0) {
      bool metal = id >= 4.0 && id < 8.0;
      float skin = metal ? (id == 7.0 ? 38.0 : 41.0) : (point.y < 0.8 ? 39.0 : (damp > 0.5 ? 40.0 : 37.0));
      vec2 coord = plane * vec2(0.46, 0.32);
      vec2 gx = footprint(dFdx(coord)) * vec2(1.5, 0.75);
      vec2 gy = footprint(dFdy(coord)) * vec2(1.5, 0.75);
      vec2 uv = finishUV(skin, coord);
      vec3 patina = textureGrad(plateAtlas, uv, gx, gy).rgb;
      vec3 micro = textureGrad(microAtlas, uv, gx, gy).rgb;
      float wear = (0.13 + 0.52 * damp) * smoothstep(0.14, 0.84, 1.0 - micro.b * patina.g);
      base = mix(base, patina * (metal ? 0.72 : 0.59), wear);
      rough = mix(rough, micro.b, wear);
      normalWS = normalize(normalWS + (tangent * (micro.x - 0.5) + bitangent * (micro.y - 0.5)) * wear);
    }
    rough = mix(rough, 0.145, puddle);
    normalWS = normalize(mix(normalWS, n, puddle * 0.94));
    rough = mix(rough, 0.26, glass);
    float unblocked = smoothstep(0.33, 0.86, mix(finish.r, light.r, finish.a));
    float shadow = 1.0;
    if (finish.a > 0.5 && n.y > 0.2) shadow = getShadowMask();
    float relief = dot(normalWS - n, sun) * mix(0.26, 0.84, unblocked);
    vec3 diffuse = base * tintColor * light * (1.0 + relief) * mix(0.52, 1.0, shadow);
    vec3 r = reflect(-eye, normalWS);
    float fresnel = pow(1.0 - clamp(dot(normalWS, eye), 0.0, 1.0), 5.0);
    float sheen = (1.0 - rough) * (1.0 - rough);
    float glint = pow(max(0.0, dot(r, sun)), mix(12.0, 174.0, sheen)) * unblocked * shadow;
    vec3 reflection = reflectionColor(r, rough);
    float exposure = clamp(light.g * 1.45, 0.1, 1.0);
    vec3 highlight = vec3(1.0, 0.81, 0.6) * glint;
    vec3 specular = sheen * (reflection * (0.19 + fresnel) * exposure + highlight * 0.53);
    vec3 color = diffuse * (1.0 - 0.38 * rim) + specular * (1.0 - rim);
    if (puddle > 0.0) {
      float localLight = dot(diffuse, vec3(0.24, 0.66, 0.1));
      vec3 reflected = reflection * vec3(0.49, 0.81, 1.0);
      vec3 gloss = reflected / (0.17 + max(max(reflected.r, reflected.g), reflected.b));
      float skyLight = trench ? min(localLight * 1.46, 0.072) : min(localLight, 0.34);
      vec3 pool = diffuse * 0.28 + skyLight * (gloss * (0.61 + 0.32 * fresnel) + highlight * 0.31);
      color = mix(color, pool, puddle);
    }
    color = mix(color, reflection * vec3(0.71, 0.84, 0.94), 0.26 * glass);
    if (id == 47.0 || id == 48.0) {
      float alignment = max(0.0, dot(-eye, sun));
      vec2 offset = (eye + sun).xy;
      float angle = atan(offset.y, offset.x);
      float streak = pow(abs(cos(6.0 * angle)), 28.0) * exp(-length(offset) * 9.0);
      color += vec3(1.0, 0.69, 0.24) * (streak * 16.0 + 38.0 * smoothstep(0.9998, 1.0, alignment));
      color += (base + 0.16) * vec3(1.0, 0.77, 0.49) * (2.8 + 11.0 * pow(alignment, 120.0));
    }
    float distanceToEye = length(cameraPosition - point);
    bool ridge = (id == 24.0 || id == 25.0) && point.z < -152.0;
    float haze = 1.0 - exp(-(ridge ? 0.0000063 : 0.000017) * distanceToEye * distanceToEye);
    if (ridge) {
      float scrub = weather(25.0, point.xy * vec2(0.045, 0.085) + point.z * 0.018);
      color *= mix(0.74, 1.29, smoothstep(0.02, 0.17, scrub));
      haze += (1.0 - haze) * (1.0 - smoothstep(3.0, 32.0, point.y)) * 0.095;
    }
    color *= mix(vec3(0.96, 1.0, 1.055), vec3(1.067, 1.01, 0.931), unblocked);
    color = max(vec3(0.0), color * 1.04 + (color - 0.17) * 0.057 * unblocked);
    color += vec3(0.0043, 0.0045, 0.005) * (1.0 - unblocked);
    gl_FragColor = vec4(mix(color, mix(vec3(0.51, 0.54, 0.65), vec3(1.25, 0.71, 0.36), max(0.0, dot(-eye, sun))), haze), 1.0 - puddle * 0.8);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function depotMaterial(maps: SurfaceMaps): ShaderMaterial {
  const viewport = new Vector4();
  const material = new ShaderMaterial({
    lights: true,
    uniforms: {
      ...UniformsUtils.clone(UniformsLib.lights),
      viewport: { value: viewport },
      plateAtlas: { value: maps.plate },
      microAtlas: { value: maps.micro },
      albedoAtlas: { value: maps.surface },
      packedAtlas: { value: maps.relief },
      irradiance: { value: maps.light },
      captures: { value: maps.reflections },
    },
    vertexShader,
    fragmentShader,
  });
  Object.assign(material.defaultAttributeValues, { lightUV: [0, 0] });
  material.onBeforeRender = (renderer) => {
    renderer.getCurrentViewport(viewport);
  };
  return material;
}
