import { translate, useLanguage } from '../language';
import { IconApps } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconApps';
import { IconBubble2 } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconBubble2';
import { IconCallCancel } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCallCancel';
import { IconCheckmark1 } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCheckmark1';
import { IconDotGrid1x3Horizontal } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconDotGrid1x3Horizontal';
import { IconEmojiSmile } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconEmojiSmile';
import { IconHand5Finger } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconHand5Finger';
import { IconMicrophone } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconMicrophone';
import { IconMicrophoneOff } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconMicrophoneOff';
import { IconPeople } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconPeople';
import { IconArrowShareRight } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconArrowShareRight';
import { IconShareScreen } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconShareScreen';
import { IconVideo } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconVideo';
import { IconVideoOff } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconVideoOff';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { useKitPalette, useKitScheme } from '@stage-labs/kit/react-native/theme-context';
import { fontName } from '@stage-labs/kit/tokens';
import { memo, useEffect, useState } from 'react';
import { HoverTip } from '../components/Tips';
import { ICON_SIZE } from '../ui';
import { AvatarStack, listNames, type LobbyPerson } from './Shell';
import type { SidePanelView } from './types';

const DANGER = '#e5484d';
const BUTTON_SIZE = 48;

type Tone = 'plain' | 'danger' | 'active';

interface ControlButtonProps {
  icon: Parameters<typeof Glyph>[0]['icon'];
  label: string;
  tip: string;
  shortcut?: string;
  tone?: Tone;
  dot?: boolean;
  count?: number;
  busy?: boolean;
  small?: boolean;
  tiny?: boolean;
  onPress: () => void;
}

function ControlButton({
  icon,
  label,
  tip,
  shortcut,
  tone = 'plain',
  dot = false,
  count,
  busy = false,
  small = false,
  tiny = false,
  onPress,
}: ControlButtonProps): React.ReactElement {
  const size = tiny ? 38 : small ? 44 : BUTTON_SIZE;
  const palette = useKitPalette();
  const scheme = useKitScheme();
  const plainBackground = scheme === 'dark' ? '#2f2f35' : '#ffffff';
  const background = tone === 'danger' ? DANGER : tone === 'active' ? palette.link : plainBackground;
  const foreground = tone === 'danger' ? '#ffffff' : tone === 'active' ? palette.bg : palette.link;
  return (
    <HoverTip label={tip} shortcut={shortcut}>
      <button
        type="button"
        className="pg-control"
        aria-label={label}
        aria-pressed={tone === 'active' ? true : undefined}
        aria-busy={busy || undefined}
        onClick={onPress}
        style={{
          position: 'relative',
          flex: 'none',
          width: size,
          height: size,
          borderRadius: 999,
          border: 'none',
          backgroundColor: background,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
          opacity: busy ? 0.6 : 1,
          padding: 0,
        }}
      >
        <Glyph icon={icon} size={ICON_SIZE} color={foreground} />
        {dot ? (
          <span style={{ position: 'absolute', top: 8, right: 8, width: 10, height: 10, borderRadius: 999, backgroundColor: DANGER }} />
        ) : null}
        {count !== undefined ? (
          <span
            style={{
              position: 'absolute',
              top: -4,
              right: -4,
              minWidth: 20,
              height: 20,
              padding: '0 5px',
              boxSizing: 'border-box',
              borderRadius: 999,
              backgroundColor: palette.link,
              color: palette.bg,
              fontFamily: fontName.sans,
              fontSize: 12,
              fontWeight: 600,
              lineHeight: '20px',
              textAlign: 'center',
            }}
          >
            {count}
          </span>
        ) : null}
      </button>
    </HoverTip>
  );
}

function callDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = String(total % 60).padStart(2, '0');
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}` : `${minutes}:${seconds}`;
}

function LobbyPill({ lobby, onOpenPeople }: { lobby: readonly LobbyPerson[]; onOpenPeople: () => void }): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  const text = lobby.length > 2 ? translate('{0} people are in the lobby', lobby.length) : translate('{0} {1} in the lobby', listNames(lobby), lobby.length === 1 ? translate('is') : translate('are'));
  return (
    <button
      type="button"
      onClick={onOpenPeople}
      aria-label={translate('{0}, show people', text)}
      style={{
        flex: '0 1 auto',
        minWidth: 0,
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '2px 12px 2px 2px',
        borderRadius: 999,
        border: 'none',
        backgroundColor: palette.bg,
        color: palette.link,
        fontFamily: fontName.sans,
        fontSize: 13,
        cursor: 'pointer',
      }}
    >
      <AvatarStack people={lobby} size={24} />
      <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{text}</span>
    </button>
  );
}

function Clock({
  joinedAt,
  transcriptOn,
  lobby,
  onOpenTranscript,
  onOpenPeople,
}: {
  joinedAt: number;
  transcriptOn: boolean;
  lobby: readonly LobbyPerson[];
  onOpenTranscript: () => void;
  onOpenPeople: () => void;
}): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => {
      window.clearInterval(timer);
    };
  }, []);
  const time = new Date(now).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        minWidth: 0,
        fontFamily: fontName.sans,
        fontSize: 15,
        color: palette.link,
        whiteSpace: 'nowrap',
      }}
    >
      <span>{time}</span>
      <span style={{ width: 1, height: 16, backgroundColor: palette.border }} />
      <span aria-label={translate('Time in this call')} style={{ fontVariantNumeric: 'tabular-nums' }}>
        {callDuration(now - joinedAt)}
      </span>
      {transcriptOn ? (
        <button
          type="button"
          onClick={onOpenTranscript}
          aria-label={translate('Transcript is on, open it')}
          style={{
            flex: 'none',
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '4px 10px',
            borderRadius: 999,
            border: 'none',
            backgroundColor: palette.bg,
            color: palette.link,
            fontFamily: fontName.sans,
            fontSize: 13,
            cursor: 'pointer',
          }}
        >
          <span style={{ width: 8, height: 8, borderRadius: 999, backgroundColor: DANGER }} />
          {translate('Transcript')}
        </button>
      ) : null}
      {lobby.length > 0 ? <LobbyPill lobby={lobby} onOpenPeople={onOpenPeople} /> : null}
    </div>
  );
}

export interface ControlBarProps {
  joinedAt: number;
  compact: boolean;
  tight: boolean;
  micOn: boolean;
  camOn: boolean;
  mediaBusy: boolean;
  presenting: boolean;
  handRaised: boolean;
  reactionsOpen: boolean;
  moreOpen: boolean;
  panel: SidePanelView | null;
  unreadChat: boolean;
  unreadInvite: boolean;
  peopleCount: number;
  lobby: readonly LobbyPerson[];
  onToggleMic: () => void;
  onToggleCam: () => void;
  onTogglePresent: () => void;
  onToggleReactions: () => void;
  onToggleHand: () => void;
  onToggleMore: () => void;
  onLeave: () => void;
  onTogglePanel: (view: SidePanelView) => void;
  transcriptOn: boolean;
  copied: boolean;
  onOpenTranscript: () => void;
  onInvite: () => void;
}

export const ControlBar = memo(function ControlBar({
  joinedAt,
  compact,
  tight,
  micOn,
  camOn,
  mediaBusy,
  presenting,
  handRaised,
  reactionsOpen,
  moreOpen,
  panel,
  unreadChat,
  unreadInvite,
  peopleCount,
  lobby,
  onToggleMic,
  onToggleCam,
  onTogglePresent,
  onToggleReactions,
  onToggleHand,
  onToggleMore,
  onLeave,
  onTogglePanel,
  transcriptOn,
  copied,
  onOpenTranscript,
  onInvite,
}: ControlBarProps): React.ReactElement {
  useLanguage();
  const activitiesLabel = panel === 'activities' ? translate('Close activities') : unreadInvite ? translate('Open activities, new invitation') : translate('Open activities');
  const center = (
    <div role="toolbar" aria-label={translate('Call controls')} style={{ display: 'flex', alignItems: 'center', gap: compact ? 6 : 8, flex: 'none' }}>
      <ControlButton
        icon={micOn ? IconMicrophone : IconMicrophoneOff}
        label={micOn ? translate('Turn off microphone') : translate('Turn on microphone')}
        tip={micOn ? translate('Turn off microphone') : translate('Turn on microphone')}
        shortcut="M"
        tone={micOn ? 'plain' : 'danger'}
        busy={mediaBusy}
        onPress={onToggleMic}
      />
      <ControlButton
        icon={camOn ? IconVideo : IconVideoOff}
        label={camOn ? translate('Turn off camera') : translate('Turn on camera')}
        tip={camOn ? translate('Turn off camera') : translate('Turn on camera')}
        shortcut="C"
        tone={camOn ? 'plain' : 'danger'}
        busy={mediaBusy}
        onPress={onToggleCam}
      />
      {compact ? null : (
        <ControlButton
          icon={IconShareScreen}
          label={presenting ? translate('Stop presenting') : translate('Present your screen')}
          tip={presenting ? translate('Stop presenting') : translate('Present your screen')}
          tone={presenting ? 'active' : 'plain'}
          onPress={onTogglePresent}
        />
      )}
      <ControlButton
        icon={IconEmojiSmile}
        label={reactionsOpen ? translate('Close reactions') : translate('Send a reaction')}
        tip={translate('Send a reaction')}
        shortcut="F"
        tone={reactionsOpen ? 'active' : 'plain'}
        onPress={onToggleReactions}
      />
      <ControlButton
        icon={IconHand5Finger}
        label={handRaised ? translate('Lower your hand') : translate('Raise your hand')}
        tip={handRaised ? translate('Lower your hand') : translate('Raise your hand')}
        shortcut="U"
        tone={handRaised ? 'active' : 'plain'}
        onPress={onToggleHand}
      />
      <ControlButton
        icon={IconDotGrid1x3Horizontal}
        label={moreOpen ? translate('Close more options') : translate('More options')}
        tip={translate('More options')}
        tone={moreOpen ? 'active' : 'plain'}
        onPress={onToggleMore}
      />
      <ControlButton icon={IconCallCancel} label={translate('Leave the call')} tip={translate('Leave the call')} tone="danger" onPress={onLeave} />
    </div>
  );

  const side = (
    <div role="toolbar" aria-label={translate('Panels')} style={{ display: 'flex', alignItems: 'center', gap: compact ? 6 : 8, flex: 'none' }}>
      <ControlButton
        icon={copied ? IconCheckmark1 : IconArrowShareRight}
        label={copied ? translate('Invite link copied') : translate('Copy the invite link')}
        tip={copied ? translate('Link copied') : translate('Invite people')}
        shortcut="K"
        tone={copied ? 'active' : 'plain'}
        onPress={onInvite}
      />
      <ControlButton
        icon={IconApps}
        label={activitiesLabel}
        tip={translate('Activities')}
        tone={panel === 'activities' ? 'active' : 'plain'}
        dot={unreadInvite}
        onPress={() => {
          onTogglePanel('activities');
        }}
      />
      <ControlButton
        icon={IconBubble2}
        label={panel === 'chat' ? translate('Close chat') : unreadChat ? translate('Open chat, new messages') : translate('Open chat')}
        tip={translate('Chat with everyone')}
        shortcut="Enter"
        tone={panel === 'chat' ? 'active' : 'plain'}
        dot={unreadChat && panel !== 'chat'}
        onPress={() => {
          onTogglePanel('chat');
        }}
      />
      <ControlButton
        icon={IconPeople}
        label={panel === 'people' ? translate('Close the people list') : translate('Show everyone, {0} in the room', peopleCount)}
        tip={translate('People')}
        tone={panel === 'people' ? 'active' : 'plain'}
        count={peopleCount}
        onPress={() => {
          onTogglePanel('people');
        }}
      />
    </div>
  );

  if (compact) {
    return (
      <div
        role="toolbar"
        aria-label={translate('Call controls')}
        style={{
          flex: 'none',
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          gap: tight ? 4 : 6,
          padding: '8px 8px 12px',
        }}
      >
        <ControlButton
          small
          tiny={tight}
          icon={micOn ? IconMicrophone : IconMicrophoneOff}
          label={micOn ? translate('Turn off microphone') : translate('Turn on microphone')}
          tip={micOn ? translate('Turn off microphone') : translate('Turn on microphone')}
          tone={micOn ? 'plain' : 'danger'}
          busy={mediaBusy}
          onPress={onToggleMic}
        />
        <ControlButton
          small
          tiny={tight}
          icon={camOn ? IconVideo : IconVideoOff}
          label={camOn ? translate('Turn off camera') : translate('Turn on camera')}
          tip={camOn ? translate('Turn off camera') : translate('Turn on camera')}
          tone={camOn ? 'plain' : 'danger'}
          busy={mediaBusy}
          onPress={onToggleCam}
        />
        <ControlButton
          small
          tiny={tight}
          icon={IconEmojiSmile}
          label={reactionsOpen ? translate('Close reactions') : translate('Send a reaction')}
          tip={translate('Send a reaction')}
          tone={reactionsOpen || handRaised ? 'active' : 'plain'}
          onPress={onToggleReactions}
        />
        <ControlButton
          small
          tiny={tight}
          icon={IconApps}
          label={activitiesLabel}
          tip={translate('Activities')}
          tone={panel === 'activities' ? 'active' : 'plain'}
          dot={unreadInvite}
          onPress={() => {
            onTogglePanel('activities');
          }}
        />
        <ControlButton
          small
          tiny={tight}
          icon={IconBubble2}
          label={panel === 'chat' ? translate('Close chat') : unreadChat ? translate('Open chat, new messages') : translate('Open chat')}
          tip={translate('Chat with everyone')}
          tone={panel === 'chat' ? 'active' : 'plain'}
          dot={unreadChat && panel !== 'chat'}
          onPress={() => {
            onTogglePanel('chat');
          }}
        />
        <ControlButton
          small
          tiny={tight}
          icon={IconDotGrid1x3Horizontal}
          label={moreOpen ? translate('Close more options') : translate('More options')}
          tip={translate('More options')}
          tone={moreOpen || panel === 'people' ? 'active' : 'plain'}
          dot={transcriptOn || lobby.length > 0}
          onPress={onToggleMore}
        />
        <ControlButton
          small
          tiny={tight}
          icon={IconCallCancel}
          label={translate('Leave the call')}
          tip={translate('Leave the call')}
          tone="danger"
          onPress={onLeave}
        />
      </div>
    );
  }

  return (
    <div
      style={{
        flex: 'none',
        height: 80,
        display: 'grid',
        gridTemplateColumns: '1fr auto 1fr',
        alignItems: 'center',
        gap: 16,
        padding: '0 20px',
      }}
    >
      <Clock
        joinedAt={joinedAt}
        transcriptOn={transcriptOn}
        lobby={lobby}
        onOpenTranscript={onOpenTranscript}
        onOpenPeople={() => {
          if (panel !== 'people') onTogglePanel('people');
        }}
      />
      {center}
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>{side}</div>
    </div>
  );
});
