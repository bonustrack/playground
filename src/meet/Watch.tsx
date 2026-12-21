import { translate, useLanguage } from '../language';
import { IconCrossSmall } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCrossSmall';
import { IconSkip } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconSkip';
import { IconVolumeOff } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconVolumeOff';
import { IconYoutube } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconYoutube';
import { Button } from '@stage-labs/kit/react-native/button';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { Text } from '@stage-labs/kit/react-native/text';
import { TextField } from '@stage-labs/kit/react-native/text-field';
import { useKitPalette } from '@stage-labs/kit/react-native/theme-context';
import { memo, useState } from 'react';
import type { VideoItem } from '../board';
import { HoverTip } from '../components/Tips';
import { useYouTubeSync } from '../components/youtubeSync';
import { ICON_SIZE } from '../ui';
import { useElementSize } from './Stage';

const ASPECT = 16 / 9;
const RAIL_WIDTH = 300;
const TOP_CLEARANCE = 72;
const EDGE = 16;

function LinkForm({ action, onSubmit }: { action: string; onSubmit: (link: string) => boolean }): React.ReactElement {
  useLanguage();
  const [link, setLink] = useState('');
  const [rejected, setRejected] = useState(false);
  const submit = (): void => {
    if (onSubmit(link)) setLink('');
    else setRejected(true);
  };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <TextField
        value={link}
        onChangeText={(next) => {
          setLink(next);
          setRejected(false);
        }}
        onSubmit={submit}
        placeholder={translate('Paste a YouTube link')}
        size="sm"
        accessibility={{ label: translate('YouTube link') }}
      />
      {rejected ? <Text text={translate('That is not a link to a YouTube video.')} size="3xs" color="danger" /> : null}
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <Button size="sm" variant="primary" pill label={action} disabled={!link.trim()} onPress={submit} />
      </div>
    </div>
  );
}

function Player({
  item,
  onPlayback,
  onPlayNext,
}: {
  item: VideoItem;
  onPlayback: (itemId: string, playing: boolean, position: number) => void;
  onPlayNext: (itemId: string, afterVideoId: string) => void;
}): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  const { iframeRef, source, mutedToAutoplay, onIframeLoad } = useYouTubeSync(item, onPlayback, onPlayNext);
  const [ref, size] = useElementSize<HTMLDivElement>();
  const width = Math.min(size.width, size.height * ASPECT);
  const height = width / ASPECT;
  return (
    <div
      ref={ref}
      style={{ position: 'relative', flex: 1, minWidth: 0, minHeight: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
    >
      <iframe
        ref={iframeRef}
        title={translate('YouTube video')}
        src={source}
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
        onLoad={onIframeLoad}
        style={{ display: 'block', width, height, border: 0, borderRadius: 14, backgroundColor: '#000000' }}
      />
      {mutedToAutoplay ? (
        <div
          role="status"
          style={{
            position: 'absolute',
            top: 12,
            left: '50%',
            transform: 'translateX(-50%)',
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '6px 12px',
            borderRadius: 999,
            backgroundColor: palette.bg,
            border: `1px solid ${palette.border}`,
            pointerEvents: 'none',
          }}
        >
          <Glyph icon={IconVolumeOff} size={ICON_SIZE} color={palette.sub} />
          <Text text={translate('Muted by your browser, unmute in the player')} size="3xs" color="secondary" />
        </div>
      ) : null}
    </div>
  );
}

export interface WatchTogetherProps {
  item: VideoItem | null;
  onStart: (link: string) => boolean;
  onQueue: (itemId: string, link: string) => boolean;
  onUnqueue: (itemId: string, index: number) => void;
  onPlayNext: (itemId: string, afterVideoId: string) => void;
  onPlayback: (itemId: string, playing: boolean, position: number) => void;
  onStop: (itemId: string) => void;
}

export const WatchTogether = memo(function WatchTogether({
  item,
  onStart,
  onQueue,
  onUnqueue,
  onPlayNext,
  onPlayback,
  onStop,
}: WatchTogetherProps): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  const [ref, size] = useElementSize<HTMLDivElement>();
  const besides = size.width >= 900;

  return (
    <div
      ref={ref}
      style={{
        position: 'absolute',
        inset: 0,
        display: 'flex',
        flexDirection: besides ? 'row' : 'column',
        alignItems: item ? 'stretch' : 'center',
        justifyContent: item ? 'flex-start' : 'safe center',
        overflowY: item ? 'hidden' : 'auto',
        gap: EDGE,
        padding: `${TOP_CLEARANCE}px ${EDGE}px ${EDGE}px`,
      }}
    >
      {item ? (
        <>
          <Player key={item.id} item={item} onPlayback={onPlayback} onPlayNext={onPlayNext} />
          <aside
            aria-label={translate('Up next')}
            style={{
              flex: 'none',
              width: besides ? RAIL_WIDTH : '100%',
              maxHeight: besides ? '100%' : '40%',
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              padding: 14,
              boxSizing: 'border-box',
              borderRadius: 16,
              border: `1px solid ${palette.border}`,
              backgroundColor: palette.bg,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <Text text={translate('Up next')} size="xs" fontWeight="semibold" color="link" />
              {item.queue.length > 0 ? (
                <Button
                  size="sm"
                  variant="ghost"
                  color="secondary"
                  pill
                  iconStart={<Glyph icon={IconSkip} size={ICON_SIZE} color={palette.link} />}
                  label={translate('Play next')}
                  accessibility={{ label: translate('Play the next video') }}
                  onPress={() => {
                    onPlayNext(item.id, item.videoId);
                  }}
                />
              ) : null}
            </div>
            {item.queue.length === 0 ? <Text text={translate('Nothing queued yet. Anyone can add a video.')} size="3xs" color="secondary" /> : null}
            {item.queue.map((videoId, index) => (
              <div key={`${index}-${videoId}`} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <img
                  src={`https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`}
                  alt=""
                  width={64}
                  height={36}
                  draggable={false}
                  style={{ flex: 'none', borderRadius: 6, objectFit: 'cover', backgroundColor: palette.border }}
                />
                <Text
                  text={translate('{0}. youtu.be/{1}', index + 1, videoId)}
                  size="3xs"
                  color="secondary"
                  truncate
                  style={{ flexGrow: 1, flexShrink: 1 }}
                />
                <HoverTip label={translate('Remove from the queue')}>
                  <Button
                    size="sm"
                    variant="ghost"
                    color="secondary"
                    uniform
                    pill
                    accessibility={{ label: translate('Remove video {0} from the queue', index + 1) }}
                    onPress={() => {
                      onUnqueue(item.id, index);
                    }}
                  >
                    <Glyph icon={IconCrossSmall} size={ICON_SIZE} color={palette.sub} />
                  </Button>
                </HoverTip>
              </div>
            ))}
            <LinkForm action={translate('Add to queue')} onSubmit={(link) => onQueue(item.id, link)} />
            <div style={{ flex: 1 }} />
            <Button
              size="sm"
              variant="outline"
              color="secondary"
              pill
              label={translate('Stop watching for everyone')}
              onPress={() => {
                onStop(item.id);
              }}
            />
          </aside>
        </>
      ) : (
        <div style={{ width: 380, maxWidth: '100%', display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div
            style={{
              width: 48,
              height: 48,
              borderRadius: 12,
              backgroundColor: '#ff3b30',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Glyph icon={IconYoutube} size={ICON_SIZE} color="#ffffff" />
          </div>
          <Text text={translate('Watch together')} size="lg" fontWeight="semibold" color="link" />
          <Text
            text={translate('Paste a YouTube link. It plays in sync for everyone here, and anyone can pause or queue the next one.')}
            size="2xs"
            color="secondary"
          />
          <LinkForm action={translate('Start watching')} onSubmit={onStart} />
        </div>
      )}
    </div>
  );
});
