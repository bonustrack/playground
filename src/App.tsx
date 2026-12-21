import { translate, useLanguage } from './language';
import { inCall } from './callScope';
import { createIdentity } from './identity';
import { IconArrowDown } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconArrowDown';
import { IconArrowRotateLeftRight } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconArrowRotateLeftRight';
import { IconArrowUndoUp } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconArrowUndoUp';
import { IconChainLink3 } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconChainLink3';
import { IconClipboard } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconClipboard';
import { IconImages1 } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconImages1';
import { IconLayersBehind } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconLayersBehind';
import { IconLayersTwo } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconLayersTwo';
import { IconPencil } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconPencil';
import { IconArrowShareRight } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconArrowShareRight';
import { IconShuffle } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconShuffle';
import { IconSquareBehindSquare1 } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconSquareBehindSquare1';
import { IconTarget2 } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconTarget2';
import { IconText1 } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconText1';
import { IconTrashCan } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconTrashCan';
import { IconZoomOut } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconZoomOut';
import { KitThemeProvider } from '@stage-labs/kit/react-native/theme-context';
import { kitPalette, type KitPalette, type Scheme } from '@stage-labs/kit/tokens';
import {
  memo,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentProps,
  type ComponentType,
  type Dispatch,
  type MemoExoticComponent,
  type SetStateAction,
} from 'react';
import {
  centerCamera,
  DEFAULT_ZOOM,
  fitWorldRect,
  focusWorldPoint,
  getViewportWorldRect,
  screenToWorld,
  ZOOM_BUTTON_FACTOR,
  zoomAtPoint,
  type CameraState,
  type Point,
} from './camera';
import {
  MAX_TEXT_ITEM_LENGTH,
  timerRemainingNow,
  type AppRecord,
  type CanvasItem,
  type ChatMessage,
  type JsonValue,
  type RaceFinish,
  type RaceRecord,
  type RoomLook,
  type Stroke,
  type TranscriptLine,
  type TranscriptState,
  type VideoItem,
} from './board';
import { AvatarImagesContext, avatarSource } from './components/Avatar';
import { ChatOverlay } from './components/ChatOverlay';
import { Guard } from './components/Guard';
import { ReactionPicker } from './components/BottomBar';
import { forgetCall } from './history';
import { ConnectionPill, type PillPlacement } from './meet/ConnectionStatus';
import { ControlBar } from './meet/ControlBar';
import { FloatingReactions } from './meet/FloatingReactions';
import { RemoteAudio, useSpeaking, useVisibleViewport } from './meet/media';
import { DeviceSettings } from './meet/DeviceSettings';
import { MoreMenu, ProfileSettings } from './meet/ProfileSettings';
import { SidePanel, type RaceSummary } from './meet/SidePanel';
import { ActivityHeader, ActivityLoading, AudioBlockedPill, LeftScreen, NoticeToast, TilesLoading } from './meet/Shell';
import { PICKER_TASK } from './meet/EffectsLoading';
import { lazyChunk } from './loading/chunks';
import cityArt from 'virtual:public-sizes/city/loading.jpg';
import { clearEffects, hasEffects, readEffects, saveEffects, type EffectSettings } from './effects/settings';
import { GENERIC_ACTIVITIES, GENERIC_ACTIVITY_IDS, isGenericActivity, type GenericActivity } from './activities/registry';
import type { ActivityProps } from './activities/types';
import { useCameraEffects } from './effects/useCameraEffects';
import { LayoutPanel } from './meet/LayoutPanel';
import { Lobby } from './meet/Lobby';
import type { TileEffects } from './meet/ParticipantTile';
import { useTabBadge } from './meet/useTabBadge';
import { createLivePeers, parseView, peersSeeing, peersSeeingCursor, pickPeers, sameRoster, viewOf, type LivePeers } from './meet/livePeers';
import { ActivityInvite } from './meet/ActivityInvite';
import { useActivityInvites } from './meet/useActivityInvites';
import { useFloatingPlayer } from './meet/useFloatingPlayer';
import { FILES_NS, RoomFilesContext, useRoomFiles, type RoomFiles } from './files/useRoomFiles';
import type { PlaygroundImage } from './files/engine';
import { useDismiss } from './components/useDismiss';
import { ConferenceGrid, DEFAULT_LAYOUT, Filmstrip, type LayoutSettings } from './meet/Stage';
import { ACTIVITY_NAMES, type Participant, type ScreenShare, type SidePanelView } from './meet/types';
import { Captions, TranscriptView, type DeviceTranscription, type LiveCaption } from './meet/Transcript';
import { defaultTranscriptLanguage, installOnDevice, onDeviceStatus, startTranscriber } from './meet/transcriber';
import type { BeanPacket } from './race/bean';
import type { CityPacket } from './city/packets';
import type { FaceInput } from './race/faces';
import { ContextMenu, type MenuEntry } from './components/ContextMenu';
import { TipHost } from './components/Tips';
import type { ActiveReaction, MenuTarget } from './components/DotGridCanvas';
import { REACTION_EMOJIS } from './emoji';
import {
  initialImageSize,
  parseYouTubeLink,
  prepareAvatarImage,
  prepareImage,
  ROLL_3D_MS,
  ROLLER_SIZE,
  SPINNER_SIZE,
  STICKER_SIZE,
  TEXT_LINE_HEIGHT,
  TIMER_HEIGHT,
  TIMER_WIDTH,
  VIDEO_HEIGHT,
  VIDEO_WIDTH,
  type ItemPatch,
} from './items';
import {
  buildRoomUrl,
  createAssetId,
  createId,
  createPresenceSession,
  loadOrCreateProfile,
  normalizeRoomId,
  readRoomFromUrl,
  saveProfile,
  writeRoomToUrl,
  type Activity,
  type AppMessage,
  type Caption,
  type LocalCameraInput,
  type PresenceSession,
  type PresenceStatus,
  type Reaction,
  type RemoteCameraTile,
  type RemotePeer,
  type UserProfile,
} from './presence';
import { copyConnectionDetails, INITIAL_SESSION_SIGNALS, useConnectionStatus } from './net/connection';
import { checkSupport, copyText } from './net/support';
import { roomBackground } from './roomLook';
import type { RollView } from './rollEngine';
import { playHighFiveSound, playJoinSound, playLeaveSound } from './sound';
import { DEFAULT_PEN_WIDTH, nearestPenColor, type DrawTool, type PenShape } from './strokes';
import { MOD_KEY, NARROW_LAYOUT_BELOW_WIDTH } from './ui';

const SCHEME_STORAGE_KEY = 'playground.scheme';
const OLD_SCHEME_STORAGE_KEY = 'keta.scheme.v1';
const CAMERA_PREFS_KEY = 'playground.camera';
const ACTIVITY_STORAGE_KEY = 'playground.activity';
const LAYOUT_STORAGE_KEY = 'playground.layout';
const JOINED_STORAGE_KEY = 'playground.joined';
const TRANSCRIBE_ME_KEY = 'playground.transcribeMe';
const TRANSCRIPT_LANG_KEY = 'playground.transcriptLang';
const CAPTION_LIFETIME_MS = 4000;
const LATE_FORGET_MS = 5000;

function readStored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function store(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    return;
  }
}
const DEFAULT_CAMERA_WIDTH = 320;
const DEFAULT_CAMERA_HEIGHT = 200;
const MAX_ACTIVE_REACTIONS = 40;
const MAX_IMAGES_PER_ADD = 6;
const STACK_OFFSET = 24;
const REACTION_SPREAD = 12;
const CURSOR_NOTE_LIFETIME_MS = 6000;
const NOTICE_LIFETIME_MS = 5000;
const popoverToggles = () => ['More options', 'Close more options', 'Send a reaction', 'Close reactions'].map((key) => '[aria-label="' + CSS.escape(translate(key)) + '"]').join(', ');
const NO_APP_STATE: Readonly<Record<string, JsonValue>> = {};
const NO_REMOTE_CAMERAS: RemoteCameraTile[] = [];
const SPINNER_LANDING_MS = 2700;
const PLAYGROUND = { task: 'playground', keys: ['components/DotGridCanvas', 'components/Hud'] };
const BeanRace = memo(lazyChunk('race/BeanRace', () => import('./race/BeanRace')));
const CityGame = memo(lazyChunk('city/CityGame', () => import('./city/CityGame'), { art: cityArt }));
const DotGridCanvas = lazyChunk(
  'components/DotGridCanvas',
  () => import('./components/DotGridCanvas').then((module) => ({ default: module.DotGridCanvas })),
  PLAYGROUND,
);
const Hud = memo(lazyChunk('components/Hud', () => import('./components/Hud').then((module) => ({ default: module.Hud })), PLAYGROUND));
const EffectsPicker = lazyChunk(PICKER_TASK, () => import('./meet/EffectsPicker'));
const WatchTogether = memo(lazyChunk('meet/Watch', () => import('./meet/Watch').then((module) => ({ default: module.WatchTogether }))));
const ACTIVITY_COMPONENTS = Object.fromEntries(GENERIC_ACTIVITY_IDS.map((id) => [id, memo(GENERIC_ACTIVITIES[id].Component)])) as Record<
  GenericActivity,
  MemoExoticComponent<ComponentType<ActivityProps>>
>;
const NO_ROOM_LOOK = { theme: 'default', party: false, banner: '' } as const;
const DEFAULT_TIMER_SECONDS = 180;
const DEFAULT_SPINNER_ENTRIES = ['1', '2', '3', '4', '5', '6'];
const MAX_SPINNER_PEOPLE = 12;
const SCREEN_TILE_WIDTH = 480;
const SCREEN_TILE_HEIGHT = 300;
const MAX_TABLE_EVENTS = 4;
const TABLE_EVENT_LIFETIME_MS = 10000;
const PARTY_CONFETTI_EVERY_MS = 5000;
const MAX_FLOATING_CHAT_LINES = 6;
const CHAT_LINE_LIFETIME_MS = 10000;
const RACE_LIVE_S = 360;
const COPIED_FEEDBACK_MS = 1800;
const SIDE_PANEL_BESIDE_FROM_WIDTH = 1000;
const COMPACT_BELOW_WIDTH = 900;
const SHORT_BELOW_HEIGHT = 520;
const FILMSTRIP_BESIDE_FROM_WIDTH = 900;

interface CameraPrefs {
  cam: boolean;
  mic: boolean;
  removed: boolean;
}

function readCameraPrefs(): CameraPrefs {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(CAMERA_PREFS_KEY) ?? 'null');
    if (saved && typeof saved === 'object') {
      const { cam, mic, removed } = saved as Record<string, unknown>;
      return { cam: cam !== false, mic: mic !== false, removed: removed === true };
    }
  } catch {
    return { cam: true, mic: true, removed: false };
  }
  return { cam: true, mic: true, removed: false };
}

function saveCameraPrefs(change: Partial<CameraPrefs>): void {
  try {
    localStorage.setItem(CAMERA_PREFS_KEY, JSON.stringify({ ...readCameraPrefs(), ...change }));
  } catch {
    return;
  }
}

function readLayout(): LayoutSettings {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(LAYOUT_STORAGE_KEY) ?? 'null');
    if (!saved || typeof saved !== 'object') return DEFAULT_LAYOUT;
    const { mode, hideNoVideo, stripWithActivities } = saved as Record<string, unknown>;
    return {
      mode: mode === 'tiled' || mode === 'spotlight' || mode === 'sidebar' ? mode : 'auto',
      hideNoVideo: hideNoVideo === true,
      stripWithActivities: stripWithActivities !== false,
    };
  } catch {
    return DEFAULT_LAYOUT;
  }
}

type CallPhase = 'lobby' | 'joined' | 'left';

function readInitialPhase(): CallPhase {
  try {
    return sessionStorage.getItem(JOINED_STORAGE_KEY) === readRoomFromUrl() ? 'joined' : 'lobby';
  } catch {
    return 'lobby';
  }
}

function readSavedActivity(): Activity | null {
  try {
    return sessionStorage.getItem(ACTIVITY_STORAGE_KEY) === 'playground' ? 'playground' : null;
  } catch {
    return null;
  }
}

function readInitialScheme(): Scheme {
  try {
    const saved = localStorage.getItem(SCHEME_STORAGE_KEY) ?? localStorage.getItem(OLD_SCHEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    return 'light';
  }
  return 'light';
}

function cameraProblem(error: unknown): string {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return translate('The browser blocked your camera.');
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return translate('No camera was found on this device.');
  if (name === 'NotReadableError') return translate('Your camera is busy in another app.');
  if (error instanceof DOMException || !(error instanceof Error)) return translate('Your camera could not start.');
  return error.message;
}

const CAMERA_VIDEO = { width: { ideal: 640 }, height: { ideal: 400 }, frameRate: { ideal: navigator.maxTouchPoints > 0 ? 30 : 60 } } as const;
const DEVICES_KEY = 'playground.devices';

interface ChosenDevices {
  audio?: string;
  video?: string;
}

function readChosenDevices(): ChosenDevices {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(DEVICES_KEY) ?? 'null');
    if (!saved || typeof saved !== 'object') return {};
    const { audio, video } = saved as Record<string, unknown>;
    return { audio: typeof audio === 'string' ? audio : undefined, video: typeof video === 'string' ? video : undefined };
  } catch {
    return {};
  }
}

async function acquireCameraStream(wants: {
  cam: boolean;
  mic: boolean;
}): Promise<{ stream: MediaStream; hasAudio: boolean; hasVideo: boolean }> {
  if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
    throw new Error(translate('Camera access requires HTTPS or localhost.'));
  }
  const describe = (stream: MediaStream): { stream: MediaStream; hasAudio: boolean; hasVideo: boolean } => ({
    stream,
    hasAudio: stream.getAudioTracks().length > 0,
    hasVideo: stream.getVideoTracks().length > 0,
  });
  const chosen = readChosenDevices();
  const audio = (pick: boolean): MediaTrackConstraints | boolean => (chosen.audio && pick ? { deviceId: { exact: chosen.audio } } : pick);
  const video = (pick: boolean): MediaTrackConstraints | boolean =>
    pick ? { ...CAMERA_VIDEO, ...(chosen.video ? { deviceId: { exact: chosen.video } } : {}) } : false;
  const request = async (constraints: MediaStreamConstraints): Promise<MediaStream> => {
    try {
      return await navigator.mediaDevices.getUserMedia(constraints);
    } catch (error) {
      if (!(error instanceof DOMException) || error.name !== 'OverconstrainedError') throw error;
      return navigator.mediaDevices.getUserMedia({ video: constraints.video ? CAMERA_VIDEO : false, audio: Boolean(constraints.audio) });
    }
  };
  if (!wants.cam) return describe(await request({ video: false, audio: audio(true) }));
  try {
    return describe(await request({ video: video(true), audio: audio(wants.mic) }));
  } catch (error) {
    if (!wants.mic || (error instanceof DOMException && error.name === 'NotAllowedError')) throw error;
    return describe(await request({ video: video(true), audio: false }));
  }
}

const TOOL_SHORTCUTS: Record<string, DrawTool> = { v: 'move', e: 'eraser' };
const SHAPE_SHORTCUTS: Record<string, PenShape> = { p: 'free', l: 'line', r: 'rect', o: 'ellipse' };

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable;
}

function stopStreamTracks(stream: MediaStream | null): void {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    track.stop();
  }
}

const PlaygroundCanvas = memo(function PlaygroundCanvas({
  live,
  ...props
}: Omit<ComponentProps<typeof DotGridCanvas>, 'peers'> & { live: LivePeers }): React.ReactElement {
  const everyone = useSyncExternalStore(live.subscribe, live.peers);
  const peers = useMemo(() => everyone.filter((peer) => peer.activity === 'playground'), [everyone]);
  return <DotGridCanvas {...props} peers={peers} />;
});

const noop = (): void => undefined;

function RoomContexts({
  avatars,
  files,
  children,
}: {
  avatars: Record<string, string>;
  files: RoomFiles;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <AvatarImagesContext value={avatars}>
      <RoomFilesContext value={files}>{children}</RoomFilesContext>
    </AvatarImagesContext>
  );
}

export function App(): React.ReactElement {
  const [scheme, setScheme] = useState<Scheme>(readInitialScheme);
  const palette = useMemo(() => kitPalette(scheme), [scheme]);
  return (
    <KitThemeProvider value={palette} scheme={scheme}>
      <Meet scheme={scheme} palette={palette} setScheme={setScheme} />
    </KitThemeProvider>
  );
}

function Meet({
  scheme,
  palette,
  setScheme,
}: {
  scheme: Scheme;
  palette: KitPalette;
  setScheme: Dispatch<SetStateAction<Scheme>>;
}): React.ReactElement {
  useLanguage();
  const [roomId, setRoomId] = useState<string>(readRoomFromUrl);
  const [profile, setProfile] = useState<UserProfile>(loadOrCreateProfile);
  const [peers, setPeers] = useState<RemotePeer[]>([]);
  const [lobbyPeers, setLobbyPeers] = useState<RemotePeer[]>([]);
  const [remoteCameras, setRemoteCameras] = useState<RemoteCameraTile[]>([]);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [status, setStatus] = useState<PresenceStatus>(INITIAL_SESSION_SIGNALS);
  const [viewportSize, setViewportSize] = useState({ width: window.innerWidth, height: window.innerHeight });
  const [camera, setCamera] = useState<CameraState>(() => centerCamera(window.innerWidth, window.innerHeight, DEFAULT_ZOOM));
  const [followedPeerId, setFollowedPeerId] = useState<string | null>(null);
  const [live] = useState(createLivePeers);

  const [localCamera, setLocalCamera] = useState<LocalCameraInput | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [cameraBusy, setCameraBusy] = useState(false);

  const [mySessionId, setMySessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [recentMessageIds, setRecentMessageIds] = useState<string[]>([]);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [tool, setTool] = useState<DrawTool>('move');
  const [penColor, setPenColor] = useState(() => nearestPenColor(profile.color));
  const [penWidth, setPenWidth] = useState<number>(DEFAULT_PEN_WIDTH);
  const [penShape, setPenShape] = useState<PenShape>('free');
  const [items, setItems] = useState<CanvasItem[]>([]);
  const [assetUrls, setAssetUrls] = useState<Record<string, string | null>>({});
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [reactions, setReactions] = useState<ActiveReaction[]>([]);
  const [cursorNote, setCursorNote] = useState('');
  const [cursorNoteEditing, setCursorNoteEditing] = useState(false);
  const [notice, setNotice] = useState<string | { camera: unknown; auto: boolean } | null>(null);
  const [effects, setEffects] = useState<EffectSettings>(readEffects);
  const [peerAvatarImages, setPeerAvatarImages] = useState<Record<string, string>>({});
  const [rollViews, setRollViews] = useState<Record<string, RollView>>({});
  const [roomLook, setRoomLook] = useState<RoomLook | null>(null);
  const [race, setRace] = useState<RaceRecord | null>(null);
  const [raceFinishes, setRaceFinishes] = useState<RaceFinish[]>([]);
  const [activity, setActivity] = useState<Activity | null>(readSavedActivity);
  const [panel, setPanel] = useState<SidePanelView | null>(() => (window.innerWidth >= SIDE_PANEL_BESIDE_FROM_WIDTH ? 'activities' : null));
  const [phase, setPhase] = useState<CallPhase>(readInitialPhase);
  const phaseRef = useRef(phase);
  const connected = phase !== 'left';
  const [transcriptLines, setTranscriptLines] = useState<TranscriptLine[]>([]);
  const [transcriptState, setTranscriptState] = useState<TranscriptState | null>(null);
  const [captions, setCaptions] = useState<LiveCaption[]>([]);
  const [transcribeMe, setTranscribeMe] = useState(() => readStored(TRANSCRIBE_ME_KEY) !== '0');
  const [chosenDevices, setChosenDevices] = useState<ChosenDevices>(readChosenDevices);
  const [transcriptLang, setTranscriptLang] = useState(() => readStored(TRANSCRIPT_LANG_KEY) ?? defaultTranscriptLanguage());
  const [deviceTranscription, setDeviceTranscription] = useState<DeviceTranscription>('checking');
  const transcriptStateRef = useRef<TranscriptState | null>(null);
  const [joinedAt, setJoinedAt] = useState(() => Date.now());
  const [leftAfterMinutes, setLeftAfterMinutes] = useState(0);
  const [leftTranscript, setLeftTranscript] = useState<{ lines: TranscriptLine[] } | null>(null);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [reactionsOpen, setReactionsOpen] = useState(false);
  const [moreView, setMoreView] = useState<'menu' | 'profile' | 'layout' | 'devices' | null>(null);
  const [layout, setLayout] = useState<LayoutSettings>(readLayout);
  const [pinnedId, setPinnedId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [lastReadMessageId, setLastReadMessageId] = useState<string | null>(null);
  const [windowWidth, setWindowWidth] = useState(window.innerWidth);
  const [windowHeight, setWindowHeight] = useState(window.innerHeight);
  const visibleViewport = useVisibleViewport();
  const stageElementRef = useRef<HTMLElement | null>(null);
  const viewportSizeRef = useRef({ width: window.innerWidth, height: window.innerHeight });
  const centeredRef = useRef(false);
  const activityRef = useRef<Activity | null>(activity);
  const beanListenersRef = useRef(new Set<(packet: BeanPacket) => void>());
  const cityListenersRef = useRef(new Set<(packet: CityPacket) => void>());
  const appListenersRef = useRef(new Map<string, Set<(body: JsonValue, from: string) => void>>());
  const [appStates, setAppStates] = useState<Record<string, Readonly<Record<string, JsonValue>>>>({});
  const [fileRecords, setFileRecords] = useState<AppRecord[]>([]);
  const [handRaised, setHandRaised] = useState(false);
  const [localScreenStream, setLocalScreenStream] = useState<MediaStream | null>(null);
  const [tableEvents, setTableEvents] = useState<{ id: string; text: string }[]>([]);
  const [menu, setMenu] = useState<{ point: Point; entries: MenuEntry[] } | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const imagePickPointRef = useRef<Point | undefined>(undefined);

  const followedPeer = useMemo(
    () => (followedPeerId ? (peers.find((peer) => peer.id === followedPeerId) ?? null) : null),
    [followedPeerId, peers],
  );
  const followedView = useSyncExternalStore(live.subscribe, () => viewOf(live.peers(), followedPeerId));

  const effectiveCamera = useMemo(
    () => (followedView ? fitWorldRect(parseView(followedView), viewportSize.width, viewportSize.height) : camera),
    [camera, followedView, viewportSize.height, viewportSize.width],
  );

  const myViewportWorld = useMemo(
    () => getViewportWorldRect(effectiveCamera, viewportSize.width, viewportSize.height),
    [effectiveCamera, viewportSize.height, viewportSize.width],
  );

  const remoteWebcams = useMemo(() => remoteCameras.filter((cam) => cam.screen !== true), [remoteCameras]);
  const remoteScreens = useMemo(() => remoteCameras.filter((cam) => cam.screen === true), [remoteCameras]);

  const seeingIds = useSyncExternalStore(live.subscribe, () => peersSeeing(live.peers(), myViewportWorld));
  const seeingPeers = useMemo(() => pickPeers(peers, seeingIds), [peers, seeingIds]);

  const seenByIds = useSyncExternalStore(live.subscribe, () => peersSeeingCursor(live.peers(), live.cursor()));
  const seenByPeers = useMemo(() => pickPeers(peers, seenByIds), [peers, seenByIds]);

  const sessionRef = useRef<PresenceSession | null>(null);
  const profileRef = useRef(profile);
  const effectiveCameraRef = useRef(effectiveCamera);
  const myViewportRef = useRef(myViewportWorld);
  const localCameraRef = useRef(localCamera);
  const cameraRequestRef = useRef(false);
  const cameraDismissedRef = useRef(false);
  const localStreamRef = useRef(localStream);
  const handleChangeEffects = useCallback((next: EffectSettings): void => {
    setEffects(next);
    saveEffects(next);
  }, []);
  const handleEffectsUnavailable = useCallback((): void => {
    setEffects((current) => {
      const next = clearEffects(current);
      saveEffects(next);
      return next;
    });
    setNotice(translate('Visual effects do not work in this browser.'));
  }, []);
  const shownStream = useCameraEffects(localStream, effects, handleEffectsUnavailable);
  const shownStreamRef = useRef(shownStream);
  const cursorRef = useRef<{ world: Point; visible: boolean }>({ world: { x: 0, y: 0 }, visible: false });
  const itemsRef = useRef(items);
  const peersRef = useRef<RemotePeer[]>([]);
  const rollViewsRef = useRef<Record<string, RollView>>({});
  const screenRef = useRef<{ tile: LocalCameraInput | null; stream: MediaStream | null }>({ tile: null, stream: null });
  const messagesRef = useRef<ChatMessage[]>([]);

  useEffect(() => {
    document.documentElement.style.setProperty('--pg-scrollbar-thumb', palette.sub);
  }, [palette]);

  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  useEffect(() => {
    effectiveCameraRef.current = effectiveCamera;
  }, [effectiveCamera]);

  useEffect(() => {
    myViewportRef.current = myViewportWorld;
    sessionRef.current?.updateViewport(myViewportWorld);
  }, [myViewportWorld]);

  useEffect(() => {
    localCameraRef.current = localCamera;
  }, [localCamera]);

  useEffect(() => {
    localStreamRef.current = localStream;
  }, [localStream]);

  useEffect(() => {
    shownStreamRef.current = shownStream;
    sessionRef.current?.setLocalStream(shownStream);
  }, [mySessionId, shownStream]);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    const handleResize = (): void => {
      setWindowWidth(window.innerWidth);
      setWindowHeight(window.innerHeight);
    };
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
    };
  }, []);

  const handleStageRef = useCallback((stage: HTMLElement | null): (() => void) | undefined => {
    if (!stage) return undefined;
    stageElementRef.current = stage;
    const measure = (): void => {
      const width = stage.clientWidth;
      const height = stage.clientHeight;
      if (width === 0 || height === 0) return;
      viewportSizeRef.current = { width, height };
      setViewportSize((current) => (current.width === width && current.height === height ? current : { width, height }));
      if (!centeredRef.current) {
        centeredRef.current = true;
        setCamera((prev) => centerCamera(width, height, prev.zoom));
      }
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    return () => {
      observer.disconnect();
      if (stageElementRef.current === stage) stageElementRef.current = null;
    };
  }, []);

  useEffect(() => {
    activityRef.current = activity;
    sessionRef.current?.setActivity(activity);
    if (activity !== 'playground') {
      const { world } = cursorRef.current;
      sessionRef.current?.updateCursor(world.x, world.y, false, false);
    }
  }, [activity, mySessionId]);

  useEffect(() => {
    try {
      if (activity) sessionStorage.setItem(ACTIVITY_STORAGE_KEY, activity);
      else sessionStorage.removeItem(ACTIVITY_STORAGE_KEY);
    } catch {
      return;
    }
  }, [activity]);

  const changeActivity = useCallback((next: Activity | null): void => {
    if (activityRef.current === next) return;
    activityRef.current = next;
    setActivity(next);
    setReactions([]);
    if (next !== 'playground') {
      cursorRef.current = { world: cursorRef.current.world, visible: false };
      live.setCursor({ world: live.cursor().world, visible: false });
    }
  }, [live]);

  const canvasColor = roomBackground(roomLook?.theme ?? 'default', scheme, palette.bg);

  useEffect(() => {
    document.body.style.backgroundColor = canvasColor;
    document.documentElement.style.colorScheme = scheme;
  }, [canvasColor, scheme]);

  useEffect(() => {
    return () => {
      stopStreamTracks(localStreamRef.current);
      stopStreamTracks(screenRef.current.stream);
    };
  }, []);

  const handleMessagesChange = useCallback((next: ChatMessage[]): void => {
    const known = new Set(messagesRef.current.map((message) => message.id));
    const arrivals = next.filter((message) => !known.has(message.id));
    messagesRef.current = next;
    setMessages(next);
    const [arrival] = arrivals;
    if (arrivals.length !== 1 || !arrival) return;
    setRecentMessageIds((current) => [...current, arrival.id].slice(-MAX_FLOATING_CHAT_LINES));
    setTimeout(() => {
      setRecentMessageIds((current) => current.filter((id) => id !== arrival.id));
    }, CHAT_LINE_LIFETIME_MS);
  }, []);

  const announce = useCallback((text: string): void => {
    const id = createId();
    setTableEvents((current) => [...current, { id, text }].slice(-MAX_TABLE_EVENTS));
    setTimeout(() => {
      setTableEvents((current) => current.filter((event) => event.id !== id));
    }, TABLE_EVENT_LIFETIME_MS);
  }, []);

  const nameOf = useCallback((sessionId: string): string => {
    if (sessionId === sessionRef.current?.sessionId) return profileRef.current.name;
    return peersRef.current.find((peer) => peer.id === sessionId)?.name ?? translate('Someone');
  }, []);

  const handlePeersChange = useCallback(
    (next: RemotePeer[]): void => {
      const members = next.filter((peer) => !peer.lobby);
      const handsBefore = new Map(peersRef.current.map((peer) => [peer.id, peer.hand]));
      for (const peer of members) {
        if (peer.hand && handsBefore.get(peer.id) === false) announce(translate('{0} raised a hand', peer.name));
      }
      peersRef.current = members;
      live.setPeers(members);
      const lobby = next.filter((peer) => peer.lobby);
      setPeers((current) => (sameRoster(current, members) ? current : members));
      setLobbyPeers((current) => (sameRoster(current, lobby) ? current : lobby));
    },
    [announce, live],
  );

  const handleRollViews = useCallback(
    (next: Record<string, RollView>): void => {
      for (const [itemId, roll] of Object.entries(next)) {
        const before = rollViewsRef.current[itemId];
        const item = itemsRef.current.find((candidate) => candidate.id === itemId);
        const sawItRolling = before?.rollId === roll.rollId && before.value === null;
        if (!sawItRolling || roll.value === null || !item) continue;
        const text =
          item.kind === 'die'
            ? translate('{0} rolled a {1}', nameOf(roll.by), roll.value + 1)
            : item.kind === 'coin'
              ? translate('{0} flipped {1}', nameOf(roll.by), roll.value === 0 ? 'heads' : 'tails')
              : item.kind === 'spinner'
                ? translate('{0} spun {1}', nameOf(roll.by), item.entries[roll.value] ?? '')
                : null;
        if (text) setTimeout(announce, item.kind === 'spinner' ? SPINNER_LANDING_MS : ROLL_3D_MS, text);
      }
      rollViewsRef.current = next;
      setRollViews(next);
    },
    [announce, nameOf],
  );

  const [clock, setClock] = useState(() => performance.now());
  const handleRaceChange = useCallback((next: RaceRecord | null, finishes: RaceFinish[]): void => {
    setRace(next);
    setRaceFinishes(finishes);
    setClock(performance.now());
  }, []);

  const handleTranscriptChange = useCallback(
    (lines: TranscriptLine[], state: TranscriptState | null): void => {
      const before = transcriptStateRef.current;
      transcriptStateRef.current = state;
      setTranscriptLines(lines);
      setTranscriptState(state);
      if (state?.on && !before?.on && state.editorId !== sessionRef.current?.sessionId)
        announce(translate('{0} started the transcript', state.startedBy));
    },
    [announce],
  );

  const handleCaption = useCallback((caption: Caption): void => {
    setCaptions((current) =>
      [...current.filter((known) => known.speakerId !== caption.speakerId), { ...caption, at: Date.now() }].slice(-3),
    );
  }, []);

  const handleBean = useCallback((packet: BeanPacket): void => {
    for (const listener of beanListenersRef.current) listener(packet);
  }, []);

  const handleCity = useCallback((packet: CityPacket): void => {
    for (const listener of cityListenersRef.current) listener(packet);
  }, []);

  const handleApp = useCallback((message: AppMessage): void => {
    for (const listener of appListenersRef.current.get(message.ns) ?? []) listener(message.body, message.from);
  }, []);

  const filesServeRef = useRef<(key: string, from: string | null) => Promise<ArrayBuffer | null> | null>(() => null);
  const handleAssetRequest = useCallback((key: string, from: string | null) => filesServeRef.current(key, from), []);

  const subscribeFiles = useCallback((listener: (body: JsonValue, from: string) => void): (() => void) => {
    const listeners = appListenersRef.current.get(FILES_NS) ?? new Set();
    appListenersRef.current.set(FILES_NS, listeners);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  const handleAppsChange = useCallback((records: AppRecord[]): void => {
    setFileRecords((previous) => {
      const next = records.filter((record) => record.ns === FILES_NS);
      return next.length === previous.length && next.every((record, index) => record === previous[index]) ? previous : next;
    });
    setAppStates((previous) => {
      const grouped: Record<string, Record<string, JsonValue>> = {};
      for (const record of records) {
        if (record.value === null) continue;
        (grouped[record.ns] ??= {})[record.key] = record.value;
      }
      const next: Record<string, Readonly<Record<string, JsonValue>>> = {};
      for (const [ns, values] of Object.entries(grouped)) {
        const before = previous[ns];
        const keys = Object.keys(values);
        const same = before !== undefined && Object.keys(before).length === keys.length && keys.every((key) => before[key] === values[key]);
        next[ns] = same ? before : values;
      }
      return next;
    });
  }, []);

  const handleReaction = useCallback((reaction: Reaction): void => {
    setReactions((current) => [...current.slice(1 - MAX_ACTIVE_REACTIONS), { ...reaction, key: createId() }]);
  }, []);

  const handleReactionDone = useCallback((key: string): void => {
    setReactions((current) => current.filter((reaction) => reaction.key !== key));
  }, []);

  const resetRoomState = useCallback((): void => {
    setAppStates({});
    setFileRecords([]);
    setPeers([]);
    setLobbyPeers([]);
    live.setPeers([]);
    setRemoteCameras([]);
    setRemoteStreams({});
    messagesRef.current = [];
    setMessages([]);
    setRecentMessageIds([]);
    setStrokes([]);
    setItems([]);
    setAssetUrls({});
    setSelectedItemId(null);
    setEditingItemId(null);
    setReactions([]);
    setPeerAvatarImages({});
    setRollViews({});
    rollViewsRef.current = {};
    peersRef.current = [];
    setRoomLook(null);
    setRace(null);
    setRaceFinishes([]);
    changeActivity(null);
    setTableEvents([]);
    transcriptStateRef.current = null;
    setTranscriptLines([]);
    setTranscriptState(null);
    setCaptions([]);
    setFollowedPeerId(null);
  }, [changeActivity, live]);

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  useEffect(() => {
    if (!connected) return;
    let disposed = false;
    let owned: PresenceSession | undefined;
    void createIdentity(roomId, () => !disposed).then((identity) => {
      if (disposed) return;
      const session = createPresenceSession(identity, {
        roomId,
        lobby: phaseRef.current === 'lobby',
        profile: profileRef.current,
        initialViewport: myViewportRef.current,
        onPeersChange: handlePeersChange,
        onPeerJoinedAfterMe: playJoinSound,
        onPeerLeft: playLeaveSound,
        onCamerasChange: setRemoteCameras,
        onRemoteStreamsChange: setRemoteStreams,
        onStatusChange: setStatus,
        onMessagesChange: handleMessagesChange,
        onStrokesChange: setStrokes,
        onItemsChange: setItems,
        onAssetsChange: setAssetUrls,
        onAssetRequest: handleAssetRequest,
        onReaction: handleReaction,
        onAvatarImagesChange: setPeerAvatarImages,
        onRollsChange: handleRollViews,
        onRoomLookChange: setRoomLook,
        onRaceChange: handleRaceChange,
        onBean: handleBean,
        onCity: handleCity,
        onApp: handleApp,
        onAppsChange: handleAppsChange,
        onTranscriptChange: handleTranscriptChange,
        onCaption: handleCaption,
      });
      owned = session;
      sessionRef.current = session;
      setMySessionId(session.sessionId);
      if (localCameraRef.current?.active) {
        session.updateCameraTile(localCameraRef.current);
      }
      if (shownStreamRef.current) {
        session.setLocalStream(shownStreamRef.current);
      }
      if (screenRef.current.tile) session.updateScreenTile(screenRef.current.tile);
      if (screenRef.current.stream) session.setScreenStream(screenRef.current.stream);
    });
    return () => {
      disposed = true;
      owned?.destroy();
      if (sessionRef.current === owned) {
        sessionRef.current = null;
        setMySessionId(null);
      }
      setStatus(INITIAL_SESSION_SIGNALS);
    };
  }, [
    handleApp,
    handleAppsChange,
    handleAssetRequest,
    handleBean,
    handleCaption,
    handleCity,
    handleMessagesChange,
    handlePeersChange,
    handleRaceChange,
    handleReaction,
    handleRollViews,
    handleTranscriptChange,
    connected,
    roomId,
  ]);

  useEffect(() => {
    if (phase === 'joined') sessionRef.current?.join();
  }, [mySessionId, phase]);

  const callRef = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    const call = phase === 'joined' ? roomId : null;
    if (call !== callRef.current && (call === null || callRef.current)) forgetCall();
    callRef.current = call;
    try {
      if (call) sessionStorage.setItem(JOINED_STORAGE_KEY, call);
      else sessionStorage.removeItem(JOINED_STORAGE_KEY);
    } catch {
      return;
    }
    if (phase !== 'left') return;
    const late = setTimeout(forgetCall, LATE_FORGET_MS);
    return () => {
      clearTimeout(late);
    };
  }, [phase, roomId]);

  useEffect(() => {
    sessionRef.current?.setHandRaised(handRaised);
  }, [handRaised, mySessionId]);

  useEffect(() => {
    writeRoomToUrl(roomId, 'replace');
  }, [roomId]);

  useEffect(() => {
    const handleHashChange = (): void => {
      const nextRoom = readRoomFromUrl();
      setRoomId((current) => {
        if (current !== nextRoom) resetRoomState();
        return nextRoom;
      });
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => {
      window.removeEventListener('hashchange', handleHashChange);
    };
  }, [resetRoomState]);

  const handleStopFollowing = useCallback((): void => {
    setCamera(effectiveCameraRef.current);
    setFollowedPeerId(null);
  }, []);

  const handleToggleFollowPeer = useCallback((peerId: string): void => {
    setFollowedPeerId((current) => {
      if (current === peerId) {
        setCamera(effectiveCameraRef.current);
        return null;
      }
      return peerId;
    });
  }, []);

  const handleZoomIn = useCallback((): void => {
    const base = effectiveCameraRef.current;
    setFollowedPeerId(null);
    const { width, height } = viewportSizeRef.current;
    setCamera(zoomAtPoint(base, base.zoom * ZOOM_BUTTON_FACTOR, width / 2, height / 2));
  }, []);

  const handleZoomOut = useCallback((): void => {
    const base = effectiveCameraRef.current;
    setFollowedPeerId(null);
    const { width, height } = viewportSizeRef.current;
    setCamera(zoomAtPoint(base, base.zoom / ZOOM_BUTTON_FACTOR, width / 2, height / 2));
  }, []);

  const handleResetZoom = useCallback((): void => {
    const base = effectiveCameraRef.current;
    setFollowedPeerId(null);
    const { width, height } = viewportSizeRef.current;
    setCamera(zoomAtPoint(base, DEFAULT_ZOOM, width / 2, height / 2));
  }, []);

  const handleCenterOrigin = useCallback((): void => {
    setFollowedPeerId(null);
    const { width, height } = viewportSizeRef.current;
    setCamera(centerCamera(width, height, DEFAULT_ZOOM));
  }, []);

  const handlePointerWorldMove = useCallback((point: Point, visible: boolean, pressed: boolean): void => {
    cursorRef.current = { world: point, visible };
    live.setCursor({ world: point, visible });
    sessionRef.current?.updateCursor(point.x, point.y, visible, pressed);
  }, [live]);

  const handleToggleScheme = useCallback((): void => {
    setScheme((prev) => {
      const next: Scheme = prev === 'light' ? 'dark' : 'light';
      try {
        localStorage.setItem(SCHEME_STORAGE_KEY, next);
      } catch {
        return next;
      }
      return next;
    });
  }, [setScheme]);

  const handleUpdateProfile = useCallback((next: UserProfile): void => {
    setProfile(next);
    saveProfile(next);
    sessionRef.current?.updateProfile(next);
  }, []);

  const handleUploadAvatar = useCallback(
    (file: Blob): void => {
      void prepareAvatarImage(file).then(
        (avatarImage) => {
          handleUpdateProfile({ ...profileRef.current, avatar: `img-${createId()}`, avatarImage });
        },
        (error: unknown) => {
          setNotice(error instanceof Error ? error.message : translate('That image could not be used.'));
        },
      );
    },
    [handleUpdateProfile],
  );

  const avatarImages = useMemo(
    () => (profile.avatarImage ? { ...peerAvatarImages, [profile.avatar]: profile.avatarImage } : peerAvatarImages),
    [peerAvatarImages, profile.avatar, profile.avatarImage],
  );

  const handleChangeRoom = useCallback(
    (nextRoom: string): void => {
      writeRoomToUrl(nextRoom, 'push');
      resetRoomState();
      setRoomId(nextRoom);
    },
    [resetRoomState],
  );

  const handleFocusPeer = useCallback((peer: RemotePeer): void => {
    setFollowedPeerId(null);
    const { width, height } = viewportSizeRef.current;
    setCamera((prev) => focusWorldPoint(peer.x, peer.y, width, height, prev.zoom));
  }, []);

  const startCamera = useCallback((reason: 'auto' | 'menu' | 'toggle', wants: { cam: boolean; mic: boolean }): void => {
    if (cameraRequestRef.current) return;
    cameraRequestRef.current = true;
    setCameraBusy(true);
    void acquireCameraStream(wants)
      .then(({ stream, hasAudio, hasVideo }) => {
        stopStreamTracks(localStreamRef.current);
        const tile: LocalCameraInput = {
          x: 0,
          y: 0,
          width: DEFAULT_CAMERA_WIDTH,
          height: DEFAULT_CAMERA_HEIGHT,
          micEnabled: hasAudio,
          camEnabled: hasVideo,
          active: true,
        };
        setLocalStream(stream);
        setLocalCamera(tile);
        sessionRef.current?.updateCameraTile(tile);
      })
      .catch((error: unknown) => {
        cameraDismissedRef.current = true;
        setNotice({ camera: error, auto: reason === 'auto' });
      })
      .finally(() => {
        cameraRequestRef.current = false;
        setCameraBusy(false);
      });
  }, []);

  useEffect(() => {
    if (phase === 'left' || cameraDismissedRef.current || localCameraRef.current?.active) return;
    const prefs = readCameraPrefs();
    if (prefs.removed || (!prefs.cam && !prefs.mic)) return;
    startCamera('auto', prefs);
  }, [phase, roomId, startCamera]);

  const toggleLocalTrack = useCallback(
    (kind: 'audio' | 'video'): void => {
      const current = localCameraRef.current;
      if (!current?.active) {
        const wants = kind === 'audio' ? { cam: false, mic: true } : { cam: true, mic: false };
        saveCameraPrefs({ ...wants, removed: false });
        cameraDismissedRef.current = false;
        startCamera('toggle', wants);
        return;
      }
      const field = kind === 'audio' ? 'micEnabled' : 'camEnabled';
      const nextEnabled = !current[field];
      saveCameraPrefs(kind === 'audio' ? { mic: nextEnabled } : { cam: nextEnabled });
      const tracks = (localStreamRef.current?.getTracks() ?? []).filter((track) => track.kind === kind && track.readyState === 'live');
      if (nextEnabled && tracks.length === 0) {
        startCamera('toggle', kind === 'audio' ? { cam: current.camEnabled, mic: true } : { cam: true, mic: current.micEnabled });
        return;
      }
      for (const track of tracks) track.enabled = nextEnabled;
      const next = { ...current, [field]: nextEnabled };
      localCameraRef.current = next;
      setLocalCamera(next);
      sessionRef.current?.updateCameraTile(next);
    },
    [startCamera],
  );

  const handleToggleLocalMic = useCallback((): void => {
    toggleLocalTrack('audio');
  }, [toggleLocalTrack]);

  const handleToggleLocalCam = useCallback((): void => {
    toggleLocalTrack('video');
  }, [toggleLocalTrack]);

  const releaseLocalMedia = useCallback((): void => {
    sessionRef.current?.setLocalStream(null);
    sessionRef.current?.updateCameraTile(null);
    stopStreamTracks(localStreamRef.current);
    setLocalStream(null);
    setLocalCamera(null);
  }, []);

  const handleSendChat = useCallback((text: string): void => {
    sessionRef.current?.sendChatMessage(text);
  }, []);

  const handleDrawStroke = useCallback((stroke: Omit<Stroke, 'authorId'>): void => {
    sessionRef.current?.drawStroke(stroke);
  }, []);

  const handleEraseStrokes = useCallback((strokeIds: string[]): void => {
    sessionRef.current?.eraseStrokes(strokeIds);
  }, []);

  const handleUndoStroke = useCallback((): void => {
    sessionRef.current?.undoMyLastStroke();
  }, []);

  const placeAround = useCallback((center: Point, width: number, height: number) => {
    let { x, y } = center;
    const occupied = (): boolean =>
      itemsRef.current.some((item) => Math.hypot(item.x + item.width / 2 - x, item.y + item.height / 2 - y) < STACK_OFFSET / 2);
    while (occupied()) {
      x += STACK_OFFSET;
      y += STACK_OFFSET;
    }
    return { x: Math.round(x - width / 2), y: Math.round(y - height / 2), width, height };
  }, []);

  const viewCenterWorld = useCallback((): Point => {
    const { width, height } = viewportSizeRef.current;
    return screenToWorld(width / 2, height / 2, effectiveCameraRef.current);
  }, []);

  const pointerOrViewCenterWorld = useCallback((): Point => {
    return cursorRef.current.visible ? cursorRef.current.world : viewCenterWorld();
  }, [viewCenterWorld]);

  const handleAddText = useCallback(
    (text = '', at?: Point): void => {
      const placement = placeAround(at ?? viewCenterWorld(), TEXT_LINE_HEIGHT, TEXT_LINE_HEIGHT);
      const itemId = sessionRef.current?.addItem({ kind: 'text', text: text.slice(0, MAX_TEXT_ITEM_LENGTH), color: penColor }, placement);
      if (!itemId) return;
      setTool('move');
      setSelectedItemId(itemId);
      setEditingItemId(text ? null : itemId);
    },
    [penColor, placeAround, viewCenterWorld],
  );

  const handleAddSticker = useCallback(
    (emoji: string): void => {
      const itemId = sessionRef.current?.addItem({ kind: 'sticker', emoji }, placeAround(viewCenterWorld(), STICKER_SIZE, STICKER_SIZE));
      if (!itemId) return;
      setTool('move');
      setSelectedItemId(itemId);
    },
    [placeAround, viewCenterWorld],
  );

  const handleAddVideo = useCallback(
    (link: string): boolean => {
      const video = parseYouTubeLink(link);
      const session = sessionRef.current;
      if (!video || !session) return false;
      const current = [...itemsRef.current].reverse().find((item) => item.kind === 'video' && item.stage === true);
      if (current) {
        session.queueVideo(current.id, video.videoId);
        announce(translate('Added to Watch together'));
        return true;
      }
      session.addItem(
        { kind: 'video', videoId: video.videoId, position: video.startSeconds, stage: true },
        { x: 0, y: 0, width: VIDEO_WIDTH, height: VIDEO_HEIGHT },
      );
      changeActivity('watch');
      return true;
    },
    [announce, changeActivity],
  );

  const handleRemoveAsset = useCallback((assetId: string): void => {
    const item = itemsRef.current.find((candidate) => candidate.kind === 'image' && candidate.assetId === assetId);
    if (!item) return;
    sessionRef.current?.removeItem(item.id);
    setSelectedItemId((current) => (current === item.id ? null : current));
  }, []);

  const playgroundSignature = useMemo(
    () =>
      JSON.stringify(
        items.flatMap((item) =>
          item.kind === 'image' ? [[item.assetId, item.mime, item.assetId in assetUrls ? (assetUrls[item.assetId] ?? null) : 0]] : [],
        ),
      ),
    [items, assetUrls],
  );
  const playgroundImages = useMemo<PlaygroundImage[]>(
    () =>
      (JSON.parse(playgroundSignature) as [string, string, string | null | 0][]).map(([assetId, mime, url]) => ({
        assetId,
        mime,
        url: url === 0 ? undefined : url,
      })),
    [playgroundSignature],
  );
  const unreachable = new Set(status.reconnecting.map((person) => person.id));
  const peerSignature = peers
    .filter((peer) => !unreachable.has(peer.id))
    .map((peer) => peer.id)
    .join(' ');
  const peerIds = useMemo(() => (peerSignature ? peerSignature.split(' ') : []), [peerSignature]);
  const roomFiles = useRoomFiles({
    sessionRef,
    sessionId: mySessionId,
    joined: phase === 'joined',
    roomId,
    profile,
    peerIds,
    records: fileRecords,
    playground: playgroundImages,
    subscribe: subscribeFiles,
    removeAsset: handleRemoveAsset,
  });
  const ensureFiles = roomFiles.ensure;

  useEffect(() => {
    filesServeRef.current = roomFiles.serve;
  }, [roomFiles.serve]);

  const handleAddImages = useCallback(
    (files: readonly Blob[], at?: Point): void => {
      const center = at ?? viewCenterWorld();
      void (async (): Promise<void> => {
        let placed = 0;
        for (const file of files.slice(0, MAX_IMAGES_PER_ADD)) {
          try {
            const image = await prepareImage(file);
            const { width, height } = initialImageSize(image);
            const stackedCenter = { x: center.x + placed * STACK_OFFSET, y: center.y + placed * STACK_OFFSET };
            const assetId = await createAssetId(image.bytes);
            const itemId = sessionRef.current?.addImage(image, placeAround(stackedCenter, width, height), assetId);
            if (!itemId) continue;
            const name = file instanceof File && file.name ? file.name : 'Pasted photo';
            void ensureFiles()
              .then((engine) => {
                engine.notePlaygroundPhoto(assetId, name, image.bytes.byteLength, image.mime);
              })
              .catch(() => undefined);
            placed += 1;
            setTool('move');
            setSelectedItemId(itemId);
          } catch (error) {
            setNotice(error instanceof Error ? error.message : translate('That image could not be added.'));
          }
        }
      })();
    },
    [ensureFiles, placeAround, viewCenterWorld],
  );

  const handlePickImages = useCallback((at?: Point): void => {
    imagePickPointRef.current = at;
    imageInputRef.current?.click();
  }, []);

  const handlePasteFromClipboard = useCallback(
    (at: Point): void => {
      const readClipboard = async (): Promise<void> => {
        const entries = await navigator.clipboard.read();
        const images: Blob[] = [];
        for (const entry of entries) {
          const imageType = entry.types.find((type) => type.startsWith('image/'));
          if (imageType) images.push(await entry.getType(imageType));
        }
        if (images.length > 0) {
          handleAddImages(images, at);
          return;
        }
        const text = (await navigator.clipboard.readText()).trim();
        if (!text) setNotice(translate('There is nothing to paste.'));
        else if (!handleAddVideo(text)) handleAddText(text, at);
      };
      readClipboard().catch(() => {
        setNotice(translate('Your browser did not allow reading the clipboard. Press Ctrl or Cmd + V instead.'));
      });
    },
    [handleAddImages, handleAddText, handleAddVideo],
  );

  const handleCloseMenu = useCallback((): void => {
    setMenu(null);
  }, []);

  const handleReact = useCallback(
    (emoji: string): void => {
      const origin = pointerOrViewCenterWorld();
      const spread = (): number => (Math.random() - 0.5) * 2 * REACTION_SPREAD;
      sessionRef.current?.sendReaction(emoji, origin.x + spread(), origin.y + spread());
    },
    [pointerOrViewCenterWorld],
  );

  const handleWave = useCallback((): void => {
    const at = pointerOrViewCenterWorld();
    sessionRef.current?.sendReaction('👋', at.x, at.y, 'wave');
  }, [pointerOrViewCenterWorld]);

  const handleConfetti = useCallback((): void => {
    const at = pointerOrViewCenterWorld();
    sessionRef.current?.sendReaction('🎉', at.x, at.y, 'confetti');
  }, [pointerOrViewCenterWorld]);

  const handleToggleHand = useCallback((): void => {
    setHandRaised((raised) => !raised);
  }, []);

  const handleHighFive = useCallback((world: Point, involvesMe: boolean): void => {
    setReactions((current) => [...current.slice(1 - MAX_ACTIVE_REACTIONS), { emoji: '🙌', x: world.x, y: world.y, key: createId() }]);
    if (involvesMe) playHighFiveSound();
  }, []);

  const handleAddRoller = useCallback(
    (kind: 'die' | 'coin' | 'spinner'): void => {
      const size = kind === 'spinner' ? SPINNER_SIZE : ROLLER_SIZE;
      const everyone = [profileRef.current.name, ...peersRef.current.map((peer) => peer.name)].slice(0, MAX_SPINNER_PEOPLE);
      const entries = everyone.length >= 2 ? everyone : DEFAULT_SPINNER_ENTRIES;
      const content = kind === 'spinner' ? { kind, entries } : { kind };
      const itemId = sessionRef.current?.addItem(content, placeAround(viewCenterWorld(), size, size));
      setTool('move');
      setSelectedItemId(itemId ?? null);
    },
    [placeAround, viewCenterWorld],
  );

  const handleOpenRace = useCallback((): void => {
    sessionRef.current?.openRace();
    changeActivity('race');
  }, [changeActivity]);

  const handleStartRace = useCallback((): void => {
    sessionRef.current?.startRace();
  }, []);

  const handleFinishRace = useCallback((timeMs: number, color: string): void => {
    sessionRef.current?.finishRace(timeMs, color);
  }, []);

  const handleSendBean = useCallback((packet: BeanPacket): void => {
    sessionRef.current?.sendBean(packet);
  }, []);

  const handleSendCity = useCallback((packet: CityPacket): void => {
    sessionRef.current?.sendCity(packet);
  }, []);

  const subscribeCity = useCallback((listener: (packet: CityPacket) => void): (() => void) => {
    const listeners = cityListenersRef.current;
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  const subscribeBeans = useCallback((listener: (packet: BeanPacket) => void): (() => void) => {
    const listeners = beanListenersRef.current;
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  const handleCloseActivity = useCallback((): void => {
    changeActivity(null);
  }, [changeActivity]);

  const raceEndsAt = race !== null && race.phase !== 'lobby' ? (race.startsAt ?? 0) + RACE_LIVE_S * 1000 : null;
  useEffect(() => {
    if (raceEndsAt === null || clock >= raceEndsAt) return;
    const timer = setTimeout(() => {
      setClock(performance.now());
    }, raceEndsAt - clock);
    return () => {
      clearTimeout(timer);
    };
  }, [clock, raceEndsAt]);
  const raceIsLive = race !== null && (race.phase === 'lobby' || (clock - (race.startsAt ?? 0)) / 1000 < RACE_LIVE_S);

  const handleSelectActivity = useCallback(
    (next: Activity): void => {
      if (next === 'race' && !raceIsLive) sessionRef.current?.openRace();
      changeActivity(next);
      if (window.innerWidth < SIDE_PANEL_BESIDE_FROM_WIDTH + 400) setPanel(null);
    },
    [changeActivity, raceIsLive],
  );

  const raceMe = useMemo(
    () => ({ id: mySessionId ?? '', name: profile.name, color: profile.color }),
    [mySessionId, profile.color, profile.name],
  );

  const peerAvatars = useMemo(() => peers.map((peer) => `${peer.id} ${peer.avatar}`).join(','), [peers]);

  const raceFaces = useMemo(() => {
    const faces: Record<string, FaceInput> = {};
    const showsCamera = localCamera?.active === true && localCamera.camEnabled;
    if (mySessionId) {
      faces[mySessionId] = {
        stream: showsCamera ? shownStream : null,
        image: avatarSource(profile.avatar, avatarImages) ?? null,
        mirror: true,
      };
    }
    for (const entry of peerAvatars ? peerAvatars.split(',') : []) {
      const [id = '', avatar = ''] = entry.split(' ');
      const webcam = remoteWebcams.find((cam) => cam.id === id);
      faces[id] = {
        stream: webcam?.active === true && webcam.camEnabled ? (remoteStreams[id] ?? null) : null,
        image: avatarSource(avatar, avatarImages) ?? null,
      };
    }
    return faces;
  }, [avatarImages, localCamera, shownStream, mySessionId, peerAvatars, profile.avatar, remoteStreams, remoteWebcams]);

  const handleAddTimer = useCallback((): void => {
    const placement = placeAround(viewCenterWorld(), TIMER_WIDTH, TIMER_HEIGHT);
    const itemId = sessionRef.current?.addItem({ kind: 'timer', duration: DEFAULT_TIMER_SECONDS }, placement);
    setTool('move');
    setSelectedItemId(itemId ?? null);
  }, [placeAround, viewCenterWorld]);

  const handleRollItem = useCallback((itemId: string): void => {
    sessionRef.current?.rollItem(itemId);
  }, []);

  const handleSetTimer = useCallback((itemId: string, time: { running?: boolean; remaining?: number; duration?: number }): void => {
    sessionRef.current?.setTimer(itemId, time);
  }, []);

  const handleFinishEditingChoices = useCallback((itemId: string, entries: string[]): void => {
    setEditingItemId((current) => (current === itemId ? null : current));
    if (entries.length >= 2) sessionRef.current?.updateItem(itemId, { entries: entries.slice(0, MAX_SPINNER_PEOPLE) });
  }, []);

  const handleQueueVideo = useCallback((itemId: string, link: string): boolean => {
    const video = parseYouTubeLink(link);
    if (video) sessionRef.current?.queueVideo(itemId, video.videoId);
    return video !== null;
  }, []);

  const handleUnqueueVideo = useCallback((itemId: string, index: number): void => {
    sessionRef.current?.unqueueVideo(itemId, index);
  }, []);

  const handlePlayNextVideo = useCallback((itemId: string, afterVideoId: string): void => {
    sessionRef.current?.playNextVideo(itemId, afterVideoId);
  }, []);

  const handleChangeRoomLook = useCallback((look: Partial<Pick<RoomLook, 'theme' | 'party' | 'banner'>>): void => {
    sessionRef.current?.setRoomLook(look);
  }, []);

  const handleStopScreenShare = useCallback((): void => {
    sessionRef.current?.setScreenStream(null);
    sessionRef.current?.updateScreenTile(null);
    stopStreamTracks(screenRef.current.stream);
    screenRef.current = { tile: null, stream: null };
    setLocalScreenStream(null);
  }, []);

  const handleToggleScreenShare = useCallback((): void => {
    if (screenRef.current.stream) {
      handleStopScreenShare();
      return;
    }
    void navigator.mediaDevices
      .getDisplayMedia({ video: true, audio: true })
      .then((stream) => {
        const center = viewCenterWorld();
        const tile: LocalCameraInput = {
          x: Math.round(center.x - SCREEN_TILE_WIDTH / 2),
          y: Math.round(center.y - SCREEN_TILE_HEIGHT / 2),
          width: SCREEN_TILE_WIDTH,
          height: SCREEN_TILE_HEIGHT,
          micEnabled: stream.getAudioTracks().length > 0,
          camEnabled: true,
          active: true,
        };
        for (const track of stream.getVideoTracks()) track.addEventListener('ended', handleStopScreenShare);
        screenRef.current = { tile, stream };
        setLocalScreenStream(stream);
        sessionRef.current?.setScreenStream(stream);
        sessionRef.current?.updateScreenTile(tile);
      })
      .catch((error: unknown) => {
        const cancelled = error instanceof DOMException && error.name === 'NotAllowedError';
        if (!cancelled) setNotice(translate('This browser could not share the screen.'));
      });
  }, [handleStopScreenShare, viewCenterWorld]);

  const handleChangeLocalScreen = useCallback((change: Partial<LocalCameraInput>): void => {
    const tile = screenRef.current.tile;
    if (!tile) return;
    const next = { ...tile, ...change };
    screenRef.current = { ...screenRef.current, tile: next };
    sessionRef.current?.updateScreenTile(next);
  }, []);

  const handleMoveLocalScreen = useCallback(
    (x: number, y: number): void => {
      handleChangeLocalScreen({ x, y });
    },
    [handleChangeLocalScreen],
  );

  const handleResizeLocalScreen = useCallback(
    (width: number, height: number): void => {
      handleChangeLocalScreen({ width, height });
    },
    [handleChangeLocalScreen],
  );

  const partyIsOn = roomLook?.party === true;

  useEffect(() => {
    if (!partyIsOn) return;
    const burst = (): void => {
      const { width, height } = viewportSizeRef.current;
      const at = screenToWorld(width * (0.15 + Math.random() * 0.7), height * (0.15 + Math.random() * 0.4), effectiveCameraRef.current);
      setReactions((current) => [
        ...current.slice(1 - MAX_ACTIVE_REACTIONS),
        { emoji: '🎉', kind: 'confetti', x: at.x, y: at.y, key: createId() },
      ]);
    };
    const opening = [0, 350, 700].map((delay) => setTimeout(burst, delay));
    const raining = setInterval(burst, PARTY_CONFETTI_EVERY_MS);
    return () => {
      for (const timer of opening) clearTimeout(timer);
      clearInterval(raining);
    };
  }, [partyIsOn]);

  const handleStartCursorNote = useCallback((): void => {
    setCursorNote('');
    setCursorNoteEditing(true);
  }, []);

  const handleEditItem = useCallback((itemId: string): void => {
    setSelectedItemId(itemId);
    setEditingItemId(itemId);
  }, []);

  const handleUpdateItem = useCallback((itemId: string, patch: ItemPatch): void => {
    sessionRef.current?.updateItem(itemId, patch);
  }, []);

  const handleRemoveItem = useCallback((itemId: string): void => {
    sessionRef.current?.removeItem(itemId);
    setSelectedItemId((current) => (current === itemId ? null : current));
  }, []);

  const handleFinishEditingItem = useCallback(
    (itemId: string, text: string): void => {
      setEditingItemId((current) => (current === itemId ? null : current));
      if (text.trim()) sessionRef.current?.updateItem(itemId, { text });
      else handleRemoveItem(itemId);
    },
    [handleRemoveItem],
  );

  const handleVideoPlayback = useCallback((itemId: string, playing: boolean, position: number): void => {
    sessionRef.current?.setVideoPlayback(itemId, playing, position);
  }, []);

  const activeEditingItemId = items.some((item) => item.id === editingItemId) ? editingItemId : null;

  const table = useMemo(() => {
    const people = Object.fromEntries(peers.map((peer) => [peer.id, { name: peer.name, color: peer.color, avatar: peer.avatar }]));
    if (mySessionId) people[mySessionId] = { name: profile.name, color: profile.color, avatar: profile.avatar };
    return { rolls: rollViews, people, mySessionId: mySessionId ?? '' };
  }, [mySessionId, peers, profile.avatar, profile.color, profile.name, rollViews]);

  useEffect(() => {
    sessionRef.current?.updateCursorNote(cursorNote);
    if (!cursorNote) return;
    const expiry = setTimeout(() => {
      setCursorNote('');
      setCursorNoteEditing(false);
    }, CURSOR_NOTE_LIFETIME_MS);
    return () => {
      clearTimeout(expiry);
    };
  }, [cursorNote, mySessionId]);

  useEffect(() => {
    if (!notice) return;
    const expiry = setTimeout(() => {
      setNotice(null);
    }, NOTICE_LIFETIME_MS);
    return () => {
      clearTimeout(expiry);
    };
  }, [notice]);

  const cursorNoteEditor = useMemo(
    () =>
      cursorNoteEditing
        ? {
            onChange: setCursorNote,
            onClose: (): void => {
              setCursorNoteEditing(false);
            },
          }
        : null,
    [cursorNoteEditing],
  );

  useEffect(() => {
    const handlePaste = (event: ClipboardEvent): void => {
      const clipboard = event.clipboardData;
      if (!clipboard || event.defaultPrevented || activityRef.current !== 'playground') return;
      const typing = isTypingTarget(event.target);
      const text = clipboard.getData('text/plain').trim();
      const images = [...clipboard.files].filter((file) => file.type.startsWith('image/'));
      if (typing && (text || images.length === 0)) return;
      const at = cursorRef.current.visible ? cursorRef.current.world : undefined;
      if (images.length > 0) handleAddImages(images, at);
      else if (!text) return;
      else if (!handleAddVideo(text)) handleAddText(text, at);
      event.preventDefault();
    };

    const handleDragOver = (event: DragEvent): void => {
      const transfer = event.dataTransfer;
      const types = transfer?.types ?? [];
      if (event.defaultPrevented || !transfer) return;
      if (activityRef.current !== 'playground') {
        if (types.includes('Files')) {
          event.preventDefault();
          transfer.dropEffect = 'none';
        }
        return;
      }
      if (types.includes('Files') || types.includes('text/uri-list')) event.preventDefault();
    };

    const handleDrop = (event: DragEvent): void => {
      const files = [...(event.dataTransfer?.files ?? [])];
      const link = (event.dataTransfer?.getData('text/uri-list') ?? '').split('\n')[0]?.trim() ?? '';
      if (event.defaultPrevented) return;
      if (activityRef.current !== 'playground') {
        if (files.length > 0) event.preventDefault();
        return;
      }
      if (files.length === 0 && !link) return;
      event.preventDefault();
      const origin = stageElementRef.current?.getBoundingClientRect();
      const at = screenToWorld(event.clientX - (origin?.left ?? 0), event.clientY - (origin?.top ?? 0), effectiveCameraRef.current);
      const images = files.filter((file) => file.type.startsWith('image/'));
      if (images.length > 0) handleAddImages(images, at);
      else if (files.length > 0) setNotice(translate('Only images can be dropped on the playground.'));
      else if (!handleAddVideo(link)) {
        void fetch(link)
          .then((response) => response.blob())
          .then((blob) => {
            if (!blob.type.startsWith('image/')) throw new Error(translate('not an image'));
            handleAddImages([blob], at);
          })
          .catch(() => {
            setNotice(translate('That image cannot be taken from its website. Copy it and paste it here instead.'));
          });
      }
    };

    window.addEventListener('paste', handlePaste);
    window.addEventListener('dragover', handleDragOver);
    window.addEventListener('drop', handleDrop);
    return () => {
      window.removeEventListener('paste', handlePaste);
      window.removeEventListener('dragover', handleDragOver);
      window.removeEventListener('drop', handleDrop);
    };
  }, [handleAddImages, handleAddText, handleAddVideo]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (isTypingTarget(event.target) || !sessionRef.current) return;
      const key = event.key.toLowerCase();
      const plain = !event.metaKey && !event.ctrlKey && !event.altKey;
      const reactionEmoji = plain ? REACTION_EMOJIS[Number(key) - 1] : undefined;
      if (plain && key === 'h') {
        handleWave();
      } else if (plain && key === 'y') {
        handleConfetti();
      } else if (plain && key === 'u') {
        handleToggleHand();
      } else if (reactionEmoji) {
        handleReact(reactionEmoji);
      } else if (activityRef.current !== 'playground') {
        return;
      } else if (key === '=' || key === '+') {
        event.preventDefault();
        handleZoomIn();
      } else if (key === '-' || key === '_') {
        event.preventDefault();
        handleZoomOut();
      } else if (key === '0') {
        event.preventDefault();
        handleCenterOrigin();
      } else if (key === 'z' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        sessionRef.current?.undoMyLastStroke();
      } else if (key === 'd' && (event.metaKey || event.ctrlKey) && selectedItemId) {
        event.preventDefault();
        setSelectedItemId(sessionRef.current?.duplicateItem(selectedItemId) ?? selectedItemId);
      } else if ((key === 'delete' || key === 'backspace') && selectedItemId) {
        event.preventDefault();
        handleRemoveItem(selectedItemId);
      } else if (key === 'escape') {
        setSelectedItemId(null);
      } else if (!plain) {
        return;
      } else if (key === '/') {
        event.preventDefault();
        handleStartCursorNote();
      } else if (key === ']' && selectedItemId) {
        sessionRef.current?.raiseItem(selectedItemId);
      } else if (key === '[' && selectedItemId) {
        sessionRef.current?.sendItemToBack(selectedItemId);
      } else if (key in SHAPE_SHORTCUTS) {
        setTool('pen');
        setPenShape(key === 'l' && event.shiftKey ? 'arrow' : (SHAPE_SHORTCUTS[key] ?? 'free'));
      } else if (key in TOOL_SHORTCUTS) {
        setTool(TOOL_SHORTCUTS[key] ?? 'move');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [
    handleCenterOrigin,
    handleConfetti,
    handleToggleHand,
    handleWave,
    handleReact,
    handleRemoveItem,
    handleStartCursorNote,
    handleZoomIn,
    handleZoomOut,
    selectedItemId,
  ]);

  const participants = useMemo<Participant[]>(() => {
    const myVideo = localStream?.getVideoTracks().some((track) => track.readyState === 'live') === true;
    const me: Participant = {
      id: mySessionId ?? 'me',
      name: profile.name,
      color: profile.color,
      avatar: profile.avatar,
      isMe: true,
      stream: shownStream,
      camOn: localCamera?.active === true && localCamera.camEnabled && myVideo,
      micOn: localCamera?.active === true && localCamera.micEnabled,
      hand: handRaised,
      activity,
    };
    const others = peers.map((peer): Participant => {
      const webcam = remoteWebcams.find((cam) => cam.id === peer.id && cam.active);
      const stream = remoteStreams[peer.id] ?? null;
      return {
        id: peer.id,
        name: peer.name,
        color: peer.color,
        avatar: peer.avatar,
        isMe: false,
        stream,
        camOn: webcam?.camEnabled === true && stream !== null,
        micOn: webcam?.micEnabled === true,
        hand: peer.hand,
        activity: peer.activity,
      };
    });
    return [me, ...others];
  }, [
    activity,
    handRaised,
    localCamera,
    localStream,
    mySessionId,
    peers,
    shownStream,
    profile.avatar,
    profile.color,
    profile.name,
    remoteStreams,
    remoteWebcams,
  ]);

  const screens = useMemo<ScreenShare[]>(
    () => [
      ...(localScreenStream ? [{ id: 'my-screen', ownerName: profile.name, isMe: true, stream: localScreenStream }] : []),
      ...remoteScreens
        .filter((screen) => screen.active)
        .map((screen) => ({ id: screen.id, ownerName: screen.name, isMe: false, stream: remoteStreams[screen.id] ?? null })),
    ],
    [localScreenStream, profile.name, remoteScreens, remoteStreams],
  );

  const { speaking, lastSpeaker } = useSpeaking(
    phase === 'joined' ? participants.map((person) => ({ id: person.id, stream: person.stream, micOn: person.micOn })) : [],
    mySessionId ?? 'me',
  );

  const handleChangeLayout = useCallback((next: LayoutSettings): void => {
    setLayout(next);
    try {
      localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(next));
    } catch {
      return;
    }
  }, []);

  const handleTogglePin = useCallback((id: string): void => {
    setPinnedId((current) => (current === id ? null : id));
  }, []);

  const pinned = pinnedId !== null && participants.some((person) => person.id === pinnedId) ? pinnedId : null;

  const remoteAudio = useMemo(() => Object.entries(remoteStreams).map(([id, stream]) => ({ id, stream })), [remoteStreams]);

  const handleCopyLink = useCallback((): void => {
    void copyText(buildRoomUrl(roomId)).then((ok) => {
      if (!ok) return;
      setCopied(true);
      setTimeout(() => {
        setCopied(false);
      }, COPIED_FEEDBACK_MS);
    });
  }, [roomId]);

  useTabBadge({ people: peers, inCall: phase === 'joined', active: phase !== 'left' });
  const invites = useActivityInvites(peers, phase === 'joined', activity, panel === 'activities');

  const popoverRef = useRef<HTMLDivElement | null>(null);
  const closePopover = useCallback((): void => {
    setReactionsOpen(false);
    setMoreView(null);
  }, []);
  useDismiss(popoverRef, reactionsOpen || moreView === 'menu' || moreView === 'layout' || moreView === 'devices', closePopover, popoverToggles());

  const support = checkSupport();
  const connection = useConnectionStatus({ session: status, roomId, lobbyPeople: lobbyPeers });
  const roomConnecting = connection.phase === 'starting' || connection.phase === 'looking';
  const copyDetails = useCallback(
    (): Promise<boolean> => copyConnectionDetails(connection, sessionRef.current?.describe() ?? null),
    [connection],
  );

  const lastReadIndex = messages.findIndex((message) => message.id === lastReadMessageId);
  const unreadChat = panel !== 'chat' && messages.slice(lastReadIndex + 1).some((message) => message.authorId !== mySessionId);

  const latestMessageId = messages.at(-1)?.id ?? null;
  const showPanel = useCallback(
    (view: SidePanelView | null): void => {
      setPanel((current) => {
        if (current === 'chat' || view === 'chat') setLastReadMessageId(latestMessageId);
        return view;
      });
    },
    [latestMessageId],
  );

  const handleTogglePanel = useCallback(
    (view: SidePanelView): void => {
      showPanel(panel === view ? null : view);
      setMoreView(null);
      setReactionsOpen(false);
    },
    [panel, showPanel],
  );

  const tileEffects = useMemo<TileEffects>(
    () => ({
      on: hasEffects(effects),
      open: panel === 'effects',
      onToggle: () => {
        handleTogglePanel('effects');
      },
    }),
    [effects, panel, handleTogglePanel],
  );

  const transcriptOn = transcriptState?.on === true;
  const myMicOn = localCamera?.active === true && localCamera.micEnabled;
  const myMicTrack = localStream?.getAudioTracks().find((track) => track.readyState === 'live') ?? null;

  const transcriptInUse = transcriptOn || panel === 'transcript';

  useEffect(() => {
    if (phase !== 'joined' || !transcriptInUse) return;
    let cancelled = false;
    void onDeviceStatus(transcriptLang).then((status) => {
      if (!cancelled) setDeviceTranscription(status);
    });
    return () => {
      cancelled = true;
    };
  }, [phase, transcriptInUse, transcriptLang]);

  useEffect(() => {
    sessionRef.current?.setCanTranscribe(deviceTranscription === 'available');
  }, [deviceTranscription, mySessionId]);

  useEffect(() => {
    sessionRef.current?.setTranscribeMe(transcribeMe);
  }, [transcribeMe, mySessionId]);

  useEffect(() => {
    if (captions.length === 0) return;
    const timer = setInterval(() => {
      const now = Date.now();
      setCaptions((current) => {
        const fresh = current.filter((caption) => now - caption.at < CAPTION_LIFETIME_MS);
        return fresh.length === current.length ? current : fresh;
      });
    }, 500);
    return () => {
      clearInterval(timer);
    };
  }, [captions.length]);

  const speakLine = useCallback(
    (speaker: { id: string; name: string; color: string }, text: string, final: boolean): void => {
      const session = inCall(sessionRef, mySessionId);
      if (!session) return;
      const caption = { speakerId: speaker.id, name: speaker.name.slice(0, 28), text: text.slice(0, 1000) };
      session.sendCaption(caption);
      handleCaption(caption);
      if (final)
        session.addTranscriptLine({ speakerId: speaker.id, name: speaker.name, color: speaker.color, text, at: Date.now() });
    },
    [handleCaption, mySessionId],
  );

  useEffect(() => {
    if (!transcriptOn || !transcribeMe || deviceTranscription !== 'available' || !myMicOn || !myMicTrack || !mySessionId) return;
    return startTranscriber({
      lang: transcriptLang,
      track: myMicTrack,
      onText: (text, final) => {
        const me = profileRef.current;
        speakLine({ id: mySessionId, name: me.name, color: me.color }, text, final);
      },
      onFailure: () => {
        setDeviceTranscription('unavailable');
      },
    });
  }, [deviceTranscription, myMicOn, myMicTrack, mySessionId, speakLine, transcribeMe, transcriptLang, transcriptOn]);

  const capableFirst = [
    ...(deviceTranscription === 'available' && mySessionId ? [mySessionId] : []),
    ...peers.filter((peer) => peer.canTranscribe).map((peer) => peer.id),
  ].sort()[0];
  const helpTargets =
    transcriptOn && mySessionId !== null && capableFirst === mySessionId
      ? participants.filter((person) => {
          const peer = peers.find((candidate) => candidate.id === person.id);
          const live = person.stream?.getAudioTracks().some((track) => track.readyState === 'live') === true;
          return !person.isMe && person.micOn && live && peer !== undefined && !peer.canTranscribe && peer.transcribeMe;
        })
      : [];
  const helpKey = helpTargets.map((person) => `${person.id}:${person.stream?.id ?? ''}`).join('|');
  const helpTargetsRef = useRef(helpTargets);

  useEffect(() => {
    helpTargetsRef.current = helpTargets;
  });

  useEffect(() => {
    if (!helpKey) return;
    const stops = helpTargetsRef.current.map((person) => {
      const track = person.stream?.getAudioTracks().find((candidate) => candidate.readyState === 'live');
      if (!track) return () => undefined;
      return startTranscriber({
        lang: transcriptLang,
        track,
        onText: (text, final) => {
          speakLine({ id: person.id, name: person.name, color: person.color }, text, final);
        },
        onFailure: () => undefined,
      });
    });
    return () => {
      for (const stop of stops) stop();
    };
  }, [helpKey, speakLine, transcriptLang]);

  const helpedByPeer = deviceTranscription !== 'available' && peers.some((peer) => peer.canTranscribe);

  const handleAllowDevice = useCallback((): void => {
    setDeviceTranscription('installing');
    void installOnDevice(transcriptLang)
      .then(() => onDeviceStatus(transcriptLang))
      .then(setDeviceTranscription);
  }, [transcriptLang]);

  const handleToggleTranscript = useCallback((): void => {
    const on = transcriptStateRef.current?.on !== true;
    sessionRef.current?.setTranscriptOn(on);
    if (on && transcribeMe && deviceTranscription === 'downloadable') handleAllowDevice();
    if (on) showPanel('transcript');
  }, [deviceTranscription, handleAllowDevice, showPanel, transcribeMe]);

  const handleToggleTranscribeMe = useCallback((): void => {
    setTranscribeMe((current) => {
      store(TRANSCRIBE_ME_KEY, current ? '0' : '1');
      return !current;
    });
  }, []);

  const handleChangeTranscriptLang = useCallback((lang: string): void => {
    store(TRANSCRIPT_LANG_KEY, lang);
    setTranscriptLang(lang);
    setDeviceTranscription('checking');
  }, []);

  const handleLeave = useCallback((): void => {
    handleStopScreenShare();
    releaseLocalMedia();
    setReactionsOpen(false);
    setMoreView(null);
    setLeftTranscript(transcriptLines.length > 0 ? { lines: transcriptLines } : null);
    resetRoomState();
    setLeftAfterMinutes(Math.floor((Date.now() - joinedAt) / 60_000));
    setPhase('left');
  }, [handleStopScreenShare, joinedAt, releaseLocalMedia, resetRoomState, transcriptLines]);

  const handleRejoin = useCallback((): void => {
    cameraDismissedRef.current = false;
    setLeftTranscript(null);
    setJoinedAt(Date.now());
    setPhase('joined');
  }, []);

  const handleNewRoom = useCallback((): void => {
    cameraDismissedRef.current = false;
    setLeftTranscript(null);
    handleChangeRoom(normalizeRoomId(''));
    setPhase('lobby');
  }, [handleChangeRoom]);

  const handleChooseDevice = useCallback(
    (kind: 'audio' | 'video', id: string): void => {
      setChosenDevices((current) => {
        const next = { ...current, [kind]: id };
        store(DEVICES_KEY, JSON.stringify(next));
        return next;
      });
      const camera = localCameraRef.current;
      if (camera?.active && (camera.camEnabled || camera.micEnabled))
        startCamera('toggle', { cam: camera.camEnabled, mic: camera.micEnabled });
    },
    [startCamera],
  );

  const handleJoin = useCallback(
    (name: string): void => {
      if (name !== profileRef.current.name) handleUpdateProfile({ ...profileRef.current, name });
      setJoinedAt(Date.now());
      setPhase('joined');
    },
    [handleUpdateProfile],
  );

  const handleFloatingFailed = useCallback((): void => {
    setNotice(translate('The floating window could not open. Try again from More.'));
  }, []);
  const floatingFeatured = pinned ?? lastSpeaker;
  const floatingActivity = activity ? ACTIVITY_NAMES[activity] : null;
  const floatingCall = useMemo(
    () =>
      phase === 'joined'
        ? {
            scheme,
            people: participants,
            screens,
            speaking,
            featuredId: floatingFeatured,
            activity: floatingActivity,
            avatarImages,
            onToggleMic: handleToggleLocalMic,
            onToggleCam: handleToggleLocalCam,
            onLeave: handleLeave,
          }
        : null,
    [
      avatarImages,
      floatingActivity,
      floatingFeatured,
      handleLeave,
      handleToggleLocalCam,
      handleToggleLocalMic,
      participants,
      phase,
      scheme,
      screens,
      speaking,
    ],
  );
  const floatingPlayer = useFloatingPlayer(
    floatingCall,
    localStream?.getTracks().some((track) => track.readyState === 'live') === true,
    handleFloatingFailed,
  );
  const warmFloating = floatingPlayer.warm;
  const moreMenuOpen = moreView === 'menu';

  useEffect(() => (moreMenuOpen ? warmFloating() : undefined), [moreMenuOpen, warmFloating]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (phase !== 'joined' || isTypingTarget(event.target) || event.metaKey || event.ctrlKey || event.altKey) return;
      const key = event.key.toLowerCase();
      if (key === 'escape') {
        if (reactionsOpen || moreView) {
          setReactionsOpen(false);
          setMoreView(null);
        } else if (panel && !activityRef.current) {
          showPanel(null);
        }
        return;
      }
      if (key === 'enter') handleTogglePanel('chat');
      else if (key === 'f') {
        setMoreView(null);
        setReactionsOpen((open) => !open);
      } else if (key === 'k') handleCopyLink();
      else if (key === 'm') handleToggleLocalMic();
      else if (key === 'c') handleToggleLocalCam();
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [handleCopyLink, handleToggleLocalCam, handleToggleLocalMic, handleTogglePanel, moreView, panel, phase, reactionsOpen, showPanel]);

  const raceHostName = race
    ? race.hostId === mySessionId
      ? translate('You')
      : (peers.find((peer) => peer.id === race.hostId)?.name ?? translate('Someone'))
    : '';
  const watchItem = useMemo(
    () => [...items].reverse().find((item): item is VideoItem => item.kind === 'video' && item.stage === true) ?? null,
    [items],
  );
  const watchQueued = watchItem ? watchItem.queue.length : null;
  const watchSummary: RaceSummary = watchQueued !== null
    ? { detail: watchQueued > 0 ? translate('Playing now, {0} up next', watchQueued) : translate('Playing now'), action: translate('Join') }
    : { detail: translate('YouTube in sync for everyone'), action: translate('Open') };

  const raceLobby = race?.phase === 'lobby';
  const raceSummary: RaceSummary = !raceIsLive
    ? { detail: translate('A new 3D course every time'), action: translate('Start') }
    : raceLobby
      ? { detail: translate('{0} opened a lobby', raceHostName), action: translate('Join') }
      : { detail: translate('A race is going on'), action: translate('Join') };

  const genericNs = isGenericActivity(activity) ? activity : null;
  const setGenericState = useCallback(
    (key: string, value: JsonValue): void => {
      if (genericNs) inCall(sessionRef, mySessionId)?.setAppState(genericNs, key, value);
    },
    [genericNs, mySessionId],
  );
  const sendGeneric = useCallback(
    (body: JsonValue, to?: string): void => {
      if (genericNs) inCall(sessionRef, mySessionId)?.sendApp(genericNs, body, to);
    },
    [genericNs, mySessionId],
  );
  const subscribeGeneric = useCallback(
    (listener: (body: JsonValue, from: string) => void): (() => void) => {
      if (!genericNs || !inCall(sessionRef, mySessionId)) return () => undefined;
      const listeners = appListenersRef.current.get(genericNs) ?? new Set();
      appListenersRef.current.set(genericNs, listeners);
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    [genericNs, mySessionId],
  );

  const availableHeight = visibleViewport?.height ?? windowHeight;
  const short = availableHeight < SHORT_BELOW_HEIGHT;
  const narrow = windowWidth < NARROW_LAYOUT_BELOW_WIDTH;
  const compact = windowWidth < COMPACT_BELOW_WIDTH || short;
  const myParticipant = participants.find((person) => person.isMe) ?? null;
  const GenericActivityComponent = isGenericActivity(activity) ? ACTIVITY_COMPONENTS[activity] : null;
  const showStrip = layout.stripWithActivities && !short && !visibleViewport && (!narrow || availableHeight >= 660);
  const showControls = !activity || !compact || panel !== null || (!short && !visibleViewport);
  const panelBeside = windowWidth >= SIDE_PANEL_BESIDE_FROM_WIDTH;
  const filmstripBeside = windowWidth - (panel && panelBeside ? 376 : 0) >= FILMSTRIP_BESIDE_FROM_WIDTH;
  const shellBackground = scheme === 'dark' ? '#111113' : '#eef0f3';
  const floating = useMemo(() => reactions.map((reaction) => ({ key: reaction.key, emoji: reaction.emoji, name: reaction.name })), [reactions]);

  const menuEntries = (target: MenuTarget): MenuEntry[] => {
    if (target.kind === 'canvas') {
      const at = target.world;
      const entries: MenuEntry[] = [
        {
          label: translate('Add text here'),
          icon: IconText1,

          onPress: () => {
            handleAddText('', at);
          },
        },
        {
          label: translate('Add a photo here'),
          icon: IconImages1,

          onPress: () => {
            handlePickImages(at);
          },
        },
        {
          label: translate('Paste here'),
          icon: IconClipboard,
          shortcut: `${MOD_KEY} V`,
          onPress: () => {
            handlePasteFromClipboard(at);
          },
        },
        'separator',
      ];
      if (strokes.some((stroke) => stroke.authorId === mySessionId)) {
        entries.push({ label: translate('Undo my last drawing'), icon: IconArrowUndoUp, shortcut: `${MOD_KEY} Z`, onPress: handleUndoStroke });
      }
      const dice = items.filter((item) => item.kind === 'die');
      if (dice.length >= 2) {
        entries.push({
          label: translate('Roll all the dice'),
          icon: IconShuffle,
          onPress: () => {
            for (const die of dice) handleRollItem(die.id);
          },
        });
      }
      entries.push(
        { label: translate('Zoom to 100%'), icon: IconZoomOut, onPress: handleResetZoom },
        { label: translate('Back to the centre'), icon: IconTarget2, shortcut: '0', onPress: handleCenterOrigin },
        {
          label: translate('Copy the invite link'),
          icon: IconArrowShareRight,
          shortcut: 'K',
          onPress: () => {
            void navigator.clipboard.writeText(buildRoomUrl(roomId)).catch(() => undefined);
          },
        },
      );
      return entries;
    }

    const placed = items.find((candidate) => candidate.id === target.itemId);
    if (!placed) return [];
    const { id } = placed;
    const layering: MenuEntry[] = [
      {
        label: translate('Bring to front'),
        icon: IconLayersTwo,
        shortcut: ']',
        onPress: () => {
          sessionRef.current?.raiseItem(id);
        },
      },
      {
        label: translate('Send to back'),
        icon: IconLayersBehind,
        shortcut: '[',
        onPress: () => {
          sessionRef.current?.sendItemToBack(id);
        },
      },
    ];
    if (placed.kind === 'timer') {
      return [
        {
          label: placed.running ? translate('Pause the timer') : translate('Start the timer'),
          icon: IconArrowRotateLeftRight,
          onPress: () => {
            const left = timerRemainingNow(placed);
            handleSetTimer(id, { running: !placed.running, remaining: left === 0 ? placed.duration : left });
          },
        },
        {
          label: translate('Reset the timer'),
          icon: IconArrowUndoUp,
          onPress: () => {
            handleSetTimer(id, { running: false, remaining: placed.duration });
          },
        },
        'separator',
        ...layering,
        'separator',
        {
          label: translate('Delete'),
          icon: IconTrashCan,
          shortcut: 'Del',
          danger: true,
          onPress: () => {
            handleRemoveItem(id);
          },
        },
      ];
    }
    const entries: MenuEntry[] = [];
    if (placed.kind === 'die' || placed.kind === 'coin' || placed.kind === 'spinner') {
      entries.push({
        label: placed.kind === 'coin' ? translate('Flip the coin') : placed.kind === 'spinner' ? translate('Spin the wheel') : translate('Roll the die'),
        icon: IconShuffle,
        onPress: () => {
          handleRollItem(id);
        },
      });
    }
    if (placed.kind === 'spinner') {
      entries.push({
        label: translate('Edit the choices'),
        icon: IconPencil,
        onPress: () => {
          handleEditItem(id);
        },
      });
    }
    if (placed.kind === 'text') {
      entries.push(
        {
          label: translate('Edit text'),
          icon: IconPencil,
          onPress: () => {
            handleEditItem(id);
          },
        },
        {
          label: translate('Copy text'),
          icon: IconClipboard,
          onPress: () => {
            void navigator.clipboard.writeText(placed.text).catch(() => undefined);
          },
        },
      );
    }
    if (placed.kind === 'video') {
      entries.push({
        label: translate('Copy the video link'),
        icon: IconChainLink3,
        onPress: () => {
          void navigator.clipboard.writeText(`https://youtu.be/${placed.videoId}`).catch(() => undefined);
        },
      });
    }
    const imageUrl = placed.kind === 'image' ? assetUrls[placed.assetId] : undefined;
    if (imageUrl) {
      entries.push({
        label: translate('Download image'),
        icon: IconArrowDown,
        onPress: () => {
          const link = document.createElement('a');
          link.href = imageUrl;
          link.download = 'playground-image';
          link.click();
        },
      });
    }
    entries.push({
      label: translate('Duplicate'),
      icon: IconSquareBehindSquare1,
      shortcut: `${MOD_KEY} D`,
      onPress: () => {
        setSelectedItemId(sessionRef.current?.duplicateItem(id) ?? null);
      },
    });
    return [
      ...entries,
      ...layering,
      'separator',
      {
        label: translate('Delete'),
        icon: IconTrashCan,
        shortcut: 'Del',
        danger: true,
        onPress: () => {
          handleRemoveItem(id);
        },
      },
    ];
  };

  const panelOverlay = panel !== null && !panelBeside;
  const connectionPill = (top: number, placement?: PillPlacement): React.ReactElement => (
    <ConnectionPill
      status={connection}
      support={support}
      others={participants.length - 1}
      top={top}
      placement={placement}
      linkCopied={copied}
      onCopyLink={handleCopyLink}
      onCopyDetails={copyDetails}
    />
  );

  const menuEntriesRef = useRef(menuEntries);
  useEffect(() => {
    menuEntriesRef.current = menuEntries;
  });
  const handleOpenMenu = useCallback((point: Point, target: MenuTarget): void => {
    if (target.kind === 'item') setSelectedItemId(target.itemId);
    const entries = menuEntriesRef.current(target);
    setMenu(entries.length > 0 ? { point, entries } : null);
  }, []);

  const sidePanelNotice = useMemo(
    () =>
      panelOverlay ? (
        <ConnectionPill
          status={connection}
          support={support}
          others={participants.length - 1}
          top={0}
          placement="row"
          linkCopied={copied}
          onCopyLink={handleCopyLink}
          onCopyDetails={copyDetails}
        />
      ) : null,
    [connection, copied, copyDetails, handleCopyLink, panelOverlay, participants.length, support],
  );
  const handleClosePanel = useCallback((): void => {
    showPanel(null);
  }, [showPanel]);
  const handleShowPeople = useCallback((): void => {
    showPanel('people');
  }, [showPanel]);
  const handleOpenTranscript = useCallback((): void => {
    showPanel('transcript');
  }, [showPanel]);
  const handleToggleReactions = useCallback((): void => {
    setMoreView(null);
    setReactionsOpen((open) => !open);
  }, []);
  const handleToggleMore = useCallback((): void => {
    setReactionsOpen(false);
    setMoreView((current) => (current ? null : 'menu'));
  }, []);
  const effectsPanel = useMemo(
    () => (
      <div className="pg-scroll" style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
        <Guard label={translate('Visual effects')} look="inline">
          <Suspense fallback={<TilesLoading panel />}>
            <EffectsPicker settings={effects} onChange={handleChangeEffects} />
          </Suspense>
        </Guard>
      </div>
    ),
    [effects, handleChangeEffects],
  );
  const lobbyEffects = useMemo(
    () => (
      <Guard label={translate('Visual effects')} look="inline">
        <Suspense fallback={<TilesLoading />}>
          <EffectsPicker settings={effects} onChange={handleChangeEffects} />
        </Suspense>
      </Guard>
    ),
    [effects, handleChangeEffects],
  );
  const transcriptPanel = useMemo(
    () => (
      <TranscriptView
        lines={transcriptLines}
        state={transcriptState}
        device={deviceTranscription}
        consent={transcribeMe}
        helped={helpedByPeer}
        lang={transcriptLang}
        onToggle={handleToggleTranscript}
        onAllowDevice={handleAllowDevice}
        onToggleConsent={handleToggleTranscribeMe}
        onChangeLang={handleChangeTranscriptLang}
      />
    ),
    [
      deviceTranscription,
      handleAllowDevice,
      handleChangeTranscriptLang,
      handleToggleTranscribeMe,
      handleToggleTranscript,
      helpedByPeer,
      transcribeMe,
      transcriptLang,
      transcriptLines,
      transcriptState,
    ],
  );

  return (
    <RoomContexts avatars={avatarImages} files={roomFiles}>
      {phase === 'left' ? (
        <LeftScreen minutes={leftAfterMinutes} transcript={leftTranscript} onRejoin={handleRejoin} onNewRoom={handleNewRoom} />
      ) : phase === 'lobby' ? (
        <Lobby
          profile={profile}
          stream={localStream}
          previewStream={shownStream}
          effectsOn={hasEffects(effects)}
          effectsPicker={lobbyEffects}
          micOn={localCamera?.active === true && localCamera.micEnabled}
          camOn={localCamera?.active === true && localCamera.camEnabled}
          busy={cameraBusy}
          compact={windowWidth < 640}
          viewport={visibleViewport}
          copied={copied}
          chosenMicrophone={chosenDevices.audio}
          chosenCamera={chosenDevices.video}
          people={peers}
          connection={connection}
          support={support}
          onCopyDetails={copyDetails}
          onToggleMic={handleToggleLocalMic}
          onToggleCam={handleToggleLocalCam}
          onChooseDevice={handleChooseDevice}
          onCopyLink={handleCopyLink}
          onJoin={handleJoin}
        />
      ) : (
        <div
          className="pg-meet"
          style={{
            position: 'fixed',
            left: 0,
            right: 0,
            top: visibleViewport?.top ?? 0,
            height: visibleViewport?.height ?? '100%',
            display: 'flex',
            flexDirection: 'column',
            backgroundColor: shellBackground,
          }}
        >
          <div
            style={{
              position: 'relative',
              flex: 1,
              minHeight: 0,
              display: 'flex',
              gap: compact ? 6 : 16,
              padding: compact && activity ? 0 : compact ? '8px 8px 0' : '16px 16px 0',
            }}
          >
            <main
              aria-label={translate('Call')}
              style={{
                position: 'relative',
                flex: 1,
                minWidth: 0,
                minHeight: 0,
                display: 'flex',
                flexDirection: activity && filmstripBeside ? 'row' : 'column',
                gap: compact ? 4 : 10,
              }}
            >
              {activity ? (
                <>
                  {filmstripBeside || !showStrip ? null : (
                    <Filmstrip
                      participants={participants}
                      screens={screens}
                      speaking={speaking}
                      vertical={false}
                      pinnedId={pinned}
                      onPickScreen={handleCloseActivity}
                      effects={tileEffects}
                    />
                  )}
                  <section
                    ref={handleStageRef}
                    aria-label={ACTIVITY_NAMES[activity]}
                    className="pg-stage-frame"
                    style={{
                      position: 'relative',
                      flex: 1,
                      minWidth: 0,
                      minHeight: 0,
                      borderRadius: compact ? 0 : 16,
                      overflow: 'hidden',
                      backgroundColor: activity === 'playground' ? canvasColor : palette.bg,
                    }}
                  >
                    <Guard key={activity} label={ACTIVITY_NAMES[activity]} look="fill">
                    {activity === 'playground' ? (
                      <Suspense fallback={<ActivityLoading label={translate('Loading the playground')} task={PLAYGROUND.task} />}>
                        <PlaygroundCanvas
                          live={live}
                          camera={effectiveCamera}
                          profile={profile}
                          followedPeer={followedPeer}
                          localScreen={null}
                          localScreenStream={null}
                          canvasColor={canvasColor}
                          handRaised={handRaised}
                          remoteCameras={NO_REMOTE_CAMERAS}
                          remoteStreams={remoteStreams}
                          tool={tool}
                          penColor={penColor}
                          penWidth={penWidth}
                          penShape={penShape}
                          strokes={strokes}
                          items={items}
                          table={table}
                          assetUrls={assetUrls}
                          selectedItemId={selectedItemId}
                          editingItemId={activeEditingItemId}
                          reactions={reactions}
                          cursorNote={cursorNote}
                          cursorNoteEditor={cursorNoteEditor}
                          onReactionDone={handleReactionDone}
                          onOpenMenu={handleOpenMenu}
                          onSelectItem={setSelectedItemId}
                          onEditItem={handleEditItem}
                          onFinishEditingItem={handleFinishEditingItem}
                          onUpdateItem={handleUpdateItem}
                          onRemoveItem={handleRemoveItem}
                          onVideoPlayback={handleVideoPlayback}
                          onRollItem={handleRollItem}
                          onSetTimer={handleSetTimer}
                          onFinishEditingChoices={handleFinishEditingChoices}
                          onQueueVideo={handleQueueVideo}
                          onUnqueueVideo={handleUnqueueVideo}
                          onPlayNextVideo={handlePlayNextVideo}
                          onMoveLocalScreen={handleMoveLocalScreen}
                          onResizeLocalScreen={handleResizeLocalScreen}
                          onRemoveLocalScreen={handleStopScreenShare}
                          onHighFive={handleHighFive}
                          onDrawStroke={handleDrawStroke}
                          onEraseStrokes={handleEraseStrokes}
                          onCameraChange={setCamera}
                          onPointerWorldMove={handlePointerWorldMove}
                          onFocusPeer={handleFocusPeer}
                          onBreakFollow={handleStopFollowing}
                        />
                        <Hud
                          width={viewportSize.width}
                          profile={profile}
                          peers={peers}
                          seenByPeers={seenByPeers}
                          seeingPeers={seeingPeers}
                          followedPeer={followedPeer}
                          zoom={effectiveCamera.zoom}
                          roomLook={roomLook ?? NO_ROOM_LOOK}
                          onChangeRoomLook={handleChangeRoomLook}
                          tool={tool}
                          penColor={penColor}
                          penWidth={penWidth}
                          penShape={penShape}
                          canUndoStroke={strokes.some((stroke) => stroke.authorId === mySessionId)}
                          onChangeTool={setTool}
                          onChangePenColor={setPenColor}
                          onChangePenWidth={setPenWidth}
                          onChangePenShape={setPenShape}
                          onUndoStroke={handleUndoStroke}
                          onAddText={handleAddText}
                          onPickImages={handlePickImages}
                          onAddSticker={handleAddSticker}
                          onAddRoller={handleAddRoller}
                          onAddTimer={handleAddTimer}
                          onZoomIn={handleZoomIn}
                          onZoomOut={handleZoomOut}
                          onResetZoom={handleResetZoom}
                          onCenterOrigin={handleCenterOrigin}
                          onToggleFollowPeer={handleToggleFollowPeer}
                          onStopFollowing={handleStopFollowing}
                          onShowPeople={handleShowPeople}
                        />
                      </Suspense>
                    ) : activity === 'city' && mySessionId ? (
                      <Suspense fallback={<ActivityLoading label={translate('Loading Sunset City')} task="city/CityGame" />}>
                        <CityGame
                          roomId={roomId}
                          me={raceMe}
                          faces={raceFaces}
                          subscribe={subscribeCity}
                          onSend={handleSendCity}
                          onLeave={handleCloseActivity}
                        />
                      </Suspense>
                    ) : activity === 'watch' ? (
                      <Suspense fallback={<ActivityLoading label={translate('Loading Watch together')} task="meet/Watch" />}>
                        <WatchTogether
                          item={watchItem}
                          onStart={handleAddVideo}
                          onQueue={handleQueueVideo}
                          onUnqueue={handleUnqueueVideo}
                          onPlayNext={handlePlayNextVideo}
                          onPlayback={handleVideoPlayback}
                          onStop={handleRemoveItem}
                        />
                      </Suspense>
                    ) : GenericActivityComponent && genericNs && myParticipant && mySessionId ? (
                      <Suspense
                        fallback={
                          <ActivityLoading
                            label={translate('Loading {0}', GENERIC_ACTIVITIES[genericNs].name)}
                            task={GENERIC_ACTIVITIES[genericNs].chunk}
                          />
                        }
                      >
                        <GenericActivityComponent
                          key={genericNs}
                          ns={genericNs}
                          roomId={roomId}
                          me={myParticipant}
                          people={participants}
                          state={appStates[genericNs] ?? NO_APP_STATE}
                          setState={setGenericState}
                          send={sendGeneric}
                          subscribe={subscribeGeneric}
                          scheme={scheme}
                          compact={compact}
                          onLeave={handleCloseActivity}
                        />
                      </Suspense>
                    ) : activity === 'race' && race && mySessionId ? (
                      <Suspense fallback={<ActivityLoading label={translate('Loading the race')} task="race/BeanRace" />}>
                        <BeanRace
                          race={race}
                          finishes={raceFinishes}
                          me={raceMe}
                          faces={raceFaces}
                          subscribeBeans={subscribeBeans}
                          onSendBean={handleSendBean}
                          onStart={handleStartRace}
                          onFinish={handleFinishRace}
                          onRaceAgain={handleOpenRace}
                          onLeave={handleCloseActivity}
                        />
                      </Suspense>
                    ) : (
                      <ActivityLoading label={translate('Loading the race')} />
                    )}
                    </Guard>
                    <ActivityHeader
                      name={ACTIVITY_NAMES[activity]}
                      onClose={handleCloseActivity}
                      extra={compact && !panelOverlay ? connectionPill(16, 'contents') : null}
                    />
                    {compact || panelOverlay ? null : connectionPill(64)}
                  </section>
                  {filmstripBeside && showStrip ? (
                    <Filmstrip
                      participants={participants}
                      screens={screens}
                      speaking={speaking}
                      vertical
                      pinnedId={pinned}
                      onPickScreen={handleCloseActivity}
                      effects={tileEffects}
                    />
                  ) : null}
                </>
              ) : (
                <div style={{ position: 'relative', flex: 1, minHeight: 0 }}>
                  <ConferenceGrid
                    participants={participants}
                    screens={screens}
                    speaking={speaking}
                    layout={layout}
                    featuredId={lastSpeaker}
                    pinnedId={pinned}
                    onTogglePin={handleTogglePin}
                    effects={tileEffects}
                  />
                  {panelOverlay ? null : connectionPill(16)}
                </div>
              )}
              {activity === 'playground' ? null : <FloatingReactions reactions={floating} />}
              {transcriptOn ? <Captions captions={captions} lift={activity === 'playground' ? 72 : 16} /> : null}
              {panel === 'chat' ? null : (
                <div
                  style={{
                    position: 'absolute',
                    left: 16,
                    bottom: activity === 'playground' ? 72 : 16,
                    zIndex: 36,
                    maxWidth: 'calc(100% - 32px)',
                    pointerEvents: 'none',
                  }}
                >
                  <ChatOverlay
                    messages={messages}
                    recentMessageIds={recentMessageIds}
                    events={tableEvents}
                    mySessionId={mySessionId}
                    open={false}
                    connecting={roomConnecting}
                    onSend={handleSendChat}
                    onClose={noop}
                  />
                </div>
              )}
              <div
                aria-live="polite"
                style={{
                  position: 'absolute',
                  top: narrow ? 8 : 16,
                  left: narrow ? 8 : 16,
                  right: narrow ? 8 : 16,
                  zIndex: 38,
                  display: 'flex',
                  justifyContent: 'center',
                  pointerEvents: 'none',
                }}
              >
                {invites.invite ? (
                  <ActivityInvite
                    invite={invites.invite}
                    narrow={narrow}
                    onJoin={handleSelectActivity}
                    onDismiss={invites.dismiss}
                    onHold={invites.hold}
                  />
                ) : null}
              </div>
            </main>
            {panel ? (
              <SidePanel
                view={panel}
                overlay={!panelBeside}
                notice={sidePanelNotice}
                participants={participants}
                lobby={lobbyPeers}
                activity={activity}
                race={raceSummary}
                watch={watchSummary}
                messages={messages}
                mySessionId={mySessionId}
                connecting={roomConnecting}
                copied={copied}
                onChangeView={showPanel}
                onClose={handleClosePanel}
                onSelectActivity={handleSelectActivity}
                onCloseActivity={handleCloseActivity}
                onSendChat={handleSendChat}
                onCopyLink={handleCopyLink}
                showTranscriptTab={transcriptOn || transcriptLines.length > 0}
                effects={effectsPanel}
                transcript={transcriptPanel}
              />
            ) : null}
            {audioBlocked ? (
              <AudioBlockedPill
                onPress={() => {
                  for (const player of document.querySelectorAll<HTMLAudioElement>('audio[data-remote-audio]')) void player.play();
                  setAudioBlocked(false);
                }}
              />
            ) : null}
          </div>
          <div style={{ position: 'relative', flex: 'none' }}>
            {reactionsOpen || moreView ? (
              <div
                ref={popoverRef}
                style={{
                  position: 'absolute',
                  bottom: '100%',
                  left: 0,
                  right: 0,
                  display: 'flex',
                  justifyContent: 'center',
                  padding: 8,
                  zIndex: 50,
                  maxHeight: Math.max(120, availableHeight - 80),
                  overflowY: 'auto',
                  alignItems: 'flex-start',
                }}
              >
                {reactionsOpen ? (
                  <ReactionPicker
                    handRaised={handRaised}
                    onReact={handleReact}
                    onToggleHand={compact ? handleToggleHand : undefined}
                    onStartCursorNote={
                      activity === 'playground'
                        ? () => {
                            setReactionsOpen(false);
                            handleStartCursorNote();
                          }
                        : undefined
                    }
                  />
                ) : moreView === 'layout' ? (
                  <LayoutPanel
                    layout={layout}
                    onChange={handleChangeLayout}
                    onClose={() => {
                      setMoreView(null);
                    }}
                  />
                ) : moreView === 'devices' ? (
                  <DeviceSettings
                    stream={localStream}
                    microphone={chosenDevices.audio}
                    camera={chosenDevices.video}
                    busy={cameraBusy}
                    onChoose={handleChooseDevice}
                    onClose={() => {
                      setMoreView(null);
                    }}
                  />
                ) : moreView === 'profile' ? (
                  <ProfileSettings
                    profile={profile}
                    onUpdateProfile={handleUpdateProfile}
                    onUploadAvatar={handleUploadAvatar}
                    onClose={() => {
                      setMoreView(null);
                    }}
                  />
                ) : (
                  <MoreMenu
                    copied={copied}
                    floating={
                      floatingPlayer.supported
                        ? {
                            on: floatingPlayer.floating,
                            onToggle: () => {
                              floatingPlayer.toggle();
                              setMoreView(null);
                            },
                          }
                        : undefined
                    }
                    onCopyDetails={copyDetails}
                    transcriptOn={transcriptOn}
                    onToggleTranscript={() => {
                      setMoreView(null);
                      handleToggleTranscript();
                    }}
                    peopleCount={participants.length}
                    lobbyCount={lobbyPeers.length}
                    presenting={localScreenStream !== null}
                    onTogglePresent={
                      compact && typeof navigator.mediaDevices?.getDisplayMedia === 'function'
                        ? () => {
                            setMoreView(null);
                            handleToggleScreenShare();
                          }
                        : undefined
                    }
                    onShowPeople={
                      compact
                        ? () => {
                            setMoreView(null);
                            showPanel('people');
                          }
                        : undefined
                    }
                    onEditProfile={() => {
                      setMoreView('profile');
                    }}
                    onChangeLayout={() => {
                      setMoreView('layout');
                    }}
                    onOpenDevices={() => {
                      setMoreView('devices');
                    }}
                    onOpenEffects={() => {
                      setMoreView(null);
                      showPanel('effects');
                    }}
                    onCopyLink={() => {
                      handleCopyLink();
                      setMoreView(null);
                    }}
                    onToggleScheme={() => {
                      handleToggleScheme();
                      setMoreView(null);
                    }}
                  />
                )}
              </div>
            ) : null}
            {notice ? <NoticeToast text={typeof notice === 'string' ? notice : notice.auto ? translate('{0} Turn it on with the camera button below.', cameraProblem(notice.camera)) : cameraProblem(notice.camera)} /> : null}
            {!showControls ? null : (
            <ControlBar
              joinedAt={joinedAt}
              compact={compact}
              tight={windowWidth < 360}
              micOn={localCamera?.active === true && localCamera.micEnabled}
              camOn={localCamera?.active === true && localCamera.camEnabled}
              mediaBusy={cameraBusy}
              presenting={localScreenStream !== null}
              handRaised={handRaised}
              reactionsOpen={reactionsOpen}
              moreOpen={moreView !== null}
              panel={panel}
              unreadChat={unreadChat}
              unreadInvite={invites.unread}
              peopleCount={participants.length}
              lobby={lobbyPeers}
              onToggleMic={handleToggleLocalMic}
              onToggleCam={handleToggleLocalCam}
              onTogglePresent={handleToggleScreenShare}
              onToggleReactions={handleToggleReactions}
              onToggleHand={handleToggleHand}
              onToggleMore={handleToggleMore}
              onLeave={handleLeave}
              onTogglePanel={handleTogglePanel}
              transcriptOn={transcriptOn}
              copied={copied}
              onInvite={handleCopyLink}
              onOpenTranscript={handleOpenTranscript}
            />
            )}
          </div>
          <RemoteAudio streams={remoteAudio} muted={floatingPlayer.carriesAudio} onBlockedChange={setAudioBlocked} />
        </div>
      )}
      <TipHost />
      {menu ? <ContextMenu point={menu.point} entries={menu.entries} onClose={handleCloseMenu} /> : null}
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        aria-label={translate('Choose photos to add')}
        onChange={(event) => {
          handleAddImages([...(event.target.files ?? [])], imagePickPointRef.current);
          event.target.value = '';
        }}
      />
    </RoomContexts>
  );
}
