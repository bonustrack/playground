import { IconArrowDown } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconArrowDown';
import { IconClipboard } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconClipboard';
import { Button } from '@stage-labs/kit/react-native/button';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { Text } from '@stage-labs/kit/react-native/text';
import { useKitPalette } from '@stage-labs/kit/react-native/theme-context';
import { fontName } from '@stage-labs/kit/tokens';
import { useEffect, useRef, useState } from 'react';
import type { TranscriptLine, TranscriptState } from '../board';
import { ICON_SIZE } from '../ui';
import { TRANSCRIPT_LANGUAGES, type OnDeviceStatus } from './transcriber';

export type DeviceTranscription = OnDeviceStatus | 'checking' | 'installing';

const clock = (at: number): string => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

export function transcriptText(lines: readonly TranscriptLine[], roomId: string, markdown: boolean): string {
  const day = lines[0] ? new Date(lines[0].at).toLocaleDateString([], { year: 'numeric', month: 'long', day: 'numeric' }) : '';
  const header = markdown ? [`# Transcript, ${roomId}`, '', day, ''] : [`Transcript, ${roomId}`, day, ''];
  const body = lines.map((line) =>
    markdown ? `**${clock(line.at)} ${line.name}:** ${line.text}` : `[${clock(line.at)}] ${line.name}: ${line.text}`,
  );
  return [...header, ...body, ''].join('\n');
}

export function downloadTranscript(lines: readonly TranscriptLine[], roomId: string, markdown: boolean): void {
  const blob = new Blob([transcriptText(lines, roomId, markdown)], { type: markdown ? 'text/markdown' : 'text/plain' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `transcript-${roomId}-${new Date().toISOString().slice(0, 10)}.${markdown ? 'md' : 'txt'}`;
  link.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}

function deviceLine(status: DeviceTranscription, consent: boolean, helped: boolean): string {
  if (!consent) return 'Your voice is not transcribed.';
  if (status === 'available') return 'Your voice is transcribed on this device. Audio never leaves it.';
  if (status === 'checking') return 'Checking what this device can do...';
  if (status === 'installing' || status === 'downloading') return 'Downloading the speech model for this device...';
  if (status === 'downloadable') return 'This device can transcribe you after a one-time download.';
  return helped
    ? 'This browser cannot transcribe, so someone on a laptop transcribes you.'
    : 'This browser cannot transcribe. A laptop with Chrome or Firefox in the call can do it for you.';
}

export interface TranscriptViewProps {
  roomId: string;
  lines: readonly TranscriptLine[];
  state: TranscriptState | null;
  device: DeviceTranscription;
  consent: boolean;
  helped: boolean;
  lang: string;
  onToggle: () => void;
  onAllowDevice: () => void;
  onToggleConsent: () => void;
  onChangeLang: (lang: string) => void;
}

export function TranscriptView({
  roomId,
  lines,
  state,
  device,
  consent,
  helped,
  lang,
  onToggle,
  onAllowDevice,
  onToggleConsent,
  onChangeLang,
}: TranscriptViewProps): React.ReactElement {
  const palette = useKitPalette();
  const listRef = useRef<HTMLDivElement | null>(null);
  const [copied, setCopied] = useState(false);
  const on = state?.on === true;

  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [lines]);

  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div
        style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 12, borderRadius: 14, border: `1px solid ${palette.border}` }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            <span style={{ width: 10, height: 10, flex: 'none', borderRadius: 999, backgroundColor: on ? '#e5484d' : palette.border }} />
            <Text
              text={on ? `On, started by ${state?.startedBy ?? 'someone'}` : 'Transcript is off'}
              size="2xs"
              fontWeight="semibold"
              color="link"
              truncate
            />
          </div>
          <Button
            size="sm"
            variant={on ? 'outline' : 'primary'}
            color={on ? 'secondary' : undefined}
            pill
            label={on ? 'Stop' : 'Start'}
            accessibility={{ label: on ? 'Stop the transcript' : 'Start the transcript' }}
            onPress={onToggle}
          />
        </div>
        <Text text={deviceLine(device, consent, helped)} size="3xs" color="secondary" />
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {device === 'downloadable' && consent ? (
            <Button size="sm" variant="primary" pill label="Allow on this device" onPress={onAllowDevice} />
          ) : null}
          <Button
            size="sm"
            variant="ghost"
            color="secondary"
            pill
            label={consent ? 'Do not transcribe me' : 'Transcribe me'}
            onPress={onToggleConsent}
          />
          <select
            aria-label="Language I speak"
            value={lang}
            onChange={(event) => {
              onChangeLang(event.target.value);
            }}
            style={{
              height: 32,
              padding: '0 10px',
              borderRadius: 999,
              border: `1px solid ${palette.border}`,
              backgroundColor: palette.bg,
              color: palette.link,
              fontFamily: fontName.sans,
              fontSize: 14,
            }}
          >
            {TRANSCRIPT_LANGUAGES.map((language) => (
              <option key={language.code} value={language.code}>
                {language.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div
        ref={listRef}
        role="log"
        aria-label="Transcript"
        style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 12 }}
      >
        {lines.length === 0 ? (
          <Text
            text={on ? 'Waiting for someone to speak...' : 'Start the transcript to write down what everyone says.'}
            size="2xs"
            color="secondary"
          />
        ) : null}
        {lines.map((line) => (
          <div key={line.id} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
              <span style={{ fontFamily: fontName.head, fontSize: 14, color: line.color }}>{line.name}</span>
              <span style={{ fontFamily: fontName.sans, fontSize: 12, color: palette.sub }}>{clock(line.at)}</span>
            </div>
            <span style={{ fontFamily: fontName.sans, fontSize: 15, lineHeight: '22px', color: palette.link, overflowWrap: 'anywhere' }}>
              {line.text}
            </span>
          </div>
        ))}
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <Button
          size="sm"
          variant="outline"
          color="secondary"
          pill
          disabled={lines.length === 0}
          iconStart={<Glyph icon={IconArrowDown} size={ICON_SIZE} color={palette.link} />}
          label="Markdown"
          accessibility={{ label: 'Download the transcript as Markdown' }}
          onPress={() => {
            downloadTranscript(lines, roomId, true);
          }}
        />
        <Button
          size="sm"
          variant="outline"
          color="secondary"
          pill
          disabled={lines.length === 0}
          iconStart={<Glyph icon={IconArrowDown} size={ICON_SIZE} color={palette.link} />}
          label="Text"
          accessibility={{ label: 'Download the transcript as text' }}
          onPress={() => {
            downloadTranscript(lines, roomId, false);
          }}
        />
        <Button
          size="sm"
          variant="outline"
          color="secondary"
          pill
          disabled={lines.length === 0}
          iconStart={<Glyph icon={IconClipboard} size={ICON_SIZE} color={palette.link} />}
          label={copied ? 'Copied' : 'Copy'}
          accessibility={{ label: 'Copy the transcript' }}
          onPress={() => {
            void navigator.clipboard?.writeText(transcriptText(lines, roomId, true)).then(() => {
              setCopied(true);
              setTimeout(() => {
                setCopied(false);
              }, 1600);
            });
          }}
        />
      </div>
    </div>
  );
}

export interface LiveCaption {
  speakerId: string;
  name: string;
  text: string;
  at: number;
}

export function Captions({ captions, lift }: { captions: readonly LiveCaption[]; lift: number }): React.ReactElement | null {
  if (captions.length === 0) return null;
  return (
    <div
      role="status"
      aria-label="Live captions"
      style={{
        position: 'absolute',
        left: '50%',
        bottom: lift,
        transform: 'translateX(-50%)',
        width: 'min(720px, calc(100% - 32px))',
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
        zIndex: 37,
        pointerEvents: 'none',
      }}
    >
      {captions.map((caption) => (
        <div
          key={caption.speakerId}
          style={{
            padding: '8px 14px',
            borderRadius: 12,
            backgroundColor: 'rgba(0, 0, 0, 0.72)',
            color: '#ffffff',
            fontFamily: fontName.sans,
            fontSize: 17,
            lineHeight: '24px',
          }}
        >
          <span style={{ fontFamily: fontName.head }}>{caption.name}: </span>
          {caption.text}
        </div>
      ))}
    </div>
  );
}
