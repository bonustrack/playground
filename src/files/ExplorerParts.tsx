import { translate, useLanguage } from '../language';
import { IconCheckmark1Small } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCheckmark1Small';
import { IconDotGrid1x3Horizontal } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconDotGrid1x3Horizontal';
import { IconFolder1 } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconFolder1';
import { withAlpha } from '@stage-labs/kit/badge';
import { Button } from '@stage-labs/kit/react-native/button';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { TextField } from '@stage-labs/kit/react-native/text-field';
import { useKitPalette } from '@stage-labs/kit/react-native/theme-context';
import { fontName } from '@stage-labs/kit/tokens';
import { useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { POINTER_CAN_HOVER, ICON_SIZE } from '../ui';
import type { FileEntry, FolderEntry } from './engine';
import { formatBytes, MAX_NAME_LENGTH } from './model';
import { availability, iconFor, ProgressBar, sizeText, stateOf, Thumb, Uploader, useFiles, useModalFocus } from './parts';

export const DRAG_TYPE = 'application/x-playground-files';
export const COLUMN_WIDTHS = { uploader: 150, date: 90, size: 72 } as const;
const FOLDER_TINT = '#2f6fde';

const ellipsis: React.CSSProperties = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };

function dateText(at: number): string {
  if (at <= 0) return '';
  const date = new Date(at);
  const today = new Date();
  if (date.toDateString() === today.toDateString()) return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return date.toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
    ...(date.getFullYear() === today.getFullYear() ? {} : { year: 'numeric' }),
  });
}

export interface ItemHandlers {
  selected: boolean;
  selecting: boolean;
  dropTarget: boolean;
  onActivate: (event: React.MouseEvent) => void;
  onToggle: () => void;
  onMenu: (point: { x: number; y: number }) => void;
  onDragStart: (event: React.DragEvent) => void;
  onDragEnd: () => void;
  onDropFiles?: (event: React.DragEvent) => void;
  onDragTarget?: (over: boolean) => void;
}

export function Check({
  on,
  visible,
  label,
  onToggle,
}: {
  on: boolean;
  visible: boolean;
  label: string;
  onToggle: () => void;
}): React.ReactElement {
  const palette = useKitPalette();
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={on}
      aria-label={label}
      onClick={(event) => {
        event.stopPropagation();
        onToggle();
      }}
      style={{
        flex: 'none',
        width: 24,
        height: 24,
        padding: 0,
        borderRadius: 6,
        border: on ? 'none' : `2px solid ${withAlpha(palette.link, 0.4)}`,
        backgroundColor: on ? palette.link : palette.bg,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        cursor: 'pointer',
        opacity: visible || on ? 1 : 0,
        boxSizing: 'border-box',
      }}
    >
      {on ? <Glyph icon={IconCheckmark1Small} size={ICON_SIZE} color={palette.bg} /> : null}
    </button>
  );
}

function MoreButton({ label, onMenu }: { label: string; onMenu: (point: { x: number; y: number }) => void }): React.ReactElement {
  const palette = useKitPalette();
  return (
    <button
      type="button"
      aria-label={label}
      aria-haspopup="menu"
      onClick={(event) => {
        event.stopPropagation();
        const box = event.currentTarget.getBoundingClientRect();
        onMenu({ x: box.right - 4, y: box.bottom + 4 });
      }}
      style={{
        flex: 'none',
        width: 32,
        height: 32,
        padding: 0,
        border: 'none',
        borderRadius: 999,
        background: 'none',
        cursor: 'pointer',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Glyph icon={IconDotGrid1x3Horizontal} size={ICON_SIZE} color={palette.sub} />
    </button>
  );
}

function surface(palette: ReturnType<typeof useKitPalette>, selected: boolean, dropTarget: boolean): React.CSSProperties {
  return {
    borderRadius: 12,
    border: `1px solid ${dropTarget || selected ? palette.link : palette.border}`,
    backgroundColor: dropTarget ? withAlpha(palette.link, 0.08) : selected ? withAlpha(palette.link, 0.05) : palette.bg,
  };
}

function useHover(): [boolean, { onPointerEnter: () => void; onPointerLeave: () => void }] {
  const [hovered, setHovered] = useState(false);
  return [
    hovered,
    {
      onPointerEnter: () => {
        setHovered(true);
      },
      onPointerLeave: () => {
        setHovered(false);
      },
    },
  ];
}

function dropProps(handlers: ItemHandlers): React.HTMLAttributes<HTMLDivElement> {
  const { onDropFiles, onDragTarget } = handlers;
  if (!onDropFiles || !onDragTarget) return {};
  return {
    onDragOver: (event) => {
      if (!event.dataTransfer.types.includes(DRAG_TYPE)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      onDragTarget(true);
    },
    onDragLeave: () => {
      onDragTarget(false);
    },
    onDrop: (event) => {
      if (!event.dataTransfer.types.includes(DRAG_TYPE)) return;
      event.preventDefault();
      event.stopPropagation();
      onDropFiles(event);
    },
  };
}

function checkShown(hovered: boolean, handlers: ItemHandlers): boolean {
  return handlers.selecting || handlers.selected || (POINTER_CAN_HOVER && hovered);
}

const ITEM_TOUCH: React.CSSProperties = { userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none' } as React.CSSProperties;

function StatusLine({
  entry,
  withSize = true,
  wrap = false,
}: {
  entry: FileEntry;
  withSize?: boolean;
  wrap?: boolean;
}): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  const { snap } = useFiles();
  const state = stateOf(snap, entry.hash);
  const where = availability(entry, snap);
  const lines: React.CSSProperties = wrap
    ? { display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }
    : ellipsis;
  if (state.phase === 'fetching') {
    return (
      <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ flex: 1 }}>
          <ProgressBar value={state.progress} />
        </span>
        <span style={{ fontFamily: fontName.sans, fontSize: 13, color: palette.sub }}>{Math.round(state.progress * 100)}%</span>
      </span>
    );
  }
  if (state.phase === 'failed')
    return <span style={{ ...lines, fontFamily: fontName.sans, fontSize: 13, color: palette.danger }}>{state.reason}</span>;
  if (state.phase === 'waiting' && snap.settled) {
    return (
      <span style={{ ...lines, fontFamily: fontName.sans, fontSize: 13, color: palette.sub }}>{translate('Waiting for someone who has this file')}</span>
    );
  }
  if (where === null && entry.hash) {
    return (
      <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        {withSize ? <span style={{ fontFamily: fontName.sans, fontSize: 13, color: palette.sub }}>{sizeText(entry)} ·</span> : null}
        <span className="pg-skeleton" style={{ width: 72, height: 10, borderRadius: 5, backgroundColor: palette.border }} />
      </span>
    );
  }
  const text = [withSize ? sizeText(entry) : null, where].filter(Boolean).join(' · ');
  return <span style={{ ...lines, fontFamily: fontName.sans, fontSize: 13, color: palette.sub }}>{text}</span>;
}

function IconBox({ children, tint }: { children: ReactNode; tint?: string }): React.ReactElement {
  const palette = useKitPalette();
  return (
    <span
      style={{
        flex: 'none',
        width: 32,
        height: 32,
        borderRadius: 8,
        overflow: 'hidden',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: tint ? withAlpha(tint, 0.14) : withAlpha(palette.link, 0.06),
      }}
    >
      {children}
    </span>
  );
}

export function FileCard({ entry, handlers }: { entry: FileEntry; handlers: ItemHandlers }): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  const [hovered, hover] = useHover();
  const showCheck = checkShown(hovered, handlers);
  return (
    <div
      role="listitem"
      aria-label={entry.name}
      data-file={entry.key}
      draggable={entry.recorded}
      onDragStart={handlers.onDragStart}
      onDragEnd={handlers.onDragEnd}
      onClick={handlers.onActivate}
      onContextMenu={(event) => {
        event.preventDefault();
        handlers.onMenu({ x: event.clientX, y: event.clientY });
      }}
      {...hover}
      style={{
        ...surface(palette, handlers.selected, false),
        ...ITEM_TOUCH,
        position: 'relative',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        cursor: 'pointer',
        minWidth: 0,
      }}
    >
      <div style={{ position: 'relative', aspectRatio: '4 / 3', backgroundColor: withAlpha(palette.link, 0.04) }}>
        {entry.kind === 'image' && (entry.thumb || entry.asset) ? (
          <Thumb entry={entry} />
        ) : (
          <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <span
              style={{
                width: 64,
                height: 64,
                borderRadius: 16,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: withAlpha(palette.link, 0.06),
              }}
            >
              <Glyph icon={iconFor(entry)} size={ICON_SIZE} color={palette.link} />
            </span>
          </div>
        )}
        {showCheck ? (
          <div style={{ position: 'absolute', top: 8, left: 8 }}>
            <Check on={handlers.selected} visible label={translate('Select {0}', entry.name)} onToggle={handlers.onToggle} />
          </div>
        ) : null}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: '8px 4px 10px 10px', minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 0 }}>
          <span style={{ ...ellipsis, flex: 1, fontFamily: fontName.head, fontSize: 15, color: palette.link }}>{entry.name}</span>
          <MoreButton label={translate('More actions for {0}', entry.name)} onMenu={handlers.onMenu} />
        </div>
        <Uploader entry={entry} />
        <StatusLine entry={entry} wrap />
      </div>
    </div>
  );
}

export function FileRow({ entry, handlers, compact }: { entry: FileEntry; handlers: ItemHandlers; compact: boolean }): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  const [hovered, hover] = useHover();
  const showCheck = checkShown(hovered, handlers);
  return (
    <div
      role="listitem"
      aria-label={entry.name}
      data-file={entry.key}
      draggable={entry.recorded}
      onDragStart={handlers.onDragStart}
      onDragEnd={handlers.onDragEnd}
      onClick={handlers.onActivate}
      onContextMenu={(event) => {
        event.preventDefault();
        handlers.onMenu({ x: event.clientX, y: event.clientY });
      }}
      {...hover}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        padding: '6px 4px 6px 10px',
        borderRadius: 10,
        cursor: 'pointer',
        backgroundColor: handlers.selected ? withAlpha(palette.link, 0.07) : hovered ? withAlpha(palette.link, 0.03) : 'transparent',
        minWidth: 0,
        ...ITEM_TOUCH,
      }}
    >
      <IconBox>
        {showCheck ? (
          <Check on={handlers.selected} visible label={translate('Select {0}', entry.name)} onToggle={handlers.onToggle} />
        ) : entry.kind === 'image' && (entry.thumb || entry.asset) ? (
          <Thumb entry={entry} />
        ) : (
          <Glyph icon={iconFor(entry)} size={ICON_SIZE} color={palette.link} />
        )}
      </IconBox>
      <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={{ ...ellipsis, fontFamily: fontName.head, fontSize: 15, color: palette.link }}>{entry.name}</span>
        <StatusLine entry={entry} withSize={compact} />
      </span>
      {compact ? null : (
        <>
          <span style={{ width: COLUMN_WIDTHS.uploader, minWidth: 0, display: 'flex' }}>
            <Uploader entry={entry} />
          </span>
          <span style={{ width: COLUMN_WIDTHS.date, fontFamily: fontName.sans, fontSize: 14, color: palette.sub }}>
            {dateText(entry.at)}
          </span>
          <span style={{ width: COLUMN_WIDTHS.size, fontFamily: fontName.sans, fontSize: 14, color: palette.sub, textAlign: 'right' }}>
            {entry.size > 0 ? formatBytes(entry.size) : ''}
          </span>
        </>
      )}
      <MoreButton label={translate('More actions for {0}', entry.name)} onMenu={handlers.onMenu} />
    </div>
  );
}

export function FolderTile({
  folder,
  count,
  handlers,
  row,
}: {
  folder: FolderEntry;
  count: number;
  handlers: ItemHandlers;
  row: boolean;
}): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  const [hovered, hover] = useHover();
  const showCheck = checkShown(hovered, handlers);
  return (
    <div
      role="listitem"
      aria-label={translate('Folder {0}', folder.name)}
      data-folder={folder.key}
      draggable
      onDragStart={handlers.onDragStart}
      onDragEnd={handlers.onDragEnd}
      onClick={handlers.onActivate}
      onContextMenu={(event) => {
        event.preventDefault();
        handlers.onMenu({ x: event.clientX, y: event.clientY });
      }}
      {...hover}
      {...dropProps(handlers)}
      style={{
        ...(row
          ? {
              borderRadius: 10,
              border: `1px solid ${handlers.dropTarget ? palette.link : 'transparent'}`,
              backgroundColor:
                handlers.dropTarget || handlers.selected
                  ? withAlpha(palette.link, 0.07)
                  : hovered
                    ? withAlpha(palette.link, 0.03)
                    : 'transparent',
            }
          : surface(palette, handlers.selected, handlers.dropTarget)),
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        padding: row ? '6px 4px 6px 10px' : '8px 4px 8px 10px',
        cursor: 'pointer',
        minWidth: 0,
        ...ITEM_TOUCH,
      }}
    >
      <IconBox tint={FOLDER_TINT}>
        {showCheck ? (
          <Check on={handlers.selected} visible label={translate('Select folder {0}', folder.name)} onToggle={handlers.onToggle} />
        ) : (
          <Glyph icon={IconFolder1} size={ICON_SIZE} color={FOLDER_TINT} />
        )}
      </IconBox>
      <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
        <span style={{ ...ellipsis, fontFamily: fontName.head, fontSize: 15, color: palette.link }}>{folder.name}</span>
        <span style={{ fontFamily: fontName.sans, fontSize: 13, color: palette.sub }}>
          {count === 0 ? translate('Empty') : `${count} ${count === 1 ? 'item' : 'items'}`}
        </span>
      </span>
      <MoreButton label={translate('More actions for folder {0}', folder.name)} onMenu={handlers.onMenu} />
    </div>
  );
}

export function Sheet({
  title,
  onClose,
  children,
  footer,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer: ReactNode;
}): React.ReactElement {
  const palette = useKitPalette();
  const focusRef = useModalFocus();
  return createPortal(
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 85,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
        backgroundColor: 'rgba(0, 0, 0, 0.45)',
      }}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={focusRef}
        role="dialog"
        aria-modal
        aria-label={title}
        tabIndex={-1}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === 'Escape') onClose();
        }}
        style={{
          outline: 'none',
          width: 400,
          maxWidth: '100%',
          maxHeight: '80vh',
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
          padding: 20,
          boxSizing: 'border-box',
          borderRadius: 20,
          backgroundColor: palette.bg,
          border: `1px solid ${palette.border}`,
        }}
      >
        <span style={{ fontFamily: fontName.head, fontSize: 20, color: palette.link }}>{title}</span>
        <div style={{ minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>{children}</div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>{footer}</div>
      </div>
    </div>,
    document.body,
  );
}

export function NameSheet({
  title,
  label,
  initial,
  action,
  onSubmit,
  onClose,
}: {
  title: string;
  label: string;
  initial: string;
  action: string;
  onSubmit: (name: string) => void;
  onClose: () => void;
}): React.ReactElement {
  useLanguage();
  const [name, setName] = useState(initial);
  const submit = (): void => {
    if (!name.trim()) return;
    onSubmit(name.trim());
    onClose();
  };
  return (
    <Sheet
      title={title}
      onClose={onClose}
      footer={
        <>
          <Button size="md" variant="outline" color="secondary" pill label={translate('Cancel')} onPress={onClose} />
          <Button size="md" variant="primary" pill label={action} disabled={!name.trim()} onPress={submit} />
        </>
      }
    >
      <TextField label={label} value={name} onChangeText={setName} maxLength={MAX_NAME_LENGTH} autoFocus autoSelect onSubmit={submit} />
    </Sheet>
  );
}

export function MoveSheet({
  folders,
  blocked,
  onMove,
  onClose,
}: {
  folders: readonly FolderEntry[];
  blocked: ReadonlySet<string>;
  onMove: (dir: string) => void;
  onClose: () => void;
}): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  const [choice, setChoice] = useState<string | null>(null);
  const rows: { key: string; name: string; depth: number }[] = [{ key: '', name: translate('Room files'), depth: 0 }];
  const walk = (parent: string, depth: number): void => {
    for (const folder of folders.filter((candidate) => candidate.parent === parent).sort((a, b) => a.name.localeCompare(b.name))) {
      if (blocked.has(folder.key)) continue;
      rows.push({ key: folder.key, name: folder.name, depth });
      walk(folder.key, depth + 1);
    }
  };
  walk('', 1);
  return (
    <Sheet
      title={translate('Move to')}
      onClose={onClose}
      footer={
        <>
          <Button size="md" variant="outline" color="secondary" pill label={translate('Cancel')} onPress={onClose} />
          <Button
            size="md"
            variant="primary"
            pill
            label={translate('Move here')}
            disabled={choice === null}
            onPress={() => {
              if (choice === null) return;
              onMove(choice);
              onClose();
            }}
          />
        </>
      }
    >
      <div role="listbox" aria-label={translate('Folders')} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        {rows.map((row) => (
          <button
            key={row.key || 'root'}
            type="button"
            role="option"
            aria-selected={choice === row.key}
            onClick={() => {
              setChoice(row.key);
            }}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: `6px 10px 6px ${10 + row.depth * 20}px`,
              border: 'none',
              borderRadius: 10,
              cursor: 'pointer',
              textAlign: 'left',
              backgroundColor: choice === row.key ? withAlpha(palette.link, 0.1) : 'transparent',
            }}
          >
            <Glyph icon={IconFolder1} size={ICON_SIZE} color={palette.sub} />
            <span style={{ ...ellipsis, fontFamily: fontName.sans, fontSize: 16, color: palette.link }}>{row.name}</span>
          </button>
        ))}
      </div>
    </Sheet>
  );
}

export function ConfirmSheet({
  title,
  detail,
  action,
  onConfirm,
  onClose,
}: {
  title: string;
  detail: string;
  action: string;
  onConfirm: () => void;
  onClose: () => void;
}): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  return (
    <Sheet
      title={title}
      onClose={onClose}
      footer={
        <>
          <Button size="md" variant="outline" color="secondary" pill label={translate('Cancel')} onPress={onClose} />
          <Button
            size="md"
            variant="solid"
            color="danger"
            pill
            label={action}
            onPress={() => {
              onConfirm();
              onClose();
            }}
          />
        </>
      }
    >
      <span style={{ fontFamily: fontName.sans, fontSize: 16, lineHeight: '22px', color: palette.sub }}>{detail}</span>
    </Sheet>
  );
}

export function SkeletonGrid({ list }: { list: boolean }): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  if (list) {
    return (
      <div role="status" aria-label={translate('Loading files')} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {Array.from({ length: 6 }, (_, index) => (
          <div key={index} className="pg-skeleton" style={{ height: 44, borderRadius: 10, backgroundColor: palette.border }} />
        ))}
      </div>
    );
  }
  return (
    <div
      role="status"
      aria-label={translate('Loading files')}
      style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(168px, 1fr))', gap: 12 }}
    >
      {Array.from({ length: 8 }, (_, index) => (
        <div key={index} className="pg-skeleton" style={{ aspectRatio: '4 / 4.3', borderRadius: 12, backgroundColor: palette.border }} />
      ))}
    </div>
  );
}
