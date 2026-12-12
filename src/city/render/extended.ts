const displayShader = `
  @group(0) @binding(0) var image: texture_2d<f32>;

  @vertex fn vertex(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
    let p = array(vec2f(-1.0,-1.0), vec2f(3.0,-1.0), vec2f(-1.0,3.0));
    return vec4f(p[i], 0.0, 1.0);
  }

  @fragment fn fragment(@builtin(position) p: vec4f) -> @location(0) vec4f {
    let c = textureLoad(image, vec2i(p.xy), 0).rgb;
    let top = max(c.r, max(c.g, c.b));
    let headroom = max(0.0, top - 0.68) * 6.25;
    return vec4f(c * (1.0 + headroom / max(0.001, top)), 1.0);
  }
`;

export function createExtendedOutput(source: HTMLCanvasElement) {
  let enabled = false;
  let generation = 0;
  let output: HTMLCanvasElement | undefined;
  let gpu: GPUDevice | undefined;
  let texture: GPUTexture | undefined;
  let draw: (() => void) | undefined;

  const clear = () => {
    generation++;
    draw = undefined;
    if (output) {
      output.remove();
      output.width = output.height = 0;
    }
    output = undefined;
    texture?.destroy();
    texture = undefined;
    gpu?.destroy();
    gpu = undefined;
  };

  const start = async (version: number) => {
    if (!navigator.gpu || !window.matchMedia('(dynamic-range: high)').matches) return;
    const target = document.createElement('canvas');
    const surface = target.getContext('webgpu');
    if (!surface) return;
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter || version !== generation) return;
    const device = await adapter.requestDevice();
    if (version !== generation) {
      device.destroy();
      return;
    }
    gpu = device;
    const fail = () => {
      if (generation === version) clear();
    };
    void device.lost.then(fail);
    device.addEventListener('uncapturederror', fail);
    const format = 'rgba16float';
    surface.configure({ device, format, toneMapping: { mode: 'extended' }, alphaMode: 'opaque' });
    const module = device.createShaderModule({ code: displayShader });
    const pipeline = await device.createRenderPipelineAsync({
      layout: 'auto',
      vertex: { module, entryPoint: 'vertex' },
      fragment: { module, entryPoint: 'fragment', targets: [{ format }] },
    });
    if (version !== generation) return;
    output = target;
    target.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
    let binding: GPUBindGroup;
    draw = () => {
      if (!texture || target.width !== source.width || target.height !== source.height) {
        texture?.destroy();
        target.width = source.width;
        target.height = source.height;
        texture = device.createTexture({
          size: [target.width, target.height],
          format: 'rgba8unorm-srgb',
          usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT,
        });
        binding = device.createBindGroup({
          layout: pipeline.getBindGroupLayout(0),
          entries: [{ binding: 0, resource: texture.createView() }],
        });
      }
      device.queue.copyExternalImageToTexture({ source }, { texture }, [target.width, target.height]);
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginRenderPass({
        colorAttachments: [{ view: surface.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store' }],
      });
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, binding);
      pass.draw(3);
      pass.end();
      device.queue.submit([encoder.finish()]);
      if (!target.isConnected) source.after(target);
    };
  };

  return {
    active: () => draw !== undefined,
    present(requested: boolean) {
      if (requested !== enabled) {
        enabled = requested;
        clear();
        const version = generation;
        if (enabled) void start(version).catch(() => {
          if (version === generation) clear();
        });
      }
      try {
        draw?.();
      } catch {
        clear();
      }
    },
    dispose: clear,
  };
}
