import { IconCrossSmall } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCrossSmall';
import { Button } from '@stage-labs/kit/react-native/button';
import { Glyph as KitGlyph } from '@stage-labs/kit/react-native/glyph';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { ICON_SIZE } from '../../ui';
import { createStore, useStore, type Store } from '../core/store';
import type { HudSlotProps } from '../core/types';
import { HUD_FONT, HUD_HEAD, useHudLook } from '../ui/styles';

export type Glyph =
  'pistol' | 'smg' | 'rifle' | 'shotgun' | 'sniper' | 'grenade' | 'launcher' | 'bat' | 'armor' | 'ammo' | 'mustache' | 'beard' | 'razor';

export interface MenuRow {
  id: string;
  label: string;
  detail: string;
  price: number | null;
  action: string;
  photo?: string;
  glyph?: Glyph;
  swatch?: string;
  disabled: boolean;
  danger?: boolean;
}

export interface MenuView {
  open: boolean;
  title: string;
  subtitle: string;
  rows: MenuRow[];
  selected: number;
  note: string | null;
  noteTone: 'good' | 'bad';
}

export interface FadeView {
  opacity: number;
  ms: number;
  label: string | null;
}

export interface TaskView {
  title: string;
  detail: string;
  seconds: number | null;
  progress: number | null;
  tone: 'job' | 'boost' | 'heist';
}

export interface InteriorStores {
  menu: Store<MenuView>;
  fade: Store<FadeView>;
  tasks: Store<TaskView[]>;
}

export function createInteriorStores(): InteriorStores {
  return {
    menu: createStore<MenuView>({ open: false, title: '', subtitle: '', rows: [], selected: 0, note: null, noteTone: 'bad' }),
    fade: createStore<FadeView>({ opacity: 0, ms: 0, label: null }),
    tasks: createStore<TaskView[]>([]),
  };
}

const GLYPHS: Record<Glyph, string> = {
  pistol: 'M14 22h34v7H33l-3 3h-6l-5 16h-9l4-17h-1zM47 23h3v4h-3z',
  smg: 'M8 22h6v12H8zM14 25h8v3h-8zM22 21h26v9H22zM48 23h8v4h-8zM30 30h5l2 14h-5zM40 30h4l-1 9h-4z',
  rifle: 'M4 23l12-2v9l-12 4zM16 22h26v8H16zM42 24h18v3H42zM22 30h5l2 10h-5zM31 30h5l4 13h-6zM24 18h10v4H24z',
  shotgun: 'M3 26l14-5h6v9l-6 2-13 5zM23 22h14v7H23zM37 22h24v3H37zM38 26h14v3H38z',
  sniper: 'M3 25l10-3 12 3h6v7H17l-4 8H8l-1-7H3zM31 25h30v3H31zM24 15h22v5H24zM20 16h4v3h-4zM46 15l4-2v8l-4-2zM34 20h3v5h-3z',
  grenade:
    'M32 22c8 0 12 7 12 15s-5 15-12 15-12-7-12-15 4-15 12-15zM28 14h8v8h-8zM36 16l7 3-1 3-7-3zM22 13a4 4 0 1 1 6 3l-2-2a2 2 0 1 0-3-1z',
  launcher: 'M2 22l6 3v6l-6 3zM8 25h44v7H8zM24 22h14v12H24zM52 23h4v11h-4zM56 22l8 6-8 6zM28 34h4l-1 8h-4zM40 32h4l-1 7h-4z',
  bat: 'M10 50l30-22 14-10 4 5-12 12-30 19zM7 49l4-2 2 5-4 1z',
  armor: 'M20 12h8l4 6 4-6h8l6 8v30c0 3-2 5-5 5H19c-3 0-5-2-5-5V20zM24 30h16v4H24zM24 38h16v4H24z',
  ammo: 'M14 20h7v28h-7zM14 20l3.5-7 3.5 7zM28 20h7v28h-7zM28 20l3.5-7 3.5 7zM42 20h7v28h-7zM42 20l3.5-7 3.5 7z',
  mustache: 'M32 30c4-6 12-9 18-5 4 3 7 2 9-2 1 8-5 14-13 13-6 0-10-3-14-6-4 3-8 6-14 6-8 1-14-5-13-13 2 4 5 5 9 2 6-4 14-1 18 5z',
  beard:
    'M8 14c2 14 6 26 14 34 4 4 8 6 10 6s6-2 10-6c8-8 12-20 14-34-4 6-8 10-12 11-4-4-8-5-12-5s-8 1-12 5c-4-1-8-5-12-11zM24 36c3 2 6 3 8 3s5-1 8-3c-1 4-4 6-8 6s-7-2-8-6z',
  razor: 'M10 40l26-26 6 6-26 26zM36 14l6-6 8 8-6 6zM16 46l-4 8 8-4z',
};

function Thumb({ row, dark }: { row: MenuRow; dark: string }): React.ReactElement {
  const [loaded, setLoaded] = useState(false);
  const tile: CSSProperties = {
    width: 48,
    height: 48,
    borderRadius: 12,
    flex: 'none',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    position: 'relative',
  };
  if (row.swatch) {
    return (
      <div style={{ ...tile, backgroundColor: '#1d1f24' }}>
        <span
          style={{ width: 28, height: 28, borderRadius: 999, backgroundColor: row.swatch, border: '2px solid rgba(255, 255, 255, 0.85)' }}
        />
      </div>
    );
  }
  if (row.glyph) {
    return (
      <div style={{ ...tile, backgroundColor: '#1d1f24' }}>
        <svg width={40} height={40} viewBox="0 0 64 64" aria-hidden>
          <path d={GLYPHS[row.glyph]} fill="#f4f1ea" fillRule="evenodd" />
        </svg>
      </div>
    );
  }
  return (
    <div style={{ ...tile, backgroundColor: dark }}>
      {loaded ? null : <div className="pg-skeleton" style={{ position: 'absolute', inset: 6, borderRadius: 8 }} />}
      {row.photo ? (
        <img
          src={`./city/interiors/thumbs/${row.photo}.webp`}
          alt=""
          width={48}
          height={48}
          onLoad={() => {
            setLoaded(true);
          }}
          style={{ width: 48, height: 48, objectFit: 'contain', opacity: loaded ? 1 : 0 }}
        />
      ) : null}
    </div>
  );
}

function money(value: number): string {
  return `$${Math.round(value).toLocaleString('en-US')}`;
}

export function createMenuPanel(
  stores: InteriorStores,
  actions: { choose: (index: number) => void; select: (index: number) => void; close: () => void },
): (props: HudSlotProps) => React.ReactElement | null {
  return function InteriorMenu({ ctx, compact }: HudSlotProps): React.ReactElement | null {
    const look = useHudLook();
    const menu = useStore(stores.menu);
    const cash = useStore(ctx.economy.store, (state) => state.cash);
    const listRef = useRef<HTMLDivElement | null>(null);
    useEffect(() => {
      const list = listRef.current;
      const row = list?.children.item(menu.selected) as HTMLElement | null | undefined;
      row?.scrollIntoView({ block: 'nearest' });
    }, [menu.selected]);
    if (!menu.open) return null;
    const { palette } = look;
    const panel: CSSProperties = compact
      ? { position: 'absolute', left: 12, right: 12, bottom: 12, maxHeight: '64%' }
      : { position: 'absolute', left: 24, top: '50%', transform: 'translateY(-50%)', width: 380, maxHeight: 'calc(100% - 160px)' };
    return (
      <div style={{ position: 'absolute', inset: 0, zIndex: 3, pointerEvents: 'none' }}>
        <div
          role="dialog"
          aria-label={menu.title}
          style={{
            ...panel,
            pointerEvents: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
            padding: compact ? 14 : 18,
            borderRadius: 20,
            backgroundColor: palette.bg,
            border: `1px solid ${palette.border}`,
            boxSizing: 'border-box',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
            <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
              <span style={{ fontFamily: HUD_HEAD, fontSize: 20, color: palette.link }}>{menu.title}</span>
              <span style={{ fontFamily: HUD_FONT, fontSize: 14, color: palette.sub }}>{menu.subtitle}</span>
            </div>
            <span
              style={{
                fontFamily: HUD_HEAD,
                fontSize: 15,
                color: palette.link,
                backgroundColor: palette.inputBg,
                borderRadius: 999,
                padding: '6px 12px',
                whiteSpace: 'nowrap',
              }}
            >
              {money(cash)}
            </span>
            <Button
              size="sm"
              variant="ghost"
              color="secondary"
              uniform
              pill
              accessibility={{ label: `Close ${menu.title}` }}
              onPress={actions.close}
            >
              <KitGlyph icon={IconCrossSmall} size={ICON_SIZE} color={palette.link} />
            </Button>
          </div>
          <div
            ref={listRef}
            role="listbox"
            aria-label={`${menu.title} items`}
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
              overflowY: 'auto',
              minHeight: 0,
              margin: '0 -6px',
              padding: '0 6px',
            }}
          >
            {menu.rows.map((row, index) => {
              const active = index === menu.selected;
              return (
                <button
                  key={row.id}
                  type="button"
                  role="option"
                  aria-selected={active}
                  aria-label={`${row.label}${row.price !== null ? `, ${money(row.price)}` : ''}`}
                  aria-disabled={row.disabled}
                  onPointerEnter={(event) => {
                    if (event.pointerType === 'mouse') actions.select(index);
                  }}
                  onClick={() => {
                    actions.choose(index);
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    padding: 8,
                    borderRadius: 14,
                    border: 'none',
                    textAlign: 'left',
                    cursor: row.disabled ? 'default' : 'pointer',
                    backgroundColor: active ? palette.inputBg : 'transparent',
                    opacity: row.disabled ? 0.5 : 1,
                    flex: 'none',
                  }}
                >
                  <Thumb row={row} dark={palette.inputBg} />
                  <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <span style={{ fontFamily: HUD_HEAD, fontSize: 16, color: row.danger ? '#e5484d' : palette.link }}>{row.label}</span>
                    <span
                      style={{
                        fontFamily: HUD_FONT,
                        fontSize: 13,
                        color: palette.sub,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {row.detail}
                    </span>
                  </span>
                  <span
                    style={{
                      fontFamily: HUD_HEAD,
                      fontSize: 14,
                      padding: '6px 12px',
                      borderRadius: 999,
                      whiteSpace: 'nowrap',
                      backgroundColor: row.disabled ? 'transparent' : row.danger ? '#e5484d' : active ? palette.link : palette.inputBg,
                      color: row.disabled ? palette.sub : row.danger || active ? palette.bg : palette.link,
                    }}
                  >
                    {row.price !== null && !row.disabled ? `${row.action} ${money(row.price)}` : row.action}
                  </span>
                </button>
              );
            })}
          </div>
          {menu.note ? (
            <span role="status" style={{ fontFamily: HUD_FONT, fontSize: 14, color: menu.noteTone === 'good' ? '#30a46c' : '#e5484d' }}>
              {menu.note}
            </span>
          ) : null}
          {compact ? null : (
            <span style={{ fontFamily: HUD_FONT, fontSize: 12, color: palette.sub }}>
              W S or wheel to choose · Click or Enter to buy · E to close
            </span>
          )}
        </div>
      </div>
    );
  };
}

export function createFadeLayer(stores: InteriorStores): (props: HudSlotProps) => React.ReactElement {
  return function InteriorFade(): React.ReactElement {
    const fade = useStore(stores.fade);
    return (
      <div
        aria-hidden={fade.opacity < 0.5}
        style={{
          position: 'absolute',
          inset: 0,
          zIndex: 4,
          backgroundColor: '#050506',
          opacity: fade.opacity,
          transition: `opacity ${fade.ms}ms ease`,
          pointerEvents: 'none',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {fade.label && fade.opacity > 0.5 ? (
          <span style={{ fontFamily: HUD_HEAD, fontSize: 22, color: 'rgba(255,255,255,0.86)', letterSpacing: 0.3 }}>{fade.label}</span>
        ) : null}
      </div>
    );
  };
}

function clock(seconds: number): string {
  const whole = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(whole / 60)}:${(whole % 60).toString().padStart(2, '0')}`;
}

export function createTaskList(stores: InteriorStores): (props: HudSlotProps) => React.ReactElement | null {
  return function InteriorTasks({ compact }: HudSlotProps): React.ReactElement | null {
    const look = useHudLook();
    const tasks = useStore(stores.tasks);
    if (tasks.length === 0) return null;
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
        {tasks.map((task) => (
          <div
            key={`${task.tone}:${task.title}`}
            role="status"
            style={{
              ...look.glass,
              padding: compact ? '6px 12px' : '8px 14px',
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
              minWidth: compact ? 180 : 220,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
              <span style={{ fontFamily: HUD_HEAD, fontSize: compact ? 14 : 15, flex: 1 }}>{task.title}</span>
              {task.seconds !== null ? (
                <span style={{ fontFamily: HUD_HEAD, fontSize: compact ? 14 : 15, color: task.seconds < 10 ? '#ff8a8f' : '#ffffff' }}>
                  {clock(task.seconds)}
                </span>
              ) : null}
            </div>
            <span style={{ fontFamily: HUD_FONT, fontSize: 13, opacity: 0.8 }}>{task.detail}</span>
            {task.progress !== null ? (
              <div style={{ height: 6, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.18)', overflow: 'hidden' }}>
                <div
                  style={{
                    width: `${Math.round(task.progress * 100)}%`,
                    height: '100%',
                    borderRadius: 999,
                    backgroundColor: task.tone === 'heist' ? '#ffb000' : '#8ef0a8',
                    transition: 'width 240ms linear',
                  }}
                />
              </div>
            ) : null}
          </div>
        ))}
      </div>
    );
  };
}
