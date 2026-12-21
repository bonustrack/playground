import { translate, useLanguage } from '../language';
import { IconArrowDown } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconArrowDown';
import { IconArrowRotateClockwise } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconArrowRotateClockwise';
import { IconCrossSmall } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCrossSmall';
import { withAlpha } from '@stage-labs/kit/badge';
import { Button } from '@stage-labs/kit/react-native/button';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { useKitPalette } from '@stage-labs/kit/react-native/theme-context';
import { fontName } from '@stage-labs/kit/tokens';
import { useEffect, useState } from 'react';
import { ICON_SIZE } from '../ui';
import type { FileEntry, Upload } from './engine';
import { formatBytes, previewKindOf } from './model';
import { availability, iconFor, IconButton, ProgressBar, sizeText, stateOf, Thumb, typeLabel, useFiles, Viewer } from './parts';

const SINGLE_IMAGE_MAX = 240;
const TILE_GAP = 6;

const line: React.CSSProperties = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };

function Skeleton({ count }: { count: number }): React.ReactElement {
  const palette = useKitPalette();
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: TILE_GAP, marginTop: 4 }}>
      {Array.from({ length: count }, (_, index) => (
        <div
          key={index}
          className="pg-skeleton"
          style={{ width: 240, maxWidth: '100%', height: 64, borderRadius: 12, backgroundColor: palette.border }}
        />
      ))}
    </div>
  );
}

function ImageTile({ entry, single, onOpen }: { entry: FileEntry; single: boolean; onOpen: () => void }): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  const { snap } = useFiles();
  const ratio = entry.width > 0 && entry.height > 0 ? Math.min(2, Math.max(0.5, entry.width / entry.height)) : 4 / 3;
  const thumbState = stateOf(snap, entry.thumb?.hash);
  const waiting = snap.settled && thumbState.phase === 'waiting';
  return (
    <button
      type="button"
      aria-label={translate('Open {0}', entry.name)}
      onClick={onOpen}
      style={{
        position: 'relative',
        display: 'block',
        padding: 0,
        border: 'none',
        cursor: 'pointer',
        overflow: 'hidden',
        borderRadius: 12,
        backgroundColor: palette.border,
        width: single ? Math.min(SINGLE_IMAGE_MAX, SINGLE_IMAGE_MAX * ratio) : '100%',
        maxWidth: '100%',
        aspectRatio: single ? `${ratio}` : '1',
      }}
    >
      <Thumb entry={entry} />
      {waiting ? (
        <span
          style={{
            position: 'absolute',
            left: 6,
            right: 6,
            bottom: 6,
            padding: '2px 8px',
            borderRadius: 8,
            backgroundColor: withAlpha(palette.bg, 0.9),
            fontFamily: fontName.sans,
            fontSize: 13,
            color: palette.sub,
            textAlign: 'left',
          }}
        >
          {translate('Waiting for someone who has this file')}
        </span>
      ) : null}
    </button>
  );
}

function FileCard({ entry, onOpen }: { entry: FileEntry; onOpen: () => void }): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  const { engine, snap } = useFiles();
  const state = stateOf(snap, entry.hash);
  const where = availability(entry, snap);
  let status: React.ReactNode = where ? <span style={{ ...line, fontSize: 13, color: palette.sub }}>{where}</span> : null;
  if (state.phase === 'fetching') status = null;
  else if (state.phase === 'waiting' && snap.settled)
    status = <span style={{ ...line, fontSize: 13, color: palette.sub }}>{translate('Waiting for someone who has this file')}</span>;
  else if (state.phase === 'failed') status = <span style={{ ...line, fontSize: 13, color: palette.danger }}>{state.reason}</span>;
  else if (!where && !snap.settled)
    status = <span className="pg-skeleton" style={{ width: 96, height: 12, borderRadius: 6, backgroundColor: palette.border }} />;
  const busy = state.phase === 'fetching' || state.phase === 'waiting';
  return (
    <div
      role="group"
      aria-label={entry.name}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        width: 280,
        maxWidth: '100%',
        boxSizing: 'border-box',
        padding: 10,
        borderRadius: 12,
        border: `1px solid ${palette.border}`,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
        <button
          type="button"
          aria-label={translate('Open {0}', entry.name)}
          onClick={onOpen}
          style={{
            flex: 1,
            minWidth: 0,
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: 0,
            border: 'none',
            background: 'none',
            cursor: 'pointer',
            textAlign: 'left',
          }}
        >
          <span
            style={{
              flex: 'none',
              width: 40,
              height: 40,
              borderRadius: 10,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: withAlpha(palette.link, 0.06),
            }}
          >
            <Glyph icon={iconFor(entry)} size={ICON_SIZE} color={palette.link} />
          </span>
          <span style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1, fontFamily: fontName.sans }}>
            <span style={{ ...line, fontFamily: fontName.head, fontSize: 15, color: palette.link }}>{entry.name}</span>
            <span style={{ ...line, fontSize: 13, color: palette.sub }}>
              {sizeText(entry)} · {typeLabel(entry)} · {entry.mine ? translate('You') : entry.who.name}
            </span>
            {status}
          </span>
        </button>
        {state.phase === 'failed' ? (
          <IconButton
            label={translate('Retry')}
            icon={IconArrowRotateClockwise}
            onPress={() => {
              engine?.download([entry.key]);
            }}
          />
        ) : busy ? (
          <IconButton
            label={translate('Cancel')}
            icon={IconCrossSmall}
            onPress={() => {
              if (entry.hash) engine?.cancel(entry.hash);
            }}
          />
        ) : (
          <IconButton
            label={translate('Download {0}', entry.name)}
            icon={IconArrowDown}
            onPress={() => {
              engine?.download([entry.key]);
            }}
          />
        )}
      </div>
      {state.phase === 'fetching' ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div style={{ flex: 1 }}>
            <ProgressBar value={state.progress} />
          </div>
          <span style={{ fontFamily: fontName.sans, fontSize: 13, color: palette.sub, minWidth: 34, textAlign: 'right' }}>
            {Math.round(state.progress * 100)}%
          </span>
        </div>
      ) : null}
    </div>
  );
}

function Gone(): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  return (
    <div
      style={{
        width: 280,
        maxWidth: '100%',
        boxSizing: 'border-box',
        padding: '10px 12px',
        borderRadius: 12,
        border: `1px dashed ${palette.border}`,
      }}
    >
      <span style={{ fontFamily: fontName.sans, fontSize: 14, color: palette.sub }}>{translate('This file is no longer shared')}</span>
    </div>
  );
}

export function Attachments({ keys }: { keys: readonly string[] }): React.ReactElement {
  const { snap } = useFiles();
  const [open, setOpen] = useState<string | null>(null);
  if (!snap.ready) return <Skeleton count={Math.min(keys.length, 3)} />;
  const entries = keys.map((key) => snap.byKey.get(key) ?? null);
  const images = entries.filter(
    (entry): entry is FileEntry => entry !== null && entry.preview === 'image' && (entry.thumb !== null || entry.asset !== null),
  );
  const others = entries.filter((entry) => entry === null || !images.includes(entry));
  const opened = open ? (snap.byKey.get(open) ?? null) : null;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: TILE_GAP, marginTop: 4, width: '100%' }}>
      {images.length > 0 ? (
        <div
          style={{
            display: images.length === 1 ? 'flex' : 'grid',
            gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
            gap: TILE_GAP,
            width: images.length === 1 ? undefined : 280,
            maxWidth: '100%',
          }}
        >
          {images.map((entry) => (
            <ImageTile
              key={entry.key}
              entry={entry}
              single={images.length === 1}
              onOpen={() => {
                setOpen(entry.key);
              }}
            />
          ))}
        </div>
      ) : null}
      {others.map((entry, index) =>
        entry ? (
          <FileCard
            key={entry.key}
            entry={entry}
            onOpen={() => {
              setOpen(entry.key);
            }}
          />
        ) : (
          <Gone key={`gone-${index}`} />
        ),
      )}
      {opened ? (
        <Viewer
          entry={opened}
          list={entries.filter((entry): entry is FileEntry => entry !== null)}
          onPick={(entry) => {
            setOpen(entry.key);
          }}
          onClose={() => {
            setOpen(null);
          }}
        />
      ) : null}
    </div>
  );
}

function LocalPreview({ upload }: { upload: Upload }): React.ReactElement {
  const palette = useKitPalette();
  const [url, setUrl] = useState<string | null>(null);
  const image = previewKindOf(upload.mime, upload.name) === 'image';
  useEffect(() => {
    if (!image) return;
    let cancelled = false;
    let created: string | null = null;
    void Promise.resolve().then(() => {
      if (cancelled) return;
      created = URL.createObjectURL(new Blob([upload.local], { type: upload.mime }));
      setUrl(created);
    });
    return () => {
      cancelled = true;
      if (created) URL.revokeObjectURL(created);
    };
  }, [image, upload.local, upload.mime]);
  return (
    <span
      style={{
        flex: 'none',
        width: 48,
        height: 48,
        borderRadius: 10,
        overflow: 'hidden',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: withAlpha(palette.link, 0.06),
      }}
    >
      {url ? (
        <img src={url} alt="" width={48} height={48} style={{ display: 'block', objectFit: 'cover' }} />
      ) : (
        <Glyph icon={iconFor(upload)} size={ICON_SIZE} color={palette.link} />
      )}
    </span>
  );
}

export function Draft({ pending }: { pending: number }): React.ReactElement | null {
  useLanguage();
  const palette = useKitPalette();
  const { engine, snap } = useFiles();
  if (snap.draft.length + pending === 0) return null;
  return (
    <div role="list" aria-label={translate('Files to send')} style={{ display: 'flex', flexWrap: 'wrap', gap: 8, paddingBottom: 8 }}>
      {snap.draft.map((upload) => (
        <div
          key={upload.id}
          role="listitem"
          aria-label={upload.name}
          style={{
            position: 'relative',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            width: 196,
            maxWidth: '100%',
            padding: 4,
            borderRadius: 12,
            backgroundColor: palette.bg,
          }}
        >
          <LocalPreview upload={upload} />
          <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span style={{ ...line, fontFamily: fontName.sans, fontSize: 14, color: palette.link }}>{upload.name}</span>
            {upload.error ? (
              <span style={{ ...line, fontFamily: fontName.sans, fontSize: 13, color: palette.danger }}>{upload.error}</span>
            ) : upload.progress < 1 ? (
              <ProgressBar value={upload.progress} />
            ) : (
              <span style={{ fontFamily: fontName.sans, fontSize: 13, color: palette.sub }}>{formatBytes(upload.size)}</span>
            )}
          </span>
          <Button
            size="xs"
            variant="ghost"
            color="secondary"
            uniform
            pill
            accessibility={{ label: translate('Remove {0}', upload.name) }}
            onPress={() => {
              engine?.removeDraft(upload.id);
            }}
          >
            <Glyph icon={IconCrossSmall} size={ICON_SIZE} color={palette.sub} />
          </Button>
        </div>
      ))}
      {Array.from({ length: pending }, (_, index) => (
        <div
          key={`pending-${index}`}
          className="pg-skeleton"
          style={{ width: 196, height: 56, borderRadius: 12, backgroundColor: palette.bg }}
        />
      ))}
    </div>
  );
}

export function Outbox(): React.ReactElement | null {
  useLanguage();
  const palette = useKitPalette();
  const { engine, snap } = useFiles();
  if (snap.outbox.length === 0) return null;
  return (
    <>
      {snap.outbox.map((item) => {
        const progress = item.uploads.reduce((sum, upload) => sum + upload.progress, 0) / Math.max(1, item.uploads.length);
        const error = item.uploads.find((upload) => upload.error)?.error;
        const count = item.uploads.length;
        return (
          <div
            key={item.id}
            role="status"
            aria-label={item.failed ? translate('Could not send') : translate('Sending files')}
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
              padding: 10,
              marginLeft: 42,
              borderRadius: 12,
              border: `1px solid ${palette.border}`,
            }}
          >
            <span style={{ fontFamily: fontName.sans, fontSize: 14, color: item.failed ? palette.danger : palette.sub }}>
              {item.failed
                ? (error ?? translate('Could not send these files.'))
                : translate('Sending {0} {1} · {2}%', count, count === 1 ? translate('file') : translate('files'), Math.round(progress * 100))}
            </span>
            {item.failed ? (
              <div style={{ display: 'flex', gap: 8 }}>
                <Button
                  size="sm"
                  variant="primary"
                  pill
                  label={translate('Retry')}
                  onPress={() => {
                    engine?.retryOutbox(item.id);
                  }}
                />
                <Button
                  size="sm"
                  variant="outline"
                  color="secondary"
                  pill
                  label={translate('Remove')}
                  onPress={() => {
                    engine?.removeOutbox(item.id);
                  }}
                />
              </div>
            ) : (
              <ProgressBar value={progress} />
            )}
          </div>
        );
      })}
    </>
  );
}
