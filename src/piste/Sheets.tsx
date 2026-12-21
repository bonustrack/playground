import { translate, useLanguage } from '../language';
import { fontName } from '@stage-labs/kit/tokens';
import { Field, Segmented, Sheet } from '../misterwhite/parts';
import { useLook } from './parts';
import { EXPLAIN_CHOICES, PLAY_CHOICES, SETTING_KEYS, type Settings } from './rules';

export function SettingsSheet({
  settings,
  onSetting,
  onClose,
}: {
  settings: Settings;
  onSetting: (key: string, value: number | null) => void;
  onClose: () => void;
}): React.ReactElement {
  useLanguage();
  return (
    <Sheet title={translate('Game settings')} onClose={onClose}>
      <Field label={translate('Clue giver turns')} hint={translate('The game ends once everyone has had this many turns.')}>
        <Segmented
          label={translate('Clue giver turns')}
          options={[
            { value: 1, label: translate('Once each') },
            { value: 2, label: translate('Twice each') },
          ]}
          value={settings.rounds}
          onChange={(value) => {
            onSetting(SETTING_KEYS.rounds, value === 1 ? null : value);
          }}
        />
      </Field>
      <Field label={translate('Time to explain')} hint={translate('Each player explains their two pictures out loud.')}>
        <Segmented
          label={translate('Time to explain')}
          options={EXPLAIN_CHOICES.map((value) => ({ value, label: value === 0 ? translate('Off') : `${value} s` }))}
          value={settings.explain}
          onChange={(value) => {
            onSetting(SETTING_KEYS.explain, value === 45 ? null : value);
          }}
        />
      </Field>
      <Field label={translate('Time to play a card')} hint={translate('When time runs out, a random card from your hand is played.')}>
        <Segmented
          label={translate('Time to play a card')}
          options={PLAY_CHOICES.map((value) => ({ value, label: value === 0 ? translate('Off') : `${value} s` }))}
          value={settings.play}
          onChange={(value) => {
            onSetting(SETTING_KEYS.play, value === 0 ? null : value);
          }}
        />
      </Field>
    </Sheet>
  );
}

const STEPS = [
  'The clue giver looks at their cards and locks in a secret word.',
  'Everyone else gets the word on their screen, except one random player: the bluffer. Nobody knows who it is, not even the clue giver.',
  'Going around twice, starting with the clue giver, everyone puts down a picture that fits the word. The bluffer has to play along.',
  'One by one, explain out loud why your pictures fit. Don’t say the word. The clue giver goes last.',
  'Everyone except the clue giver votes for the player they think is bluffing.',
];

const POINTS = [
  'Bluffer slips away: bluffer +3. Anyone who voted for them anyway +1.',
  'Bluffer caught but guesses the word: bluffer +2, clue giver +1, everyone who voted for the bluffer +2.',
  'Bluffer caught and misses: clue giver +4, everyone who voted for the bluffer +2.',
];

export function RulesSheet({ onClose }: { onClose: () => void }): React.ReactElement {
  useLanguage();
  const look = useLook();
  const body = { fontFamily: fontName.sans, fontSize: 16, lineHeight: 1.4, color: look.text } as const;
  const head = { fontFamily: fontName.head, fontSize: 17, color: look.text } as const;
  return (
    <Sheet title={translate('How to play')} onClose={onClose}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <span style={{ fontFamily: fontName.head, fontSize: 22, color: look.text }}>Fausse piste</span>
        <span style={{ ...body, color: look.sub }}>{translate('One word, one bluffer, a table of pictures.')}</span>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <span style={head}>{translate('Each round')}</span>
        <ol style={{ margin: 0, paddingLeft: 22, display: 'flex', flexDirection: 'column', gap: 6 }}>
          {STEPS.map((step) => (
            <li key={step} style={body}>
              {translate(step ?? '')}
            </li>
          ))}
        </ol>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <span style={head}>{translate('Reveal')}</span>
        <span style={body}>{translate('The bluffer is caught if they get at least one vote and nobody gets more. A caught bluffer gets one guess at the word.')}</span>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <span style={head}>{translate('Points')}</span>
        <ul style={{ margin: 0, paddingLeft: 22, display: 'flex', flexDirection: 'column', gap: 6 }}>
          {POINTS.map((line) => (
            <li key={line} style={body}>
              {translate(line ?? '')}
            </li>
          ))}
        </ul>
      </div>
      <span style={{ ...body, color: look.sub }}>
        {translate('Tip for clue givers: a word that is too obvious lets the bluffer blend in, and one that is too obscure scatters the votes. Find a trail only the others can follow.')}
      </span>
      <span style={{ ...body, color: look.sub }}>
        {translate('The game ends when everyone has been clue giver once (or twice, in Settings). Most points wins. Best with 4 to 8 players.')}
      </span>
    </Sheet>
  );
}
