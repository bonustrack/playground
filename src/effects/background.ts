import type { Lighting } from './lighting';
import type { BackgroundId } from './settings';

const VERTEX = `#version 300 es
out vec2 uv;
void main() {
  vec2 corner = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  uv = vec2(corner.x, 1.0 - corner.y);
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D frame;
uniform sampler2D mask;
uniform sampler2D source;
uniform int pass;
uniform vec2 stepSize;
uniform vec4 crop;
uniform vec3 gain;
uniform float softness;
in vec2 uv;
out vec4 color;
void main() {
  if (pass < 2) {
    vec4 sum = vec4(0.0);
    float total = 0.0;
    for (int i = -6; i <= 6; ++i) {
      float x = float(i);
      float weight = exp(-x * x * 0.095);
      vec2 at = uv + stepSize * x;
      if (pass == 0) {
        float bg = 1.0 - smoothstep(0.03, 0.58, texture(mask, at).a);
        sum += vec4(texture(frame, at).rgb, 1.0) * (bg * weight);
      } else {
        sum += texture(source, vec2(at.x, 1.0 - at.y)) * weight;
      }
      total += weight;
    }
    color = sum / total;
    return;
  }
  vec3 pixel = texture(frame, uv).rgb;
  float a = texture(mask, uv).a;
  if (a > 0.015 && a < 0.985) {
    float alpha = a * 1.6;
    float total = 1.6;
    vec3 clean = vec3(0.0);
    float nearby = 0.0;
    for (int i = 0; i < 8; ++i) {
      float angle = float(i) * 0.785398;
      vec2 at = uv + vec2(cos(angle), sin(angle)) * stepSize;
      vec3 c = texture(frame, at).rgb;
      float m = texture(mask, at).a;
      vec3 delta = c - pixel;
      float weight = 1.0 / (1.0 + 60.0 * dot(delta, delta));
      alpha += weight * m;
      total += weight;
      float solid = weight * smoothstep(0.65, 0.95, m);
      nearby += solid;
      clean += c * solid;
    }
    a = smoothstep(0.08, 0.92, alpha / total);
    pixel = mix(pixel, clean / max(0.001, nearby), min(1.0, nearby) * (1.0 - a) * 0.55);
  }
  vec3 room;
  if (pass == 2) {
    vec4 blurred = texture(source, vec2(uv.x, 1.0 - uv.y));
    room = blurred.rgb / max(blurred.a, 0.001);
    if (blurred.a < 0.01) room = vec3(0.24);
  } else {
    room = texture(source, crop.xy + uv * crop.zw, softness).rgb * gain;
  }
  color = vec4(mix(room, pixel, a), 1.0);
}`;

const focal: Partial<Record<BackgroundId, [number, number]>> = {
  'pit-lane': [0.5, 0.44],
  helipad: [0.5, 0.45],
  island: [0.52, 0.41],
  moon: [0.58, 0.52],
  president: [0.48, 0.42],
  news: [0.5, 0.38],
};

export type Composite = (frame: HTMLCanvasElement, image: HTMLImageElement | null, id: BackgroundId, lighting: Lighting) => void;

export function createBackground(gl: WebGL2RenderingContext, compile: (gl: WebGL2RenderingContext, vertex: string, fragment: string) => WebGLProgram): Composite {
  const program = compile(gl, VERTEX, FRAGMENT);
  const uniform = (name: string): WebGLUniformLocation | null => gl.getUniformLocation(program, name);
  const pass = uniform('pass');
  const step = uniform('stepSize');
  const crop = uniform('crop');
  const gain = uniform('gain');
  const softness = uniform('softness');
  const target = gl.createFramebuffer();
  const texture = (): WebGLTexture => {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  };
  const horizontal = texture();
  const vertical = texture();
  const photo = texture();
  let previous: HTMLImageElement | null = null;
  let sw = 0;
  let sh = 0;
  gl.useProgram(program);
  gl.uniform1i(uniform('frame'), 5);
  gl.uniform1i(uniform('mask'), 1);
  gl.uniform1i(uniform('source'), 0);
  return (frame, image, id, lighting) => {
    const { width, height } = frame;
    gl.bindVertexArray(null);
    gl.disable(gl.BLEND);
    gl.useProgram(program);
    gl.activeTexture(gl.TEXTURE0);
    if (image) {
      gl.bindTexture(gl.TEXTURE_2D, photo);
      if (previous !== image) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        previous = image;
      }
      const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
      const x = width / (image.naturalWidth * scale);
      const y = height / (image.naturalHeight * scale);
      const [cx, cy] = focal[id] ?? [0.5, 0.5];
      gl.uniform4f(crop, (1 - x) * cx, (1 - y) * cy, x, y);
      gl.uniform3fv(gain, lighting.gain.map((value) => Math.max(0.88, Math.min(1.12, 1 + (value - 1) * 0.65))));
      gl.uniform1f(softness, lighting.softness + 0.28);
    } else {
      const w = Math.max(1, Math.round(width / 4));
      const h = Math.max(1, Math.round(height / 4));
      if (sw !== w || sh !== h) {
        sw = w;
        sh = h;
        for (const tex of [horizontal, vertical]) {
          gl.bindTexture(gl.TEXTURE_2D, tex);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        }
      }
      const radius = Math.max(1.6, height * (id === 'soft' ? 0.005 : 0.013));
      gl.bindFramebuffer(gl.FRAMEBUFFER, target);
      gl.viewport(0, 0, w, h);
      for (let i = 0; i < 2; i++) {
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, i ? vertical : horizontal, 0);
        gl.bindTexture(gl.TEXTURE_2D, i ? horizontal : vertical);
        gl.uniform1i(pass, i);
        gl.uniform2f(step, i ? 0 : radius / width, i ? radius / height : 0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, vertical);
    }
    gl.uniform2f(step, 2.8 / width, 2.8 / height);
    gl.uniform1i(pass, image ? 3 : 2);
    gl.viewport(0, 0, width, height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}
