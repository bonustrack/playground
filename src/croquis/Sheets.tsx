import { useText } from './language';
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
  const translate = useText();
  const look = useLook();
  return (
    <Sheet title={translate('How to play Croquis')} onClose={onClose} wide>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <Heading>{translate('Free for all')}</Heading>
        <Paragraph>{translate('rulesScoring')}</Paragraph>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <Heading>{translate('Teams')}</Heading>
        <Paragraph>{translate('rulesTeams')}</Paragraph>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {(['object', 'action', 'place', 'person', 'all'] as const).map((square) => (
            <SquareChip key={square} square={square} size="sm" />
          ))}
        </div>
        <Paragraph>{translate('rulesRace', ALL_PLAY_POINTS)}</Paragraph>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <Heading>{translate('Guessing')}</Heading>
        <Paragraph>{translate('rulesGuess')}</Paragraph>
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
        <Heading>{translate('Who knows the word')}</Heading>
        <Paragraph>{translate('rulesPrivacy')}</Paragraph>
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
  const translate = useText();
  return (
    <Sheet title={translate('Game settings')} onClose={onClose}>
      {playing ? <Paragraph>{translate('Changes apply to everyone on the next turn. Change mode after the game.')}</Paragraph> : null}
      <Field label={translate('Mode')}>
        <Segmented
          disabled={playing}
          label={translate('Mode')}
          options={[
            { value: 'ffa', label: translate('Free for all') },
            { value: 'teams', label: translate('Teams') },
          ]}
          value={settings.mode}
          onChange={(value) => {
            onSetting('mode', value);
          }}
        />
      </Field>
      <Field label={translate('Words')}>
        <Segmented
          label={translate('Words')}
          options={[
            { value: 'fr', label: translate('French') },
            { value: 'en', label: translate('English') },
          ]}
          value={settings.lang ?? browserLang()}
          onChange={(value) => {
            onSetting('lang', value);
          }}
        />
      </Field>
      <Field label={translate('Theme')} hint={translate('Classic mixes all themes with everyday words.')}>
        <Segmented
          label={translate('Theme')}
          options={themes.map((value) => ({ value, label: translate(value) }))}
          value={settings.theme}
          onChange={(value) => onSetting('theme', value)}
        />
      </Field>
      <Field label={translate('Time to draw')}>
        <Segmented
          label={translate('Time to draw')}
          options={TIME_CHOICES.map((value) => ({ value, label: `${value} s` }))}
          value={settings.time}
          onChange={(value) => {
            onSetting('time', value);
          }}
        />
      </Field>
      {settings.mode === 'ffa' ? (
        <Field label={translate('Rounds')} hint={translate('Everyone draws once per round.')}>
          <Segmented
            label={translate('Rounds')}
            options={ROUND_CHOICES.map((value) => ({ value, label: String(value) }))}
            value={settings.rounds}
            onChange={(value) => {
              onSetting('rounds', value);
            }}
          />
        </Field>
      ) : (
        <Field label={translate('Turns per team')}>
          <Segmented
            label={translate('Turns per team')}
            options={TURN_CHOICES.map((value) => ({ value, label: String(value) }))}
            value={settings.turns}
            onChange={(value) => {
              onSetting('turns', value);
            }}
          />
        </Field>
      )}
      <Field label={translate('Letter hints')} hint={translate('Reveal a few letters as time runs out.')}>
        <Segmented
          label={translate('Letter hints')}
          options={[
            { value: true, label: translate('On') },
            { value: false, label: translate('Off') },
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
