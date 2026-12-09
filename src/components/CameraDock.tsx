import { useWindowDimensions } from 'react-native';
import type { LocalCameraInput, RemoteCameraTile, UserProfile } from '../presence';
import { NARROW_LAYOUT_BELOW_WIDTH } from '../ui';
import { CameraTile } from './CameraTile';

const EDGE = 16;
const TOP_BAR_CLEARANCE = 60;
const BOTTOM_CLEARANCE = 88;
const TILE = { width: 208, height: 130 } as const;
const COMPACT_TILE = { width: 128, height: 80 } as const;

export interface CameraDockProps {
  profile: UserProfile;
  localCamera: LocalCameraInput | null;
  localStream: MediaStream | null;
  starting: boolean;
  remoteCameras: RemoteCameraTile[];
  remoteStreams: Record<string, MediaStream>;
  onToggleMic: () => void;
  onToggleCam: () => void;
  onRemove: () => void;
}

export function CameraDock({
  profile,
  localCamera,
  localStream,
  starting,
  remoteCameras,
  remoteStreams,
  onToggleMic,
  onToggleCam,
  onRemove,
}: CameraDockProps): React.ReactElement | null {
  const { width: windowWidth } = useWindowDimensions();
  const compact = windowWidth < NARROW_LAYOUT_BELOW_WIDTH;
  const size = compact ? COMPACT_TILE : TILE;
  const top = compact ? EDGE + TOP_BAR_CLEARANCE : EDGE;
  const showMine = Boolean(localCamera?.active) || starting;
  if (!showMine && remoteCameras.length === 0) return null;

  return (
    <div
      role="region"
      aria-label="Cameras"
      style={{
        position: 'fixed',
        top,
        left: EDGE,
        zIndex: 28,
        maxHeight: `calc(100% - ${top + BOTTOM_CLEARANCE}px)`,
        overflowY: 'auto',
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        pointerEvents: 'none',
      }}
    >
      {showMine ? (
        <CameraTile
          name={profile.name}
          color={profile.color}
          avatar={profile.avatar}
          x={0}
          y={0}
          width={size.width}
          height={size.height}
          zoom={1}
          stream={localStream}
          micEnabled={localCamera?.micEnabled ?? true}
          camEnabled={localCamera?.camEnabled ?? true}
          docked
          compact={compact}
          isLocal
          inViewport
          onToggleMic={onToggleMic}
          onToggleCam={onToggleCam}
          onRemove={onRemove}
        />
      ) : null}
      {remoteCameras.map((cam) => (
        <CameraTile
          key={cam.id}
          name={cam.name}
          color={cam.color}
          avatar={cam.avatar ?? ''}
          x={0}
          y={0}
          width={size.width}
          height={size.height}
          zoom={1}
          stream={remoteStreams[cam.id] ?? null}
          micEnabled={cam.micEnabled}
          camEnabled={cam.camEnabled}
          docked
          compact={compact}
          isLocal={false}
          inViewport
        />
      ))}
    </div>
  );
}
