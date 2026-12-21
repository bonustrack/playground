import { useState } from 'react';
import { Button } from '@stage-labs/kit/react-native/button';
import { downloadDrawings } from './archive';
import { useLook } from './parts';
import type { CroquisModel } from './useCroquis';

export function Downloads({ model, game }: { model: CroquisModel; game?: string }): React.ReactElement {
  const look = useLook();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function download(id?: string): Promise<void> {
    setBusy(true);
    try {
      const count = await downloadDrawings(model.roomId, id);
      setMessage(count ? `${count} PNG files in ZIP` : 'No drawings saved here yet.');
    } catch {
      setMessage('Could not download drawings. Check browser storage permissions.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section aria-label="Download drawings" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
      {game ? (
        <Button size="sm" variant="primary" pill disabled={busy} label="Download this game" onPress={() => void download(game)} />
      ) : null}
      <Button size="sm" variant="soft" pill disabled={busy} label="Download all games" onPress={() => void download()} />
      <span role="status" style={{ color: look.sub, fontSize: 14 }}>
        {busy ? 'Packing drawings…' : message || '1200 × 900 PNGs saved in this browser for this room.'}
      </span>
      {model.archiveError ? (
        <span role="alert" style={{ color: look.danger }}>
          Some drawings could not be saved. Check available browser storage.
        </span>
      ) : null}
    </section>
  );
}
