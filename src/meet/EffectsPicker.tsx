import { IconCircleBanSign } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCircleBanSign';
import { IconImages1 } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconImages1';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { useKitPalette } from '@stage-labs/kit/react-native/theme-context';
import { fontName } from '@stage-labs/kit/tokens';
import { useEffect, useRef, useState } from 'react';
import { HoverTip } from '../components/Tips';
import { drawFilter, drawSampleFace, drawScene, SAMPLE_FACE } from '../effects/art';
import { BACKGROUNDS, FILTERS, shrinkImage, type BackgroundId, type EffectSettings, type FilterId } from '../effects/settings';
import { ICON_SIZE } from '../ui';

const TILE = 64;

function silhouette(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = '#3a3f58';
  ctx.beginPath();
  ctx.arc(32, 30, 10, 0, Math.PI * 2);
  ctx.ellipse(32, 66, 22, 20, 0, 0, Math.PI * 2);
  ctx.fill();
}

function room(ctx: CanvasRenderingContext2D, blur: number): void {
  ctx.filter = blur > 0 ? `blur(${blur}px)` : 'none';
  ctx.fillStyle = '#d8cfc4';
  ctx.fillRect(-8, -8, 80, 80);
  ctx.fillStyle = '#6b8f71';
  ctx.fillRect(4, 8, 14, 40);
  ctx.fillStyle = '#e9b44c';
  ctx.fillRect(44, 12, 16, 12);
  ctx.fillStyle = '#9b6a4f';
  ctx.fillRect(-8, 50, 80, 22);
  ctx.filter = 'none';
}

function Thumbnail({ draw }: { draw: (ctx: CanvasRenderingContext2D) => void }): React.ReactElement {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.clearRect(0, 0, TILE, TILE);
    draw(ctx);
  }, [draw]);
  return <canvas ref={ref} width={TILE * 2} height={TILE * 2} style={{ width: TILE, height: TILE, display: 'block' }} />;
}

function Tile({
  label,
  selected,
  onPress,
  children,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  children: React.ReactNode;
}): React.ReactElement {
  const palette = useKitPalette();
  return (
    <HoverTip label={label}>
      <button
        type="button"
        aria-label={label}
        aria-pressed={selected}
        onClick={onPress}
        style={{
          width: TILE + 6,
          height: TILE + 6,
          padding: 1,
          borderRadius: 14,
          border: `2px solid ${selected ? palette.link : 'transparent'}`,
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
            backgroundColor: palette.border,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {children}
        </div>
      </button>
    </HoverTip>
  );
}

const BACKGROUND_ART: Partial<Record<BackgroundId, (ctx: CanvasRenderingContext2D) => void>> = {
  soft: (ctx) => {
    room(ctx, 1.5);
    silhouette(ctx);
  },
  blur: (ctx) => {
    room(ctx, 4);
    silhouette(ctx);
  },
};

function sceneArt(id: BackgroundId): (ctx: CanvasRenderingContext2D) => void {
  return (
    BACKGROUND_ART[id] ??
    ((ctx) => {
      drawScene(ctx, id, TILE, TILE);
      silhouette(ctx);
    })
  );
}

const SCENE_ART = Object.fromEntries(BACKGROUNDS.map((option) => [option.id, sceneArt(option.id)])) as Record<
  BackgroundId,
  (ctx: CanvasRenderingContext2D) => void
>;

const FILTER_ART = Object.fromEntries(
  FILTERS.map((option) => [
    option.id,
    (ctx: CanvasRenderingContext2D) => {
      drawSampleFace(ctx);
      drawFilter(ctx, option.id, SAMPLE_FACE, 900);
    },
  ]),
) as Record<FilterId, (ctx: CanvasRenderingContext2D) => void>;

function Section({ title, children }: { title: string; children: React.ReactNode }): React.ReactElement {
  const palette = useKitPalette();
  return (
    <div role="group" aria-label={title} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <span style={{ fontFamily: fontName.head, fontSize: 15, color: palette.link }}>{title}</span>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fill, ${TILE + 6}px)`, gap: 6 }}>{children}</div>
    </div>
  );
}

export interface EffectsPickerProps {
  settings: EffectSettings;
  onChange: (settings: EffectSettings) => void;
}

export function EffectsPicker({ settings, onChange }: EffectsPickerProps): React.ReactElement {
  const palette = useKitPalette();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [imageArt, setImageArt] = useState<{ src: string; draw: (ctx: CanvasRenderingContext2D) => void } | null>(null);

  useEffect(() => {
    const src = settings.image;
    if (!src || imageArt?.src === src) return;
    const picture = new Image();
    picture.onload = () => {
      setImageArt({
        src,
        draw: (ctx) => {
          const scale = Math.max(TILE / picture.naturalWidth, TILE / picture.naturalHeight);
          const w = picture.naturalWidth * scale;
          const h = picture.naturalHeight * scale;
          ctx.drawImage(picture, (TILE - w) / 2, (TILE - h) / 2, w, h);
          silhouette(ctx);
        },
      });
    };
    picture.src = src;
  }, [imageArt?.src, settings.image]);

  const none = <Glyph icon={IconCircleBanSign} size={ICON_SIZE} color={palette.sub} />;
  const shownImage = settings.image && imageArt?.src === settings.image ? imageArt : null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <Section title="Background">
        {BACKGROUNDS.map((option) => {
          const selected = settings.background === option.id;
          if (option.id === 'image') {
            return (
              <Tile
                key={option.id}
                label={settings.image ? (selected ? 'Change your background image' : option.label) : 'Upload a background image'}
                selected={selected}
                onPress={() => {
                  if (settings.image && !selected) onChange({ ...settings, background: 'image' });
                  else fileRef.current?.click();
                }}
              >
                {shownImage ? <Thumbnail draw={shownImage.draw} /> : <Glyph icon={IconImages1} size={ICON_SIZE} color={palette.sub} />}
              </Tile>
            );
          }
          return (
            <Tile
              key={option.id}
              label={option.label}
              selected={selected}
              onPress={() => {
                onChange({ ...settings, background: option.id });
              }}
            >
              {option.id === 'none' ? none : <Thumbnail draw={SCENE_ART[option.id]} />}
            </Tile>
          );
        })}
      </Section>
      <Section title="Filters">
        {FILTERS.map((option) => (
          <Tile
            key={option.id}
            label={option.label}
            selected={settings.filter === option.id}
            onPress={() => {
              onChange({ ...settings, filter: option.id });
            }}
          >
            {option.id === 'none' ? none : <Thumbnail draw={FILTER_ART[option.id]} />}
          </Tile>
        ))}
      </Section>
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
          void shrinkImage(file).then((image) => {
            onChange({ ...settings, background: 'image', image });
          });
        }}
      />
    </div>
  );
}

export default EffectsPicker;
