import { withAlpha } from '@stage-labs/kit/badge';
import { fontName } from '@stage-labs/kit/tokens';
import { ALL_PLAY_POINTS, ROUND_CHOICES, TIME_CHOICES, TURN_CHOICES, browserLang, type Settings } from './rules';
import { Field, Segmented, Sheet, SquareChip, useLook } from './parts';

function Paragraph({ children }: { children: React.ReactNode }): React.ReactElement {
  const look = useLook();
  return <p style={{ margin: 0, fontFamily: fontName.sans, fontSize: 16, lineHeight: 1.45, color: look.sub }}>{children}</p>;
}

function Heading({ children }: { children: React.ReactNode }): React.ReactElement {
  const look = useLook();
  return <span style={{ fontFamily: fontName.head, fontSize: 17, color: look.text }}>{children}</span>;
}

export function RulesSheet({ onClose }: { onClose: () => void }): React.ReactElement {
  const look = useLook();
  return (
    <Sheet title="How to play Croquis" onClose={onClose} wide>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <Heading>Free for all</Heading>
        <Paragraph>
          Everyone draws in turn. The drawer picks one of three secret words (easy, medium or hard, harder words are worth more) and draws it. Everyone else types guesses. The faster you find it, the more points you get, and the drawer scores for every player who finds it. Letters show up as hints while time runs out.
        </Paragraph>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <Heading>Teams</Heading>
        <Paragraph>Red and Blue take turns. A category square is rolled, one teammate draws and only their team guesses. Each word found is a point.</Paragraph>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {(['object', 'action', 'place', 'person', 'all'] as const).map((square) => (
            <SquareChip key={square} square={square} size="sm" />
          ))}
        </div>
        <Paragraph>On Everyone plays, one drawer per team draws the same word at the same time. The first team to find it wins {ALL_PLAY_POINTS} points.</Paragraph>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <Heading>Guessing</Heading>
        <Paragraph>
          Capitals, accents, plurals and words like “the” or “le” don’t matter, and a word or two around the answer is fine, like “castle please”. If you’re one or two letters off, or your guess holds the answer among too many other words, only you see “close!”. Correct guesses stay hidden from the others, and once you found it you can chat with the other players who did, without spoiling it.
        </Paragraph>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: 14, borderRadius: 14, backgroundColor: withAlpha(look.text, 0.04) }}>
        <Heading>Who knows the word</Heading>
        <Paragraph>
          Only the drawer’s browser knows the word. When the round starts it shares a fingerprint of the word mixed with a random secret, and at the end it reveals both, so everyone can check the word never changed. The drawer’s browser also judges every guess. If the drawer leaves mid-round, the round ends and the word is rebuilt from random pieces their browser handed to the other players at the start; one piece alone says nothing. The word list ships with the app, so someone who digs through its code can narrow the word down from the blanks and the category, and for some words pin it down. How hard the word is stays private until someone finds it. A player who scripts guesses through the list could also find the word, though wrong guesses show in the chat and guesses are rate limited. All the other players pooling their pieces could also rebuild the word early.
        </Paragraph>
      </div>
    </Sheet>
  );
}

export function SettingsSheet({ settings, onSetting, onClose }: { settings: Settings; onSetting: (key: keyof Settings, value: string | number | boolean) => void; onClose: () => void }): React.ReactElement {
  return (
    <Sheet title="Game settings" onClose={onClose}>
      <Field label="Mode">
        <Segmented
          label="Mode"
          options={[
            { value: 'ffa', label: 'Free for all' },
            { value: 'teams', label: 'Teams' },
          ]}
          value={settings.mode}
          onChange={(value) => {
            onSetting('mode', value);
          }}
        />
      </Field>
      <Field label="Words">
        <Segmented
          label="Words"
          options={[
            { value: 'fr', label: 'French' },
            { value: 'en', label: 'English' },
          ]}
          value={settings.lang ?? browserLang()}
          onChange={(value) => {
            onSetting('lang', value);
          }}
        />
      </Field>
      <Field label="Time to draw">
        <Segmented
          label="Time to draw"
          options={TIME_CHOICES.map((value) => ({ value, label: `${value} s` }))}
          value={settings.time}
          onChange={(value) => {
            onSetting('time', value);
          }}
        />
      </Field>
      {settings.mode === 'ffa' ? (
        <Field label="Rounds" hint="Everyone draws once per round.">
          <Segmented
            label="Rounds"
            options={ROUND_CHOICES.map((value) => ({ value, label: String(value) }))}
            value={settings.rounds}
            onChange={(value) => {
              onSetting('rounds', value);
            }}
          />
        </Field>
      ) : (
        <Field label="Turns per team">
          <Segmented
            label="Turns per team"
            options={TURN_CHOICES.map((value) => ({ value, label: String(value) }))}
            value={settings.turns}
            onChange={(value) => {
              onSetting('turns', value);
            }}
          />
        </Field>
      )}
      <Field label="Letter hints" hint="Reveal a few letters as time runs out.">
        <Segmented
          label="Letter hints"
          options={[
            { value: true, label: 'On' },
            { value: false, label: 'Off' },
          ]}
          value={settings.hints}
          onChange={(value) => {
            onSetting('hints', value);
          }}
        />
      </Field>
    </Sheet>
  );
}
