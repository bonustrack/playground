import { translate, useLanguage } from '../language';
import { withAlpha } from '@stage-labs/kit/badge';
import { Button } from '@stage-labs/kit/react-native/button';
import { fontName } from '@stage-labs/kit/tokens';
import { useState } from 'react';
import {
  CATEGORIES,
  CATEGORY_LABELS,
  CLUE_CHOICES,
  MIN_PLAYERS,
  SETTING_KEYS,
  TALK_CHOICES,
  maxImpostors,
  resolveCounts,
  type Category,
  type Role,
  type Settings,
} from './rules';
import { Field, FaceThumb, RoleChip, Segmented, Sheet, useLook } from './parts';

function seconds(value: number): string {
  return value < 60 ? `${value} s` : translate('{0} min', value / 60);
}

export function SettingsSheet({
  settings,
  players,
  hasScores,
  onSetting,
  onResetScores,
  onClose,
}: {
  settings: Settings;
  players: number;
  hasScores: boolean;
  onSetting: (key: string, value: string | number | string[] | null) => void;
  onResetScores: () => void;
  onClose: () => void;
}): React.ReactElement {
  useLanguage();
  const look = useLook();
  const [confirmReset, setConfirmReset] = useState(false);
  const count = Math.max(MIN_PLAYERS, players);
  const limit = maxImpostors(count);
  const auto = resolveCounts(count, { uc: null, mw: null });
  const counts = resolveCounts(count, settings);
  const chosen: readonly Category[] = settings.cats.length > 0 ? settings.cats : CATEGORIES;
  const amounts = (role: 'uc' | 'mw'): { value: number; label: string }[] => [
    { value: -1, label: translate('Auto ({0})', auto[role]) },
    ...Array.from({ length: limit + 1 }, (_, value) => ({ value, label: String(value) })),
  ];
  const toggleCategory = (category: Category): void => {
    const next = chosen.includes(category) ? chosen.filter((item) => item !== category) : [...chosen, category];
    if (next.length === 0) return;
    onSetting(SETTING_KEYS.cats, next.length === CATEGORIES.length ? null : CATEGORIES.filter((item) => next.includes(item)));
  };
  return (
    <Sheet title={translate('Game settings')} onClose={onClose} wide>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {(['civ', 'uc', 'mw'] as const).map((role) =>
          counts[role] > 0 ? <RoleChip key={role} role={role} count={counts[role]} size="sm" /> : null,
        )}
        <span style={{ alignSelf: 'center', fontFamily: fontName.sans, fontSize: 14, color: look.sub }}>{translate('with')} {count} {translate('players')}</span>
      </div>
      <Field label={translate('Undercovers')} hint={translate("They get a similar word and don't know it.")}>
        <Segmented
          label={translate('Undercovers')}
          options={amounts('uc')}
          value={settings.uc ?? -1}
          onChange={(value) => {
            onSetting(SETTING_KEYS.uc, value < 0 ? null : value);
          }}
        />
      </Field>
      <Field label={translate('Mister Whites')} hint={translate('They get no word at all.')}>
        <Segmented
          label={translate('Mister Whites')}
          options={amounts('mw')}
          value={settings.mw ?? -1}
          onChange={(value) => {
            onSetting(SETTING_KEYS.mw, value < 0 ? null : value);
          }}
        />
      </Field>
      <Field label={translate('Language of the words')}>
        <Segmented
          label={translate('Language of the words')}
          options={[
            { value: 'en', label: translate('English') },
            { value: 'fr', label: translate('Français') },
          ]}
          value={settings.lang}
          onChange={(value) => {
            onSetting(SETTING_KEYS.lang, value);
          }}
        />
      </Field>
      <Field label={translate('Word pairs')} hint={translate('Tricky pairs are very close, like Muffin and Cupcake.')}>
        <Segmented
          label={translate('Word pairs')}
          options={[
            { value: 'all', label: translate('Mixed') },
            { value: 'easy', label: translate('Easy') },
            { value: 'tricky', label: translate('Tricky') },
          ]}
          value={settings.level}
          onChange={(value) => {
            onSetting(SETTING_KEYS.level, value === 'all' ? null : value);
          }}
        />
      </Field>
      <Field label={translate('Categories')}>
        <div role="group" aria-label={translate('Categories')} style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {CATEGORIES.map((category) => {
            const on = chosen.includes(category);
            return (
              <button
                key={category}
                type="button"
                aria-pressed={on}
                className="mw-press"
                onClick={() => {
                  toggleCategory(category);
                }}
                style={{
                  height: 34,
                  padding: '0 14px',
                  borderRadius: 999,
                  border: 'none',
                  cursor: 'pointer',
                  backgroundColor: on ? withAlpha(look.gold, look.dark ? 0.22 : 0.16) : withAlpha(look.text, 0.06),
                  color: on ? look.text : look.sub,
                  fontFamily: fontName.sans,
                  fontSize: 15,
                }}
              >
                {CATEGORY_LABELS[category]}
              </button>
            );
          })}
        </div>
      </Field>
      <Field label={translate('Time to give a clue')}>
        <Segmented
          label={translate('Time to give a clue')}
          options={CLUE_CHOICES.map((value) => ({ value, label: seconds(value) }))}
          value={settings.clue}
          onChange={(value) => {
            onSetting(SETTING_KEYS.clue, value);
          }}
        />
      </Field>
      <Field label={translate('Time to discuss')}>
        <Segmented
          label={translate('Time to discuss')}
          options={TALK_CHOICES.map((value) => ({ value, label: seconds(value) }))}
          value={settings.talk}
          onChange={(value) => {
            onSetting(SETTING_KEYS.talk, value);
          }}
        />
      </Field>
      <Field
        label={translate('The impostors win')}
        hint={
          settings.end === 'even'
            ? translate('As soon as civilians no longer outnumber them. Quicker games.')
            : translate('Only if they last until a single civilian is left. Longer games.')
        }
      >
        <Segmented
          label={translate('The impostors win')}
          options={[
            { value: 'last', label: translate('When one civilian is left') },
            { value: 'even', label: translate('When they match the civilians') },
          ]}
          value={settings.end}
          onChange={(value) => {
            onSetting(SETTING_KEYS.end, value === 'last' ? null : value);
          }}
        />
      </Field>
      {hasScores ? (
        <Field label={translate('Scoreboard')}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <Button
              size="sm"
              variant="outline"
              color={confirmReset ? 'danger' : 'secondary'}
              pill
              label={confirmReset ? translate('Tap again to reset') : translate('Reset the scoreboard')}
              onPress={() => {
                if (!confirmReset) {
                  setConfirmReset(true);
                  return;
                }
                setConfirmReset(false);
                onResetScores();
              }}
            />
          </div>
        </Field>
      ) : null}
    </Sheet>
  );
}

const STEPS = [
  'Everyone secretly looks at their card.',
  'In turn, each player says one word about their word, out loud.',
  'Talk it over, then vote out the player you suspect.',
  'Their role is revealed. Keep going until one side wins.',
];

const ROLES: { role: Role; text: string }[] = [
  { role: 'civ', text: 'Most players. You all share the same secret word.' },
  { role: 'uc', text: 'You get a similar word, and you have no idea you are the odd one out.' },
  { role: 'mw', text: 'No word at all. Blend in. If you get caught, guess the civilians’ word to win anyway.' },
];

export function RulesSheet({ settings, onClose }: { settings: Settings; onClose: () => void }): React.ReactElement {
  useLanguage();
  const look = useLook();
  const body = { fontFamily: fontName.sans, fontSize: 16, lineHeight: 1.35, color: look.text } as const;
  return (
    <Sheet title={translate('How to play')} onClose={onClose}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {ROLES.map(({ role, text }) => (
          <div key={role} style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <FaceThumb role={role} size={48} />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <span style={{ fontFamily: fontName.head, fontSize: 16, color: look.role[role] }}>
                {role === 'civ' ? translate('Civilians') : role === 'uc' ? translate('Undercovers') : 'Mister White'}
              </span>
              <span style={{ ...body, fontSize: 15, color: look.sub }}>{text}</span>
            </div>
          </div>
        ))}
      </div>
      <ol style={{ margin: 0, paddingLeft: 22, display: 'flex', flexDirection: 'column', gap: 6 }}>
        {STEPS.map((step) => (
          <li key={step} style={body}>
            {translate(step ?? '')}
          </li>
        ))}
      </ol>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <span style={{ fontFamily: fontName.head, fontSize: 16, color: look.text }}>{translate('Who wins')}</span>
        <span style={body}>
          {translate('Civilians win once every impostor is out.')}{' '}
          {settings.end === 'even'
            ? translate('The impostors win as soon as civilians no longer outnumber them.')
            : translate('The impostors win if they last until only one civilian is left.')}{' '}
          {translate('Mister White also wins by guessing the civilians’ word when caught.')}
        </span>
        <span style={{ ...body, color: look.sub }}>{translate('Points: civilians 2 each, undercovers 10, Mister White 6.')}</span>
      </div>
    </Sheet>
  );
}
