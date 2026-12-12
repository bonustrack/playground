import {
  DepthTexture, HalfFloatType, Matrix4, RGBFormat, ShaderMaterial, UnsignedInt101111Type, UnsignedIntType,
  Vector2, Vector3, WebGLRenderTarget, type PerspectiveCamera, type Scene, type WebGLRenderer,
} from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import type { CitySettings, QualityLevel } from '../core/settings';

const vertexShader = `
  varying vec2 screen;
  void main() {
    screen = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const common = `
  varying vec2 screen;
  uniform sampler2D frame;
  uniform sampler2D depths;
  uniform vec2 pixel;
  uniform mat4 clipFromWorld;
  uniform mat4 worldFromClip;
  uniform vec3 origin;
  uniform vec3 solar;
  float hash(vec2 p) {
    return fract(52.982 * fract(dot(p, vec2(0.06711, 0.005837))));
  }
  vec3 positionAt(vec2 uv, float depth) {
    vec4 h = worldFromClip * vec4(uv * 2.0 - 1.0, 2.0 * depth - 1.0, 1.0);
    return h.xyz / h.w;
  }
`;

const scatter = common + `
  float aperture(vec3 p) {
    if (p.x < -52.5 || p.x > -26.5 || p.y > 9.0) return 0.0;
    bool pump = p.z < -24.5 && p.z > -39.5 && p.x < -32.5 && p.y < 6.5;
    if (!pump && (p.z < -17.5 || p.z > 7.5)) return 0.0;
    float reach = p.z + (pump ? 39.5 : 17.5);
    vec2 pane = p.xy + vec2(-0.39, 0.365) * reach;
    if (pane.y > (pump ? 6.5 : 9.0)) {
      float roof = ((pump ? 6.5 : 9.0) - p.y) / 0.365;
      vec2 skylight = p.xz - vec2(0.39, 1.0) * roof;
      return abs(skylight.y + (pump ? 37.0 : 12.0)) < 0.72 && fract(skylight.x * 0.25) < 0.8 ? 0.64 : 0.0;
    }
    if (pump) {
      if (pane.x < -46.0 || pane.x > -36.0 || abs(pane.y - 5.0) > 0.59) return 0.0;
    } else {
      if (pane.x < -52.4 || pane.y < 4.82 || pane.y > 8.26 || abs(pane.y - 6.65) < 0.21) return 0.0;
      if (abs(fract(pane.x / 4.45 + 0.5) - 0.5) > 0.415) return 0.0;
    }
    float bars = smoothstep(0.038, 0.11, abs(fract(pane.x / 0.739 + 0.5) - 0.5));
    float paneMask = smoothstep(0.04, 0.25, abs(fract(pane.y * 0.63) - 0.5));
    return bars * (0.35 + paneMask * 0.65) * exp(-reach * 0.054);
  }
  void main() {
    vec3 bright = vec3(0.0);
    for (int i = 0; i < 4; i++) {
      vec2 delta = vec2(float(i % 2), float(i / 2)) * 2.0 - 1.0;
      vec3 c = texture2D(frame, screen + delta * pixel * 1.6).rgb;
      bright += min(vec3(6.0), max(vec3(0.0), c - 0.86));
    }
    vec3 ray = positionAt(screen, texture2D(depths, screen).r) - origin;
    float distanceToScene = length(ray);
    ray /= max(0.001, distanceToScene);
    float phase = max(0.0, dot(ray, solar));
    float jitter = hash(gl_FragCoord.xy);
    float mist = 0.0;
    if (origin.x < -15.0 && origin.z < 19.0) {
      float stride = min(32.0, distanceToScene) / float(STEPS);
      for (int i = 0; i < STEPS; ++i) {
        mist += aperture(origin + ray * ((float(i) + jitter) * stride));
      }
      mist *= stride * (0.004 + 0.041 * pow(phase, 9.0) + 0.086 * pow(phase, 76.0));
    }
    if (phase > 0.72 && distanceToScene > 2.0) {
      vec4 clip = clipFromWorld * vec4(solar, 0.0);
      vec2 delta = (clip.xy / max(0.01, clip.w) * 0.5 + 0.5 - screen);
      float light = 0.0;
      for (int i = 0; i < STEPS; ++i) {
        vec2 q = screen + delta * (float(i) + jitter) * (0.85 / float(STEPS));
        if (any(greaterThan(abs(q - 0.5), vec2(0.5)))) break;
        light += step(0.999998, texture2D(depths, q).r);
      }
      mist += light * (0.185 / float(STEPS)) * pow(phase, 25.0) * smoothstep(2.0, 14.0, distanceToScene);
    }
    gl_FragColor = vec4(bright * 0.036 + vec3(1.0, 0.645, 0.292) * mist, 1.0);
  }
`;

const reflectWet = common + `
  uniform vec2 depthRange;
  vec4 mirror(vec2 uv) {
    vec3 p = positionAt(uv, texture2D(depths, uv).r);
    if (abs(p.y) > 0.07 && abs(p.y + 1.62) > 0.07) return vec4(0.0);
    vec3 dir = normalize(p - origin);
    dir.y = -dir.y;
    if (dir.y <= 0.035) return vec4(0.0);
    float ripple = hash(floor(p.xz * 53.0)) - 0.5;
    dir.y += ripple * 0.014;
    float prev = 0.0;
    for (int i = 1; i <= TRACES; ++i) {
      float stepLength = float(i) / float(TRACES);
      float reach = 0.16 + stepLength * stepLength * 22.0;
      vec3 samplePoint = p + dir * reach;
      vec4 probe = clipFromWorld * vec4(samplePoint, 1.0);
      vec2 q = probe.xy / probe.w * 0.5 + 0.5;
      float edge = 0.5 - max(abs(q.x - 0.5), abs(q.y - 0.5));
      if (edge < 0.0 || probe.w <= 0.0) break;
      float depth = texture2D(depths, q).r;
      float eyeDistance = depthRange.x / (depthRange.y - depth);
      float diff = probe.w - eyeDistance;
      if (diff > 0.0 && diff < 0.24 + (reach - prev) * 1.25) {
        float height = mix(origin.y, samplePoint.y, eyeDistance / probe.w);
        if (height <= p.y + 0.03) {
          prev = reach;
          continue;
        }
        float a = smoothstep(0.0, 0.06, edge) * (0.74 - 0.49 * dir.y);
        return vec4(min(texture2D(frame, q).rgb, vec3(2.6, 2.1, 1.7)) * (a / 2.6), a);
      }
      prev = reach;
    }
    return vec4(0.0);
  }
  void main() {
    gl_FragColor = texture2D(frame, screen).a < 0.99 ? mirror(screen) : vec4(0.0);
  }
`;

const develop = common + `
  uniform sampler2D glow;
  uniform sampler2D reflections;
  uniform vec2 glowPixel;
  uniform float barrel;
  uniform bool extended;
  uniform float tick;
  void main() {
    vec2 v = screen - 0.5;
    float radius = dot(v, v);
    vec2 uv = screen + barrel * v * (radius - 0.5) * 0.113;
    vec4 sampleColor = texture2D(frame, uv);
    vec3 c = sampleColor.rgb;
    #if TRACES > 0
      if (sampleColor.a < 0.99) {
        vec4 hit = texture2D(reflections, uv);
        c += (hit.rgb * 2.6 - c * hit.a) * clamp((1.0 - sampleColor.a) * 1.25, 0.0, 1.0);
      }
    #endif
    #ifndef MOBILE
      vec2 dx = vec2(pixel.x, 0.0);
      vec2 dy = vec2(0.0, pixel.y);
      vec3 nearColor = texture2D(frame, uv + dx).rgb + texture2D(frame, uv - dx).rgb
        + texture2D(frame, uv + dy).rgb + texture2D(frame, uv - dy).rgb;
      vec3 detail = sampleColor.rgb - 0.25 * nearColor;
      float edge = dot(abs(detail), vec3(0.26, 0.65, 0.09));
      float weight = smoothstep(0.15, 0.46, edge / (0.08 + dot(c, vec3(0.26, 0.65, 0.09))));
      c += mix(clamp(detail * 0.23, -c * 0.14, c * 0.14), -0.24 * detail, weight);
      vec2 split = pixel * radius * v * 2.7;
      c.rb += (vec2(texture2D(frame, uv + split).r, texture2D(frame, uv - split).b) - sampleColor.rb) * 0.47;
    #endif
    #ifdef MOBILE
    vec3 air = texture2D(glow, uv).rgb;
    #else
    vec3 air = texture2D(glow, uv).rgb * 0.36;
    for (int i = 0; i < 4; ++i) {
      vec2 offset = vec2(float(i % 2), float(i / 2)) * 2.0 - 1.0;
      air += texture2D(glow, uv + glowPixel * offset * 1.43).rgb * 0.16;
    }
    #endif
    c = (max(c, vec3(0.0)) + air) * (1.0 - 0.34 * smoothstep(0.08, 0.52, radius));
    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>
    vec3 film = gl_FragColor.rgb;
    float luma = dot(film, vec3(0.2126, 0.7152, 0.0722));
    film = mix(vec3(luma), film, 1.13);
    film *= 0.76 + 0.34 * smoothstep(0.016, 0.42, luma);
    film += vec3(0.002, 0.003, 0.006) * (1.0 - smoothstep(0.0, 0.12, luma));
    if (extended) {
      float headroom = 2.0 * smoothstep(1.2, 14.0, max(c.r, max(c.g, c.b)) * toneMappingExposure);
      float peak = max(film.r, max(film.g, film.b));
      float top = min(3.0, peak + headroom);
      film *= (min(top, 0.68) + max(0.0, top - 0.68) / 7.25) / max(peak, 0.001);
    }
    gl_FragColor.rgb = max(vec3(0.0), film);
    #include <colorspace_fragment>
    gl_FragColor.rgb += (hash(gl_FragCoord.xy + tick) - 0.5) * 0.012;
  }
`;

export function createSunset(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, level: QualityLevel) {
  const floating = renderer.extensions.has('EXT_color_buffer_float');
  const packed = floating ? { type: UnsignedInt101111Type, format: RGBFormat } as const : {};
  const sceneType = floating && level !== 'low' ? { type: HalfFloatType } as const : packed;
  const sceneTarget = new WebGLRenderTarget(1, 1, { ...sceneType, depthTexture: new DepthTexture(1, 1, UnsignedIntType) });
  const light = new WebGLRenderTarget(1, 1, { ...packed, depthBuffer: false });
  const mirror = level === 'low' ? null : new WebGLRenderTarget(1, 1, { depthBuffer: false });
  const uniforms = {
    frame: { value: sceneTarget.texture },
    depths: { value: sceneTarget.depthTexture },
    glow: { value: light.texture },
    reflections: { value: mirror?.texture ?? null },
    pixel: { value: new Vector2() },
    glowPixel: { value: new Vector2() },
    depthRange: { value: new Vector2() },
    solar: { value: new Vector3(-0.39, 0.365, -1).normalize() },
    clipFromWorld: { value: new Matrix4() },
    worldFromClip: { value: new Matrix4() },
    origin: { value: camera.position },
    barrel: { value: 0 },
    extended: { value: false },
    tick: { value: 0 },
  };
  const [steps, traces, divisor] = ({
    low: [4, 0, 4], medium: [10, 7, 4], high: [14, 10, 4], ultra: [18, 14, 4],
  } as const)[level];
  const pass = (fragmentShader: string) => new FullScreenQuad(new ShaderMaterial({
    defines: { STEPS: steps, TRACES: traces, MOBILE: level === 'low' },
    vertexShader, fragmentShader, uniforms, depthWrite: false, depthTest: false,
  }));
  const rays = pass(scatter);
  const trace = mirror && pass(reflectWet);
  const lens = pass(develop);
  return {
    resize(width: number, height: number) {
      sceneTarget.setSize(width, height);
      mirror?.setSize(Math.ceil(width / 2), Math.ceil(height / 2));
      light.setSize(Math.ceil(width / divisor), Math.ceil(height / divisor));
      uniforms.pixel.value.set(1 / width, 1 / height);
      uniforms.glowPixel.value.set(1 / light.width, 1 / light.height);
    },
    render(settings: CitySettings, extended: boolean) {
      const extent = camera.far / (camera.far - camera.near);
      uniforms.depthRange.value.set(extent * camera.near, extent);
      uniforms.extended.value = extended;
      renderer.toneMappingExposure = 1.18 * 2 ** settings.exposure;
      renderer.setRenderTarget(sceneTarget);
      renderer.render(scene, camera);
      uniforms.clipFromWorld.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      uniforms.worldFromClip.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
      uniforms.barrel.value = Number(settings.barrel);
      uniforms.tick.value = Math.floor(performance.now() / 55) % 127;
      renderer.setRenderTarget(light);
      rays.render(renderer);
      if (mirror && trace) {
        renderer.setRenderTarget(mirror);
        trace.render(renderer);
      }
      renderer.setRenderTarget(null);
      lens.render(renderer);
    },
    dispose() {
      for (const quad of [rays, trace, lens]) {
        if (!quad) continue;
        quad.material.dispose();
        quad.dispose();
      }
      mirror?.dispose();
      light.dispose();
      sceneTarget.dispose();
    },
  };
}
