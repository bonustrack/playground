import { translate } from '../language';
import {
  BackSide,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  InterleavedBuffer,
  InterleavedBufferAttribute,
  LinearFilter,
  Mesh,
  NoColorSpace,
  RepeatWrapping,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  Texture,
  Vector2,
  type Scene,
} from 'three';
import { SUN, sunlight } from './effects';

const paths = {
  gravel: 'gravel',
  height: 'gravel-height',
  wear: 'wear',
  canopy: 'canopy',
  bark: 'bark',
  barkDetail: 'bark-detail',
  root: 'root',
  timber: 'timber',
  timberDetail: 'timber-detail',
  jackDetail: 'jack-detail',
  jack: '../jack',
  east: '../square-a',
  west: '../square-b',
  side: 'side',
  leaves: 'leaves',
};

export type Textures = Record<keyof typeof paths, Texture> & { geometry: ArrayBuffer };

export async function load(name: string, data = false, repeat = false): Promise<Texture> {
  const response = await fetch('./petanque/court/' + name + '.webp?v=place2');
  if (!response.ok) throw new Error(translate('Missing court texture'));
  const bitmap = await createImageBitmap(await response.blob(), {
    imageOrientation: 'flipY',
    premultiplyAlpha: 'none',
    colorSpaceConversion: 'none',
  });
  const texture = new Texture(bitmap);
  const release = (): void => bitmap.close();
  texture.addEventListener('dispose', release);
  texture.onUpdate = release;
  texture.flipY = false;
  texture.needsUpdate = true;
  texture.colorSpace = data ? NoColorSpace : SRGBColorSpace;
  if (repeat) texture.wrapS = texture.wrapT = RepeatWrapping;
  return texture;
}

export function releaseTextures(textures: Textures): void {
  for (const value of Object.values(textures)) if (value instanceof Texture) value.dispose();
}

export async function loadTextures(phone: boolean, progress: (done: number, total: number) => void): Promise<Textures> {
  const files = phone
    ? {
        ...paths,
        east: 'square-a-small',
        west: 'square-b-small',
        side: 'side-small',
        timber: 'timber-small',
        timberDetail: 'timber-detail-small',
        height: 'gravel-height-small',
        bark: 'bark-small',
        barkDetail: 'bark-detail-small',
        gravel: 'gravel-small',
        leaves: 'leaves-small',
        root: 'root-small',
        canopy: 'canopy-small',
      }
    : paths;
  const keys = Object.keys(files) as (keyof typeof paths)[];
  const textures = {} as Textures;
  let done = 0;
  const update = (): void => progress(++done, keys.length + 2);
  const model = async (): Promise<void> => {
    const response = await fetch('./petanque/court/place.bin?v=place2');
    if (!response.ok || !response.body) throw new Error(translate('Square unavailable'));
    textures.geometry = await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    if (!textures.geometry.byteLength || textures.geometry.byteLength % 80) throw new Error(translate('Invalid square'));
    update();
  };
  const results = await Promise.allSettled([
    model(),
    ...keys.map(async (key) => {
      textures[key] = await load(files[key], /Detail|wear|canopy|height/.test(key), /gravel|height|wear|bark|timber/.test(key));
      update();
    }),
  ]);
  if (results.some((r) => r.status === 'rejected')) {
    releaseTextures(textures);
    throw new Error(translate('Court assets unavailable'));
  }
  textures.canopy.generateMipmaps = false;
  textures.canopy.minFilter = LinearFilter;
  textures.canopy.userData.texel = new Vector2(1 / (phone ? 480 : 768), 1 / (phone ? 320 : 512));
  return textures;
}

function meshData(data: ArrayBuffer): BufferGeometry {
  const source = new Uint8Array(data);
  const vertices = source.length / 20;
  const coordinates = new Uint8Array(vertices * 10);
  const shading = new Uint8Array(vertices * 10);
  for (let i = 0; i < vertices; i++) {
    const src = i * 20;
    const dest = i * 10;
    for (let j = 0; j < 10; j++) {
      coordinates[dest + j] = source[src + j]!;
      shading[dest + j] = source[src + j + 10]! + (j < 3 ? 128 : 0);
    }
  }
  const words = new InterleavedBuffer(new Int16Array(coordinates.buffer), 5);
  const bytes = new InterleavedBuffer(shading, 10);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new InterleavedBufferAttribute(words, 3, 0));
  geometry.setAttribute('uv', new InterleavedBufferAttribute(words, 2, 3));
  geometry.setAttribute('normal', new InterleavedBufferAttribute(bytes, 3, 0, true));
  geometry.setAttribute('surface', new InterleavedBufferAttribute(bytes, 1, 3));
  geometry.setAttribute('tint', new InterleavedBufferAttribute(bytes, 3, 4, true));
  geometry.setAttribute('irradiance', new InterleavedBufferAttribute(bytes, 3, 7, true));
  const IndexArray = vertices < 65535 ? Uint16Array : Uint32Array;
  const indices = new IndexArray((vertices / 4) * 6);
  for (let i = 0; i < words.count; i += 4) indices.set([i, i + 1, i + 2, i, i + 2, i + 3], (i / 4) * 6);
  const index = new BufferAttribute(indices, 1);
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  words.onUpload(() => {
    words.array = new Int16Array(0);
  });
  bytes.onUpload(() => {
    bytes.array = new Uint8Array(0);
  });
  index.onUpload(() => {
    index.array = new IndexArray(0);
  });
  return geometry;
}

export function addSquare(scene: Scene, t: Textures): void {
  t.leaves.anisotropy = 2;
  const material = new ShaderMaterial({
    side: DoubleSide,
    uniforms: {
      east: { value: t.east },
      west: { value: t.west },
      street: { value: t.side },
      canopyMap: { value: t.canopy },
      penumbra: { value: t.canopy.userData.texel },
      trunk: { value: t.bark },
      barkDetail: { value: t.barkDetail },
      leaves: { value: t.leaves },
      sun: { value: SUN },
    },
    vertexShader: `
      attribute vec3 tint,irradiance;
      attribute float surface;
      varying vec3 p,n,paint,bounce;
      varying vec2 st;
      flat varying int kind;
      void main(){
        p=position*.001;
        n=(normal*255.-128.)/127.;
        paint=tint*tint;
        bounce=irradiance*irradiance;
        kind=int(surface);
        st=uv/1024.;
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      varying vec3 p,n,paint,bounce;
      varying vec2 st;
      flat varying int kind;
      uniform sampler2D east,west,street,trunk,barkDetail,leaves;
      uniform vec3 sun;
      ${sunlight}
      vec3 limestone(vec3 rgb,float y){
        float contrast=dot(rgb,vec3(.24,.65,.11));
        vec3 linear=mix(vec3(contrast),rgb,1.15);
        linear=max(vec3(.001),linear);
        linear*=.71+1.63*linear;
        linear*=mix(.5,1.,smoothstep(.065,.35,y));
        return mix(linear,vec3(.74,.81,.91),.026*smoothstep(7.,32.,length(cameraPosition-p)));
      }
      vec3 projectVillage(){
        vec2 faceUV=vec2(sign(p.x)*p.z,p.y-1.62)*26.6/(abs(p.x)+7.6);
        faceUV=faceUV/vec2(28.854,10.682)+vec2(p.x>0.?.47792:.49976,.2305);
        vec2 sideUV=vec2(-sign(p.z)*p.x,p.y-1.62)*12.5/max(1.,abs(p.z));
        sideUV=sideUV/vec2(38.025,10.682)+vec2(.49976,.2305);
        float corner=abs(p.z)-abs(p.x)+6.5;
        float side=kind<12?smoothstep(-.36,.0,corner)*.5:.5+.5*smoothstep(.0,.36,corner);
        vec3 end=p.x>0.?texture2D(east,faceUV).rgb:texture2D(west,faceUV).rgb;
        vec2 streetUV=sideUV;
        streetUV.x=streetUV.x<.5?streetUV.x*.84:.16+streetUV.x*.84;
        vec3 crossStreet=texture2D(street,streetUV).rgb;
        vec3 rgb=mix(end,crossStreet,side);
        if(p.y>6.95&&rgb.b>rgb.r*1.17&&rgb.b>rgb.g*1.06)discard;
        return limestone(rgb,p.y);
      }
      void main(){
        if(kind>=10){
          vec3 photo=kind==14?limestone(texture2D(street,st).rgb,p.y):projectVillage();
          gl_FragColor=vec4(photo,1.);
          return;
        }
        vec3 N=normalize(n);
        vec3 V=normalize(cameraPosition-p);
        if(dot(V,N)<0.) N=-N;
        vec3 albedo=paint;
        vec3 micro=vec3(.5,.5,.83);
        vec2 dx=dFdx(st),dy=dFdy(st);
        vec3 tx=dFdx(p)*dy.y-dFdy(p)*dx.y;
        vec3 ty=dFdy(p)*dx.x-dFdx(p)*dy.x;
        if(kind==5){
          vec4 spray=texture2D(leaves,st);
          float threshold=.37+.48*(1.-smoothstep(.07,.29,abs(dot(V,N))));
          if(spray.a<threshold)discard;
          albedo*=mix(spray.rgb,vec3(dot(spray.rgb,vec3(.31,.59,.1))),.27);
        }else if(kind==4){
          vec3 bark=texture2D(trunk,st).rgb;
          albedo*=pow(bark,vec3(1.35))*.74;
          micro=texture2D(barkDetail,st).rgb;
        }else if(kind==0){
          vec3 marble=texture2D(street,vec2(.43,.011)+fract(st)*vec2(.23,.036)).rgb;
          albedo*=.34+marble;
          albedo*=1.-.47*smoothstep(.0,1.,max(abs(p.x)-18.,abs(p.z)-11.5));
        }else if(kind==2){
          albedo*=.68+texture2D(trunk,st*2.).rgb;
        }
        vec2 perturb=micro.xy-.5;
        float handed=sign(dx.x*dy.y-dx.y*dy.x);
        N=normalize(N+handed*(tx*perturb.x+ty*perturb.y)*1.9/max(.00000001,max(length(tx),length(ty))));
        float light=visibilityAt(p+N*.037);
        float lambert=max(0.,dot(N,sun));
        vec3 sky=vec3(.58,.72,.89)*bounce;
        sky*=mix(.52,1.,smoothstep(.0,.63,p.y));
        if(p.y<.14&&kind!=0)sky*=1.-.46*texture2D(canopyMap,.5+p.xz/vec2(48.,32.)).b;
        if(kind==0){
          sky+=vec3(.24,.28,.31);
          light=max(light,.12);
          albedo*=1.-.73*texture2D(canopyMap,.5+p.xz/vec2(48.,32.)).b;
        }
        if(kind==4){
          sky*=.78+.43*lambert;
          albedo*=mix(.76,1.,smoothstep(-.06,.38,p.y));
          light=mix(light,texture2D(canopyMap,sunUV(p)).r,.62);
        }
        if(kind==5){
          float through=pow(max(dot(-V,sun),0.),4.);
          lambert=.26+.48*abs(dot(N,sun))+.65*through;
          sky=sky*.68+vec3(.07,.09,.04);
          light=mix(light,1.,.045+.23*through);
        }
        float spec=pow(max(0.,dot(N,normalize(sun+V))),mix(112.,6.,micro.z));
        if(kind==4)sky=max(sky,vec3(.17,.19,.22));
        vec3 lit=albedo*(sky+light*lambert*vec3(2.92,2.29,1.58));
        lit+=vec3(1.,.82,.6)*light*spec*.35*(1.-micro.z);
        float haze=smoothstep(4.,40.,length(cameraPosition-p));
        gl_FragColor=vec4(mix(lit,vec3(.72,.78,.88),.043*haze),1.);
      }`,
  });
  const mesh = new Mesh(meshData(t.geometry), material);
  t.geometry = new ArrayBuffer(0);
  mesh.frustumCulled = false;
  scene.add(mesh);
  scene.add(
    new Mesh(
      new SphereGeometry(95, 28, 16),
      new ShaderMaterial({
        side: BackSide,
        uniforms: { sun: { value: SUN } },
        vertexShader: `varying vec3 direction;
    void main(){
      direction=position-cameraPosition;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
        fragmentShader: `varying vec3 direction;
    uniform vec3 sun;
    void main(){
      vec3 d=normalize(direction);
      float c=max(dot(sun,d),0.);
      vec3 sky=mix(vec3(2.45,2.25,1.83),vec3(.24,.61,1.25),smoothstep(.02,.78,d.y));
      gl_FragColor=vec4(sky+vec3(1.,.77,.4)*(pow(c,18.)*1.7+pow(c,600.)*5.+smoothstep(.99991,.99997,c)*80.),1.);
    }`,
      }),
    ),
  );
}
