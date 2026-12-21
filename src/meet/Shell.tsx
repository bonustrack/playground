import { translate, useLanguage } from '../language';
import { IconArrowDown } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconArrowDown';
import { IconCallCancel } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCallCancel';
import { IconCrossMedium } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCrossMedium';
import { IconVolumeFull } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconVolumeFull';
import { Button } from '@stage-labs/kit/react-native/button';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { Text } from '@stage-labs/kit/react-native/text';
import { useKitPalette, useKitScheme } from '@stage-labs/kit/react-native/theme-context';
import { fontName } from '@stage-labs/kit/tokens';
import type { TranscriptLine } from '../board';
import { Avatar } from '../components/Avatar';
import { HoverTip } from '../components/Tips';
import { BACKGROUNDS, FILTER_SLOTS, FILTERS, FUN_BACKGROUNDS, LOOKS } from '../effects/settings';
import { LoadBar } from '../loading/LoadBar';
import { PICKER_TASK, PickerBar } from './EffectsLoading';
import { ACTIVITY_CLOSE_SIZE, ACTIVITY_CLOSE_SPACE, ICON_SIZE } from '../ui';
import { downloadTranscript } from './Transcript';

const CLOSE_TARGET = 44;

export function ActivityHeader({ name, onClose, extra }: { name: string; onClose: () => void; extra?: React.ReactNode }): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  const label = translate('Close {0}', name);
  const edge = 16 - (CLOSE_TARGET - ACTIVITY_CLOSE_SIZE) / 2;
  return (
    <>
      {extra ? (
        <div
          style={{
            position: 'absolute',
            top: 16,
            left: 16,
            right: ACTIVITY_CLOSE_SPACE,
            zIndex: 35,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 8,
            pointerEvents: 'none',
          }}
        >
          {extra}
        </div>
      ) : null}
      <div style={{ position: 'absolute', top: edge, right: edge, zIndex: 35 }}>
        <HoverTip label={label} placement="below">
          <button
            type="button"
            className="pg-close"
            aria-label={label}
            onClick={onClose}
            style={{
              width: CLOSE_TARGET,
              height: CLOSE_TARGET,
              padding: 0,
              border: 'none',
              background: 'none',
              color: palette.link,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              touchAction: 'manipulation',
              ['--pg-close-bg' as string]: palette.bg,
              ['--pg-close-hover' as string]: palette.inputBg,
            }}
          >
            <span
              style={{
                width: ACTIVITY_CLOSE_SIZE,
                height: ACTIVITY_CLOSE_SIZE,
                boxSizing: 'border-box',
                borderRadius: 999,
                border: `1px solid ${palette.border}`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Glyph icon={IconCrossMedium} size={ICON_SIZE} color={palette.link} />
            </span>
          </button>
        </HoverTip>
      </div>
    </>
  );
}

export interface LobbyPerson {
  id: string;
  name: string;
  color: string;
  avatar: string;
}

const STACK_LIMIT = 4;

export function listNames(people: readonly LobbyPerson[]): string {
  const names = people.map((person) => person.name);
  if (names.length > 3) return translate('{0} and {1} others', names.slice(0, 2).join(', '), names.length - 2);
  return names.length < 2 ? (names[0] ?? '') : translate('{0} and {1}', names.slice(0, -1).join(', '), names.at(-1) ?? '');
}

export function AvatarStack({ people, size }: { people: readonly LobbyPerson[]; size: 24 | 32 }): React.ReactElement {
  const palette = useKitPalette();
  return (
    <div aria-hidden style={{ display: 'flex', flex: 'none' }}>
      {people.slice(0, STACK_LIMIT).map((person, index) => (
        <div
          key={person.id}
          style={{ display: 'flex', marginLeft: index === 0 ? 0 : -size / 4, borderRadius: 999, border: `2px solid ${palette.bg}` }}
        >
          <Avatar address={person.avatar} name={person.name} color={person.color} size={size} />
        </div>
      ))}
    </div>
  );
}

export function ActivityLoading({ label, task = null }: { label: string; task?: string | null }): React.ReactElement {
  const palette = useKitPalette();
  return (
    <div
      role="status"
      aria-label={label}
      style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
    >
      <div style={{ position: 'relative', width: 160 }}>
        <div className="pg-skeleton" style={{ width: 160, height: 16, borderRadius: 8, backgroundColor: palette.border }} />
        <LoadBar task={task} label={label} style={{ position: 'absolute', left: 0, right: 0, top: 30 }} />
      </div>
    </div>
  );
}

function SkeletonSection({ title, count, main = false }: { title: string; count: number; main?: boolean }): React.ReactElement {
  const palette = useKitPalette();
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ minHeight: 32, display: 'flex', alignItems: 'center' }}>
        <span style={{ fontFamily: fontName.head, fontSize: main ? 18 : 15, lineHeight: main ? '24px' : '20px', color: palette.link }}>{title}</span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, 70px)', justifyContent: 'space-between', gap: 6, paddingTop: 2 }}>
        {Array.from({ length: count }, (_, index) => (
          <div key={index} style={{ width: 70, height: 70, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <div className="pg-skeleton" style={{ width: 64, height: 64, borderRadius: 10, backgroundColor: palette.border }} />
          </div>
        ))}
      </div>
    </div>
  );
}

export function TilesLoading({ panel = false }: { panel?: boolean }): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  return (
    <div role="status" aria-label={translate('Loading visual effects')} style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: 18, paddingTop: 4, paddingRight: 4 }}>
      <PickerBar task={PICKER_TASK} />
      {panel ? (
        <div style={{ paddingBottom: 10, marginBottom: -8 }}>
          <div className="pg-skeleton" style={{ width: '100%', maxHeight: '34vh', aspectRatio: '16 / 9', borderRadius: 16, backgroundColor: palette.inputBg }} />
        </div>
      ) : null}
      <SkeletonSection title={translate('Background')} count={BACKGROUNDS.length} main />
      <SkeletonSection title={translate('Fun places')} count={FUN_BACKGROUNDS.length} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ minHeight: 32, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <span style={{ fontFamily: fontName.head, fontSize: 18, lineHeight: '24px', color: palette.link }}>{translate('Filters')}</span>
          <div className="pg-skeleton" style={{ width: 136, height: 32, borderRadius: 999, backgroundColor: palette.border }} />
        </div>
        {LOOKS.length > 0 ? <SkeletonSection title={translate('Looks')} count={LOOKS.length} /> : null}
        {FILTER_SLOTS.map((slot) => (
          <SkeletonSection key={slot.id} title={slot.label} count={FILTERS.filter((option) => option.slot === slot.id).length} />
        ))}
      </div>
    </div>
  );
}

export function AudioBlockedPill({ onPress }: { onPress: () => void }): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  return (
    <div style={{ position: 'absolute', bottom: 16, left: '50%', transform: 'translateX(-50%)', zIndex: 45 }}>
      <Button
        size="sm"
        variant="primary"
        pill
        iconStart={<Glyph icon={IconVolumeFull} size={ICON_SIZE} color={palette.bg} />}
        label={translate('Click to hear everyone')}
        onPress={onPress}
      />
    </div>
  );
}

export function NoticeToast({ text }: { text: string }): React.ReactElement {
  const palette = useKitPalette();
  return (
    <div
      role="status"
      style={{
        position: 'absolute',
        left: '50%',
        bottom: 96,
        transform: 'translateX(-50%)',
        zIndex: 45,
        maxWidth: 'calc(100% - 32px)',
        padding: '8px 14px',
        borderRadius: 12,
        backgroundColor: palette.bg,
        border: `1px solid ${palette.border}`,
        pointerEvents: 'none',
      }}
    >
      <Text text={text} size="2xs" color="danger" />
    </div>
  );
}

export interface LeftScreenProps {
  minutes: number;
  transcript: { lines: TranscriptLine[] } | null;
  onRejoin: () => void;
  onNewRoom: () => void;
}

export function LeftScreen({ minutes, transcript, onRejoin, onNewRoom }: LeftScreenProps): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  const scheme = useKitScheme();
  const stayed = minutes < 1 ? translate('less than a minute') : minutes === 1 ? translate('1 minute') : translate('{0} minutes', minutes);
  return (
    <div
      className="pg-left"
      style={{
        position: 'fixed',
        inset: 0,
        display: 'flex',
        alignItems: 'safe center',
        justifyContent: 'center',
        overflowY: 'auto',
        backgroundColor: scheme === 'dark' ? '#111113' : '#eef0f3',
      }}
    >
      <div
        role="status"
        style={{
          width: 400,
          maxWidth: '100%',
          padding: '36px 28px 28px',
          boxSizing: 'border-box',
          borderRadius: 24,
          border: `1px solid ${palette.border}`,
          backgroundColor: palette.bg,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          textAlign: 'center',
          gap: 12,
        }}
      >
        <div
          style={{
            width: 64,
            height: 64,
            borderRadius: 999,
            backgroundColor: '#e5484d',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: 8,
          }}
        >
          <Glyph icon={IconCallCancel} size={ICON_SIZE} color="#ffffff" />
        </div>
        <span style={{ fontFamily: fontName.head, fontSize: 24, lineHeight: '30px', color: palette.link }}>{translate('You left the room')}</span>
        <span style={{ fontFamily: fontName.sans, fontSize: 15, lineHeight: '22px', color: palette.sub }}>
          {translate('You were in the call for {0}. Your camera and microphone are off.', stayed)}
        </span>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 12 }}>
          <Button size="md" variant="primary" pill label={translate('Rejoin')} onPress={onRejoin} />
          <Button size="md" variant="outline" color="secondary" pill label={translate('Start a new room')} onPress={onNewRoom} />
        </div>
        {transcript ? (
          <div
            style={{
              alignSelf: 'stretch',
              marginTop: 16,
              paddingTop: 20,
              borderTop: `1px solid ${palette.border}`,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 10,
            }}
          >
            <span style={{ fontFamily: fontName.sans, fontSize: 15, color: palette.sub }}>
              {translate('The transcript has {0} {1}.', transcript.lines.length, transcript.lines.length === 1 ? translate('line') : translate('lines'))}
            </span>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 8 }}>
              <Button
                size="md"
                variant="outline"
                color="secondary"
                pill
                iconStart={<Glyph icon={IconArrowDown} size={ICON_SIZE} color={palette.link} />}
                label={translate('Download the transcript')}
                onPress={() => {
                  downloadTranscript(transcript.lines, true);
                }}
              />
              <Button
                size="md"
                variant="ghost"
                color="secondary"
                pill
                label={translate('As text')}
                accessibility={{ label: translate('Download the transcript as text') }}
                onPress={() => {
                  downloadTranscript(transcript.lines, false);
                }}
              />
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
