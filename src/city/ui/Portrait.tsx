import { translate, useLanguage } from '../../language';
import { readableForeground } from '@stage-labs/kit/tokens';
import { useState } from 'react';
import { StreamVideo } from '../../meet/media';
import type { FaceInput } from '../../race/faces';
import { HUD_HEAD } from './styles';

export type PortraitSize = 24 | 32 | 48 | 64;

export function Portrait({ face, name, color, size, me }: { face: FaceInput | undefined; name: string; color: string; size: PortraitSize; me: boolean }): React.ReactElement {
  useLanguage();
  const [loaded, setLoaded] = useState<string | null>(null);
  const stream = face?.stream && face.stream.getVideoTracks().length > 0 ? face.stream : null;
  const image = face?.image ?? null;
  return (
    <div style={{ position: 'relative', width: size, height: size, flex: 'none', borderRadius: 999, overflow: 'hidden', backgroundColor: color }}>
      <span
        aria-hidden
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontFamily: HUD_HEAD,
          fontSize: Math.round(size * 0.45),
          color: readableForeground(color),
          opacity: image && loaded === image ? 0 : 1,
        }}
      >
        {(name.trim()[0] ?? 'P').toUpperCase()}
      </span>
      {image ? (
        <img
          src={image}
          alt=""
          draggable={false}
          onLoad={() => {
            setLoaded(image);
          }}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: loaded === image ? 1 : 0 }}
        />
      ) : null}
      {stream ? <StreamVideo stream={stream} mirrored={me} label={translate('{0} camera', name)} /> : null}
    </div>
  );
}
