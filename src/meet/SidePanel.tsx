import { translate, useLanguage } from '../language';
import { IconArrowUp } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconArrowUp';
import { IconChainLink3 } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconChainLink3';
import { IconCrossSmall } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCrossSmall';
import { IconAnonymous } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconAnonymous';
import { IconCirclesThree } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCirclesThree';
import { IconCrown } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCrown';
import { IconDices } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconDices';
import { IconDotGrid3x3 } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconDotGrid3x3';
import { IconFlag1 } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconFlag1';
import { IconFlashcards } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconFlashcards';
import { IconFolder1 } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconFolder1';
import { IconFootsteps } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconFootsteps';
import { IconGamepad } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconGamepad';
import { IconHand5Finger } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconHand5Finger';
import { IconHandshake } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconHandshake';
import { IconMicrophoneOff } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconMicrophoneOff';
import { IconPaintBrush } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconPaintBrush';
import { IconPaperclip1 } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconPaperclip1';
import { IconPeople } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconPeople';
import { IconTrophy } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconTrophy';
import { IconSketchbook } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconSketchbook';
import { IconYoutube } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconYoutube';
import { Button } from '@stage-labs/kit/react-native/button';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { Text } from '@stage-labs/kit/react-native/text';
import { useKitPalette, useKitScheme } from '@stage-labs/kit/react-native/theme-context';
import { fontName } from '@stage-labs/kit/tokens';
import { withAlpha } from '@stage-labs/kit/badge';
import { memo, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { MAX_CHAT_TEXT_LENGTH, type ChatMessage } from '../board';
import { Avatar } from '../components/Avatar';
import { Guard } from '../components/Guard';
import { lazy } from '../components/lazy';
import { HoverTip } from '../components/Tips';
import type { Activity } from '../presence';
import { ICON_SIZE } from '../ui';
import { ACTIVITY_NAMES, type Participant, type SidePanelView } from './types';
import type { LobbyPerson } from './Shell';
import { GENERIC_ACTIVITIES, GENERIC_ACTIVITY_IDS, type GenericActivity } from '../activities/registry';
import { useFilesValue, useRoomFilesContext } from '../files/useRoomFiles';

const ChatAttachments = lazy(() => import('../files/ChatFiles').then((module) => ({ default: module.Attachments })));
const ChatDraft = lazy(() => import('../files/ChatFiles').then((module) => ({ default: module.Draft })));
const ChatOutbox = lazy(() => import('../files/ChatFiles').then((module) => ({ default: module.Outbox })));

function carriesFiles(event: React.DragEvent): boolean {
  return event.dataTransfer.types.includes('Files');
}

function AttachmentsLoading({ count }: { count: number }): React.ReactElement {
  const palette = useKitPalette();
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
      {Array.from({ length: Math.min(count, 3) }, (_, index) => (
        <div
          key={index}
          className="pg-skeleton"
          style={{ width: 240, maxWidth: '100%', height: 64, borderRadius: 12, backgroundColor: palette.border }}
        />
      ))}
    </div>
  );
}

const GENERIC_ICONS: Record<GenericActivity, Parameters<typeof Glyph>[0]['icon']> = {
  poker: IconFlashcards,
  chess: IconCrown,
  fourrow: IconDotGrid3x3,
  backgammon: IconDices,
  misterwhite: IconAnonymous,
  bataille: IconHand5Finger,
  president: IconTrophy,
  coinche: IconHandshake,
  croquis: IconSketchbook,
  piste: IconFootsteps,
  petanque: IconCirclesThree,
  files: IconFolder1,
};

const COMPOSER_MAX_HEIGHT = 210;

const TABS: { view: SidePanelView; label: string }[] = [
  { view: 'chat', get label() { return translate('Chat'); } },
  { view: 'people', get label() { return translate('People'); } },
  { view: 'transcript', get label() { return translate('Transcript'); } },
  { view: 'effects', get label() { return translate('Effects'); } },
  { view: 'activities', get label() { return translate('Activities'); } },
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
  short: number;
  open: boolean;
  people: Participant[];
  onSelect: () => void;
  onClose: () => void;
}

function minPlayers(players: string): number {
  return Number.parseInt(players, 10) || 1;
}

function playersLabel(players: string): string {
  const [low, high] = players.split('–');
  if (players.endsWith('+')) return translate('For {0} or more players', Number.parseInt(players, 10));
  return high ? translate('For {0} to {1} players', low, high) : translate('For {0} players', players);
}

function ActivityCard({ activity, icon, tint, detail, action, players, short, open, people, onSelect, onClose }: ActivityCardProps): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  const name = ACTIVITY_NAMES[activity];
  return (
    <div
      role="group"
      aria-label={name}
      className="pg-activity-card"
      style={{
        opacity: short > 0 ? 0.5 : 1,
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
        <div className="pg-activity-title" style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
          <div style={{ minWidth: 0, flexShrink: 1 }}>
            <Text text={name} size="xs" fontWeight="semibold" color="link" />
          </div>
          <div aria-label={playersLabel(players)} style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 3 }}>
            <Glyph icon={IconPeople} size={14} color={palette.sub} />
            <Text text={players} size="3xs" color="secondary" />
          </div>
        </div>
        <Text text={short > 0 ? translate('Needs {0} more {1} in the call', short, short === 1 ? translate('person') : translate('people')) : detail} size="3xs" color="secondary" />
      </div>
      {people.length > 0 ? (
        <div style={{ display: 'flex', alignItems: 'center', flex: 'none' }} aria-label={translate('{0} in {1}', people.length, name)}>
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
          label={translate('Close')}
          accessibility={{ label: translate('Close {0}', name) }}
          onPress={onClose}
        />
      ) : (
        <Button size="sm" variant="primary" pill label={action} accessibility={{ label: `${action} ${name}` }} onPress={onSelect} />
      )}
    </div>
  );
}

const ChatHistory = memo(function ChatHistory({ messages, mySessionId }: { messages: ChatMessage[]; mySessionId: string | null }): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  return (
    <>
      {messages.map((message) => (
        <div key={message.id} style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
          <Avatar address={message.avatar ?? ''} name={message.name} color={message.color} size={32} />
          <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'baseline' }}>
              <span style={{ fontFamily: fontName.head, fontSize: 16, color: palette.link }}>
                {message.authorId === mySessionId ? translate('You') : message.name}
              </span>
              <span style={{ fontFamily: fontName.sans, fontSize: 13, color: palette.sub }}>
                {new Date(message.sentAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
              </span>
            </div>
            {message.bare ? null : (
              <span
                style={{ fontFamily: fontName.sans, fontSize: 17, lineHeight: '25px', color: palette.link, overflowWrap: 'anywhere' }}
              >
                {message.text}
              </span>
            )}
            {message.files && message.files.length > 0 ? (
              <Guard label={translate('Files')} look="inline">
                <Suspense fallback={<AttachmentsLoading count={message.files.length} />}>
                  <ChatAttachments keys={message.files} />
                </Suspense>
              </Guard>
            ) : null}
          </div>
        </div>
      ))}
    </>
  );
});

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
  useLanguage();
  const palette = useKitPalette();
  const scheme = useKitScheme();
  const [draft, setDraft] = useState('');
  const historyRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const pickerRef = useRef<HTMLInputElement | null>(null);
  const dragDepth = useRef(0);
  const [dragging, setDragging] = useState(false);
  const [attaching, setAttaching] = useState(0);
  const [attachErrors, setAttachErrors] = useState<string[]>([]);
  const roomFiles = useRoomFilesContext();
  const attached = useFilesValue(roomFiles.engine, (snapshot) => snapshot.draft.length) + attaching;
  const outgoing = useFilesValue(roomFiles.engine, (snapshot) => snapshot.outbox.length);

  useEffect(() => {
    const history = historyRef.current;
    if (history) history.scrollTop = history.scrollHeight;
  }, [messages, outgoing]);

  useEffect(() => {
    if (attachErrors.length === 0) return;
    const timer = setTimeout(() => {
      setAttachErrors([]);
    }, 8000);
    return () => {
      clearTimeout(timer);
    };
  }, [attachErrors]);

  const attach = (files: File[]): void => {
    if (files.length === 0) return;
    setAttachErrors([]);
    setAttaching((count) => count + files.length);
    void roomFiles
      .ensure()
      .then(
        (engine) => {
          setAttachErrors(engine.addDraft(files));
        },
        (error: unknown) => {
          setAttachErrors([error instanceof Error ? error.message : translate('Files cannot be shared right now.')]);
        },
      )
      .finally(() => {
        setAttaching((count) => count - files.length);
      });
    inputRef.current?.focus();
  };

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
    if (attaching > 0) return;
    if (roomFiles.engine?.sendDraft(draft)) setAttachErrors([]);
    else if (draft.trim()) onSend(draft);
    setDraft('');
  };

  return (
    <div
      style={{ position: 'relative', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 10 }}
      onDragEnter={(event) => {
        if (!carriesFiles(event)) return;
        event.preventDefault();
        dragDepth.current += 1;
        setDragging(true);
      }}
      onDragOver={(event) => {
        if (!carriesFiles(event)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
      }}
      onDragLeave={(event) => {
        if (!carriesFiles(event)) return;
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (dragDepth.current === 0) setDragging(false);
      }}
      onDrop={(event) => {
        if (!carriesFiles(event)) return;
        event.preventDefault();
        event.stopPropagation();
        dragDepth.current = 0;
        setDragging(false);
        attach([...event.dataTransfer.files]);
      }}
    >
      <div
        ref={historyRef}
        role="log"
        aria-label={translate('Room conversation')}
        className="pg-scroll"
        style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 14, padding: '4px 2px' }}
      >
        {messages.length === 0 ? (
          <Text
            text={connecting ? translate('Connecting to the room...') : translate('Messages are seen by everyone in the room while they are here.')}
            size="2xs"
            color="secondary"
          />
        ) : null}
        <ChatHistory messages={messages} mySessionId={mySessionId} />
        {outgoing > 0 ? (
          <Guard label={translate('Files')} look="hidden">
            <Suspense fallback={null}>
              <ChatOutbox />
            </Suspense>
          </Guard>
        ) : null}
      </div>
      <div style={{ flex: 'none', display: 'flex', flexDirection: 'column', padding: '10px 11px', borderRadius: 8, backgroundColor: palette.border }}>
        {attached > 0 ? (
          <Guard label={translate('Files')} look="hidden">
            <Suspense
              fallback={
                <div
                  className="pg-skeleton"
                  style={{ width: 196, height: 56, marginBottom: 8, borderRadius: 12, backgroundColor: palette.bg }}
                />
              }
            >
              <ChatDraft pending={attaching} />
            </Suspense>
          </Guard>
        ) : null}
        {attachErrors.map((error) => (
          <span
            key={error}
            role="alert"
            style={{ fontFamily: fontName.sans, fontSize: 14, lineHeight: '20px', color: palette.danger, paddingBottom: 6 }}
          >
            {error}
          </span>
        ))}
        <textarea
          ref={inputRef}
          className="pg-chat-input"
          aria-label={translate('Chat message')}
          placeholder={translate('Send a message')}
          rows={1}
          value={draft}
          maxLength={MAX_CHAT_TEXT_LENGTH}
          enterKeyHint="send"
          autoComplete="off"
          onChange={(event) => {
            setDraft(event.target.value);
          }}
          onPaste={(event) => {
            const files = [...event.clipboardData.files];
            if (files.length === 0) return;
            event.preventDefault();
            event.stopPropagation();
            attach(files);
          }}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            event.stopPropagation();
            submit();
          }}
          style={{ color: palette.link, fontFamily: fontName.sans, ['--pg-placeholder' as string]: palette.sub }}
        />
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: 40 }}>
          <HoverTip label={translate('Attach files')}>
            <Button
              size="md"
              variant="ghost"
              color="secondary"
              uniform
              pill
              accessibility={{ label: translate('Attach files') }}
              onPress={() => {
                pickerRef.current?.click();
              }}
            >
              <Glyph icon={IconPaperclip1} size={ICON_SIZE} color={palette.sub} />
            </Button>
          </HoverTip>
          <HoverTip label={translate('Send')} shortcut="Enter">
            <Button
              size="md"
              variant="primary"
              uniform
              pill
              disabled={attaching > 0 || (!draft.trim() && attached === 0)}
              accessibility={{ label: translate('Send message') }}
              onPress={submit}
            >
              <Glyph icon={IconArrowUp} size={20} color={scheme === 'dark' ? '#000000' : '#ffffff'} />
            </Button>
          </HoverTip>
        </div>
        <input
          ref={pickerRef}
          type="file"
          multiple
          hidden
          aria-label={translate('Choose files to share')}
          onChange={(event) => {
            attach([...(event.target.files ?? [])]);
            event.target.value = '';
          }}
        />
      </div>
      {dragging ? (
        <div
          aria-hidden
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: 5,
            pointerEvents: 'none',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            borderRadius: 12,
            border: `2px dashed ${palette.link}`,
            backgroundColor: withAlpha(palette.bg, 0.94),
          }}
        >
          <Glyph icon={IconPaperclip1} size={ICON_SIZE} color={palette.link} />
          <span style={{ fontFamily: fontName.head, fontSize: 18, color: palette.link }}>{translate('Drop files to share them')}</span>
          <span style={{ fontFamily: fontName.sans, fontSize: 14, color: palette.sub }}>{translate('Up to 10 at once, 50 MB each')}</span>
        </div>
      ) : null}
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
  useLanguage();
  const palette = useKitPalette();
  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 14 }}>
      <Button
        size="md"
        variant="primary"
        pill
        iconStart={<Glyph icon={IconChainLink3} size={ICON_SIZE} color={palette.bg} />}
        label={copied ? translate('Link copied') : translate('Copy the invite link')}
        onPress={onCopyLink}
      />
      {lobby.length > 0 ? (
        <>
          <Text text={translate('In the lobby · {0}', lobby.length)} size="2xs" fontWeight="semibold" color="secondary" />
          <div role="list" aria-label={translate('People in the lobby')} style={{ flex: 'none', display: 'flex', flexDirection: 'column', gap: 4 }}>
            {lobby.map((person) => (
              <div key={person.id} role="listitem" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '6px 2px' }}>
                <Avatar address={person.avatar} name={person.name} color={person.color} size={32} />
                <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
                  <Text text={person.name} size="sm" fontWeight="medium" color="link" truncate />
                  <Text text={translate('Getting ready to join')} size="2xs" color="secondary" />
                </div>
              </div>
            ))}
          </div>
        </>
      ) : null}
      <Text text={translate('In the room · {0}', participants.length)} size="2xs" fontWeight="semibold" color="secondary" />
      <div
        role="list"
        aria-label={translate('People in the room')}
        className="pg-scroll"
        style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}
      >
        {participants.map((person) => (
          <div key={person.id} role="listitem" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '6px 2px' }}>
            <Avatar address={person.avatar} name={person.name} color={person.color} size={32} />
            <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
              <Text text={person.isMe ? translate('{0} (You)', person.name) : person.name} size="sm" fontWeight="medium" color="link" truncate />
              {person.activity ? <Text text={translate('In {0}', ACTIVITY_NAMES[person.activity])} size="2xs" color="secondary" /> : null}
            </div>
            {person.hand ? (
              <span role="img" aria-label={translate('{0} raised a hand', person.name)} style={{ fontSize: 18 }}>
                ✋
              </span>
            ) : null}
            {person.micOn ? null : (
              <span role="img" aria-label={translate("{0}'s microphone is off", person.name)} style={{ display: 'flex' }}>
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

export const SidePanel = memo(function SidePanel({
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
  useLanguage();
  const palette = useKitPalette();
  const inPlayground = participants.filter((person) => person.activity === 'playground');
  const inRace = participants.filter((person) => person.activity === 'race');
  const inWatch = participants.filter((person) => person.activity === 'watch');
  const inCity = participants.filter((person) => person.activity === 'city');
  const playgroundDetail = inPlayground.length === 0 ? translate('Draw, add photos and roll dice') : translate('{0} inside', inPlayground.length);
  const cards: Omit<ActivityCardProps, 'short' | 'open' | 'onSelect' | 'onClose'>[] = [
    { activity: 'playground', players: '1+', icon: IconPaintBrush, tint: '#7b5cff', detail: playgroundDetail, action: translate('Open'), people: inPlayground },
    { activity: 'watch', players: '1+', icon: IconYoutube, tint: '#ff3b30', detail: watch.detail, action: watch.action, people: inWatch },
    {
      activity: 'city',
      players: '1+',
      icon: IconGamepad,
      tint: '#ff8a3d',
      detail: inCity.length === 0 ? translate('Quick matches with your friends') : translate('{0} playing', inCity.length),
      action: translate('Play'),
      people: inCity,
    },
    { activity: 'race', players: '1+', icon: IconFlag1, tint: '#ff4f8b', detail: race.detail, action: race.action, people: inRace },
    ...GENERIC_ACTIVITY_IDS.map((id) => {
      const playing = participants.filter((person) => person.activity === id);
      const definition = GENERIC_ACTIVITIES[id];
      return {
        activity: id,
        players: definition.players,
        icon: GENERIC_ICONS[id],
        tint: definition.tint,
        detail: playing.length === 0 ? definition.detail : `${playing.length} ${definition.busy ?? translate('playing')}`,
        action: definition.action,
        people: playing,
      };
    }),
  ];
  const sized = cards.map((card) => ({
    ...card,
    short: connecting || activity === card.activity || card.people.length > 0 ? 0 : Math.max(0, minPlayers(card.players) - participants.length),
  }));
  const orderedCards = [...sized.filter((card) => card.short === 0), ...sized.filter((card) => card.short > 0)];

  return (
    <aside
      aria-label={translate('Side panel')}
      style={{
        position: overlay ? 'absolute' : 'relative',
        inset: overlay ? 0 : undefined,
        zIndex: overlay ? 40 : undefined,
        width: overlay ? undefined : 360,
        flex: 'none',
        display: 'flex',
        flexDirection: 'column',
        gap: 14,
        padding: overlay ? 10 : 16,
        borderRadius: overlay ? 0 : 20,
        backgroundColor: palette.bg,
        border: overlay ? 'none' : `1px solid ${palette.border}`,
        boxSizing: 'border-box',
        minHeight: 0,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <div role="tablist" aria-label={translate('Side panel')} style={{ display: 'flex', gap: 2, minWidth: 0, overflowX: 'auto' }}>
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
        <HoverTip label={translate('Close')} shortcut="Esc">
          <Button
            size="sm"
            variant="ghost"
            color="secondary"
            uniform
            pill
            accessibility={{ label: translate('Close the side panel') }}
            onPress={onClose}
          >
            <Glyph icon={IconCrossSmall} size={ICON_SIZE} color={palette.sub} />
          </Button>
        </HoverTip>
      </div>
      {notice}

      {view === 'activities' ? (
        <div className="pg-scroll" style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
          {orderedCards.map((card) => (
            <ActivityCard
              key={card.activity}
              {...card}
              open={activity === card.activity}
              onSelect={() => {
                onSelectActivity(card.activity);
              }}
              onClose={onCloseActivity}
            />
          ))}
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
});
