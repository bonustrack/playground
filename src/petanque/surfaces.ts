import { CanvasTexture, MeshStandardMaterial, RepeatWrapping, Vector2, type Texture } from 'three';
import { withCanopy } from './effects';
import { rng } from './physics';
import type { Textures } from './square';

export function steel(slot: number): Texture {
  const width = 512;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const random = rng(611 + slot);
  ctx.fillStyle = '#bbb';
  ctx.fillRect(0, 0, width, height);
  for (let i = 0; i < 420; i++) {
    const x = random() * width;
    const y = random() * height;
    ctx.strokeStyle = i % 2 ? '#3338' : '#fff7';
    ctx.lineWidth = 0.23 + random() * 0.86;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + 4, y + 2, x + random() * 16 - 8, y + random() * 18 - 9);
    ctx.stroke();
  }
  const bands = slot === 0 ? [124, 132] : slot === 1 ? [93, 128, 163] : [122, 134];
  for (const y of bands) {
    ctx.fillStyle = '#252525';
    ctx.fillRect(0, y - 1, width, 2);
    ctx.fillStyle = '#eee';
    ctx.fillRect(0, y + 1, width, 1);
  }
  if (slot === 2) {
    ctx.fillStyle = '#222';
    for (const x of [61, 67, 317, 323]) ctx.fillRect(x, 0, 2, height);
  }
  const pixels = ctx.getImageData(0, 0, width, height);
  const raw = pixels.data.slice();
  for (let i = 0; i < raw.length; i += 4) {
    const sample = (offset: number): number => raw[(i + offset * 4 + raw.length) % raw.length] ?? 0;
    const h = sample(0);
    pixels.data[i] = 128 + (sample(-1) - sample(1)) * 0.5 + random() * 7 - 3.5;
    pixels.data[i + 1] = 128 + (sample(width) - sample(-width)) * 0.48 + random() * 7 - 3.5;
    pixels.data[i + 2] = Math.min(255, 284 - h * 0.77 + random() * 25);
  }
  ctx.putImageData(pixels, 0, 0);
  const map = new CanvasTexture(canvas);
  map.wrapS = RepeatWrapping;
  return map;
}

export function finishSurface(material: MeshStandardMaterial, detail: Texture, light: Texture, key: string): void {
  material.normalMap = detail;
  withCanopy(material, light, key, (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <roughnessmap_fragment>',
        `vec3 relief=texture2D(normalMap,vNormalMapUv).rgb;
        float roughnessFactor=roughness*relief.b;
        diffuseColor.rgb*=1.-.52*smoothstep(.78,1.,relief.b);`,
      )
      .replace('#include <normal_fragment_maps>', 'normal=normalize(tbn*vec3((relief.rg*2.-1.)*normalScale,1.));');
  });
}

export function tread(): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(0.5, 0.5);
  const random = rng(141);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 21; i++) {
    ctx.save();
    ctx.translate(22 + random() * 468, 22 + random() * 468);
    ctx.rotate(random() * 6.28);
    ctx.globalAlpha = 0.09 + 0.33 * random();
    ctx.beginPath();
    ctx.ellipse(0, -4, 6, 13, 0, 0, 6.29);
    ctx.ellipse(0, 10, 5, 6, 0, 0, 6.29);
    ctx.clip();
    for (let j = -18; j < 17; j += 4) {
      ctx.fillStyle = '#262626';
      ctx.fillRect(-6, j, 12, 2.5);
      ctx.fillStyle = '#fff';
      ctx.fillRect(-6, j, 12, 1);
    }
    ctx.restore();
  }
  const map = new CanvasTexture(canvas);
  map.wrapS = map.wrapT = RepeatWrapping;
  return map;
}

export function groundMaterial(textures: Textures, prints: Texture): MeshStandardMaterial {
  const mat = new MeshStandardMaterial({
    map: textures.gravel,
    normalMap: textures.height,
    normalScale: new Vector2(0.58, 0.58),
    color: '#f7dfbb',
    roughness: 0.93,
    envMapIntensity: 0.22,
  });
  withCanopy(mat, textures.canopy, 'pq-ground', (shader) => {
    shader.uniforms.wearMap = { value: textures.wear };
    shader.uniforms.prints = { value: prints };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D wearMap,prints;')
      .replace(
        '#include <map_fragment>',
        `
        float distanceToEye=length(vViewPosition);
        float nearby=1.-smoothstep(2.,6.,distanceToEye);
        vec3 eye=normalize(cameraPosition-vLeafPos);
        float relief=texture2D(normalMap,vNormalMapUv).r;
        vec2 coord=vMapUv+(relief-.5)*nearby*.00195*vec2(eye.x,-eye.z)/max(.24,eye.y);
        vec4 grit=texture2D(map,coord,-.32);
        vec3 fines=texture2D(map,mat2(.32,-.43,.43,.32)*coord+.37).rgb;
        grit.rgb=mix(grit.rgb,fines,.32-.18*nearby);
        grit.rgb=mix(grit.rgb,vec3(.53,.46,.38),.21*nearby);
        diffuseColor*=grit;
        float wear=texture2D(wearMap,vLeafPos.xz/9.+vec2(.37,.11)).r;
        float sole=texture2D(prints,vLeafPos.xz/4.5).r;
        float ao=texture2D(canopyMap,.5+vLeafPos.xz/vec2(48.,32.)).b;
        diffuseColor.rgb*=mix(.72,1.23,wear)*(.55+.9*sole)*(1.-.72*ao);
        float seam=min(abs(abs(vLeafPos.z)-3.425)+max(0.,abs(vLeafPos.x)-9.23),abs(abs(vLeafPos.x)-9.225)+max(0.,abs(vLeafPos.z)-3.44));
        diffuseColor.rgb*=.54+.46*smoothstep(0.,.114,seam);
      `,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=.98-.22*relief;')
      .replace(
        '#include <normal_fragment_maps>',
        `
        float hC=texture2D(normalMap,coord).r;
        float hX=texture2D(normalMap,coord+vec2(1./float(textureSize(normalMap,0).x),0.)).r;
        float hY=texture2D(normalMap,coord+vec2(0.,1./float(textureSize(normalMap,0).x))).r;
        normal=normalize(tbn*vec3((hC-vec2(hX,hY))*normalScale*nearby,1.));
      `,
      );
  });
  return mat;
}
