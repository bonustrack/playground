import { translate, useLanguage } from '../language';
import { IconArrowDown } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconArrowDown';
import { IconArrowUp } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconArrowUp';
import { IconBulletList } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconBulletList';
import { IconCircleCheck } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCircleCheck';
import { IconChevronRightSmall } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconChevronRightSmall';
import { IconCrossSmall } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCrossSmall';
import { IconFolderAddLeft } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconFolderAddLeft';
import { IconFolderUpload } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconFolderUpload';
import { IconLayoutGrid1 } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconLayoutGrid1';
import { IconMagnifyingGlass } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconMagnifyingGlass';
import { IconMoveFolder } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconMoveFolder';
import { IconPencil } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconPencil';
import { IconTrashCan } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconTrashCan';
import { IconEyeOpen } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconEyeOpen';
import { withAlpha } from '@stage-labs/kit/badge';
import { Button } from '@stage-labs/kit/react-native/button';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { useKitPalette } from '@stage-labs/kit/react-native/theme-context';
import { fontName } from '@stage-labs/kit/tokens';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ActivityProps } from '../activities/types';
import { ContextMenu, type MenuEntry } from '../components/ContextMenu';
import { Select } from '../components/Select';
import { HoverTip } from '../components/Tips';
import { ACTIVITY_CLOSE_SIZE, ACTIVITY_CLOSE_SPACE, ICON_SIZE } from '../ui';
import type { FileEntry, FolderEntry } from './engine';
import {
  COLUMN_WIDTHS,
  DRAG_TYPE,
  ConfirmSheet,
  FileCard,
  FileRow,
  FolderTile,
  MoveSheet,
  NameSheet,
  SkeletonGrid,
  type ItemHandlers,
} from './ExplorerParts';
import { formatBytes, limitText, type FileKind } from './model';
import { IconButton, ProgressBar, useFiles, Viewer } from './parts';
import { useRoomFilesContext } from './useRoomFiles';

type SortKey = 'date' | 'name' | 'size' | 'uploader';
type Filter = 'all' | FileKind;
type Dialog =
  | { kind: 'folder' }
  | { kind: 'rename'; key: string }
  | { kind: 'renameFolder'; key: string }
  | { kind: 'move'; keys: string[] }
  | { kind: 'delete'; keys: string[] };

const VIEW_KEY = 'playground.files.view';
const COLUMNS: { key: SortKey; label: string; width: number | null }[] = [
  { key: 'name', get label() { return translate('Name'); }, width: null },
  { key: 'uploader', get label() { return translate('Uploader'); }, width: COLUMN_WIDTHS.uploader },
  { key: 'date', get label() { return translate('Added'); }, width: COLUMN_WIDTHS.date },
  { key: 'size', get label() { return translate('Size'); }, width: COLUMN_WIDTHS.size },
];
const NOTHING: ReadonlySet<string> = new Set();
const NARROW_BELOW = 640;
const NOTICE_MS = 8000;
const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', get label() { return translate('All'); } },
  { value: 'image', get label() { return translate('Images'); } },
  { value: 'video', get label() { return translate('Videos'); } },
  { value: 'audio', get label() { return translate('Audio'); } },
  { value: 'document', get label() { return translate('Documents'); } },
  { value: 'other', get label() { return translate('Other'); } },
];
const SORTS: { value: SortKey; label: string }[] = [
  { value: 'date', get label() { return translate('Date'); } },
  { value: 'name', get label() { return translate('Name'); } },
  { value: 'size', get label() { return translate('Size'); } },
  { value: 'uploader', get label() { return translate('Uploader'); } },
];

function readView(): 'grid' | 'list' {
  try {
    return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'grid';
  } catch {
    return 'grid';
  }
}

function useWidth(): [React.RefCallback<HTMLDivElement>, number] {
  const [width, setWidth] = useState(0);
  const observer = useRef<ResizeObserver | null>(null);
  const ref = useCallback((element: HTMLDivElement | null) => {
    observer.current?.disconnect();
    if (!element) return;
    setWidth(element.clientWidth);
    observer.current = new ResizeObserver(([entry]) => {
      if (entry) setWidth(entry.contentRect.width);
    });
    observer.current.observe(element);
  }, []);
  return [ref, width];
}

function compare(sort: SortKey): (a: FileEntry, b: FileEntry) => number {
  if (sort === 'name') return (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
  if (sort === 'size') return (a, b) => a.size - b.size;
  if (sort === 'uploader') return (a, b) => a.who.name.localeCompare(b.who.name) || a.name.localeCompare(b.name);
  return (a, b) => a.at - b.at;
}

export default function Explorer({ compact: compactLayout }: ActivityProps): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  const { ensure } = useRoomFilesContext();
  const { engine, snap } = useFiles();
  const [rootRef, width] = useWidth();
  const [dir, setDir] = useState('');
  const [view, setView] = useState<'grid' | 'list'>(readView);
  const [sort, setSort] = useState<SortKey>('date');
  const [descending, setDescending] = useState(true);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [picked, setPicked] = useState<{ scope: string; keys: ReadonlySet<string> }>({ scope: '', keys: new Set() });
  const [anchor, setAnchor] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ point: { x: number; y: number }; entries: MenuEntry[] } | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [dropping, setDropping] = useState(false);
  const [dragging, setDragging] = useState<string[] | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  const [notices, setNotices] = useState<string[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const pickerRef = useRef<HTMLInputElement | null>(null);
  const dropDepth = useRef(0);
  const narrow = width > 0 && width < NARROW_BELOW;
  const compact = narrow || compactLayout;

  useEffect(() => {
    void ensure().catch((error: unknown) => {
      setLoadError(error instanceof Error ? error.message : translate('Files are not available right now.'));
    });
  }, [ensure]);

  useEffect(() => {
    try {
      localStorage.setItem(VIEW_KEY, view);
    } catch {
      return;
    }
  }, [view]);

  useEffect(() => {
    if (notices.length === 0) return;
    const timer = setTimeout(() => {
      setNotices([]);
    }, NOTICE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [notices]);

  const folderMap = useMemo(() => new Map(snap.folders.map((folder) => [folder.key, folder])), [snap.folders]);
  const currentDir = dir && folderMap.has(dir) ? dir : '';
  const searching = query.trim() !== '' || filter !== 'all';
  const scope = `${currentDir}|${searching ? 'search' : 'folder'}`;
  const selected = picked.scope === scope ? picked.keys : NOTHING;
  const setSelected = (update: ReadonlySet<string> | ((current: ReadonlySet<string>) => ReadonlySet<string>)): void => {
    setPicked((current) => {
      const base = current.scope === scope ? current.keys : NOTHING;
      return { scope, keys: typeof update === 'function' ? update(base) : update };
    });
  };

  const path = useMemo(() => {
    const crumbs: FolderEntry[] = [];
    let cursor = currentDir;
    while (cursor && crumbs.length <= 10) {
      const folder = folderMap.get(cursor);
      if (!folder) break;
      crumbs.unshift(folder);
      cursor = folder.parent;
    }
    return crumbs;
  }, [currentDir, folderMap]);

  const counts = useMemo(() => {
    const result = new Map<string, number>();
    for (const file of snap.files) if (file.dir) result.set(file.dir, (result.get(file.dir) ?? 0) + 1);
    for (const folder of snap.folders) if (folder.parent) result.set(folder.parent, (result.get(folder.parent) ?? 0) + 1);
    return result;
  }, [snap.files, snap.folders]);

  const needle = query.trim().toLowerCase();
  const shownFolders = useMemo(() => {
    const list = searching
      ? filter === 'all'
        ? snap.folders.filter((folder) => folder.name.toLowerCase().includes(needle))
        : []
      : snap.folders.filter((folder) => folder.parent === currentDir);
    return [...list].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  }, [snap.folders, searching, filter, needle, currentDir]);

  const shownFiles = useMemo(() => {
    const list = snap.files.filter((file) =>
      searching
        ? (filter === 'all' || file.kind === filter) && (!needle || file.name.toLowerCase().includes(needle))
        : file.dir === currentDir,
    );
    const order = compare(sort);
    return list.sort((a, b) => (descending ? -1 : 1) * order(a, b) || a.key.localeCompare(b.key));
  }, [snap.files, searching, filter, needle, currentDir, sort, descending]);

  const visibleKeys = useMemo(
    () => [...shownFolders.map((folder) => folder.key), ...shownFiles.map((file) => file.key)],
    [shownFolders, shownFiles],
  );
  const selection = visibleKeys.filter((key) => selected.has(key));
  const selectedFiles = selection.flatMap((key) => {
    const entry = snap.byKey.get(key);
    return entry ? [entry] : [];
  });
  const selectedFolders = selection.flatMap((key) => {
    const folder = folderMap.get(key);
    return folder ? [folder] : [];
  });

  const filesUnder = useCallback(
    (folderKeys: readonly string[]): FileEntry[] => {
      const inside = new Set(folderKeys);
      let grew = true;
      while (grew) {
        grew = false;
        for (const folder of snap.folders) {
          if (folder.parent && inside.has(folder.parent) && !inside.has(folder.key)) {
            inside.add(folder.key);
            grew = true;
          }
        }
      }
      return snap.files.filter((file) => file.dir && inside.has(file.dir));
    },
    [snap.files, snap.folders],
  );

  const upload = useCallback(
    (files: File[]): void => {
      if (files.length === 0) return;
      void ensure().then((ready) => {
        const errors = ready.upload(files, currentDir);
        if (errors.length > 0) setNotices(errors);
      });
    },
    [ensure, currentDir],
  );

  const toggle = (key: string): void => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
    setAnchor(key);
  };

  const activate = (key: string, event: React.MouseEvent, open: () => void): void => {
    if (event.shiftKey && anchor) {
      const from = visibleKeys.indexOf(anchor);
      const to = visibleKeys.indexOf(key);
      if (from >= 0 && to >= 0) {
        const range = visibleKeys.slice(Math.min(from, to), Math.max(from, to) + 1);
        setSelected((current) => new Set([...current, ...range]));
        return;
      }
    }
    if (event.metaKey || event.ctrlKey || selection.length > 0) {
      toggle(key);
      return;
    }
    open();
  };

  const startDrag = (key: string, event: React.DragEvent): void => {
    const keys = selected.has(key) ? selection : [key];
    const movable = keys.filter((candidate) => folderMap.has(candidate) || snap.byKey.get(candidate)?.recorded === true);
    if (movable.length === 0) {
      event.preventDefault();
      return;
    }
    event.dataTransfer.setData(DRAG_TYPE, JSON.stringify(movable));
    event.dataTransfer.effectAllowed = 'move';
    setDragging(movable);
  };

  const dropInto = (folder: string): void => {
    if (dragging && engine)
      engine.move(
        dragging.filter((key) => key !== folder),
        folder,
      );
    setDragging(null);
    setTarget(null);
  };

  const downloadEntries = (files: readonly FileEntry[]): void => {
    engine?.download(files.map((file) => file.key));
  };

  const selectEntry = (key: string): MenuEntry => ({
    label: selected.has(key) ? translate('Deselect') : translate('Select'),
    icon: IconCircleCheck,
    onPress: () => {
      toggle(key);
    },
  });

  const fileMenu = (entry: FileEntry): MenuEntry[] => {
    const entries: MenuEntry[] = [
      {
        label: translate('Open'),
        icon: IconEyeOpen,
        onPress: () => {
          setPreview(entry.key);
        },
      },
      selectEntry(entry.key),
      {
        label: translate('Download'),
        icon: IconArrowDown,
        onPress: () => {
          downloadEntries([entry]);
        },
      },
    ];
    if (entry.recorded) {
      entries.push({
        label: translate('Move to…'),
        icon: IconMoveFolder,
        onPress: () => {
          setDialog({ kind: 'move', keys: [entry.key] });
        },
      });
    }
    if (entry.mine) {
      entries.push(
        {
          label: translate('Rename'),
          icon: IconPencil,
          onPress: () => {
            setDialog({ kind: 'rename', key: entry.key });
          },
        },
        'separator',
        {
          label: translate('Delete'),
          icon: IconTrashCan,
          danger: true,
          onPress: () => {
            setDialog({ kind: 'delete', keys: [entry.key] });
          },
        },
      );
    }
    return entries;
  };

  const folderMenu = (folder: FolderEntry): MenuEntry[] => {
    const entries: MenuEntry[] = [
      {
        label: translate('Open'),
        icon: IconEyeOpen,
        onPress: () => {
          setDir(folder.key);
        },
      },
      selectEntry(folder.key),
      {
        label: translate('Download'),
        icon: IconArrowDown,
        onPress: () => {
          downloadEntries(filesUnder([folder.key]));
        },
      },
      {
        label: translate('Move to…'),
        icon: IconMoveFolder,
        onPress: () => {
          setDialog({ kind: 'move', keys: [folder.key] });
        },
      },
    ];
    if (folder.mine) {
      entries.push(
        {
          label: translate('Rename'),
          icon: IconPencil,
          onPress: () => {
            setDialog({ kind: 'renameFolder', key: folder.key });
          },
        },
        'separator',
        {
          label: translate('Delete'),
          icon: IconTrashCan,
          danger: true,
          onPress: () => {
            setDialog({ kind: 'delete', keys: [folder.key] });
          },
        },
      );
    }
    return entries;
  };

  const handlersFor = (key: string, open: () => void, entries: () => MenuEntry[], folder: boolean): ItemHandlers => ({
    selected: selected.has(key),
    selecting: selection.length > 0,
    dropTarget: target === key,
    onActivate: (event) => {
      activate(key, event, open);
    },
    onToggle: () => {
      toggle(key);
    },
    onMenu: (point) => {
      setMenu({ point, entries: entries() });
    },
    onDragStart: (event) => {
      startDrag(key, event);
    },
    onDragEnd: () => {
      setDragging(null);
      setTarget(null);
    },
    ...(folder
      ? {
          onDropFiles: () => {
            dropInto(key);
          },
          onDragTarget: (over: boolean) => {
            setTarget((current) => (over ? key : current === key ? null : current));
          },
        }
      : {}),
  });

  const ownSelection = selectedFiles.every((file) => file.mine) && selectedFolders.every((folder) => folder.mine);
  const moveBlocked = useMemo(() => {
    const blocked = new Set<string>();
    if (dialog?.kind !== 'move') return blocked;
    const moving = dialog.keys.filter((key) => folderMap.has(key));
    for (const key of moving) blocked.add(key);
    let grew = true;
    while (grew) {
      grew = false;
      for (const folder of snap.folders) {
        if (folder.parent && blocked.has(folder.parent) && !blocked.has(folder.key)) {
          blocked.add(folder.key);
          grew = true;
        }
      }
    }
    return blocked;
  }, [dialog, folderMap, snap.folders]);

  const previewEntry = preview ? (snap.byKey.get(preview) ?? null) : null;
  const ready = snap.ready && engine !== null;
  const empty = ready && shownFiles.length === 0 && shownFolders.length === 0;
  const dirName = path.at(-1)?.name ?? translate('Room files');

  const crumbDrop = (key: string): React.HTMLAttributes<HTMLButtonElement> => ({
    onDragOver: (event) => {
      if (!event.dataTransfer.types.includes(DRAG_TYPE)) return;
      event.preventDefault();
      setTarget(`crumb:${key}`);
    },
    onDragLeave: () => {
      setTarget((current) => (current === `crumb:${key}` ? null : current));
    },
    onDrop: (event) => {
      if (!event.dataTransfer.types.includes(DRAG_TYPE)) return;
      event.preventDefault();
      event.stopPropagation();
      dropInto(key);
    },
  });

  const searchBox = (
    <label
      style={{
        flex: 1,
        minWidth: 0,
        maxWidth: compact ? undefined : 320,
        height: 40,
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '0 8px 0 12px',
        borderRadius: 8,
        backgroundColor: palette.border,
        boxSizing: 'border-box',
      }}
    >
      <Glyph icon={IconMagnifyingGlass} size={ICON_SIZE} color={palette.sub} />
      <input
        type="search"
        className="pg-chat-input"
        aria-label={translate('Search files')}
        placeholder={translate('Search files')}
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') setQuery('');
          event.stopPropagation();
        }}
        style={{
          minHeight: 0,
          padding: 0,
          fontSize: 17,
          lineHeight: '22px',
          color: palette.link,
          fontFamily: fontName.sans,
          ['--pg-placeholder' as string]: palette.sub,
        }}
      />
      {query ? (
        <Button
          size="xs"
          variant="ghost"
          color="secondary"
          uniform
          pill
          accessibility={{ label: translate('Clear the search') }}
          onPress={() => {
            setQuery('');
          }}
        >
          <Glyph icon={IconCrossSmall} size={ICON_SIZE} color={palette.sub} />
        </Button>
      ) : null}
    </label>
  );

  const viewToggle = (
    <IconButton
      label={view === 'grid' ? translate('Show as a list') : translate('Show as a grid')}
      icon={view === 'grid' ? IconBulletList : IconLayoutGrid1}
      onPress={() => {
        setView(view === 'grid' ? 'list' : 'grid');
      }}
    />
  );

  const sortControls = (
    <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
      <Select
        label={translate('Sort by')}
        compact
        options={SORTS}
        value={sort}
        onChange={(value) => {
          const next = SORTS.find((option) => option.value === value)?.value ?? 'date';
          setSort(next);
          setDescending(next === 'date' || next === 'size');
        }}
      />
      <IconButton
        label={descending ? translate('Descending order') : translate('Ascending order')}
        icon={descending ? IconArrowDown : IconArrowUp}
        onPress={() => {
          setDescending(!descending);
        }}
      />
    </div>
  );

  const uploadButton = compact ? (
    <HoverTip label={translate('Upload files')}>
      <Button
        size="md"
        variant="primary"
        uniform
        pill
        accessibility={{ label: translate('Upload files') }}
        onPress={() => {
          pickerRef.current?.click();
        }}
      >
        <Glyph icon={IconFolderUpload} size={ICON_SIZE} color={palette.bg} />
      </Button>
    </HoverTip>
  ) : (
    <Button
      size="md"
      variant="primary"
      pill
      label={translate('Upload')}
      iconStart={<Glyph icon={IconFolderUpload} size={ICON_SIZE} color={palette.bg} />}
      accessibility={{ label: translate('Upload files') }}
      onPress={() => {
        pickerRef.current?.click();
      }}
    />
  );

  const newFolderButton = (
    <IconButton
      label={translate('New folder')}
      icon={IconFolderAddLeft}
      onPress={() => {
        setDialog({ kind: 'folder' });
      }}
    />
  );

  const breadcrumb = (
    <nav aria-label={translate('Folder path')} style={{ display: 'flex', alignItems: 'center', gap: 2, minWidth: 0, flex: 1, overflowX: 'auto' }}>
      {searching ? (
        <span style={{ fontFamily: fontName.head, fontSize: 18, color: palette.link, whiteSpace: 'nowrap', padding: '4px 8px' }}>
          {shownFiles.length + shownFolders.length} {shownFiles.length + shownFolders.length === 1 ? 'result' : 'results'} {translate('in all folders')}
        </span>
      ) : (
        [{ key: '', name: translate('Room files') }, ...path].map((crumb, index, all) => {
          const last = index === all.length - 1;
          return (
            <span
              key={crumb.key || 'root'}
              style={{ display: 'flex', alignItems: 'center', gap: 2, minWidth: 0, flex: last ? '0 1 auto' : 'none' }}
            >
              {index > 0 ? <Glyph icon={IconChevronRightSmall} size={ICON_SIZE} color={palette.sub} /> : null}
              <button
                type="button"
                aria-current={last ? 'page' : undefined}
                onClick={() => {
                  setDir(crumb.key);
                }}
                {...crumbDrop(crumb.key)}
                style={{
                  maxWidth: 220,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  padding: '4px 8px',
                  borderRadius: 8,
                  border: `1px solid ${target === `crumb:${crumb.key}` ? palette.link : 'transparent'}`,
                  background: target === `crumb:${crumb.key}` ? withAlpha(palette.link, 0.08) : 'none',
                  cursor: 'pointer',
                  fontFamily: fontName.head,
                  fontSize: 18,
                  color: last ? palette.link : palette.sub,
                }}
              >
                {crumb.name}
              </button>
            </span>
          );
        })
      )}
    </nav>
  );

  const filterChips = (
    <div role="group" aria-label={translate('File type')} style={{ display: 'flex', flexWrap: narrow ? 'wrap' : 'nowrap', gap: 4, overflowX: 'auto', flex: 'none', maxWidth: '100%' }}>
      {FILTERS.map((option) => (
        <Button
          key={option.value}
          size="sm"
          variant={filter === option.value ? 'primary' : 'ghost'}
          color={filter === option.value ? undefined : 'secondary'}
          pill
          style={{ paddingHorizontal: 12 }}
          label={option.label}
          accessibility={{ label: option.label, description: filter === option.value ? translate('Selected') : undefined }}
          onPress={() => {
            setFilter(option.value);
          }}
        />
      ))}
    </div>
  );

  let content: React.ReactNode;
  if (loadError) {
    content = <EmptyState title={translate('Files are not available')} detail={loadError} />;
  } else if (!ready) {
    content = <SkeletonGrid list={view === 'list'} />;
  } else if (empty) {
    content = searching ? (
      <EmptyState title={needle ? translate('No files match “{0}”', query.trim()) : translate('No files of this type')} detail={translate('Try another search or type.')} />
    ) : currentDir ? (
      <EmptyState title={translate('This folder is empty')} detail={translate('Upload files or drop them here, or drag files onto this folder.')} />
    ) : (
      <EmptyState
        title={translate('No files yet')}
        detail={translate('Upload files or drop them here. Files shared in the chat and photos added to the Playground show up here too. {0}', limitText())}
      >
        <Button
          size="md"
          variant="primary"
          pill
          label={translate('Upload files')}
          onPress={() => {
            pickerRef.current?.click();
          }}
        />
      </EmptyState>
    );
  } else {
    const folderItems = shownFolders.map((folder) => (
      <FolderTile
        key={folder.key}
        folder={folder}
        count={counts.get(folder.key) ?? 0}
        row={view === 'list'}
        handlers={handlersFor(
          folder.key,
          () => {
            setQuery('');
            setFilter('all');
            setDir(folder.key);
          },
          () => folderMenu(folder),
          true,
        )}
      />
    ));
    const fileItems = shownFiles.map((entry) => {
      const handlers = handlersFor(
        entry.key,
        () => {
          setPreview(entry.key);
        },
        () => fileMenu(entry),
        false,
      );
      return view === 'grid' ? (
        <FileCard key={entry.key} entry={entry} handlers={handlers} />
      ) : (
        <FileRow key={entry.key} entry={entry} handlers={handlers} compact={compact} />
      );
    });
    content =
      view === 'grid' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {folderItems.length > 0 ? (
            <div
              role="list"
              aria-label={translate('Folders')}
              style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fill, minmax(${compact ? 240 : 200}px, 1fr))`, gap: 10 }}
            >
              {folderItems}
            </div>
          ) : null}
          {fileItems.length > 0 ? (
            <div
              role="list"
              aria-label={translate('Files')}
              style={{
                display: 'grid',
                gridTemplateColumns: compact ? 'repeat(2, minmax(0, 1fr))' : 'repeat(auto-fill, minmax(176px, 1fr))',
                gap: compact ? 8 : 12,
              }}
            >
              {fileItems}
            </div>
          ) : null}
        </div>
      ) : (
        <div role="list" aria-label={translate('Files')} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {compact ? null : (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                padding: '0 4px 6px 10px',
                marginBottom: 4,
                borderBottom: `1px solid ${palette.border}`,
              }}
            >
              <span style={{ width: 32, flex: 'none' }} />
              {COLUMNS.map((column) => (
                <button
                  key={column.key}
                  type="button"
                  aria-label={translate('Sort by {0}', column.label)}
                  onClick={() => {
                    if (sort === column.key) setDescending(!descending);
                    else {
                      setSort(column.key);
                      setDescending(column.key === 'date' || column.key === 'size');
                    }
                  }}
                  style={{
                    ...(column.width === null ? { flex: 1, minWidth: 0 } : { width: column.width, flex: 'none' }),
                    padding: 0,
                    border: 'none',
                    background: 'none',
                    cursor: 'pointer',
                    textAlign: column.key === 'size' ? 'right' : 'left',
                    fontFamily: fontName.sans,
                    fontSize: 13,
                    color: sort === column.key ? palette.link : palette.sub,
                  }}
                >
                  {column.label}
                  {sort === column.key ? (descending ? ' ↓' : ' ↑') : ''}
                </button>
              ))}
              <span style={{ width: 32, flex: 'none' }} />
            </div>
          )}
          {folderItems}
          {fileItems}
        </div>
      );
  }

  const dialogView = (() => {
    if (!dialog || !engine) return null;
    if (dialog.kind === 'folder') {
      return (
        <NameSheet
          title={translate('New folder')}
          label={translate('Folder name')}
          initial=""
          action={translate('Create')}
          onSubmit={(name) => {
            if (!engine.createFolder(name, currentDir)) setNotices([translate('This room already has 100 folders.')]);
          }}
          onClose={() => {
            setDialog(null);
          }}
        />
      );
    }
    if (dialog.kind === 'rename' || dialog.kind === 'renameFolder') {
      const name = dialog.kind === 'rename' ? snap.byKey.get(dialog.key)?.name : folderMap.get(dialog.key)?.name;
      return (
        <NameSheet
          title={dialog.kind === 'rename' ? translate('Rename file') : translate('Rename folder')}
          label={translate('Name')}
          initial={name ?? ''}
          action={translate('Rename')}
          onSubmit={(next) => {
            if (dialog.kind === 'rename') engine.rename(dialog.key, next);
            else engine.renameFolder(dialog.key, next);
          }}
          onClose={() => {
            setDialog(null);
          }}
        />
      );
    }
    if (dialog.kind === 'move') {
      return (
        <MoveSheet
          folders={snap.folders}
          blocked={moveBlocked}
          onMove={(folder) => {
            engine.move(dialog.keys, folder);
            setSelected(new Set());
          }}
          onClose={() => {
            setDialog(null);
          }}
        />
      );
    }
    const files = dialog.keys.filter((key) => snap.byKey.has(key));
    const folders = dialog.keys.filter((key) => folderMap.has(key));
    const single =
      dialog.keys.length === 1 ? (snap.byKey.get(dialog.keys[0] ?? '')?.name ?? folderMap.get(dialog.keys[0] ?? '')?.name) : undefined;
    const playground = files.some((key) => snap.byKey.get(key)?.asset);
    return (
      <ConfirmSheet
        title={single ? translate('Delete {0}?', single) : translate('Delete {0} items?', dialog.keys.length)}
        detail={[
          folders.length > 0 ? translate('Files inside deleted folders move up one level.') : '',
          files.length > 0 ? translate('Deleted files are removed for everyone in the room.') : '',
          playground ? translate('Photos are removed from the Playground too.') : '',
        ]
          .filter(Boolean)
          .join(' ')}
        action={translate('Delete')}
        onConfirm={() => {
          engine.remove(files);
          for (const key of folders) engine.removeFolder(key);
          setSelected(new Set());
        }}
        onClose={() => {
          setDialog(null);
        }}
      />
    );
  })();

  return (
    <div
      ref={rootRef}
      role="application"
      aria-label={translate('File explorer')}
      style={{
        position: 'absolute',
        inset: 0,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        backgroundColor: palette.bg,
        fontFamily: fontName.sans,
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && selection.length > 0) setSelected(new Set());
        const typing = event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement;
        if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'a' && !typing) {
          event.preventDefault();
          setSelected(new Set(visibleKeys));
        }
      }}
      onDragEnter={(event) => {
        if (!event.dataTransfer.types.includes('Files') || event.dataTransfer.types.includes(DRAG_TYPE)) return;
        event.preventDefault();
        dropDepth.current += 1;
        setDropping(true);
      }}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes('Files') || event.dataTransfer.types.includes(DRAG_TYPE)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
      }}
      onDragLeave={(event) => {
        if (!event.dataTransfer.types.includes('Files') || event.dataTransfer.types.includes(DRAG_TYPE)) return;
        dropDepth.current = Math.max(0, dropDepth.current - 1);
        if (dropDepth.current === 0) setDropping(false);
      }}
      onDrop={(event) => {
        if (!event.dataTransfer.types.includes('Files') || event.dataTransfer.types.includes(DRAG_TYPE)) return;
        event.preventDefault();
        event.stopPropagation();
        dropDepth.current = 0;
        setDropping(false);
        upload([...event.dataTransfer.files]);
      }}
    >
      <div
        style={{ flex: 'none', display: 'flex', flexDirection: 'column', gap: 10, padding: compact ? '64px 12px 8px' : '16px 20px 8px' }}
      >
        {compact ? (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              {searchBox}
              {newFolderButton}
              {uploadButton}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 0 }}>
              {breadcrumb}
              {sortControls}
              {viewToggle}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4, justifyContent: 'space-between' }}>{filterChips}</div>
          </>
        ) : (
          <>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                paddingRight: ACTIVITY_CLOSE_SPACE - 20,
                justifyContent: 'flex-end',
                minHeight: ACTIVITY_CLOSE_SIZE,
              }}
            >
              {searchBox}
              {sortControls}
              {viewToggle}
              {newFolderButton}
              {uploadButton}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', minWidth: 0 }}>
              {breadcrumb}
              {filterChips}
            </div>
          </>
        )}
      </div>
      {selection.length > 0 ? (
        <div
          role="toolbar"
          aria-label={translate('Selected files')}
          style={{
            flex: 'none',
            display: 'flex',
            alignItems: 'center',
            gap: 4,
            margin: compact ? '0 12px 8px' : '0 20px 8px',
            padding: '4px 4px 4px 14px',
            borderRadius: 999,
            backgroundColor: withAlpha(palette.link, 0.06),
          }}
        >
          <span style={{ flex: 1, fontFamily: fontName.head, fontSize: 15, color: palette.link }}>{selection.length} {translate('selected')}</span>
          <IconButton
            label={translate('Download selected')}
            icon={IconArrowDown}
            onPress={() => {
              downloadEntries([...selectedFiles, ...filesUnder(selectedFolders.map((folder) => folder.key))]);
            }}
          />
          <IconButton
            label={translate('Move selected')}
            icon={IconMoveFolder}
            disabled={selectedFiles.some((file) => !file.recorded)}
            onPress={() => {
              setDialog({ kind: 'move', keys: selection });
            }}
          />
          {ownSelection ? (
            <IconButton
              label={translate('Delete selected')}
              icon={IconTrashCan}
              color={palette.danger}
              onPress={() => {
                setDialog({ kind: 'delete', keys: selection });
              }}
            />
          ) : null}
          <IconButton
            label={translate('Clear the selection')}
            icon={IconCrossSmall}
            onPress={() => {
              setSelected(new Set());
            }}
          />
        </div>
      ) : null}
      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: compact ? '4px 12px 96px' : '4px 20px 96px' }}>{content}</div>
      {snap.uploads.length > 0 ? <UploadTray /> : null}
      {notices.length > 0 ? (
        <div
          role="alert"
          style={{
            position: 'absolute',
            left: '50%',
            bottom: 16,
            transform: 'translateX(-50%)',
            zIndex: 30,
            display: 'flex',
            alignItems: 'flex-start',
            gap: 8,
            maxWidth: 'calc(100% - 32px)',
            padding: '10px 6px 10px 16px',
            borderRadius: 16,
            backgroundColor: palette.bg,
            border: `1px solid ${palette.danger}`,
          }}
        >
          <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            {notices.map((notice) => (
              <span key={notice} style={{ fontFamily: fontName.sans, fontSize: 15, color: palette.link }}>
                {notice}
              </span>
            ))}
          </span>
          <IconButton
            label={translate('Dismiss')}
            icon={IconCrossSmall}
            onPress={() => {
              setNotices([]);
            }}
          />
        </div>
      ) : null}
      {dropping ? (
        <div
          aria-hidden
          style={{
            position: 'absolute',
            inset: 8,
            zIndex: 40,
            pointerEvents: 'none',
            borderRadius: 16,
            border: `2px dashed ${palette.link}`,
            backgroundColor: withAlpha(palette.bg, 0.92),
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
          }}
        >
          <Glyph icon={IconFolderUpload} size={ICON_SIZE} color={palette.link} />
          <span style={{ fontFamily: fontName.head, fontSize: 20, color: palette.link }}>{translate('Drop to upload to')} {dirName}</span>
          <span style={{ fontFamily: fontName.sans, fontSize: 15, color: palette.sub }}>{limitText()}</span>
        </div>
      ) : null}
      {previewEntry ? (
        <Viewer
          entry={previewEntry}
          list={shownFiles}
          onPick={(entry) => {
            setPreview(entry.key);
          }}
          onClose={() => {
            setPreview(null);
          }}
          actions={
            previewEntry.mine ? (
              <>
                <IconButton
                  label={translate('Rename')}
                  icon={IconPencil}
                  onPress={() => {
                    setDialog({ kind: 'rename', key: previewEntry.key });
                  }}
                />
                <IconButton
                  label={translate('Delete')}
                  icon={IconTrashCan}
                  onPress={() => {
                    setPreview(null);
                    setDialog({ kind: 'delete', keys: [previewEntry.key] });
                  }}
                />
              </>
            ) : null
          }
        />
      ) : null}
      {menu ? (
        <ContextMenu
          point={menu.point}
          entries={menu.entries}
          onClose={() => {
            setMenu(null);
          }}
        />
      ) : null}
      {dialogView}
      <input
        ref={pickerRef}
        type="file"
        multiple
        hidden
        aria-label={translate('Choose files to upload')}
        onChange={(event) => {
          upload([...(event.target.files ?? [])]);
          event.target.value = '';
        }}
      />
    </div>
  );
}

function EmptyState({ title, detail, children }: { title: string; detail: string; children?: React.ReactNode }): React.ReactElement {
  const palette = useKitPalette();
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, padding: '64px 16px', textAlign: 'center' }}>
      <span style={{ fontFamily: fontName.head, fontSize: 20, color: palette.link }}>{title}</span>
      <span style={{ maxWidth: 420, fontFamily: fontName.sans, fontSize: 16, lineHeight: '22px', color: palette.sub }}>{detail}</span>
      {children}
    </div>
  );
}

function UploadTray(): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  const { engine, snap } = useFiles();
  return (
    <div
      role="status"
      aria-label={translate('Uploads')}
      style={{
        position: 'absolute',
        right: 16,
        bottom: 16,
        zIndex: 30,
        width: 300,
        maxWidth: 'calc(100% - 32px)',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        padding: 14,
        borderRadius: 16,
        backgroundColor: palette.bg,
        border: `1px solid ${palette.border}`,
      }}
    >
      {snap.uploads.map((upload) => (
        <div key={upload.id} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span
              style={{
                flex: 1,
                minWidth: 0,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                fontFamily: fontName.sans,
                fontSize: 15,
                color: palette.link,
              }}
            >
              {upload.name}
            </span>
            <span style={{ fontFamily: fontName.sans, fontSize: 13, color: palette.sub }}>
              {upload.error ? '' : formatBytes(upload.size)}
            </span>
            {upload.error ? (
              <IconButton
                label={translate('Dismiss {0}', upload.name)}
                icon={IconCrossSmall}
                onPress={() => {
                  engine?.dismissUpload(upload.id);
                }}
              />
            ) : null}
          </div>
          {upload.error ? (
            <span style={{ fontFamily: fontName.sans, fontSize: 13, color: palette.danger }}>{upload.error}</span>
          ) : (
            <ProgressBar value={upload.progress} />
          )}
        </div>
      ))}
    </div>
  );
}
