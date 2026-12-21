import { translate, useLanguage } from '../language';
import { IconArrowDown } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconArrowDown';
import { IconChevronLeftMedium } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconChevronLeftMedium';
import { IconChevronRightMedium } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconChevronRightMedium';
import { IconCrossSmall } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCrossSmall';
import { IconFileBend } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconFileBend';
import { IconFilePdf } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconFilePdf';
import { IconFileText } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconFileText';
import { IconFileZip } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconFileZip';
import { IconHeadphones } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconHeadphones';
import { IconImages1 } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconImages1';
import { IconVideo } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconVideo';
import { withAlpha } from '@stage-labs/kit/badge';
import { Button } from '@stage-labs/kit/react-native/button';
import { Glyph, type CentralIcon } from '@stage-labs/kit/react-native/glyph';
import { useKitPalette } from '@stage-labs/kit/react-native/theme-context';
import { fontName } from '@stage-labs/kit/tokens';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Avatar } from '../components/Avatar';
import { HoverTip } from '../components/Tips';
import { ICON_SIZE } from '../ui';
import type { ContentState, FileEntry, FilesEngine, FilesSnapshot } from './engine';
import { extensionOf, formatBytes } from './model';
import { sniffImage } from './thumbs';
import { useFilesSnapshot, useRoomFilesContext } from './useRoomFiles';

const TEXT_PREVIEW_BYTES = 512 * 1024;
const IDLE: ContentState = { phase: 'idle' };

export function useModalFocus(): React.RefCallback<HTMLDivElement> {
  return useCallback((element: HTMLDivElement | null) => {
    if (!element) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!element.contains(document.activeElement)) element.focus({ preventScroll: true });
    return () => {
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);
}

export function useFiles(): { engine: FilesEngine | null; snap: FilesSnapshot } {
  const { engine } = useRoomFilesContext();
  return { engine, snap: useFilesSnapshot(engine) };
}

export function stateOf(snap: FilesSnapshot, hash: string | null | undefined): ContentState {
  return hash ? (snap.content.get(hash) ?? IDLE) : IDLE;
}

export function iconFor(entry: Pick<FileEntry, 'kind' | 'mime' | 'name'>): CentralIcon {
  if (entry.kind === 'image') return IconImages1;
  if (entry.kind === 'video') return IconVideo;
  if (entry.kind === 'audio') return IconHeadphones;
  const extension = extensionOf(entry.name);
  if (entry.mime === 'application/pdf' || extension === 'pdf') return IconFilePdf;
  if (entry.kind === 'document') return IconFileText;
  if (/zip|compressed|tar|rar|7z|gzip/.test(entry.mime) || ['zip', 'rar', '7z', 'gz', 'tar', 'tgz'].includes(extension)) return IconFileZip;
  return IconFileBend;
}

export function typeLabel(entry: Pick<FileEntry, 'mime' | 'name'>): string {
  const extension = extensionOf(entry.name);
  if (extension && extension.length <= 5) return extension.toUpperCase();
  return entry.mime.split('/')[1]?.toUpperCase().slice(0, 8) ?? translate('File');
}

export function availability(entry: FileEntry, snap: FilesSnapshot): string | null {
  if (entry.asset) return translate('In the Playground');
  if (!entry.hash) return null;
  const here = stateOf(snap, entry.hash).phase === 'local';
  const others = snap.holders.get(entry.hash) ?? 0;
  if (!snap.settled && !here && others === 0) return null;
  const total = others + (here ? 1 : 0);
  if (total === 0) return translate('Not available right now');
  if (here && others === 0) return translate('Only on this device');
  return translate('On {0} {1}', total, total === 1 ? 'device' : 'devices');
}

export function sizeText(entry: FileEntry): string {
  return entry.size > 0 ? formatBytes(entry.size) : typeLabel(entry);
}

function useObjectUrl(
  engine: FilesEngine | null,
  hash: string | null | undefined,
  size: number,
  ready: boolean,
  type: string,
): string | null {
  const [url, setUrl] = useState<{ hash: string; url: string } | null>(null);
  useEffect(() => {
    if (!engine || !hash || !ready) return;
    let cancelled = false;
    let created: string | null = null;
    void engine
      .blobOf(hash, size)
      .then(async (blob) => {
        const mime = type === 'image' ? sniffImage(new Uint8Array(await blob.slice(0, 16).arrayBuffer())) : type;
        if (cancelled || !mime) return;
        created = URL.createObjectURL(new Blob([blob], { type: mime }));
        setUrl({ hash, url: created });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      if (created) URL.revokeObjectURL(created);
    };
  }, [engine, hash, size, ready, type]);
  return url && url.hash === hash ? url.url : null;
}

export function ProgressBar({ value, color }: { value: number; color?: string }): React.ReactElement {
  const palette = useKitPalette();
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value * 100)}
      style={{ height: 4, borderRadius: 2, backgroundColor: withAlpha(palette.link, 0.12), overflow: 'hidden' }}
    >
      <div
        style={{
          height: '100%',
          width: `${Math.round(Math.max(0.02, value) * 100)}%`,
          backgroundColor: color ?? palette.link,
          transition: 'width 120ms linear',
        }}
      />
    </div>
  );
}

export function Thumb({ entry, fit = 'cover' }: { entry: FileEntry; fit?: 'cover' | 'contain' }): React.ReactElement {
  const palette = useKitPalette();
  const { engine, snap } = useFiles();
  const thumb = entry.thumb;
  const state = stateOf(snap, thumb?.hash);
  useEffect(() => {
    if (engine && thumb && state.phase === 'idle') engine.want(thumb.hash, thumb.size);
  }, [engine, thumb, state.phase]);
  const url = useObjectUrl(engine, thumb?.hash, thumb?.size ?? 0, state.phase === 'local', 'image');
  const source = entry.asset ? entry.url : url;
  const box: React.CSSProperties = { width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' };
  if (source) {
    return <img src={source} alt="" draggable={false} style={{ display: 'block', width: '100%', height: '100%', objectFit: fit }} />;
  }
  const loading =
    (entry.asset && entry.url === undefined) ||
    (thumb !== null && (state.phase === 'fetching' || state.phase === 'local' || (state.phase !== 'failed' && !snap.settled)));
  if (loading) return <div className="pg-skeleton" style={{ ...box, backgroundColor: palette.border }} />;
  return (
    <div style={{ ...box, backgroundColor: withAlpha(palette.link, 0.06) }}>
      <Glyph icon={iconFor(entry)} size={ICON_SIZE} color={palette.sub} />
    </div>
  );
}

export function Uploader({ entry }: { entry: FileEntry }): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
      <Avatar address={entry.who.avatar} name={entry.who.name} color={entry.who.color} size={24} />
      <span
        style={{
          fontFamily: fontName.sans,
          fontSize: 14,
          color: palette.sub,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
      >
        {entry.mine ? translate('You') : entry.who.name}
      </span>
    </span>
  );
}

export function IconButton({
  label,
  icon,
  onPress,
  color,
  disabled = false,
}: {
  label: string;
  icon: CentralIcon;
  onPress: () => void;
  color?: string;
  disabled?: boolean;
}): React.ReactElement {
  const palette = useKitPalette();
  return (
    <HoverTip label={label}>
      <Button size="sm" variant="ghost" color="secondary" uniform pill disabled={disabled} accessibility={{ label }} onPress={onPress}>
        <Glyph icon={icon} size={ICON_SIZE} color={color ?? palette.sub} />
      </Button>
    </HoverTip>
  );
}

function TextPreview({ blob }: { blob: Blob }): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    void blob
      .slice(0, TEXT_PREVIEW_BYTES)
      .text()
      .then((value) => {
        if (!cancelled) setText(value);
      });
    return () => {
      cancelled = true;
    };
  }, [blob]);
  if (text === null)
    return <div className="pg-skeleton" style={{ width: '60%', height: 16, borderRadius: 8, backgroundColor: palette.border }} />;
  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        overflow: 'auto',
        boxSizing: 'border-box',
        padding: 20,
        borderRadius: 12,
        backgroundColor: palette.bg,
      }}
    >
      <pre
        style={{
          margin: 0,
          whiteSpace: 'pre-wrap',
          overflowWrap: 'anywhere',
          fontFamily: fontName.sans,
          fontSize: 15,
          lineHeight: '22px',
          color: palette.link,
        }}
      >
        {text}
      </pre>
      {blob.size > TEXT_PREVIEW_BYTES ? (
        <p style={{ fontFamily: fontName.sans, fontSize: 14, color: palette.sub }}>
          {translate('Showing the first')} {formatBytes(TEXT_PREVIEW_BYTES)}{translate('. Download the file to read the rest.')}
        </p>
      ) : null}
    </div>
  );
}

function PreviewBody({ entry, blob }: { entry: FileEntry; blob: Blob }): React.ReactElement | null {
  useLanguage();
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const kind = entry.preview;
  useEffect(() => {
    if (kind !== 'image' && kind !== 'video' && kind !== 'audio' && kind !== 'pdf') return;
    let cancelled = false;
    let created: string | null = null;
    void blob
      .slice(0, 16)
      .arrayBuffer()
      .then((head) => {
        const bytes = new Uint8Array(head);
        const type =
          kind === 'image'
            ? sniffImage(bytes)
            : kind === 'pdf'
              ? new TextDecoder().decode(bytes.slice(0, 5)) === '%PDF-' && navigator.pdfViewerEnabled
                ? 'application/pdf'
                : null
              : entry.mime;
        if (cancelled) return;
        if (!type) {
          setFailed(true);
          return;
        }
        created = URL.createObjectURL(new Blob([blob], { type }));
        setUrl(created);
      });
    return () => {
      cancelled = true;
      if (created) URL.revokeObjectURL(created);
    };
  }, [blob, kind, entry.mime]);
  if (kind === 'text') return <TextPreview blob={blob} />;
  if (failed || kind === null)
    return <Notice icon={iconFor(entry)} title={translate('This file cannot be shown here')} detail={translate('Download it to open it on your device.')} />;
  if (!url) return null;
  const media: React.CSSProperties = { maxWidth: '100%', maxHeight: '100%', display: 'block' };
  if (kind === 'image') return <img src={url} alt={entry.name} style={{ ...media, objectFit: 'contain' }} />;
  if (kind === 'video') return <video src={url} controls playsInline aria-label={entry.name} style={media} />;
  if (kind === 'audio') return <audio src={url} controls aria-label={entry.name} style={{ width: 'min(480px, 100%)' }} />;
  return (
    <iframe
      src={url}
      title={entry.name}
      referrerPolicy="no-referrer"
      style={{ width: '100%', height: '100%', border: 'none', borderRadius: 12, backgroundColor: '#ffffff' }}
    />
  );
}

export function Viewer({
  entry,
  list,
  onClose,
  onPick,
  actions,
}: {
  entry: FileEntry;
  list?: readonly FileEntry[];
  onClose: () => void;
  onPick?: (entry: FileEntry) => void;
  actions?: ReactNode;
}): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  const { engine, snap } = useFiles();
  const [blob, setBlob] = useState<{ key: string; blob: Blob } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const state = entry.asset ? IDLE : stateOf(snap, entry.hash);
  const index = list ? list.findIndex((candidate) => candidate.key === entry.key) : -1;
  const previous = list && index > 0 ? list[index - 1] : undefined;
  const next = list && index >= 0 ? list[index + 1] : undefined;

  useEffect(() => {
    if (!engine || entry.preview === null) return;
    let cancelled = false;
    const load = entry.asset
      ? entry.url
        ? fetch(entry.url).then((response) => response.blob())
        : Promise.reject(new Error(translate('Not available')))
      : entry.hash
        ? engine.blobOf(entry.hash, entry.size)
        : Promise.reject(new Error(translate('Not available')));
    void load.then(
      (value) => {
        if (!cancelled) setBlob({ key: entry.key, blob: value });
      },
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, [engine, entry.key, entry.hash, entry.size, entry.asset, entry.url, entry.preview, attempt]);

  const focusRef = useModalFocus();

  const shown = blob && blob.key === entry.key ? blob.blob : null;
  let body: ReactNode;
  if (entry.preview === null) {
    body = (
      <Notice icon={iconFor(entry)} title={translate('No preview for {0} files', typeLabel(entry))} detail={translate('Download it to open it on your device.')} />
    );
  } else if (shown) {
    body = <PreviewBody entry={entry} blob={shown} />;
  } else if (state.phase === 'waiting' && snap.settled) {
    body = (
      <Notice icon={iconFor(entry)} title={translate('Waiting for someone who has this file')} detail={translate('It opens here as soon as they are online.')} />
    );
  } else if (state.phase === 'failed') {
    body = (
      <Notice icon={iconFor(entry)} title={state.reason} detail="">
        <Button
          size="sm"
          variant="primary"
          pill
          label={translate('Retry')}
          onPress={() => {
            setAttempt((value) => value + 1);
          }}
        />
      </Notice>
    );
  } else if (entry.asset && entry.url === null) {
    body = <Notice icon={iconFor(entry)} title={translate('Not available right now')} detail={translate('Nobody online has this photo.')} />;
  } else if (state.phase === 'fetching') {
    body = (
      <div
        role="status"
        aria-label={translate('Getting {0}', entry.name)}
        style={{ width: 'min(320px, 80%)', display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'center' }}
      >
        <span style={{ fontFamily: fontName.sans, fontSize: 15, color: '#ffffff' }}>
          {translate('Getting the file ·')} {Math.round(state.progress * 100)}%
        </span>
        <div style={{ width: '100%' }}>
          <ProgressBar value={state.progress} color="#ffffff" />
        </div>
      </div>
    );
  } else {
    body = null;
  }

  return createPortal(
    <div
      ref={focusRef}
      role="dialog"
      aria-modal
      aria-label={entry.name}
      tabIndex={-1}
      onKeyDown={(event) => {
        event.stopPropagation();
        const own = event.target === event.currentTarget;
        if (event.key === 'Escape') onClose();
        else if (own && event.key === 'ArrowLeft' && previous && onPick) onPick(previous);
        else if (own && event.key === 'ArrowRight' && next && onPick) onPick(next);
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 90,
        display: 'flex',
        flexDirection: 'column',
        outline: 'none',
        backgroundColor: 'rgba(10, 10, 12, 0.96)',
      }}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        style={{
          flex: 'none',
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          padding: '12px 12px 12px 20px',
          backgroundColor: palette.bg,
        }}
      >
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span
            style={{
              fontFamily: fontName.head,
              fontSize: 17,
              color: palette.link,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {entry.name}
          </span>
          <span
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              minWidth: 0,
              fontFamily: fontName.sans,
              fontSize: 14,
              color: palette.sub,
            }}
          >
            <Uploader entry={entry} />
            <span style={{ whiteSpace: 'nowrap' }}>· {sizeText(entry)}</span>
          </span>
        </div>
        {actions}
        <IconButton
          label={translate('Download')}
          icon={IconArrowDown}
          onPress={() => {
            engine?.download([entry.key]);
          }}
        />
        <IconButton label={translate('Close')} icon={IconCrossSmall} onPress={onClose} />
      </div>
      <div
        style={{
          position: 'relative',
          flex: 1,
          minHeight: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 24,
          boxSizing: 'border-box',
        }}
        onPointerDown={(event) => {
          if (event.target === event.currentTarget) onClose();
        }}
      >
        {body}
        {previous && onPick ? (
          <div style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)' }}>
            <Button size="md" variant="default" uniform pill accessibility={{ label: translate('Previous file') }} onPress={() => onPick(previous)}>
              <Glyph icon={IconChevronLeftMedium} size={ICON_SIZE} color={palette.link} />
            </Button>
          </div>
        ) : null}
        {next && onPick ? (
          <div style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)' }}>
            <Button size="md" variant="default" uniform pill accessibility={{ label: translate('Next file') }} onPress={() => onPick(next)}>
              <Glyph icon={IconChevronRightMedium} size={ICON_SIZE} color={palette.link} />
            </Button>
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}

function Notice({
  icon,
  title,
  detail,
  children,
}: {
  icon: CentralIcon;
  title: string;
  detail: string;
  children?: ReactNode;
}): React.ReactElement {
  return (
    <div
      role="status"
      style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, textAlign: 'center', maxWidth: 360 }}
    >
      <Glyph icon={icon} size={ICON_SIZE} color="#ffffff" />
      <span style={{ fontFamily: fontName.head, fontSize: 18, color: '#ffffff' }}>{title}</span>
      {detail ? <span style={{ fontFamily: fontName.sans, fontSize: 15, color: 'rgba(255, 255, 255, 0.7)' }}>{detail}</span> : null}
      {children}
    </div>
  );
}
