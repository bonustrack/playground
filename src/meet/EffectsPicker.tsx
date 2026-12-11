import { IconCheckmark1 } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCheckmark1';
import { IconCircleBanSign } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCircleBanSign';
import { IconExclamationCircle } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconExclamationCircle';
import { IconImages1 } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconImages1';
import { Button } from '@stage-labs/kit/react-native/button';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { Spinner } from '@stage-labs/kit/react-native/spinner';
import { useKitPalette, useKitScheme } from '@stage-labs/kit/react-native/theme-context';
import { fontName } from '@stage-labs/kit/tokens';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { HoverTip } from '../components/Tips';
import {
  applyLook,
  BACKGROUNDS,
  backgroundThumb,
  FILTER_SLOTS,
  FILTERS,
  filterThumb,
  FUN_BACKGROUNDS,
  HAIR_COLORS,
  LOOKS,
  lookOn,
  lookThumb,
  rampOf,
  shrinkImage,
  tintOf,
  TINT_CONTRAST,
  toggleFilter,
  type BackgroundId,
  type EffectSettings,
  type FilterId,
  type FilterSlot,
  type HairColor,
} from '../effects/settings';
import { EFFECTS_TASK, failedEffects, pendingEffects, retryFailedEffects, shownCamera } from '../effects/status';
import { LoadRing } from '../loading/LoadBar';
import { fetchPicture, useLoading, versioned } from '../loading/progress';
import { ICON_SIZE } from '../ui';
import backgroundThumbSizes, { versions as backgroundThumbVersions } from 'virtual:public-sizes/backgrounds/thumbs';
import effectThumbSizes, { versions as effectThumbVersions } from 'virtual:public-sizes/effects/thumbs';
import { StreamVideo } from './media';
import { EffectsLoading, PickerBar, THUMBS_TASK } from './EffectsLoading';

const TILE = 64;
const RING = 2;
const GAP = 6;
const CELL = TILE + RING * 2 + 2;
const THUMB = 128;
const BLURRED: Partial<Record<BackgroundId, number>> = { soft: 1.2, blur: 3 };
const BLUR_THUMB = './backgrounds/thumbs/blur.jpg';
const NOTICE_MS = 6000;
const PIP_WIDTH = 120;
const GAP_BETWEEN = 18;

const decoded = new Set<string>();
const loads = new Map<string, Promise<HTMLImageElement | null>>();
const thumbUrls = new Map<string, string>();

const thumbSize = (src: string): number | null => {
  const path = src.replace(/^\.\//, '');
  return effectThumbSizes[path] ?? backgroundThumbSizes[path] ?? null;
};

function loadThumb(src: string): Promise<HTMLImageElement | null> {
  let load = loads.get(src);
  if (!load) {
    const local = /^(data|blob):/.test(src);
    load = (local ? Promise.resolve(src) : fetchPicture(THUMBS_TASK, versioned(versioned(src, effectThumbVersions), backgroundThumbVersions), thumbSize(src)))
      .then(async (url) => {
        const image = new Image();
        image.decoding = 'async';
        image.src = url;
        await image.decode();
        thumbUrls.set(src, url);
        return image;
      })
      .catch(() => null)
      .finally(() => {
        decoded.add(src);
      });
    loads.set(src, load);
  }
  return load;
}

function useThumbsReady(srcs: readonly string[]): boolean {
  const key = srcs.join('|');
  const cached = srcs.every((src) => decoded.has(src));
  const [readyKey, setReadyKey] = useState<string | null>(null);
  useEffect(() => {
    if (cached) return;
    let live = true;
    void Promise.all(key.split('|').map(loadThumb)).then(() => {
      if (live) setReadyKey(key);
    });
    return () => {
      live = false;
    };
  }, [cached, key]);
  return cached || readyKey === key;
}

type Graphics = 'ok' | 'blocked' | 'missing';

let graphicsWorked = false;

function checkGraphics(): Graphics {
  if (graphicsWorked) return 'ok';
  if (typeof WebGL2RenderingContext === 'undefined') return 'missing';
  try {
    const context = document.createElement('canvas').getContext('webgl2');
    if (!context) return 'blocked';
    context.getExtension('WEBGL_lose_context')?.loseContext();
    graphicsWorked = true;
    return 'ok';
  } catch {
    return 'blocked';
  }
}

function reloadPage(): void {
  window.location.reload();
}

const tinted = new Map<string, ImageData>();

function tint(image: HTMLImageElement, color: HairColor): ImageData | null {
  const stops = rampOf(color);
  if (!stops) return null;
  const key = `${image.src}|${color}`;
  const known = tinted.get(key);
  if (known) return known;
  const canvas = document.createElement('canvas');
  canvas.width = THUMB;
  canvas.height = THUMB;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return null;
  context.drawImage(image, 0, 0, THUMB, THUMB);
  const pixels = context.getImageData(0, 0, THUMB, THUMB);
  const data = pixels.data;
  const shade = (index: number): number => (0.299 * (data[index] ?? 0) + 0.587 * (data[index + 1] ?? 0) + 0.114 * (data[index + 2] ?? 0)) / 255;
  const levels: number[] = [];
  for (let index = 0; index < data.length; index += 4) if ((data[index + 3] ?? 0) > 160) levels.push(shade(index));
  levels.sort((a, b) => a - b);
  const low = levels[Math.floor(levels.length * 0.04)] ?? 0;
  const high = Math.max(low + 0.05, levels[Math.floor(levels.length * 0.985)] ?? 1);
  const ramp = stops.map((stop) => {
    const value = Number.parseInt(stop.slice(1), 16);
    return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
  });
  for (let index = 0; index < data.length; index += 4) {
    if ((data[index + 3] ?? 0) === 0) continue;
    const level = 0.5 + (Math.min(1, Math.max(0, (shade(index) - low) / (high - low))) - 0.5) * TINT_CONTRAST;
    const [from, to, mix] = level < 0.5 ? [ramp[0], ramp[1], level * 2] : [ramp[1], ramp[2], level * 2 - 1];
    for (let channel = 0; channel < 3; channel++) data[index + channel] = (from?.[channel] ?? 0) + ((to?.[channel] ?? 0) - (from?.[channel] ?? 0)) * mix;
  }
  tinted.set(key, pixels);
  return pixels;
}

function Thumb({ src, blur = 0, color }: { src: string; blur?: number; color?: HairColor }): React.ReactElement {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const recolor = color !== undefined && rampOf(color) !== null;
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !color) return;
    let live = true;
    void loadThumb(src).then((image) => {
      const pixels = live && image ? tint(image, color) : null;
      if (pixels) canvas.getContext('2d')?.putImageData(pixels, 0, 0);
    });
    return () => {
      live = false;
    };
  }, [color, src]);
  const style: React.CSSProperties = {
    display: 'block',
    width: TILE,
    height: TILE,
    objectFit: 'cover',
    filter: blur > 0 ? `blur(${blur}px)` : undefined,
    transform: blur > 0 ? 'scale(1.12)' : undefined,
  };
  if (recolor) return <canvas ref={canvasRef} width={THUMB} height={THUMB} style={style} />;
  return <img src={thumbUrls.get(src) ?? src} alt="" width={TILE} height={TILE} draggable={false} style={style} />;
}

function Tile({
  label,
  selected,
  pending,
  failed,
  backdrop,
  onPress,
  children,
}: {
  label: string;
  selected: boolean;
  pending: boolean;
  failed: boolean;
  backdrop: string;
  onPress: () => void;
  children: React.ReactNode;
}): React.ReactElement {
  const palette = useKitPalette();
  const broken = selected && failed;
  const name = broken ? `${label} did not load. Tap to try again` : label;
  return (
    <HoverTip label={broken ? `${label} did not load. Tap to try again.` : label}>
      <button
        type="button"
        aria-label={name}
        aria-pressed={selected}
        aria-busy={selected && pending && !failed}
        aria-invalid={broken || undefined}
        onClick={broken ? retryFailedEffects : onPress}
        style={{
          position: 'relative',
          width: CELL,
          height: CELL,
          padding: 1,
          borderRadius: 14,
          border: `${RING}px solid ${broken ? palette.danger : selected ? palette.link : 'transparent'}`,
          backgroundColor: 'transparent',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <div
          style={{
            width: TILE,
            height: TILE,
            borderRadius: 10,
            overflow: 'hidden',
            backgroundColor: backdrop,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            opacity: broken ? 0.55 : 1,
          }}
        >
          {children}
        </div>
        {selected ? (
          <span
            style={{
              position: 'absolute',
              right: -RING - 3,
              top: -RING - 3,
              width: 24,
              height: 24,
              borderRadius: 999,
              backgroundColor: broken ? palette.danger : palette.link,
              border: `2px solid ${palette.bg}`,
              boxSizing: 'content-box',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              pointerEvents: 'none',
            }}
          >
            {broken ? (
              <Glyph icon={IconExclamationCircle} size={ICON_SIZE} color={palette.bg} />
            ) : pending ? (
              <PendingBadge label={label} color={palette.bg} />
            ) : (
              <Glyph icon={IconCheckmark1} size={ICON_SIZE} color={palette.bg} />
            )}
          </span>
        ) : null}
      </button>
    </HoverTip>
  );
}

function PendingBadge({ label, color }: { label: string; color: string }): React.ReactElement {
  const fraction = useLoading(EFFECTS_TASK)?.fraction ?? null;
  return fraction === null ? <Spinner size={16} color={color} /> : <LoadRing fraction={fraction} size={16} color={color} label={`Loading ${label}`} />;
}

function Swatches({ label, value, onChange }: { label: string; value: HairColor; onChange: (color: HairColor) => void }): React.ReactElement {
  const palette = useKitPalette();
  const edge = useKitScheme() === 'dark' ? 'rgba(255, 255, 255, 0.22)' : 'rgba(0, 0, 0, 0.1)';
  return (
    <div role="group" aria-label={`${label} color`} style={{ display: 'flex', gap: 2 }}>
      {HAIR_COLORS.map((color) => {
        const selected = color.id === value;
        return (
          <HoverTip key={color.id} label={color.label}>
            <button
              type="button"
              aria-label={`${color.label} ${label.toLowerCase()}`}
              aria-pressed={selected}
              onClick={() => {
                onChange(color.id);
              }}
              style={{
                width: 32,
                height: 32,
                padding: 0,
                borderRadius: 999,
                border: `${RING}px solid ${selected ? palette.link : 'transparent'}`,
                backgroundColor: 'transparent',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <span
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: 999,
                  background: `radial-gradient(circle at 35% 30%, rgba(255,255,255,0.35), rgba(255,255,255,0) 55%), ${color.swatch}`,
                  border: `1px solid ${edge}`,
                  boxSizing: 'border-box',
                }}
              />
            </button>
          </HoverTip>
        );
      })}
    </div>
  );
}

function Section({
  title,
  aside,
  main = false,
  thumbs,
  count,
  children,
}: {
  title: string;
  aside?: React.ReactNode;
  main?: boolean;
  thumbs: readonly string[];
  count: number;
  children: React.ReactNode;
}): React.ReactElement {
  const palette = useKitPalette();
  const ready = useThumbsReady(thumbs);
  return (
    <div role="group" aria-label={title} aria-busy={!ready} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ minHeight: 32, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <span style={{ fontFamily: fontName.head, fontSize: main ? 18 : 15, lineHeight: main ? '24px' : '20px', color: palette.link }}>{title}</span>
        {aside}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fill, ${CELL}px)`, justifyContent: 'space-between', gap: GAP, paddingTop: 2 }}>
        {ready
          ? children
          : Array.from({ length: count }, (_, index) => (
              <div key={index} style={{ width: CELL, height: CELL, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <div className="pg-skeleton" style={{ width: TILE, height: TILE, borderRadius: 10, backgroundColor: palette.border }} />
              </div>
            ))}
      </div>
    </div>
  );
}

function SelfView(): React.ReactElement {
  const palette = useKitPalette();
  const camera = useSyncExternalStore(shownCamera.subscribe, shownCamera.get);
  const [place, setPlace] = useState<{ panel: boolean; away: boolean } | null>(null);

  const sentinel = useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    if (node.closest('[aria-label="Side panel"]')) {
      setPlace({ panel: true, away: false });
      return;
    }
    const preview = document.querySelector('[role="group"][aria-label="Your preview"]');
    if (!preview) {
      setPlace({ panel: false, away: false });
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        setPlace({ panel: false, away: entry !== undefined && entry.intersectionRatio < 0.35 });
      },
      { threshold: [0, 0.35, 0.7, 1] },
    );
    observer.observe(preview);
    return () => {
      observer.disconnect();
    };
  }, []);

  const video = camera.on ? camera.stream?.getVideoTracks().find((track) => track.readyState === 'live') : undefined;
  const { stream } = camera;
  const { width = 16, height = 9 } = video?.getSettings() ?? {};
  const ratio = Math.min(16 / 9, Math.max(3 / 4, width / Math.max(1, height)));

  if (!place || (!place.panel && !place.away)) return <div ref={sentinel} style={{ height: 0, marginBottom: -GAP_BETWEEN }} />;
  const body =
    video && stream ? (
      <>
        <StreamVideo stream={stream} mirrored label="Effects preview" />
        {place.panel ? <EffectsLoading over={{ top: 12 }} /> : null}
      </>
    ) : (
      <div
        style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, padding: 8, textAlign: 'center' }}
      >
        <span style={{ fontFamily: fontName.sans, fontSize: place.panel ? 15 : 13, lineHeight: '18px', color: palette.sub }}>
          {camera.on ? 'Applying effects...' : 'Your camera is off'}
        </span>
        {camera.on && place.panel ? <EffectsLoading /> : null}
      </div>
    );
  if (place.panel) {
    return (
      <div ref={sentinel} style={{ position: 'sticky', top: 0, zIndex: 2, backgroundColor: palette.bg, paddingBottom: 10, marginBottom: -8 }}>
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: '100%',
            height: 14,
            background: `linear-gradient(${palette.bg}, ${palette.bg}00)`,
            pointerEvents: 'none',
          }}
        />
        <div
          role="img"
          aria-label="Your camera with effects"
          style={{
            position: 'relative',
            width: '100%',
            maxHeight: '34vh',
            aspectRatio: String(ratio),
            margin: '0 auto',
            borderRadius: 16,
            overflow: 'hidden',
            backgroundColor: palette.inputBg,
          }}
        >
          {body}
        </div>
      </div>
    );
  }
  return (
    <div ref={sentinel} style={{ height: 0, marginBottom: -GAP_BETWEEN }}>
      <div
        role="img"
        aria-label="Your camera with effects"
        style={{
          position: 'fixed',
          right: 12,
          top: 'max(12px, env(safe-area-inset-top))',
          zIndex: 50,
          width: PIP_WIDTH,
          aspectRatio: '3 / 4',
          pointerEvents: 'none',
          borderRadius: 16,
          overflow: 'hidden',
          backgroundColor: palette.inputBg,
          border: `2px solid ${palette.bg}`,
        }}
      >
        {body}
      </div>
    </div>
  );
}

export interface EffectsPickerProps {
  settings: EffectSettings;
  onChange: (settings: EffectSettings) => void;
}

export function EffectsPicker({ settings, onChange }: EffectsPickerProps): React.ReactElement {
  const palette = useKitPalette();
  const scheme = useKitScheme();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const pending = useSyncExternalStore(pendingEffects.subscribe, pendingEffects.get);
  const failed = useSyncExternalStore(failedEffects.subscribe, failedEffects.get);
  const [notice, setNotice] = useState<string | null>(null);
  const itemBackdrop = scheme === 'dark' ? '#d8d4ce' : '#ece9e4';
  const iconBackdrop = palette.inputBg;
  const [graphics] = useState(checkGraphics);
  const supported = graphics === 'ok';

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => {
      setNotice(null);
    }, NOTICE_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [notice]);

  const colorOf = (id: FilterId): HairColor | undefined => {
    const tint = tintOf(id);
    return tint === 'hair' ? settings.hairColor : tint === 'beard' ? settings.beardColor : undefined;
  };
  const swatches: Partial<Record<FilterSlot, React.ReactNode>> = {
    hair: (
      <Swatches
        label="Hair"
        value={settings.hairColor}
        onChange={(hairColor) => {
          onChange({ ...settings, hairColor });
        }}
      />
    ),
    beard: (
      <Swatches
        label="Beard"
        value={settings.beardColor}
        onChange={(beardColor) => {
          onChange({ ...settings, beardColor });
        }}
      />
    ),
    mustache: (
      <Swatches
        label="Mustache"
        value={settings.beardColor}
        onChange={(beardColor) => {
          onChange({ ...settings, beardColor });
        }}
      />
    ),
  };
  const backgroundThumbs = BACKGROUNDS.flatMap((option) =>
    option.id === 'none' || option.id === 'image' ? [] : [BLURRED[option.id] === undefined ? backgroundThumb(option.id) : BLUR_THUMB],
  );

  return (
    <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: GAP_BETWEEN, paddingTop: 4, paddingRight: 4 }}>
      <PickerBar task={THUMBS_TASK} hold={false} />
      <SelfView />
      <Section
        title="Background"
        main
        thumbs={backgroundThumbs}
        count={BACKGROUNDS.length}
        aside={
          settings.image ? (
            <Button
              size="sm"
              variant="ghost"
              color="secondary"
              pill
              label="Remove your image"
              accessibility={{ label: 'Remove your background image' }}
              onPress={() => {
                onChange({ ...settings, image: null, background: settings.background === 'image' ? 'none' : settings.background });
              }}
            />
          ) : undefined
        }
      >
        {BACKGROUNDS.map((option) => {
          const selected = settings.background === option.id;
          const busy = pending.has(option.id);
          if (option.id === 'image') {
            return (
              <Tile
                key={option.id}
                label={settings.image ? (selected ? 'Change your background image' : option.label) : 'Upload a background image'}
                selected={selected}
                pending={busy}
                failed={false}
                backdrop={iconBackdrop}
                onPress={() => {
                  if (settings.image && !selected) onChange({ ...settings, background: 'image' });
                  else fileRef.current?.click();
                }}
              >
                {settings.image ? <Thumb src={settings.image} /> : <Glyph icon={IconImages1} size={ICON_SIZE} color={palette.sub} />}
              </Tile>
            );
          }
          const blur = BLURRED[option.id];
          return (
            <Tile
              key={option.id}
              label={option.label}
              selected={selected}
              pending={busy}
              failed={failed.has(option.id)}
              backdrop={iconBackdrop}
              onPress={() => {
                onChange({ ...settings, background: option.id });
              }}
            >
              {option.id === 'none' ? (
                <Glyph icon={IconCircleBanSign} size={ICON_SIZE} color={palette.sub} />
              ) : (
                <Thumb src={blur === undefined ? backgroundThumb(option.id) : BLUR_THUMB} blur={blur} />
              )}
            </Tile>
          );
        })}
      </Section>
      {notice ? (
        <span role="alert" style={{ fontFamily: fontName.sans, fontSize: 15, lineHeight: '20px', color: palette.danger, marginTop: -8 }}>
          {notice}
        </span>
      ) : null}
      <Section title="Fun places" thumbs={FUN_BACKGROUNDS.map((option) => backgroundThumb(option.id))} count={FUN_BACKGROUNDS.length}>
        {FUN_BACKGROUNDS.map((option) => (
          <Tile
            key={option.id}
            label={option.label}
            selected={settings.background === option.id}
            pending={pending.has(option.id)}
            failed={failed.has(option.id)}
            backdrop={iconBackdrop}
            onPress={() => {
              onChange({ ...settings, background: option.id });
            }}
          >
            <Thumb src={backgroundThumb(option.id)} />
          </Tile>
        ))}
      </Section>
      <div role="group" aria-label="Filters" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <span style={{ fontFamily: fontName.head, fontSize: 18, lineHeight: '24px', color: palette.link }}>Filters</span>
          {supported ? (
            <Button
              size="sm"
              variant="ghost"
              color="secondary"
              pill
              label="Remove all filters"
              accessibility={{ label: 'Remove all filters' }}
              disabled={settings.filters.length === 0}
              onPress={() => {
                onChange({ ...settings, filters: [] });
              }}
            />
          ) : null}
        </div>
        {supported && LOOKS.length > 0 ? (
          <Section title="Looks" thumbs={LOOKS.map((look) => lookThumb(look.id))} count={LOOKS.length}>
            {LOOKS.map((look) => (
              <Tile
                key={look.id}
                label={look.label}
                selected={lookOn(settings.filters, look)}
                pending={look.filters.some((id) => pending.has(id))}
                failed={look.filters.some((id) => failed.has(id))}
                backdrop={itemBackdrop}
                onPress={() => {
                  onChange({ ...settings, filters: applyLook(settings.filters, look) });
                }}
              >
                <Thumb src={lookThumb(look.id)} />
              </Tile>
            ))}
          </Section>
        ) : null}
        {supported ? (
          FILTER_SLOTS.map((slot) => {
            const options = FILTERS.filter((option) => option.slot === slot.id);
            return (
              <Section key={slot.id} title={slot.label} aside={swatches[slot.id]} thumbs={options.map((option) => filterThumb(option.id))} count={options.length}>
                {options.map((option) => (
                  <Tile
                    key={option.id}
                    label={option.label}
                    selected={settings.filters.includes(option.id)}
                    pending={pending.has(option.id)}
                    failed={failed.has(option.id)}
                    backdrop={itemBackdrop}
                    onPress={() => {
                      onChange({ ...settings, filters: toggleFilter(settings.filters, option.id) });
                    }}
                  >
                    <Thumb src={filterThumb(option.id)} color={colorOf(option.id)} />
                  </Tile>
                ))}
              </Section>
            );
          })
        ) : (
          <div role="status" style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 10 }}>
            <span style={{ fontFamily: fontName.sans, fontSize: 15, lineHeight: '20px', color: palette.sub }}>
              {graphics === 'blocked'
                ? "Filters can't use your graphics card right now, so only backgrounds work. Reload the page to try again, or restart your browser if it keeps happening."
                : 'Filters do not work in this browser. Backgrounds still do.'}
            </span>
            {graphics === 'blocked' ? <Button size="sm" variant="outline" color="secondary" pill label="Reload" onPress={reloadPage} /> : null}
          </div>
        )}
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        hidden
        aria-label="Choose a background image"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (!file) return;
          setNotice(null);
          shrinkImage(file)
            .then((image) => {
              onChange({ ...settings, background: 'image', image });
            })
            .catch(() => {
              setNotice('That picture could not be opened. Try a JPG or PNG.');
            });
        }}
      />
    </div>
  );
}

export default EffectsPicker;
