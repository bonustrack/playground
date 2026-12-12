import { CircleGeometry, Mesh, ShaderMaterial } from 'three';
import type { Owned } from '../../race/visuals';

export function optic(owned: Owned): Mesh {
  const glass = new CircleGeometry(0.0226, 80);
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    vertexShader: `
      varying vec2 lens;
      varying vec3 sight;
      varying vec3 axis;
      void main() {
        vec4 p = modelViewMatrix * vec4(position, 1.0);
        lens = uv * 2.0 - 1.0;
        sight = p.xyz;
        axis = normalMatrix * normal;
        gl_Position = projectionMatrix * p;
      }
    `,
    fragmentShader: `
      varying vec2 lens;
      varying vec3 sight;
      varying vec3 axis;
      void main() {
        vec2 tangent = sight.xy / max(0.001, -sight.z);
        float radius = length(tangent);
        float aa = max(fwidth(radius), 0.0001);
        float core = 1.0 - smoothstep(0.0024 - aa * 0.5, 0.0024 + aa * 0.5, radius);
        float halo = 0.5 * exp(-radius * 220.0);
        float edge = smoothstep(0.66, 1.0, length(lens));
        float angle = 1.0 + dot(normalize(sight), normalize(axis));
        float sky = smoothstep(0.1, 0.9, lens.y + 0.28 * lens.x + axis.y);
        vec3 glass = mix(vec3(0.025, 0.16, 0.21), vec3(0.48, 0.72, 0.85), sky);
        float strength = min(0.46, 0.08 + sky * 0.09 + edge * 0.18 + angle * 0.72);
        float light = min(1.0, core + halo);
        gl_FragColor = vec4(mix(glass, vec3(1.0, 0.018, 0.006), light), mix(strength, 1.0, light));
        #include <colorspace_fragment>
      }
    `,
  });
  owned.geometries.push(glass);
  owned.materials.push(material);
  const lens = new Mesh(glass, material);
  lens.name = 'lens';
  lens.position.set(0, 0.137, -0.022);
  lens.renderOrder = 1;
  return lens;
}
