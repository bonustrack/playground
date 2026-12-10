import { IconArrowUp } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconArrowUp';
import { IconChainLink3 } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconChainLink3';
import { IconCrossSmall } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCrossSmall';
import { IconAnonymous } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconAnonymous';
import { IconCrown } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCrown';
import { IconFlag1 } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconFlag1';
import { IconFlashcards } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconFlashcards';
import { IconGamepad } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconGamepad';
import { IconHand5Finger } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconHand5Finger';
import { IconMicrophoneOff } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconMicrophoneOff';
import { IconPaintBrush } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconPaintBrush';
import { IconYoutube } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconYoutube';
import { Button } from '@stage-labs/kit/react-native/button';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { Text } from '@stage-labs/kit/react-native/text';
import { useKitPalette, useKitScheme } from '@stage-labs/kit/react-native/theme-context';
import { fontName } from '@stage-labs/kit/tokens';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { MAX_CHAT_TEXT_LENGTH, type ChatMessage } from '../board';
import { Avatar } from '../components/Avatar';
import { HoverTip } from '../components/Tips';
import type { Activity } from '../presence';
import { ICON_SIZE } from '../ui';
import { ACTIVITY_NAMES, type Participant, type SidePanelView } from './types';
import type { LobbyPerson } from './Shell';
import { GENERIC_ACTIVITIES, GENERIC_ACTIVITY_IDS, type GenericActivity } from '../activities/registry';

const GENERIC_ICONS: Record<GenericActivity, Parameters<typeof Glyph>[0]['icon']> = {
  poker: IconFlashcards,
  chess: IconCrown,
  misterwhite: IconAnonymous,
  bataille: IconHand5Finger,
};

const COMPOSER_MAX_HEIGHT = 210;

const TABS: { view: SidePanelView; label: string }[] = [
  { view: 'chat', label: 'Chat' },
  { view: 'people', label: 'People' },
  { view: 'transcript', label: 'Transcript' },
  { view: 'effects', label: 'Effects' },
  { view: 'activities', label: 'Activities' },
];

export interface RaceSummary {
  detail: string;
  action: string;
}

interface ActivityCardProps {
  activity: Activity;
  icon: Parameters<typeof Glyph>[0]['icon'];
  tint: string;
  detail: string;
  action: string;
  players: string;
  open: boolean;
  people: Participant[];
  onSelect: () => void;
  onClose: () => void;
}

function ActivityCard({ activity, icon, tint, detail, action, players, open, people, onSelect, onClose }: ActivityCardProps): React.ReactElement {
  const palette = useKitPalette();
  const name = ACTIVITY_NAMES[activity];
  return (
    <div
      role="group"
      aria-label={name}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        padding: 10,
        borderRadius: 16,
        border: `1px solid ${open ? palette.link : palette.border}`,
      }}
    >
      <div
        style={{
          width: 48,
          height: 48,
          flex: 'none',
          borderRadius: 12,
          backgroundColor: tint,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Glyph icon={icon} size={ICON_SIZE} color="#ffffff" />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0, flex: 1 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
          <div style={{ minWidth: 0, flexShrink: 1 }}>
            <Text text={name} size="xs" fontWeight="semibold" color="link" truncate />
          </div>
          <div
            aria-label={`${players} players`}
            style={{ flex: 'none', padding: '0 6px', borderRadius: 999, border: `1px solid ${palette.border}`, display: 'flex', alignItems: 'center' }}
          >
            <Text text={`${players} players`} size="3xs" color="secondary" />
          </div>
        </div>
        <Text text={detail} size="3xs" color="secondary" truncate />
      </div>
      {people.length > 0 ? (
        <div style={{ display: 'flex', alignItems: 'center', flex: 'none' }} aria-label={`${people.length} in ${name}`}>
          {people.slice(0, 3).map((person, index) => (
            <div key={person.id} style={{ marginLeft: index === 0 ? 0 : -8, borderRadius: 999, border: `2px solid ${palette.bg}` }}>
              <Avatar address={person.avatar} name={person.name} color={person.color} size={24} />
            </div>
          ))}
        </div>
      ) : null}
      {open ? (
        <Button
          size="sm"
          variant="outline"
          color="secondary"
          pill
          label="Close"
          accessibility={{ label: `Close ${name}` }}
          onPress={onClose}
        />
      ) : (
        <Button size="sm" variant="primary" pill label={action} accessibility={{ label: `${action} ${name}` }} onPress={onSelect} />
      )}
    </div>
  );
}

function ChatView({
  messages,
  mySessionId,
  connecting,
  onSend,
}: {
  messages: ChatMessage[];
  mySessionId: string | null;
  connecting: boolean;
  onSend: (text: string) => void;
}): React.ReactElement {
  const palette = useKitPalette();
  const scheme = useKitScheme();
  const [draft, setDraft] = useState('');
  const historyRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const history = historyRef.current;
    if (history) history.scrollTop = history.scrollHeight;
  }, [messages]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useLayoutEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.style.height = 'auto';
    input.style.height = `${Math.min(COMPOSER_MAX_HEIGHT, input.scrollHeight)}px`;
  }, [draft]);

  const submit = (): void => {
    if (draft.trim()) onSend(draft);
    setDraft('');
  };

  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div
        ref={historyRef}
        role="log"
        aria-label="Room conversation"
        style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 14, padding: '4px 2px' }}
      >
        {messages.length === 0 ? (
          <Text
            text={connecting ? 'Connecting to the room...' : 'Messages are seen by everyone in the room while they are here.'}
            size="2xs"
            color="secondary"
          />
        ) : null}
        {messages.map((message) => (
          <div key={message.id} style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
            <Avatar address={message.avatar ?? ''} name={message.name} color={message.color} size={32} />
            <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'baseline' }}>
                <span style={{ fontFamily: fontName.head, fontSize: 16, color: palette.link }}>
                  {message.authorId === mySessionId ? 'You' : message.name}
                </span>
                <span style={{ fontFamily: fontName.sans, fontSize: 13, color: palette.sub }}>
                  {new Date(message.sentAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                </span>
              </div>
              <span style={{ fontFamily: fontName.sans, fontSize: 17, lineHeight: '25px', color: palette.link, overflowWrap: 'anywhere' }}>
                {message.text}
              </span>
            </div>
          </div>
        ))}
      </div>
      <div style={{ flex: 'none', display: 'flex', flexDirection: 'column', padding: '10px 11px', borderRadius: 8, backgroundColor: palette.border }}>
        <textarea
          ref={inputRef}
          className="pg-chat-input"
          aria-label="Chat message"
          placeholder="Send a message"
          rows={1}
          value={draft}
          maxLength={MAX_CHAT_TEXT_LENGTH}
          enterKeyHint="send"
          autoComplete="off"
          onChange={(event) => {
            setDraft(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            event.stopPropagation();
            submit();
          }}
          style={{ color: palette.link, fontFamily: fontName.sans, ['--pg-placeholder' as string]: palette.sub }}
        />
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', height: 40 }}>
          <HoverTip label="Send" shortcut="Enter">
            <Button
              size="md"
              variant="primary"
              uniform
              pill
              disabled={!draft.trim()}
              accessibility={{ label: 'Send message' }}
              onPress={submit}
            >
              <Glyph icon={IconArrowUp} size={20} color={scheme === 'dark' ? '#000000' : '#ffffff'} />
            </Button>
          </HoverTip>
        </div>
      </div>
    </div>
  );
}

function PeopleView({
  participants,
  lobby,
  copied,
  onCopyLink,
}: {
  participants: Participant[];
  lobby: readonly LobbyPerson[];
  copied: boolean;
  onCopyLink: () => void;
}): React.ReactElement {
  const palette = useKitPalette();
  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 14 }}>
      <Button
        size="md"
        variant="primary"
        pill
        iconStart={<Glyph icon={IconChainLink3} size={ICON_SIZE} color={palette.bg} />}
        label={copied ? 'Link copied' : 'Copy the invite link'}
        onPress={onCopyLink}
      />
      {lobby.length > 0 ? (
        <>
          <Text text={`In the lobby · ${lobby.length}`} size="2xs" fontWeight="semibold" color="secondary" />
          <div role="list" aria-label="People in the lobby" style={{ flex: 'none', display: 'flex', flexDirection: 'column', gap: 4 }}>
            {lobby.map((person) => (
              <div key={person.id} role="listitem" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '6px 2px' }}>
                <Avatar address={person.avatar} name={person.name} color={person.color} size={32} />
                <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
                  <Text text={person.name} size="sm" fontWeight="medium" color="link" truncate />
                  <Text text="Getting ready to join" size="2xs" color="secondary" />
                </div>
              </div>
            ))}
          </div>
        </>
      ) : null}
      <Text text={`In the room · ${participants.length}`} size="2xs" fontWeight="semibold" color="secondary" />
      <div
        role="list"
        aria-label="People in the room"
        style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}
      >
        {participants.map((person) => (
          <div key={person.id} role="listitem" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '6px 2px' }}>
            <Avatar address={person.avatar} name={person.name} color={person.color} size={32} />
            <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
              <Text text={person.isMe ? `${person.name} (You)` : person.name} size="sm" fontWeight="medium" color="link" truncate />
              {person.activity ? <Text text={`In ${ACTIVITY_NAMES[person.activity]}`} size="2xs" color="secondary" /> : null}
            </div>
            {person.hand ? (
              <span role="img" aria-label={`${person.name} raised a hand`} style={{ fontSize: 18 }}>
                ✋
              </span>
            ) : null}
            {person.micOn ? null : (
              <span role="img" aria-label={`${person.name}'s microphone is off`} style={{ display: 'flex' }}>
                <Glyph icon={IconMicrophoneOff} size={ICON_SIZE} color={palette.sub} />
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export interface SidePanelProps {
  view: SidePanelView;
  overlay: boolean;
  participants: Participant[];
  lobby: readonly LobbyPerson[];
  activity: Activity | null;
  race: RaceSummary;
  watch: RaceSummary;
  messages: ChatMessage[];
  mySessionId: string | null;
  connecting: boolean;
  copied: boolean;
  onChangeView: (view: SidePanelView) => void;
  onClose: () => void;
  onSelectActivity: (activity: Activity) => void;
  onCloseActivity: () => void;
  onSendChat: (text: string) => void;
  onCopyLink: () => void;
  transcript: React.ReactNode;
  effects: React.ReactNode;
  showTranscriptTab: boolean;
  notice?: React.ReactNode;
}

export function SidePanel({
  view,
  overlay,
  participants,
  lobby,
  activity,
  race,
  watch,
  messages,
  mySessionId,
  connecting,
  copied,
  onChangeView,
  onClose,
  onSelectActivity,
  onCloseActivity,
  onSendChat,
  onCopyLink,
  transcript,
  effects,
  showTranscriptTab,
  notice,
}: SidePanelProps): React.ReactElement {
  const palette = useKitPalette();
  const inPlayground = participants.filter((person) => person.activity === 'playground');
  const inRace = participants.filter((person) => person.activity === 'race');
  const inWatch = participants.filter((person) => person.activity === 'watch');
  const inCity = participants.filter((person) => person.activity === 'city');
  const playgroundDetail = inPlayground.length === 0 ? 'Draw, add photos and roll dice' : `${inPlayground.length} inside`;

  return (
    <aside
      aria-label="Side panel"
      style={{
        position: overlay ? 'absolute' : 'relative',
        inset: overlay ? 0 : undefined,
        zIndex: overlay ? 40 : undefined,
        width: overlay ? undefined : 360,
        flex: 'none',
        display: 'flex',
        flexDirection: 'column',
        gap: 14,
        padding: 16,
        borderRadius: overlay ? 0 : 20,
        backgroundColor: palette.bg,
        border: overlay ? 'none' : `1px solid ${palette.border}`,
        boxSizing: 'border-box',
        minHeight: 0,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <div role="tablist" aria-label="Side panel" style={{ display: 'flex', gap: 2, minWidth: 0, overflowX: 'auto' }}>
          {TABS.filter(
            (tab) => tab.view === view || (tab.view === 'transcript' ? showTranscriptTab : tab.view !== 'effects'),
          ).map((tab) => (
            <Button
              key={tab.view}
              size="sm"
              variant={tab.view === view ? 'primary' : 'ghost'}
              color={tab.view === view ? undefined : 'secondary'}
              pill
              style={{ paddingHorizontal: 10 }}
              label={tab.label}
              accessibility={{ label: tab.label }}
              onPress={() => {
                onChangeView(tab.view);
              }}
            />
          ))}
        </div>
        <HoverTip label="Close" shortcut="Esc">
          <Button
            size="sm"
            variant="ghost"
            color="secondary"
            uniform
            pill
            accessibility={{ label: 'Close the side panel' }}
            onPress={onClose}
          >
            <Glyph icon={IconCrossSmall} size={ICON_SIZE} color={palette.sub} />
          </Button>
        </HoverTip>
      </div>
      {notice}

      {view === 'activities' ? (
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <ActivityCard
            activity="playground"
            players="1+"
            icon={IconPaintBrush}
            tint="#7b5cff"
            detail={playgroundDetail}
            action="Open"
            open={activity === 'playground'}
            people={inPlayground}
            onSelect={() => {
              onSelectActivity('playground');
            }}
            onClose={onCloseActivity}
          />
          <ActivityCard
            activity="watch"
            players="1+"
            icon={IconYoutube}
            tint="#ff3b30"
            detail={watch.detail}
            action={watch.action}
            open={activity === 'watch'}
            people={inWatch}
            onSelect={() => {
              onSelectActivity('watch');
            }}
            onClose={onCloseActivity}
          />
          <ActivityCard
            activity="city"
            players="1+"
            icon={IconGamepad}
            tint="#ff8a3d"
            detail={inCity.length === 0 ? 'Open world: drive, run and blast' : `${inCity.length} playing`}
            action="Play"
            open={activity === 'city'}
            people={inCity}
            onSelect={() => {
              onSelectActivity('city');
            }}
            onClose={onCloseActivity}
          />
          <ActivityCard
            activity="race"
            players="1+"
            icon={IconFlag1}
            tint="#ff4f8b"
            detail={race.detail}
            action={race.action}
            open={activity === 'race'}
            people={inRace}
            onSelect={() => {
              onSelectActivity('race');
            }}
            onClose={onCloseActivity}
          />
          {GENERIC_ACTIVITY_IDS.map((id) => {
            const playing = participants.filter((person) => person.activity === id);
            const definition = GENERIC_ACTIVITIES[id];
            return (
              <ActivityCard
                key={id}
                activity={id}
                icon={GENERIC_ICONS[id]}
                tint={definition.tint}
                detail={playing.length === 0 ? definition.detail : `${playing.length} playing`}
                action={definition.action}
                players={definition.players}
                open={activity === id}
                people={playing}
                onSelect={() => {
                  onSelectActivity(id);
                }}
                onClose={onCloseActivity}
              />
            );
          })}
        </div>
      ) : view === 'chat' ? (
        <ChatView messages={messages} mySessionId={mySessionId} connecting={connecting} onSend={onSendChat} />
      ) : view === 'transcript' ? (
        transcript
      ) : view === 'effects' ? (
        effects
      ) : (
        <PeopleView participants={participants} lobby={lobby} copied={copied} onCopyLink={onCopyLink} />
      )}
    </aside>
  );
}
