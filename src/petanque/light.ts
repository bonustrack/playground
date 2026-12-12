import {
  AgXToneMapping,
  BufferAttribute,
  BufferGeometry,
  DepthTexture,
  HalfFloatType,
  Matrix4,
  Mesh,
  OrthographicCamera,
  Scene,
  ShaderMaterial,
  UnsignedByteType,
  Vector2,
  WebGLRenderTarget,
  type PerspectiveCamera,
  type Texture,
  type WebGLRenderer,
} from 'three';
import { sunlight, SUN } from './effects';
import type { Quality } from './quality';

const vertexShader = `
varying vec2 st;
void main(){
  st=position.xy*.5+.5;
  gl_Position=vec4(position.xy,0.,1.);
}`;

const atmosphere = `
  varying vec2 st;
  uniform sampler2D hdr,zBuffer;
  uniform mat4 unproject;
  uniform vec3 eye,sun;
  uniform int steps;
  uniform vec2 pixel;
  ${sunlight}
  void main(){
    vec2 p=1.25*pixel;
    vec3 b=texture2D(hdr,st+p).rgb+texture2D(hdr,st-p).rgb;
    b+=texture2D(hdr,st+vec2(p.x,-p.y)).rgb+texture2D(hdr,st+vec2(-p.x,p.y)).rgb;
    vec3 spread=max(vec3(0.),min(b*.25,vec3(12.))-.66);
    float z=texture2D(zBuffer,st).x;
    vec4 hit=unproject*vec4(st*2.-1.,z*2.-1.,1.);
    vec3 ray=hit.xyz/hit.w-eye;
    float reach=min(31.,length(ray));
    vec3 dir=normalize(ray);
    float alignment=max(0.,dot(dir,sun));
    float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
    float stride=reach/float(steps);
    float air=0.;
    for(int i=0;i<steps;i++){
      vec3 at=eye+dir*(float(i)+jitter)*stride;
      air+=step(blocker(sunUV(at)),at.y+.02);
    }
    float glow=air*stride*(.00083+.016*pow(alignment,5.)+.32*pow(alignment,36.));
    gl_FragColor=vec4(spread,glow);
  }`;

const finish = `
  varying vec2 st;
  uniform sampler2D hdr,haze,zBuffer;
  uniform vec2 pixel;
  uniform float sharp;
  void main(){
    vec3 c=texture2D(hdr,st).rgb;
    vec2 u=vec2(pixel.x,0.);
    vec2 v=vec2(0.,pixel.y);
    vec3 box=(texture2D(hdr,st+u).rgb+texture2D(hdr,st-u).rgb+texture2D(hdr,st+v).rgb+texture2D(hdr,st-v).rgb)*.25;
    float distanceBlur=smoothstep(.9962,.99865,texture2D(zBuffer,st).r);
    float edge=smoothstep(.065,.39,length(c-box));
    c=mix(max(vec3(0.),c+(c-box)*sharp),mix(c,box,.45),edge);
    c=mix(c,box,.16*distanceBlur);
    vec4 fog=texture2D(haze,st)*.24;
    for(int i=0;i<8;i++){
      float a=float(i)*2.4;
      fog+=texture2D(haze,st+vec2(cos(a),sin(a))*pixel*(3.+float(i)*1.65))*.095;
    }
    c+=fog.rgb*.125+vec3(1.,.665,.29)*fog.a;
    vec2 r=st-.5;
    c*=1.-.42*dot(r,r);
    gl_FragColor=vec4(c,1.);
    #include <tonemapping_fragment>
    float luma=dot(gl_FragColor.rgb,vec3(.21,.72,.07));
    gl_FragColor.rgb=max(vec3(0.),mix(vec3(luma),gl_FragColor.rgb,1.055)*1.025-.009);
    #include <colorspace_fragment>
    gl_FragColor.rgb+=(fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))))-.5)*.017;
  }`;

export class Lens {
  private readonly screen = new Scene();
  private readonly camera = new OrthographicCamera();
  private readonly source: WebGLRenderTarget;
  private readonly haze: WebGLRenderTarget;
  private readonly quad: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly air: ShaderMaterial;
  private readonly grade: ShaderMaterial;
  private readonly pixel = new Vector2();
  private readonly inverse = new Matrix4();
  private readonly steps = { value: 10 };
  private readonly sharp = { value: 0.21 };
  private readonly eye = { value: SUN.clone() };

  constructor(renderer: WebGLRenderer, light: Texture) {
    renderer.toneMapping = AgXToneMapping;
    renderer.toneMappingExposure = 1.04;
    const type =
      renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float')
        ? HalfFloatType
        : UnsignedByteType;
    this.source = new WebGLRenderTarget(1, 1, { type, depthTexture: new DepthTexture(1, 1) });
    this.haze = new WebGLRenderTarget(1, 1, { type, depthBuffer: false });
    const shared = { hdr: { value: this.source.texture }, pixel: { value: this.pixel } };
    this.air = new ShaderMaterial({
      vertexShader,
      fragmentShader: atmosphere,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        ...shared,
        zBuffer: { value: this.source.depthTexture },
        unproject: { value: this.inverse },
        sun: { value: SUN },
        eye: this.eye,
        steps: this.steps,
        canopyMap: { value: light },
        penumbra: { value: light.userData.texel },
      },
    });
    this.grade = new ShaderMaterial({
      vertexShader,
      fragmentShader: finish,
      depthTest: false,
      depthWrite: false,
      uniforms: { ...shared, haze: { value: this.haze.texture }, zBuffer: { value: this.source.depthTexture }, sharp: this.sharp },
    });
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.quad = new Mesh(geometry, this.air);
    this.quad.frustumCulled = false;
    this.screen.add(this.quad);
  }

  resize(renderer: WebGLRenderer, quality: Quality): void {
    const width = Math.ceil(renderer.domElement.width * Math.SQRT1_2);
    const height = Math.ceil(renderer.domElement.height * Math.SQRT1_2);
    const factor = 4;
    this.steps.value = quality === 'Performance' ? 6 : quality === 'Ultra' ? 24 : 13;
    this.sharp.value = quality === 'Performance' ? 0.28 : 0.36;
    this.source.setSize(width, height);
    this.haze.setSize(Math.ceil(width / factor), Math.ceil(height / factor));
    this.pixel.set(1 / width, 1 / height);
  }

  draw(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera): void {
    renderer.setRenderTarget(this.source);
    renderer.render(scene, camera);
    this.eye.value.copy(camera.position);
    this.inverse.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    renderer.setRenderTarget(this.haze);
    this.quad.material = this.air;
    renderer.render(this.screen, this.camera);
    renderer.setRenderTarget(null);
    this.quad.material = this.grade;
    renderer.render(this.screen, this.camera);
  }

  dispose(): void {
    this.source.dispose();
    this.haze.dispose();
    this.quad.geometry.dispose();
    this.air.dispose();
    this.grade.dispose();
  }
}
