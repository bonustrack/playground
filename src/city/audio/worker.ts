import { renderSound } from './bank';

interface RenderRequest {
  id: number;
  name: string;
  variant: number;
  rate: number;
}

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<RenderRequest>) => void) | null;
  postMessage: (message: unknown, transfer: Transferable[]) => void;
};

scope.onmessage = (event) => {
  const { id, name, variant, rate } = event.data;
  try {
    const rendered = renderSound(name, variant, rate);
    if (!rendered) {
      scope.postMessage({ id, error: `unknown sound ${name}` }, []);
      return;
    }
    const transfer = [...new Set(rendered.channels.map((data) => data.buffer as ArrayBuffer))];
    scope.postMessage({ id, channels: rendered.channels, rate: rendered.rate }, transfer);
  } catch (error) {
    scope.postMessage({ id, error: error instanceof Error ? error.message : String(error) }, []);
  }
};
