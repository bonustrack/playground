import { translate, useLanguage } from '../language';
import { IconMicrophone } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconMicrophone';
import { IconMicrophoneOff } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconMicrophoneOff';
import { IconTrashCan } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconTrashCan';
import { IconVideo } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconVideo';
import { IconVideoOff } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconVideoOff';
import { IconVolumeOff } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconVolumeOff';
import { IconVolumeUp } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconVolumeUp';
import { Button } from '@stage-labs/kit/react-native/button';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { Row } from '@stage-labs/kit/react-native/row';
import { Text } from '@stage-labs/kit/react-native/text';
import { useKitPalette } from '@stage-labs/kit/react-native/theme-context';
import { readableForeground } from '@stage-labs/kit/tokens';
import { useEffect, useRef, useState } from 'react';
import { onUserGesture } from '../sound';
import { ICON_SIZE, POINTER_CAN_HOVER } from '../ui';
import { Avatar } from './Avatar';
import { HoverTip } from './Tips';

export const CAMERA_MIN_WIDTH = 180;
export const CAMERA_MAX_WIDTH = 720;
const SCREEN_MAX_SCALE = 2.5;
export const CAMERA_MIN_HEIGHT = 120;
export const CAMERA_MAX_HEIGHT = 540;

export interface CameraTileProps {
  name: string;
  color: string;
  avatar: string;
  x: number;
  y: number;
  width: number;
  height: number;
  zoom: number;
  stream: MediaStream | null;
  micEnabled: boolean;
  camEnabled: boolean;
  screen?: boolean;
  docked?: boolean;
  compact?: boolean;
  isLocal: boolean;
  inViewport: boolean;
  onMove?: (x: number, y: number) => void;
  onResize?: (width: number, height: number) => void;
  onToggleMic?: () => void;
  onToggleCam?: () => void;
  onRemove?: () => void;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function CameraTile({
  name,
  color,
  avatar,
  x,
  y,
  width,
  height,
  zoom,
  stream,
  micEnabled,
  camEnabled,
  screen = false,
  docked = false,
  compact = false,
  isLocal,
  inViewport,
  onMove,
  onResize,
  onToggleMic,
  onToggleCam,
  onRemove,
}: CameraTileProps): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [hovered, setHovered] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [resizing, setResizing] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [remoteAudioMuted, setRemoteAudioMuted] = useState(false);
  const [soundBlockedByBrowser, setSoundBlockedByBrowser] = useState(false);

  const dragOriginRef = useRef<{ pointerId: number; startX: number; startY: number; tileX: number; tileY: number } | null>(null);
  const resizeOriginRef = useRef<{ pointerId: number; startX: number; startY: number; startW: number; startH: number } | null>(null);

  const effectiveMuted = isLocal || remoteAudioMuted || !inViewport || soundBlockedByBrowser;

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.srcObject !== stream) {
      video.srcObject = stream;
    }
    video.muted = effectiveMuted;
    if (!stream) return;
    void video.play().catch((error: unknown) => {
      const autoplayRefused = error instanceof DOMException && error.name === 'NotAllowedError';
      if (autoplayRefused && !video.muted) setSoundBlockedByBrowser(true);
    });
  }, [stream, camEnabled, effectiveMuted]);

  useEffect(() => {
    if (!soundBlockedByBrowser) return;
    return onUserGesture(() => {
      setSoundBlockedByBrowser(false);
    });
  }, [soundBlockedByBrowser]);

  const handleDragStart = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (!isLocal || !onMove || event.button !== 0) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragOriginRef.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, tileX: x, tileY: y };
    setDragging(true);
  };

  const handleDragMove = (event: React.PointerEvent<HTMLDivElement>): void => {
    const drag = dragOriginRef.current;
    if (!drag || drag.pointerId !== event.pointerId || !onMove) return;
    event.stopPropagation();
    const dx = (event.clientX - drag.startX) / zoom;
    const dy = (event.clientY - drag.startY) / zoom;
    onMove(drag.tileX + dx, drag.tileY + dy);
  };

  const handleDragEnd = (event: React.PointerEvent<HTMLDivElement>): void => {
    const drag = dragOriginRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    event.stopPropagation();
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    dragOriginRef.current = null;
    setDragging(false);
  };

  const handleResizeStart = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (!isLocal || !onResize || event.button !== 0) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    resizeOriginRef.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, startW: width, startH: height };
    setResizing(true);
  };

  const handleResizeMove = (event: React.PointerEvent<HTMLDivElement>): void => {
    const resize = resizeOriginRef.current;
    if (!resize || resize.pointerId !== event.pointerId || !onResize) return;
    event.stopPropagation();
    const maxScale = screen ? SCREEN_MAX_SCALE : 1;
    const nextW = clamp(resize.startW + (event.clientX - resize.startX) / zoom, CAMERA_MIN_WIDTH, CAMERA_MAX_WIDTH * maxScale);
    const nextH = clamp(resize.startH + (event.clientY - resize.startY) / zoom, CAMERA_MIN_HEIGHT, CAMERA_MAX_HEIGHT * maxScale);
    onResize(nextW, nextH);
  };

  const handleResizeEnd = (event: React.PointerEvent<HTMLDivElement>): void => {
    const resize = resizeOriginRef.current;
    if (!resize || resize.pointerId !== event.pointerId) return;
    event.stopPropagation();
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    resizeOriginRef.current = null;
    setResizing(false);
  };

  const hasVideo = Boolean(stream && camEnabled && stream.getVideoTracks().length > 0);
  const labelColor = readableForeground(color);
  const showSoundHint = !isLocal && soundBlockedByBrowser && micEnabled;
  const alwaysShowControls = !POINTER_CAN_HOVER && !docked;
  const showControls =
    alwaysShowControls || hovered || revealed || dragging || resizing || (!screen && (!micEnabled || !camEnabled)) || showSoundHint;
  const starting = isLocal && !stream;
  const edge = compact ? 6 : 10;

  return (
    <div
      aria-label={docked ? (isLocal ? translate('Your camera') : translate("{0}'s camera", name)) : undefined}
      style={{
        position: docked ? 'relative' : 'absolute',
        left: docked ? undefined : x,
        top: docked ? undefined : y,
        flex: 'none',
        width,
        height,
        borderRadius: compact ? 12 : 16,
        overflow: 'hidden',
        backgroundColor: '#141517',
        border: `2px solid ${color}`,
        pointerEvents: 'auto',
        cursor: onMove ? (dragging ? 'grabbing' : 'grab') : 'default',
        userSelect: 'none',
      }}
      onClick={(event) => {
        if (!docked || POINTER_CAN_HOVER || (event.target as Element).closest('[data-tile-controls]')) return;
        setRevealed((shown) => !shown);
      }}
      onPointerEnter={() => {
        setHovered(true);
      }}
      onPointerLeave={() => {
        setHovered(false);
      }}
      onPointerDown={handleDragStart}
      onPointerMove={handleDragMove}
      onPointerUp={handleDragEnd}
      onPointerCancel={handleDragEnd}
    >
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted={effectiveMuted}
        style={{
          width: '100%',
          height: '100%',
          objectFit: screen ? 'contain' : 'cover',
          display: hasVideo ? 'block' : 'none',
          transform: isLocal && !screen ? 'scaleX(-1)' : undefined,
          pointerEvents: 'none',
        }}
      />

      {!hasVideo ? (
        <div
          style={{
            width: '100%',
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 10,
            backgroundColor: '#181a1d',
            pointerEvents: 'none',
          }}
        >
          <Avatar address={avatar} name={name} color={color} size={compact ? 32 : 64} />
          {compact ? null : (
            <Row align="center" gap={6}>
              <Glyph icon={IconVideoOff} size={ICON_SIZE} color="#9f9fa3" />
              <Text text={starting ? translate('Starting camera...') : camEnabled ? translate('Connecting video...') : translate('Camera off')} size="3xs" color="#9f9fa3" />
            </Row>
          )}
        </div>
      ) : null}

      <div style={{ position: 'absolute', top: edge, left: edge, right: edge, display: 'flex', pointerEvents: 'none' }}>
        <Row
          align="center"
          gap={6}
          padding={{ x: compact ? 8 : 10, y: compact ? 2 : 4 }}
          radius="full"
          style={{ backgroundColor: color, maxWidth: '100%' }}
        >
          <Text
            text={screen ? translate("{0}'s screen", name) : isLocal ? translate('{0} (you)', name) : name}
            size="3xs"
            fontWeight="semibold"
            color={labelColor}
            truncate
          />
          {!micEnabled && !screen ? <Glyph icon={IconMicrophoneOff} size={ICON_SIZE} color={labelColor} /> : null}
        </Row>
      </div>

      {starting ? null : (
        <div
          data-tile-controls=""
          style={{
            position: 'absolute',
            bottom: edge,
            left: '50%',
            transform: 'translateX(-50%)',
            opacity: showControls ? 1 : 0,
            transition: 'opacity 140ms ease',
            pointerEvents: showControls ? 'auto' : 'none',
          }}
          onPointerDown={(event) => {
            event.stopPropagation();
          }}
        >
          <Row
            align="center"
            gap={4}
            padding={{ x: 6, y: 4 }}
            radius="full"
            style={{ backgroundColor: 'rgba(14, 15, 16, 0.82)', borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.14)' }}
          >
            {isLocal ? (
              <>
                {screen ? null : (
                  <>
                    <HoverTip label={micEnabled ? translate('Mute microphone') : translate('Unmute microphone')}>
                      <Button
                        size="sm"
                        variant={micEnabled ? 'ghost' : 'solid'}
                        color={micEnabled ? 'secondary' : 'danger'}
                        uniform
                        pill
                        dark
                        accessibility={{ label: micEnabled ? translate('Mute microphone') : translate('Unmute microphone') }}
                        onPress={onToggleMic}
                      >
                        <Glyph icon={micEnabled ? IconMicrophone : IconMicrophoneOff} size={ICON_SIZE} color="#ffffff" />
                      </Button>
                    </HoverTip>

                    <HoverTip label={camEnabled ? translate('Turn camera off') : translate('Turn camera on')}>
                      <Button
                        size="sm"
                        variant={camEnabled ? 'ghost' : 'solid'}
                        color={camEnabled ? 'secondary' : 'danger'}
                        uniform
                        pill
                        dark
                        accessibility={{ label: camEnabled ? translate('Turn camera off') : translate('Turn camera on') }}
                        onPress={onToggleCam}
                      >
                        <Glyph icon={camEnabled ? IconVideo : IconVideoOff} size={ICON_SIZE} color="#ffffff" />
                      </Button>
                    </HoverTip>
                  </>
                )}

                <HoverTip label={screen ? translate('Stop sharing') : translate('Remove camera')}>
                  <Button
                    size="sm"
                    variant="ghost"
                    color="danger"
                    uniform
                    pill
                    dark
                    accessibility={{ label: screen ? translate('Stop sharing my screen') : translate('Remove camera from playground') }}
                    onPress={onRemove}
                  >
                    <Glyph icon={IconTrashCan} size={ICON_SIZE} color="#eb4c5b" />
                  </Button>
                </HoverTip>
              </>
            ) : showSoundHint ? (
              <Row align="center" gap={6} padding={{ x: compact ? 2 : 6, y: 4 }}>
                {compact ? null : <Glyph icon={IconVolumeOff} size={ICON_SIZE} color="#ffffff" />}
                <Text
                  text={translate('{0} {1} sound', POINTER_CAN_HOVER ? translate('Click') : translate('Tap'), compact ? 'for' : translate('anywhere for'))}
                  size="3xs"
                  color="#ffffff"
                  numberOfLines={1}
                />
              </Row>
            ) : (
              <HoverTip label={remoteAudioMuted ? translate('Unmute {0}', name) : translate('Mute {0}', name)}>
                <Button
                  size="sm"
                  variant={remoteAudioMuted ? 'solid' : 'ghost'}
                  color={remoteAudioMuted ? 'danger' : 'secondary'}
                  uniform
                  pill
                  dark
                  accessibility={{ label: remoteAudioMuted ? translate('Unmute {0}', name) : translate('Mute {0}', name) }}
                  onPress={() => {
                    setRemoteAudioMuted((muted) => !muted);
                  }}
                >
                  <Glyph icon={remoteAudioMuted ? IconVolumeOff : IconVolumeUp} size={ICON_SIZE} color="#ffffff" />
                </Button>
              </HoverTip>
            )}
          </Row>
        </div>
      )}

      {onResize ? (
        <div
          title={translate('Drag to resize')}
          onPointerDown={handleResizeStart}
          onPointerMove={handleResizeMove}
          onPointerUp={handleResizeEnd}
          onPointerCancel={handleResizeEnd}
          style={{
            position: 'absolute',
            right: 0,
            bottom: 0,
            width: 24,
            height: 24,
            cursor: 'nwse-resize',
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'flex-end',
            padding: 6,
          }}
        >
          <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
            <path
              d="M9 1L1 9M9 5L5 9"
              stroke={palette.bg === '#ffffff' ? 'rgba(255,255,255,0.75)' : 'rgba(255,255,255,0.65)'}
              strokeWidth="1.6"
              strokeLinecap="round"
            />
          </svg>
        </div>
      ) : null}
    </div>
  );
}
