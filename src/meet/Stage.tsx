import { translate, useLanguage } from '../language';
import { memo, useEffect, useRef, useState } from 'react';
import { ParticipantTile, ScreenTile, type TileEffects } from './ParticipantTile';
import type { Participant, ScreenShare } from './types';

const GAP = 10;
const ASPECT = 16 / 9;
const SIDE_STRIP_WIDTH = 232;
const STRIP_TILE_HEIGHT = 96;

export function useElementSize<T extends HTMLElement>(): [React.RefObject<T | null>, { width: number; height: number }] {
  const ref = useRef<T | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = (): void => {
      setSize({ width: element.clientWidth, height: element.clientHeight });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, []);
  return [ref, size];
}

function fillGrid(count: number, width: number, height: number): { tileWidth: number; tileHeight: number } {
  let best = { tileWidth: 0, tileHeight: 0, miss: Infinity };
  for (let columns = 1; columns <= Math.max(1, count); columns++) {
    const rows = Math.ceil(count / columns);
    const tileWidth = Math.floor((width - GAP * (columns - 1)) / columns);
    const tileHeight = Math.floor((height - GAP * (rows - 1)) / rows);
    const miss = Math.abs(Math.log(tileWidth / Math.max(1, tileHeight) / 0.9));
    if (tileWidth > 0 && tileHeight > 0 && miss < best.miss) best = { tileWidth, tileHeight, miss };
  }
  return best;
}

function bestGrid(count: number, width: number, height: number): { tileWidth: number; tileHeight: number } {
  if (width > 0 && width < height) return fillGrid(count, width, height);
  let best = { tileWidth: 0, tileHeight: 0 };
  for (let columns = 1; columns <= Math.max(1, count); columns++) {
    const rows = Math.ceil(count / columns);
    const fitWidth = (width - GAP * (columns - 1)) / columns;
    const fitHeight = (height - GAP * (rows - 1)) / rows;
    const tileWidth = Math.floor(Math.min(fitWidth, fitHeight * ASPECT));
    if (tileWidth > best.tileWidth) best = { tileWidth, tileHeight: Math.floor(tileWidth / ASPECT) };
  }
  return best;
}

interface TilesProps {
  participants: Participant[];
  screens: ScreenShare[];
  speaking: ReadonlySet<string>;
  effects?: TileEffects;
}

export type LayoutMode = 'auto' | 'tiled' | 'spotlight' | 'sidebar';

export interface LayoutSettings {
  mode: LayoutMode;
  hideNoVideo: boolean;
  stripWithActivities: boolean;
}

export const DEFAULT_LAYOUT: LayoutSettings = { mode: 'auto', hideNoVideo: false, stripWithActivities: true };

export interface ConferenceGridProps extends TilesProps {
  layout: LayoutSettings;
  featuredId: string | null;
  pinnedId: string | null;
  onTogglePin: (id: string) => void;
}

export const ConferenceGrid = memo(function ConferenceGrid({
  participants,
  screens,
  speaking,
  layout,
  featuredId,
  pinnedId,
  onTogglePin,
  effects,
}: ConferenceGridProps): React.ReactElement {
  useLanguage();
  const [ref, size] = useElementSize<HTMLDivElement>();
  const shown = layout.hideNoVideo ? participants.filter((person) => person.isMe || person.camOn) : participants;
  const [firstScreen] = screens;
  const featuredPerson =
    shown.find((person) => person.id === (pinnedId ?? featuredId)) ?? shown.find((person) => !person.isMe) ?? shown[0] ?? null;
  const mode: LayoutMode = layout.mode === 'auto' ? (firstScreen || pinnedId ? 'sidebar' : 'tiled') : layout.mode;
  const wide = size.width >= 760;
  const tile = (person: Participant, compact = false): React.ReactElement => (
    <ParticipantTile
      participant={person}
      speaking={speaking.has(person.id)}
      compact={compact}
      pinned={pinnedId === person.id}
      onTogglePin={onTogglePin}
      effects={effects}
    />
  );

  let content: React.ReactElement;
  if (mode === 'tiled') {
    const cells = screens.length + shown.length;
    const grid = bestGrid(cells, size.width, size.height);
    const cellStyle = { width: grid.tileWidth, height: grid.tileHeight, flex: 'none' } as const;
    content = (
      <div
        aria-label={translate('Everyone in the room')}
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          flexWrap: 'wrap',
          alignContent: 'center',
          justifyContent: 'center',
          gap: GAP,
        }}
      >
        {size.width > 0 ? (
          <>
            {screens.map((screen) => (
              <div key={screen.id} style={cellStyle}>
                <ScreenTile screen={screen} />
              </div>
            ))}
            {shown.map((person) => (
              <div key={person.id} style={cellStyle}>
                {tile(person, grid.tileWidth < 260)}
              </div>
            ))}
          </>
        ) : null}
      </div>
    );
  } else {
    const main = firstScreen ? <ScreenTile screen={firstScreen} /> : featuredPerson ? tile(featuredPerson) : null;
    const rest = firstScreen ? shown : shown.filter((person) => person.id !== featuredPerson?.id);
    const restScreens = firstScreen ? screens.slice(1) : [];
    content = (
      <div
        aria-label={translate('Everyone in the room')}
        style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: wide ? 'row' : 'column', gap: GAP }}
      >
        <div style={{ position: 'relative', flex: '1 1 0', minWidth: 0, minHeight: 0 }}>{main}</div>
        {mode === 'sidebar' && rest.length + restScreens.length > 0 ? (
          <Filmstrip
            participants={rest}
            screens={restScreens}
            speaking={speaking}
            vertical={wide}
            pinnedId={pinnedId}
            onTogglePin={onTogglePin}
            effects={effects}
          />
        ) : null}
      </div>
    );
  }

  return (
    <div ref={ref} style={{ position: 'absolute', inset: 0 }}>
      {content}
    </div>
  );
});

export interface FilmstripProps extends TilesProps {
  vertical: boolean;
  pinnedId?: string | null;
  onPickScreen?: () => void;
  onTogglePin?: (id: string) => void;
}

export const Filmstrip = memo(function Filmstrip({
  participants,
  screens,
  speaking,
  vertical,
  pinnedId,
  onPickScreen,
  onTogglePin,
  effects,
}: FilmstripProps): React.ReactElement {
  useLanguage();
  const tileStyle = vertical
    ? { width: '100%', aspectRatio: '16 / 9', flex: 'none' }
    : { height: '100%', aspectRatio: '16 / 9', flex: 'none' };
  return (
    <div
      aria-label={translate('People in the call')}
      style={{
        flex: 'none',
        display: 'flex',
        flexDirection: vertical ? 'column' : 'row',
        gap: GAP,
        width: vertical ? SIDE_STRIP_WIDTH : '100%',
        height: vertical ? '100%' : `clamp(64px, 9dvh, ${STRIP_TILE_HEIGHT}px)`,
        overflowX: vertical ? 'hidden' : 'auto',
        overflowY: vertical ? 'auto' : 'hidden',
      }}
    >
      {screens.map((screen) => (
        <button
          key={screen.id}
          type="button"
          aria-label={translate('Show {0} screen', screen.isMe ? 'your' : `${screen.ownerName}'s`)}
          onClick={onPickScreen}
          style={{ ...tileStyle, padding: 0, border: 'none', background: 'transparent', cursor: onPickScreen ? 'pointer' : 'default' }}
        >
          <ScreenTile screen={screen} compact />
        </button>
      ))}
      {participants.map((participant) => (
        <div key={participant.id} style={tileStyle}>
          <ParticipantTile
            participant={participant}
            speaking={speaking.has(participant.id)}
            compact
            pinned={pinnedId === participant.id}
            onTogglePin={onTogglePin}
            effects={effects}
          />
        </div>
      ))}
    </div>
  );
});
