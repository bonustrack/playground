import { HoverTip } from './Tips';

const BUTTON_SIZE = 32;
const EMOJI_SIZE = 24;

export interface EmojiButtonProps {
  emoji: string;
  label: string;
  shortcut?: string;
  onPress: (emoji: string) => void;
}

export function EmojiButton({ emoji, label, shortcut, onPress }: EmojiButtonProps): React.ReactElement {
  return (
    <HoverTip label={label} shortcut={shortcut}>
      <button
        type="button"
        className="pg-emoji-button"
        aria-label={label}
        onClick={() => {
          onPress(emoji);
        }}
        style={{ width: BUTTON_SIZE, height: BUTTON_SIZE, fontSize: EMOJI_SIZE, lineHeight: `${BUTTON_SIZE}px` }}
      >
        {emoji}
      </button>
    </HoverTip>
  );
}
