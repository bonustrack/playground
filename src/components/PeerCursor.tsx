import { translate, useLanguage } from '../language';
import { Text } from '@stage-labs/kit/react-native/text';
import { fontName, readableForeground } from '@stage-labs/kit/tokens';
import { memo, type Ref } from 'react';
import { View } from 'react-native';
import { MAX_CURSOR_NOTE_LENGTH } from '../presence';
import { Avatar } from './Avatar';

export interface CursorNoteEditor {
  onChange: (note: string) => void;
  onClose: () => void;
}

export interface PeerCursorProps {
  name: string;
  color: string;
  avatar: string;
  screenX: number;
  screenY: number;
  visible: boolean;
  pressed: boolean;
  note?: string;
  noteEditor?: CursorNoteEditor;
  hand?: boolean;
  ref?: Ref<HTMLDivElement>;
}

export function cursorTransform(x: number, y: number): string {
  return `translate3d(${x}px, ${y}px, 0)`;
}

const NOTE_BUBBLE = { borderRadius: 14, borderTopLeftRadius: 4, padding: '8px 14px', width: 'max-content', maxWidth: 260 } as const;

const CursorBody = memo(function CursorBody({
  name,
  color,
  avatar,
  pressed,
  note = '',
  noteEditor,
  hand = false,
}: Omit<PeerCursorProps, 'screenX' | 'screenY' | 'visible' | 'ref'>): React.ReactElement {
  useLanguage();
  const labelColor = readableForeground(color);

  return (
    <>
      {pressed ? <div className="pg-cursor-ripple" style={{ borderColor: color }} /> : null}

      <div
        style={{
          position: 'relative',
          transform: pressed ? 'scale(0.95)' : 'scale(1)',
          transformOrigin: '0 0',
          transition: 'transform 110ms ease',
        }}
      >
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" style={{ display: 'block', overflow: 'visible' }}>
          <path d="M2.6 2.6L13.4 6.6L6.6 13.4Z" fill={color} stroke={color} strokeWidth="2.4" strokeLinejoin="round" />
        </svg>

        <View style={{ position: 'absolute', left: 14, top: 15, alignItems: 'flex-start', gap: 4 }}>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              backgroundColor: color,
              borderRadius: 999,
              paddingLeft: 4,
              paddingRight: 12,
              paddingVertical: 4,
            }}
          >
            <Avatar address={avatar} name={name} color={color} size={24} />
            <Text text={name} size="2xs" fontWeight="medium" color={labelColor} truncate style={{ lineHeight: 18, maxWidth: 180 }} />
            {hand ? (
              <span aria-label={translate('Hand raised')} style={{ fontSize: 18, lineHeight: '24px' }}>
                ✋
              </span>
            ) : null}
          </View>

          {noteEditor ? (
            <div style={{ ...NOTE_BUBBLE, backgroundColor: color }}>
              <input
                ref={(input) => {
                  input?.focus();
                }}
                className="pg-cursor-note-input"
                aria-label={translate('Cursor chat')}
                value={note}
                maxLength={MAX_CURSOR_NOTE_LENGTH}
                placeholder={translate('Say something')}
                onChange={(event) => {
                  noteEditor.onChange(event.target.value);
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') noteEditor.onChange('');
                  if (event.key === 'Escape' || event.key === 'Enter') noteEditor.onClose();
                }}
                onBlur={noteEditor.onClose}
                style={{ color: labelColor, fontFamily: fontName.sans, width: `${Math.max(13, note.length + 1)}ch` }}
              />
            </div>
          ) : note ? (
            <div style={{ ...NOTE_BUBBLE, backgroundColor: color }}>
              <Text text={note} size="xs" fontWeight="medium" color={labelColor} />
            </div>
          ) : null}
        </View>
      </div>
    </>
  );
});

export function PeerCursor({ screenX, screenY, visible, ref, ...body }: PeerCursorProps): React.ReactElement {
  return (
    <div
      ref={ref}
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        transform: cursorTransform(screenX, screenY),
        opacity: visible ? 1 : 0.35,
        transition: 'opacity 180ms ease',
        pointerEvents: 'none',
        willChange: 'transform',
        zIndex: 15,
      }}
    >
      <CursorBody {...body} />
    </div>
  );
}
