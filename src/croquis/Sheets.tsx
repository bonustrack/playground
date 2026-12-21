import { themes } from './themes';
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
          A correct guess starts at 300 points and drops toward 50 as the clock runs down. The drawer earns 60 points per solver. Both
          scores use the word multiplier: Easy ×1, Medium ×1.25, Hard ×1.5 or Very hard ×2. Scores round to the nearest 5. Halfway through a
          Hard word, a correct guess earns 265 points and the drawer earns 90.
        </Paragraph>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <Heading>Teams</Heading>
        <Paragraph>
          Red and Blue take turns. A category square is rolled, one teammate draws and only their team guesses. Each word found is a point.
        </Paragraph>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {(['object', 'action', 'place', 'person', 'all'] as const).map((square) => (
            <SquareChip key={square} square={square} size="sm" />
          ))}
        </div>
        <Paragraph>
          On Everyone plays, one drawer per team draws the same word at the same time. The first team to find it wins {ALL_PLAY_POINTS}{' '}
          points.
        </Paragraph>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <Heading>Guessing</Heading>
        <Paragraph>
          Accents are optional: “ecrire” counts for “écrire” and “coeur” for “cœur”. Capitals, plurals and words like “the” or “le” don’t
          matter, and a word or two around the answer is fine, like “castle please”. If you’re one or two letters off, or your guess holds
          the answer among too many other words, only you see “close!”. Correct guesses stay hidden from the others, and once you found it
          you can chat with the other players who did, without spoiling it.
        </Paragraph>
      </div>
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          padding: 14,
          borderRadius: 14,
          backgroundColor: withAlpha(look.text, 0.04),
        }}
      >
        <Heading>Who knows the word</Heading>
        <Paragraph>
          The drawer’s browser judges guesses and shares a fingerprint before drawing. At the reveal, everyone can check that the word
          matches. If the drawer leaves, the other browsers can pool their pieces to recover the word. This is a casual game: the public
          word list, theme, difficulty and blanks may narrow it down to a single answer.
        </Paragraph>
      </div>
    </Sheet>
  );
}

export function SettingsSheet({
  settings,
  onSetting,
  onClose,
  playing = false,
}: {
  settings: Settings;
  onSetting: (key: keyof Settings, value: string | number | boolean) => void;
  onClose: () => void;
  playing?: boolean;
}): React.ReactElement {
  return (
    <Sheet title="Game settings" onClose={onClose}>
      {playing ? <Paragraph>Changes apply to everyone on the next turn. Change mode after the game.</Paragraph> : null}
      <Field label="Mode">
        <Segmented
          disabled={playing}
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
      <Field label="Theme" hint="Classic mixes all themes with everyday words.">
        <Segmented
          label="Theme"
          options={themes.map((value) => ({ value, label: value }))}
          value={settings.theme}
          onChange={(value) => onSetting('theme', value)}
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
