import { translate, useLanguage } from '../language';
import { Text } from '@stage-labs/kit/react-native/text';
import { useKitPalette } from '@stage-labs/kit/react-native/theme-context';
import type { RemotePeer } from '../presence';
import { Avatar } from './Avatar';
import { HoverTip } from './Tips';

const MAX_VISIBLE_AVATARS = 5;
const AVATAR_SIZE = 24;

export interface PeerAvatarsProps {
  peers: RemotePeer[];
  peerIdsSeeingMe: ReadonlySet<string>;
  peerIdsInMyView: ReadonlySet<string>;
  followedPeerId: string | null;
  onToggleFollowPeer: (peerId: string) => void;
  onShowAllPeers: () => void;
}

const AVATAR_BOX = {
  width: AVATAR_SIZE,
  height: AVATAR_SIZE,
  borderRadius: 999,
  border: 'none',
  padding: 0,
  cursor: 'pointer',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  flex: 'none',
  outlineOffset: 1,
} as const;

export function PeerAvatars({
  peers,
  peerIdsSeeingMe,
  peerIdsInMyView,
  followedPeerId,
  onToggleFollowPeer,
  onShowAllPeers,
}: PeerAvatarsProps): React.ReactElement | null {
  useLanguage();
  const palette = useKitPalette();
  if (peers.length === 0) return null;
  const hiddenCount = peers.length - MAX_VISIBLE_AVATARS;

  return (
    <div style={{ pointerEvents: 'auto', display: 'flex', gap: 8, padding: 3, maxWidth: '100%' }}>
      {peers.slice(0, MAX_VISIBLE_AVATARS).map((peer) => {
        const seesMe = peerIdsSeeingMe.has(peer.id);
        const inMyView = peerIdsInMyView.has(peer.id);
        const following = followedPeerId === peer.id;
        const description = translate('{0}: {1}, {2}. Click to {3}.', peer.name, seesMe ? translate('sees you') : translate('does not see you'), inMyView ? translate('in your view') : translate('outside your view'), following ? translate('stop following') : translate('follow'));
        return (
          <HoverTip key={peer.id} label={translate('{0}, click to {1}', peer.name, following ? translate('stop following') : 'follow')} placement="below">
            <button
              type="button"
              aria-label={description}
              onClick={() => {
                onToggleFollowPeer(peer.id);
              }}
              style={{
                ...AVATAR_BOX,
                backgroundColor: 'transparent',
                outline: `${following ? 3 : 2}px solid ${seesMe || following ? peer.color : palette.border}`,
                position: 'relative',
                opacity: inMyView ? 1 : 0.5,
              }}
            >
              <Avatar address={peer.avatar} name={peer.name} color={peer.color} size={AVATAR_SIZE} />
              {peer.hand ? (
                <span aria-label={translate('Hand raised')} style={{ position: 'absolute', right: -6, bottom: -6, fontSize: 16, lineHeight: '16px' }}>
                  ✋
                </span>
              ) : null}
            </button>
          </HoverTip>
        );
      })}

      {hiddenCount > 0 ? (
        <button
          type="button"
          aria-label={translate('Show everyone in this room')}
          onClick={onShowAllPeers}
          style={{ ...AVATAR_BOX, outline: `2px solid ${palette.border}`, backgroundColor: palette.bg }}
        >
          <Text text={`+${hiddenCount}`} size="3xs" fontWeight="semibold" color="secondary" />
        </button>
      ) : null}
    </div>
  );
}
