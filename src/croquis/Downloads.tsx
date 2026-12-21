import { useText } from './language';
import { useState } from 'react';
import { Button } from '@stage-labs/kit/react-native/button';
import { downloadDrawings } from './archive';
import { useLook } from './parts';
import type { CroquisModel } from './useCroquis';

export function Downloads({ model, game }: { model: CroquisModel; game?: string }): React.ReactElement {
  const translate = useText();
  const look = useLook();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<number | 'error' | null>(null);
  const message =
    result === 'error'
      ? translate('Could not download drawings. Check browser storage permissions.')
      : result === 0
        ? translate('No drawings saved here yet.')
        : result
          ? `${result} ${translate('PNG files in ZIP')}`
          : '';
  async function download(id?: string): Promise<void> {
    setBusy(true);
    try {
      const count = await downloadDrawings(model.roomId, id);
      setResult(count);
    } catch {
      setResult('error');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section aria-label={translate('Download drawings')} style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
      {game ? (
        <Button
          size="sm"
          variant="primary"
          pill
          disabled={busy}
          label={translate('Download this game')}
          onPress={() => void download(game)}
        />
      ) : null}
      <Button size="sm" variant="soft" pill disabled={busy} label={translate('Download all games')} onPress={() => void download()} />
      <span role="status" style={{ color: look.sub, fontSize: 14 }}>
        {busy ? translate('Packing drawings…') : message || translate('1200 × 900 PNGs saved in this browser for this room.')}
      </span>
      {model.archiveError ? (
        <span role="alert" style={{ color: look.danger }}>
          {translate('Some drawings could not be saved. Check available browser storage.')}
        </span>
      ) : null}
    </section>
  );
}
