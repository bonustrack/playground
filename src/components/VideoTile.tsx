import { translate, useLanguage } from '../language';
import { IconCrossSmall } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCrossSmall';
import { IconPlaylist } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconPlaylist';
import { IconRadio } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconRadio';
import { IconSkip } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconSkip';
import { IconVolumeOff } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconVolumeOff';
import { IconYoutube } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconYoutube';
import { Button } from '@stage-labs/kit/react-native/button';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { Row } from '@stage-labs/kit/react-native/row';
import { Text } from '@stage-labs/kit/react-native/text';
import { TextField } from '@stage-labs/kit/react-native/text-field';
import { useKitPalette } from '@stage-labs/kit/react-native/theme-context';
import { useState } from 'react';
import type { VideoItem } from '../board';
import { RADIO_VIDEO_WIDTH, VIDEO_HEIGHT, VIDEO_WIDTH } from '../items';
import { ICON_SIZE } from '../ui';
import { HoverTip } from './Tips';
import { useYouTubeSync } from './youtubeSync';

const HEADER_HEIGHT = 40;

export interface VideoTileProps {
  item: VideoItem;
  zoom: number;
  onPlayback: (itemId: string, playing: boolean, position: number) => void;
  onRemove: (itemId: string) => void;
  onQueueVideo: (itemId: string, link: string) => boolean;
  onUnqueueVideo: (itemId: string, index: number) => void;
  onPlayNext: (itemId: string, afterVideoId: string) => void;
  onResize: (itemId: string, size: { width: number; height: number }) => void;
}

export function VideoTile({
  item,
  zoom,
  onPlayback,
  onRemove,
  onQueueVideo,
  onUnqueueVideo,
  onPlayNext,
  onResize,
}: VideoTileProps): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  const { iframeRef, source, mutedToAutoplay, onIframeLoad } = useYouTubeSync(item, onPlayback, onPlayNext);
  const [queueOpen, setQueueOpen] = useState(false);
  const [queueLink, setQueueLink] = useState('');
  const [queueLinkRejected, setQueueLinkRejected] = useState(false);

  const submitQueueLink = (): void => {
    if (onQueueVideo(item.id, queueLink)) setQueueLink('');
    else setQueueLinkRejected(true);
  };
  const radioSized = item.width <= RADIO_VIDEO_WIDTH;
  const stopPointerDown = (event: React.PointerEvent): void => {
    event.stopPropagation();
  };

  return (
    <>
      <div
        style={{
          position: 'absolute',
          left: 0,
          bottom: '100%',
          width: item.width * zoom,
          height: HEADER_HEIGHT,
          transform: `scale(${1 / zoom})`,
          transformOrigin: 'bottom left',
          paddingBottom: 4,
        }}
      >
        <Row
          align="center"
          gap={8}
          padding={{ x: 10, y: 0 }}
          style={{ height: '100%', backgroundColor: palette.bg, borderColor: palette.border, borderWidth: 1, borderRadius: 12 }}
        >
          <Glyph icon={IconYoutube} size={ICON_SIZE} color={palette.link} />
          <Text text={translate('Watch together')} size="2xs" fontWeight="semibold" color="link" truncate style={{ flexShrink: 1 }} />
          <Row align="center" gap={4} weight={1} justify="end">
            {mutedToAutoplay ? (
              <>
                <Glyph icon={IconVolumeOff} size={ICON_SIZE} color={palette.sub} />
                <Text text={translate('Muted, unmute in the player')} size="3xs" color="secondary" truncate style={{ flexShrink: 1 }} />
              </>
            ) : null}
          </Row>
          <div onPointerDown={stopPointerDown} style={{ display: 'flex', alignItems: 'center' }}>
            <HoverTip label={item.queue.length > 0 ? translate('Up next ({0})', item.queue.length) : translate('Add a video to play next')}>
              <Button
                size="sm"
                variant={queueOpen ? 'primary' : 'ghost'}
                color={queueOpen ? undefined : 'secondary'}
                uniform
                pill
                accessibility={{ label: translate('Show what plays next') }}
                onPress={() => {
                  setQueueOpen((open) => !open);
                }}
              >
                <Glyph icon={IconPlaylist} size={ICON_SIZE} color={queueOpen ? palette.bg : palette.link} />
              </Button>
            </HoverTip>
            {item.queue.length > 0 ? (
              <HoverTip label={translate('Play the next video')}>
                <Button
                  size="sm"
                  variant="ghost"
                  color="secondary"
                  uniform
                  pill
                  accessibility={{ label: translate('Play the next video') }}
                  onPress={() => {
                    onPlayNext(item.id, item.videoId);
                  }}
                >
                  <Glyph icon={IconSkip} size={ICON_SIZE} color={palette.link} />
                </Button>
              </HoverTip>
            ) : null}
            <HoverTip label={radioSized ? translate('Back to video size') : translate('Shrink to a small radio')}>
              <Button
                size="sm"
                variant="ghost"
                color="secondary"
                uniform
                pill
                accessibility={{ label: radioSized ? translate('Back to video size') : translate('Shrink to a small radio') }}
                onPress={() => {
                  const width = radioSized ? VIDEO_WIDTH : RADIO_VIDEO_WIDTH;
                  onResize(item.id, { width, height: Math.round((width * VIDEO_HEIGHT) / VIDEO_WIDTH) });
                }}
              >
                <Glyph icon={IconRadio} size={ICON_SIZE} color={palette.link} />
              </Button>
            </HoverTip>
            <HoverTip label={translate('Remove video')}>
              <Button
                size="sm"
                variant="ghost"
                color="secondary"
                uniform
                pill
                accessibility={{ label: translate('Remove video') }}
                onPress={() => {
                  onRemove(item.id);
                }}
              >
                <Glyph icon={IconCrossSmall} size={ICON_SIZE} color={palette.sub} />
              </Button>
            </HoverTip>
          </div>
        </Row>

        {queueOpen ? (
          <div
            onPointerDown={stopPointerDown}
            style={{
              position: 'absolute',
              right: 0,
              bottom: '100%',
              width: 300,
              maxWidth: '100%',
              marginBottom: 4,
              padding: 12,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              borderRadius: 12,
              border: `1px solid ${palette.border}`,
              backgroundColor: palette.bg,
              cursor: 'default',
            }}
          >
            <Text text={translate('Up next')} size="2xs" fontWeight="semibold" color="link" />
            {item.queue.length === 0 ? <Text text={translate('Nothing queued. Anyone can add a video.')} size="3xs" color="secondary" /> : null}
            {item.queue.map((videoId, index) => (
              <Row key={`${index}-${videoId}`} align="center" gap={8}>
                <img
                  src={`https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`}
                  alt=""
                  width={64}
                  height={36}
                  draggable={false}
                  style={{ flex: 'none', borderRadius: 4, objectFit: 'cover', backgroundColor: palette.border }}
                />
                <Text
                  text={translate('{0}. youtu.be/{1}', index + 1, videoId)}
                  size="3xs"
                  color="secondary"
                  truncate
                  style={{ flexGrow: 1, flexShrink: 1 }}
                />
                <Button
                  size="sm"
                  variant="ghost"
                  color="secondary"
                  uniform
                  pill
                  accessibility={{ label: translate('Remove video {0} from the queue', index + 1) }}
                  onPress={() => {
                    onUnqueueVideo(item.id, index);
                  }}
                >
                  <Glyph icon={IconCrossSmall} size={ICON_SIZE} color={palette.sub} />
                </Button>
              </Row>
            ))}
            <TextField
              value={queueLink}
              onChangeText={(link) => {
                setQueueLink(link);
                setQueueLinkRejected(false);
              }}
              onSubmit={submitQueueLink}
              placeholder={translate('Paste a YouTube link')}
              size="sm"
              accessibility={{ label: translate('YouTube link to play next') }}
            />
            {queueLinkRejected ? <Text text={translate('That is not a link to a YouTube video.')} size="3xs" color="danger" /> : null}
            <Row justify="end">
              <Button size="sm" variant="primary" label={translate('Add to queue')} disabled={!queueLink.trim()} onPress={submitQueueLink} />
            </Row>
          </div>
        ) : null}
      </div>

      <iframe
        ref={iframeRef}
        title={translate('YouTube video')}
        src={source}
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
        onLoad={onIframeLoad}
        style={{ display: 'block', width: '100%', height: '100%', border: 0, borderRadius: 12, backgroundColor: '#000000' }}
      />
    </>
  );
}
