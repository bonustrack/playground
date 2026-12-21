import { translate, useLanguage } from '../language';
import { fontName, kitPalette, readableForeground } from '@stage-labs/kit/tokens';
import { useEffect, useReducer, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { avatarSource, BlockieImage, isBlockie } from '../components/Avatar';
import { tileColors } from '../meet/ParticipantTile';
import type { Participant } from '../meet/types';
import { arrange, showsVideo } from './arrange';
import { ICONS, type IconName } from './icons';
import type { FloatingCall, FloatingSession } from './types';

const DANGER = '#e5484d';

function Icon({ name, color }: { name: IconName; color: string }): React.ReactElement {
  return (
    <svg width={24} height={24} viewBox="0 0 24 24" fill="none" aria-hidden>
      {ICONS[name].map((part) =>
        part.fill ? (
          <path key={part.d} d={part.d} fill={color} fillRule="evenodd" clipRule="evenodd" />
        ) : (
          <path key={part.d} d={part.d} stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
        ),
      )}
    </svg>
  );
}

function useTrackChanges(stream: MediaStream | null): void {
  const [, refresh] = useReducer((count: number) => count + 1, 0);
  const track = stream?.getVideoTracks()[0] ?? null;
  useEffect(() => {
    if (!track) return;
    track.addEventListener('mute', refresh);
    track.addEventListener('unmute', refresh);
    track.addEventListener('ended', refresh);
    return () => {
      track.removeEventListener('mute', refresh);
      track.removeEventListener('unmute', refresh);
      track.removeEventListener('ended', refresh);
    };
  }, [track]);
}

function Feed({ stream, mirrored, contain = false }: { stream: MediaStream; mirrored: boolean; contain?: boolean }): React.ReactElement {
  const ref = useRef<HTMLVideoElement | null>(null);
  const [showing, setShowing] = useState(false);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    video.srcObject = stream;
    void video.play().catch(() => undefined);
    return () => {
      video.srcObject = null;
    };
  }, [stream]);
  return (
    <video
      ref={ref}
      muted
      autoPlay
      playsInline
      onLoadedData={() => {
        setShowing(true);
      }}
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        objectFit: contain ? 'contain' : 'cover',
        transform: mirrored ? 'scaleX(-1)' : undefined,
        opacity: showing ? 1 : 0,
      }}
    />
  );
}

function Face({ person, size, call }: { person: Participant; size: 48 | 64; call: FloatingCall }): React.ReactElement {
  const palette = kitPalette(call.scheme);
  const source = avatarSource(person.avatar, call.avatarImages);
  const [state, setState] = useState<{ source: string; loaded: boolean } | null>(null);
  const outcome = state !== null && state.source === source ? state.loaded : null;
  const failed = source === undefined || outcome === false;
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: 999,
        overflow: 'hidden',
        backgroundColor: failed ? person.color : palette.border,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: readableForeground(person.color),
        fontSize: size * 0.45,
      }}
    >
      {failed ? (
        (person.name.trim()[0] ?? 'G').toUpperCase()
      ) : isBlockie(person.avatar) ? (
        <BlockieImage address={person.avatar} size={size} />
      ) : (
        <img
          src={source}
          alt=""
          width={size}
          height={size}
          onLoad={() => {
            setState({ source, loaded: true });
          }}
          onError={() => {
            setState({ source, loaded: false });
          }}
          style={{ display: 'block', objectFit: 'cover', opacity: outcome ? 1 : 0 }}
        />
      )}
    </div>
  );
}

function Tile({ person, call, big }: { person: Participant; call: FloatingCall; big: boolean }): React.ReactElement {
  useLanguage();
  useTrackChanges(person.stream);
  const colors = tileColors(call.scheme);
  const video = showsVideo(person) && person.stream;
  const speaking = call.speaking.has(person.id);
  const name = person.isMe ? (big ? `${person.name} (You)` : translate('You')) : person.name;
  return (
    <div
      role="group"
      aria-label={person.isMe ? translate('Your tile') : translate("{0}'s tile", person.name)}
      data-floating-tile={person.id}
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        borderRadius: big ? 12 : 8,
        backgroundColor: colors.tile,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Face person={person} size={big ? 64 : 48} call={call} />
      {video ? <Feed stream={video} mirrored={person.isMe} /> : null}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          borderRadius: big ? 12 : 8,
          border: speaking ? `${big ? 3 : 2}px solid ${person.color}` : big ? 'none' : '1px solid rgba(255, 255, 255, 0.35)',
          pointerEvents: 'none',
        }}
      />
      <span
        style={{
          position: 'absolute',
          left: 6,
          bottom: 6,
          maxWidth: 'calc(100% - 12px)',
          boxSizing: 'border-box',
          display: 'flex',
          alignItems: 'center',
          gap: 2,
          padding: person.micOn ? '2px 8px' : '2px 8px 2px 4px',
          borderRadius: 8,
          backgroundColor: colors.label,
          color: colors.labelText,
          fontSize: big ? 15 : 13,
          lineHeight: '24px',
          whiteSpace: 'nowrap',
        }}
      >
        {person.micOn ? null : (
          <span role="img" aria-label={person.isMe ? translate('Your microphone is off') : translate("{0}'s microphone is off", person.name)} style={{ display: 'flex' }}>
            <Icon name="micOff" color={colors.labelText} />
          </span>
        )}
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{name}</span>
      </span>
    </div>
  );
}

function ControlButton({
  icon,
  label,
  danger,
  wide = false,
  scheme,
  onPress,
}: {
  icon: IconName;
  label: string;
  danger: boolean;
  wide?: boolean;
  scheme: 'light' | 'dark';
  onPress: () => void;
}): React.ReactElement {
  const palette = kitPalette(scheme);
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onPress}
      style={{
        width: wide ? 56 : 40,
        height: 40,
        borderRadius: 999,
        border: 'none',
        padding: 0,
        cursor: 'pointer',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: danger ? '#ffffff' : palette.link,
        backgroundColor: danger ? DANGER : scheme === 'dark' ? '#2f2f35' : '#ffffff',
      }}
    >
      <Icon name={icon} color={danger ? '#ffffff' : palette.link} />
    </button>
  );
}

function FloatingWindow({ call }: { call: FloatingCall }): React.ReactElement {
  useLanguage();
  const palette = kitPalette(call.scheme);
  const { main, small, more } = arrange(call);
  const me = call.people.find((person) => person.isMe) ?? null;
  const colors = tileColors(call.scheme);
  return (
    <div
      role="main"
      aria-label={translate('Call')}
      style={{
        boxSizing: 'border-box',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        padding: 8,
        backgroundColor: call.scheme === 'dark' ? '#111113' : '#eef0f3',
        color: palette.link,
        fontFamily: `"${fontName.sans}", system-ui, sans-serif`,
      }}
    >
      <div style={{ position: 'relative', flex: 1, minHeight: 0 }}>
        {main?.kind === 'person' ? <Tile person={main.person} call={call} big /> : null}
        {main?.kind === 'screen' && main.screen.stream ? (
          <div
            role="group"
            aria-label={translate('{0} is presenting', main.screen.ownerName)}
            style={{ position: 'relative', width: '100%', height: '100%', borderRadius: 12, overflow: 'hidden', backgroundColor: '#0b0b0d' }}
          >
            <Feed stream={main.screen.stream} mirrored={false} contain />
          </div>
        ) : null}
        {call.activity ? (
          <span
            style={{
              position: 'absolute',
              top: 8,
              left: 8,
              padding: '2px 10px',
              borderRadius: 999,
              backgroundColor: colors.label,
              color: colors.labelText,
              fontSize: 13,
              lineHeight: '24px',
            }}
          >
            {call.activity}
          </span>
        ) : null}
        {small.length > 0 ? (
          <div style={{ position: 'absolute', top: 8, right: 8, bottom: 8, width: '28%', display: 'flex', flexDirection: 'column', gap: 6 }}>
            {small.map((person) => (
              <div key={person.id} style={{ flex: '0 1 33%', minHeight: 0 }}>
                <Tile person={person} call={call} big={false} />
              </div>
            ))}
            {more > 0 ? (
              <div
                style={{
                  flex: '0 1 33%',
                  minHeight: 0,
                  borderRadius: 8,
                  backgroundColor: colors.tile,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 17,
                }}
              >
                {`+${more}`}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
      {me ? (
        <div role="toolbar" aria-label={translate('Call controls')} style={{ flex: 'none', display: 'flex', justifyContent: 'center', gap: 8 }}>
          <ControlButton
            icon={me.micOn ? 'mic' : 'micOff'}
            label={me.micOn ? translate('Turn off microphone') : translate('Turn on microphone')}
            danger={!me.micOn}
            scheme={call.scheme}
            onPress={call.onToggleMic}
          />
          <ControlButton
            icon={me.camOn ? 'video' : 'videoOff'}
            label={me.camOn ? translate('Turn off camera') : translate('Turn on camera')}
            danger={!me.camOn}
            scheme={call.scheme}
            onPress={call.onToggleCam}
          />
          <ControlButton icon="leave" label={translate('Leave the call')} danger wide scheme={call.scheme} onPress={call.onLeave} />
        </div>
      ) : null}
    </div>
  );
}

function fontFaces(): string {
  const source = document.getElementById('stage-kit-fonts')?.textContent ?? '';
  return source.replace(/url\((['"]?)([^'")]+)\1\)/g, (_match, quote: string, path: string) => `url(${quote}${new URL(path, document.baseURI).href}${quote})`);
}

function windowStyles(scheme: 'light' | 'dark'): string {
  return `html, body { margin: 0; height: 100%; overflow: hidden; color-scheme: ${scheme}; }
button:focus-visible { outline: 2px solid ${kitPalette(scheme).link}; outline-offset: 2px; }`;
}

export function mountWindow(win: Window, call: FloatingCall, onClosed: () => void): FloatingSession {
  const doc = win.document;
  doc.title = translate('Call');
  const fonts = doc.createElement('style');
  fonts.textContent = fontFaces();
  const style = doc.createElement('style');
  style.textContent = windowStyles(call.scheme);
  doc.head.append(fonts, style);
  let scheme = call.scheme;
  const host = doc.createElement('div');
  host.style.height = '100%';
  doc.body.append(host);
  const root = createRoot(host);
  let closed = false;
  root.render(<FloatingWindow call={call} />);

  const finish = (): void => {
    if (closed) return;
    closed = true;
    root.unmount();
  };
  win.addEventListener(
    'pagehide',
    () => {
      if (closed) return;
      finish();
      onClosed();
    },
    { once: true },
  );

  return {
    mode: 'window',
    update: (next) => {
      if (closed) return;
      if (next.scheme !== scheme) {
        scheme = next.scheme;
        style.textContent = windowStyles(scheme);
      }
      root.render(<FloatingWindow call={next} />);
    },
    close: () => {
      if (closed) return;
      finish();
      win.close();
    },
  };
}
