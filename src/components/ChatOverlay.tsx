import { translate, useLanguage } from '../language';
import { IconArrowUp } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconArrowUp';
import { withAlpha } from '@stage-labs/kit/badge';
import { Button } from '@stage-labs/kit/react-native/button';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { Text } from '@stage-labs/kit/react-native/text';
import { useKitPalette, useKitScheme } from '@stage-labs/kit/react-native/theme-context';
import { fontName } from '@stage-labs/kit/tokens';
import { memo, useEffect, useRef, useState } from 'react';
import { MAX_CHAT_TEXT_LENGTH, type ChatMessage } from '../board';
import { ICON_SIZE } from '../ui';
import { Avatar } from './Avatar';
import { HoverTip } from './Tips';

const CHAT_WIDTH = 520;
const HISTORY_MAX_HEIGHT = 240;
const LINE_BACKDROP_ALPHA = 0.86;

export interface ChatOverlayProps {
  messages: ChatMessage[];
  recentMessageIds: readonly string[];
  events: readonly { id: string; text: string }[];
  mySessionId: string | null;
  open: boolean;
  connecting: boolean;
  onSend: (text: string) => void;
  onClose: () => void;
}

export const ChatOverlay = memo(function ChatOverlay({
  messages,
  recentMessageIds,
  events,
  mySessionId,
  open,
  connecting,
  onSend,
  onClose,
}: ChatOverlayProps): React.ReactElement | null {
  useLanguage();
  const palette = useKitPalette();
  const scheme = useKitScheme();
  const [draft, setDraft] = useState('');
  const historyRef = useRef<HTMLDivElement | null>(null);
  const lines = open ? messages : messages.filter((message) => recentMessageIds.includes(message.id));

  useEffect(() => {
    const history = historyRef.current;
    if (open && history) history.scrollTop = history.scrollHeight;
  }, [messages, open]);

  const shownEvents = open ? [] : events;
  if (!open && lines.length + shownEvents.length === 0) return null;

  const submit = (): void => {
    if (draft.trim()) onSend(draft);
    setDraft('');
    onClose();
  };

  return (
    <div
      style={{
        flex: '0 1 auto',
        minHeight: 0,
        width: CHAT_WIDTH,
        maxWidth: '100%',
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
        pointerEvents: open ? 'auto' : 'none',
      }}
    >
      <div
        ref={historyRef}
        role="log"
        aria-label={translate('Room conversation')}
        style={{
          flex: '0 1 auto',
          minHeight: 0,
          maxHeight: HISTORY_MAX_HEIGHT,
          overflowY: open ? 'auto' : 'hidden',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'flex-start',
          gap: 4,
        }}
      >
        {open && lines.length === 0 ? (
          <div style={{ padding: '4px 10px', borderRadius: 10, backgroundColor: withAlpha(palette.bg, LINE_BACKDROP_ALPHA) }}>
            <Text text={connecting ? translate('Connecting to the room...') : translate('No messages yet.')} size="2xs" color="secondary" />
          </div>
        ) : null}
        {lines.map((message) => (
          <div
            key={message.id}
            className={open ? undefined : 'pg-chat-line'}
            style={{
              flex: 'none',
              display: 'flex',
              alignItems: 'flex-start',
              gap: 6,
              maxWidth: '100%',
              padding: '4px 10px 4px 4px',
              borderRadius: 14,
              backgroundColor: withAlpha(palette.bg, LINE_BACKDROP_ALPHA),
            }}
          >
            <Avatar address={message.avatar ?? ''} name={message.name} color={message.color} size={24} />
            <div
              style={{
                minWidth: 0,
                fontFamily: fontName.sans,
                fontSize: 15,
                lineHeight: '24px',
                color: palette.link,
                overflowWrap: 'anywhere',
              }}
            >
              <span style={{ fontFamily: fontName.head, color: message.color }}>
                {message.authorId === mySessionId ? translate('{0} (you)', message.name) : message.name}:
              </span>{' '}
              {message.text}
            </div>
          </div>
        ))}
        {shownEvents.map((event) => (
          <div
            key={event.id}
            className="pg-chat-line"
            style={{
              flex: 'none',
              maxWidth: '100%',
              padding: '4px 10px',
              borderRadius: 14,
              backgroundColor: withAlpha(palette.bg, LINE_BACKDROP_ALPHA),
            }}
          >
            <Text text={event.text} size="2xs" fontWeight="semibold" color="secondary" />
          </div>
        ))}
      </div>

      {open ? (
        <div
          style={{
            flex: 'none',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '4px 4px 4px 14px',
            borderRadius: 999,
            border: `1px solid ${palette.border}`,
            backgroundColor: palette.bg,
          }}
        >
          <Text text={translate('To everyone:')} size="2xs" fontWeight="semibold" color="secondary" />
          <input
            ref={(input) => {
              input?.focus();
            }}
            className="pg-chat-input"
            aria-label={translate('Chat message')}
            value={draft}
            maxLength={MAX_CHAT_TEXT_LENGTH}
            enterKeyHint="send"
            autoComplete="off"
            onChange={(event) => {
              setDraft(event.target.value);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') submit();
              else if (event.key === 'Escape') onClose();
              else return;
              event.preventDefault();
              event.stopPropagation();
            }}
            style={{ color: palette.link, fontFamily: fontName.sans }}
          />
          <div
            onPointerDown={(event) => {
              event.preventDefault();
            }}
          >
            <HoverTip label={translate('Send')} shortcut="Enter">
              <Button
                size="sm"
                variant="primary"
                uniform
                pill
                disabled={!draft.trim()}
                accessibility={{ label: translate('Send message') }}
                onPress={submit}
              >
                <Glyph icon={IconArrowUp} size={ICON_SIZE} color={scheme === 'dark' ? '#000000' : '#ffffff'} />
              </Button>
            </HoverTip>
          </div>
        </div>
      ) : null}
    </div>
  );
});
