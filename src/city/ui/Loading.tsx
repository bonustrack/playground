import { translate, useLanguage } from '../../language';
import { Button } from '@stage-labs/kit/react-native/button';
import { useState } from 'react';
import { HUD_FONT, HUD_HEAD } from './styles';

const ART = './city/loading.jpg';

export interface LoadingFailure {
  onRetry: () => void;
  onLeave: () => void;
}

export function LoadingView({ progress, label, compact, failure = null }: { progress: number; label: string; compact: boolean; failure?: LoadingFailure | null }): React.ReactElement {
  useLanguage();
  const [artReady, setArtReady] = useState(false);
  return (
    <div role="status" aria-label={translate('Loading Sunset City')} style={{ position: 'absolute', inset: 0, overflow: 'hidden', background: 'linear-gradient(180deg, #1b2438 0%, #3a2b3f 55%, #7a4a3a 100%)' }}>
      <img
        src={ART}
        alt=""
        decoding="async"
        onLoad={() => {
          setArtReady(true);
        }}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          opacity: artReady ? 1 : 0,
          transform: artReady ? 'scale(1)' : 'scale(1.04)',
          transition: 'opacity 700ms ease-out, transform 6s ease-out',
        }}
      />
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(8, 10, 18, 0.15) 0%, rgba(8, 10, 18, 0.1) 45%, rgba(8, 10, 18, 0.8) 100%)' }} />
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: compact ? 56 : 48, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, padding: '0 24px' }}>
        <span style={{ fontFamily: HUD_HEAD, fontSize: compact ? 30 : 40, color: '#ffffff' }}>Saltworks</span>
        <span style={{ fontFamily: HUD_FONT, fontSize: 15, color: 'rgba(255, 255, 255, 0.82)', textAlign: 'center' }}>{translate('Free Run. First to 25 eliminations wins.')}</span>
        {failure ? (
          <div role="alert" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, marginTop: 8 }}>
            <span style={{ fontFamily: HUD_FONT, fontSize: 15, color: '#ffffff', textAlign: 'center' }}>{translate('The match could not load.')}</span>
            <div style={{ display: 'flex', gap: 10 }}>
              <Button size="md" variant="ghost" color="secondary" pill label={translate('Back to lobby')} onPress={failure.onLeave} />
              <Button size="md" variant="primary" pill label={translate('Try again')} onPress={failure.onRetry} />
            </div>
          </div>
        ) : (
          <>
            <div
              role="progressbar"
              aria-label={label}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(progress * 100)}
              style={{ marginTop: 8, width: 'min(320px, 70%)', height: 4, borderRadius: 2, backgroundColor: 'rgba(255, 255, 255, 0.24)', overflow: 'hidden' }}
            >
              <div style={{ width: `${Math.round(progress * 100)}%`, height: '100%', borderRadius: 2, backgroundColor: '#ffffff', transition: 'width 400ms ease-out' }} />
            </div>
            <span style={{ fontFamily: HUD_FONT, fontSize: 13, color: 'rgba(255, 255, 255, 0.7)' }}>{label}</span>
          </>
        )}
      </div>
    </div>
  );
}
