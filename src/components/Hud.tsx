import { IconCrossSmall } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCrossSmall';
import { IconEyeOpen } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconEyeOpen';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { Row } from '@stage-labs/kit/react-native/row';
import { Text } from '@stage-labs/kit/react-native/text';
import { fontName, readableForeground } from '@stage-labs/kit/tokens';
import { useEffect, useState } from 'react';
import { Pressable } from 'react-native';
import type { CardItem, RoomLook } from '../board';
import type { CardFace } from '../deckEngine';
import type { RemotePeer, UserProfile } from '../presence';
import type { DrawTool, PenShape } from '../strokes';
import { ICON_SIZE } from '../ui';
import { AddMenu, type AddMenuView } from './AddMenu';
import { BottomBar, DrawPanel, PenOptions, ZoomControl } from './BottomBar';
import { HandTray } from './HandTray';
import { PlaygroundLook } from './PlaygroundLook';
import { PeerAvatars } from './PeerAvatars';

const HUD_EDGE = 16;
const ZOOM_IN_CORNER_FROM_WIDTH = 760;

const HUD_LAYER_STYLE = {
  position: 'fixed',
  inset: HUD_EDGE,
  zIndex: 30,
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  pointerEvents: 'none',
} as const;
const HUD_STACK_STYLE = { display: 'flex', flexDirection: 'column', gap: 8 } as const;

export interface HudProps {
  width: number;
  profile: UserProfile;
  peers: RemotePeer[];
  seenByPeers: RemotePeer[];
  seeingPeers: RemotePeer[];
  followedPeer: RemotePeer | null;
  zoom: number;
  hasDeck: boolean;
  handCards: CardItem[];
  cardFaces: Record<number, CardFace>;
  roomLook: Pick<RoomLook, 'theme' | 'party' | 'banner'>;
  onChangeRoomLook: (look: Partial<Pick<RoomLook, 'theme' | 'party' | 'banner'>>) => void;
  tool: DrawTool;
  penColor: string;
  penWidth: number;
  penShape: PenShape;
  canUndoStroke: boolean;
  onChangeTool: (tool: DrawTool) => void;
  onChangePenColor: (color: string) => void;
  onChangePenWidth: (width: number) => void;
  onChangePenShape: (shape: PenShape) => void;
  onUndoStroke: () => void;
  onAddText: () => void;
  onPickImages: () => void;
  onAddSticker: (emoji: string) => void;
  onAddDeck: () => void;
  onAddRoller: (kind: 'die' | 'coin' | 'spinner') => void;
  onAddTimer: () => void;
  onPlayCard: (itemId: string, faceUp: boolean) => void;
  onDropCard: (itemId: string, left: number, top: number, faceUp: boolean) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetZoom: () => void;
  onCenterOrigin: () => void;
  onToggleFollowPeer: (peerId: string) => void;
  onStopFollowing: () => void;
  onShowPeople: () => void;
}

export function Hud({
  width,
  profile,
  peers,
  seenByPeers,
  seeingPeers,
  followedPeer,
  zoom,
  hasDeck,
  handCards,
  cardFaces,
  roomLook,
  onChangeRoomLook,
  tool,
  penColor,
  penWidth,
  penShape,
  canUndoStroke,
  onChangeTool,
  onChangePenColor,
  onChangePenWidth,
  onChangePenShape,
  onUndoStroke,
  onAddText,
  onPickImages,
  onAddSticker,
  onAddDeck,
  onAddRoller,
  onAddTimer,
  onPlayCard,
  onDropCard,
  onZoomIn,
  onZoomOut,
  onResetZoom,
  onCenterOrigin,
  onToggleFollowPeer,
  onStopFollowing,
  onShowPeople,
}: HudProps): React.ReactElement {
  const narrow = width < 560;
  const zoomInCorner = width >= ZOOM_IN_CORNER_FROM_WIDTH;
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [addMenuView, setAddMenuView] = useState<AddMenuView>('menu');
  const [styleOpen, setStyleOpen] = useState(false);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent): void => {
      const target = event.target instanceof HTMLElement ? event.target : null;
      const typing = target !== null && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (typing || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === 'Escape') {
        setAddMenuOpen(false);
        setStyleOpen(false);
        if (followedPeer) onStopFollowing();
        return;
      }
      if (event.key.toLowerCase() !== 'a') return;
      setStyleOpen(false);
      setAddMenuView('menu');
      setAddMenuOpen((open) => !open);
      event.preventDefault();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [followedPeer, onStopFollowing]);

  const followPill = followedPeer ? (
    <div style={{ pointerEvents: 'auto', maxWidth: '100%', flex: 'none' }}>
      <Row align="center" gap={8} padding={{ x: 12, y: 6 }} radius="full" style={{ backgroundColor: followedPeer.color }}>
        <Glyph icon={IconEyeOpen} size={ICON_SIZE} color={readableForeground(followedPeer.color)} />
        <Text
          text={`Following ${followedPeer.name}`}
          size="2xs"
          fontWeight="semibold"
          color={readableForeground(followedPeer.color)}
          truncate
          style={{ flexShrink: 1 }}
        />
        <Pressable accessibilityRole="button" accessibilityLabel="Stop following" onPress={onStopFollowing} style={{ padding: 2 }}>
          <Glyph icon={IconCrossSmall} size={ICON_SIZE} color={readableForeground(followedPeer.color)} />
        </Pressable>
      </Row>
    </div>
  ) : null;

  const drawOptions = { tool, onChangeTool, penColor, penWidth, penShape, onChangePenShape, onChangePenColor, onChangePenWidth };
  const closeAddMenu = (): void => {
    setAddMenuOpen(false);
  };

  const sidebar = styleOpen ? (
    <PlaygroundLook
      roomLook={roomLook}
      onChangeRoomLook={onChangeRoomLook}
      onClose={() => {
        setStyleOpen(false);
      }}
    />
  ) : addMenuOpen ? (
    <AddMenu
      view={addMenuView}
      onChangeView={setAddMenuView}
      hasDeck={hasDeck}
      onAddDeck={onAddDeck}
      onAddRoller={onAddRoller}
      onAddTimer={onAddTimer}
      onAddText={onAddText}
      onPickImages={onPickImages}
      onAddSticker={onAddSticker}
      onClose={closeAddMenu}
    />
  ) : tool !== 'move' && !narrow ? (
    <DrawPanel {...drawOptions} />
  ) : null;

  return (
    <div style={HUD_LAYER_STYLE}>
      <div style={{ display: 'flex', justifyContent: 'flex-end', flex: 'none', minHeight: 32 }}>
        <PeerAvatars
          peers={peers.filter((peer) => peer.activity === 'playground')}
          peerIdsSeeingMe={new Set(seenByPeers.map((peer) => peer.id))}
          peerIdsInMyView={new Set(seeingPeers.map((peer) => peer.id))}
          followedPeerId={followedPeer?.id ?? null}
          onToggleFollowPeer={onToggleFollowPeer}
          onShowAllPeers={onShowPeople}
        />
      </div>
      <div style={{ ...HUD_STACK_STYLE, flex: '1 1 0', minHeight: 0, alignItems: 'flex-end' }}>
        {roomLook.party ? (
          <div
            role="status"
            className="pg-party-banner"
            style={{
              alignSelf: 'center',
              flex: 'none',
              maxWidth: '100%',
              padding: '8px 20px',
              borderRadius: 999,
              backgroundColor: profile.color,
              color: readableForeground(profile.color),
              fontFamily: fontName.head,
              fontSize: 20,
              lineHeight: '28px',
              textAlign: 'center',
            }}
          >
            {`🎉 ${roomLook.banner.trim() || 'Party time'} 🎉`}
          </div>
        ) : null}
        {sidebar}
      </div>
      <div style={{ ...HUD_STACK_STYLE, flex: '0 1 auto', minHeight: 0, alignItems: 'center' }}>
        {followPill}
        {tool !== 'move' && narrow ? <PenOptions {...drawOptions} /> : null}
        <HandTray cards={handCards} faces={cardFaces} zoom={zoom} onPlayCard={onPlayCard} onDropCard={onDropCard} />
        <div
          style={{
            position: 'relative',
            alignSelf: 'stretch',
            flex: 'none',
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: zoomInCorner ? 'center' : 'space-between',
            gap: 8,
          }}
        >
          <div style={zoomInCorner ? { position: 'absolute', left: 0, bottom: 0 } : undefined}>
            <ZoomControl
              zoom={zoom}
              compact={narrow}
              onZoomIn={onZoomIn}
              onZoomOut={onZoomOut}
              onResetZoom={onResetZoom}
              onCenterOrigin={onCenterOrigin}
            />
          </div>
          <BottomBar
            tool={tool}
            canUndo={canUndoStroke}
            addMenuOpen={addMenuOpen}
            styleOpen={styleOpen}
            addBusy={false}
            onChangeTool={onChangeTool}
            onUndo={onUndoStroke}
            onToggleStyle={() => {
              setAddMenuOpen(false);
              setStyleOpen((open) => !open);
            }}
            onToggleAddMenu={() => {
              setStyleOpen(false);
              setAddMenuView('menu');
              setAddMenuOpen((open) => !open);
            }}
          />
        </div>
      </div>
    </div>
  );
}
