import { fontName } from '@stage-labs/kit/tokens';
import { Field, Segmented, Sheet, useLook } from './parts';
import { ROUND_CHOICES, SCORE_CHOICES, TIMER_CHOICES, type Settings } from './rules';

export function SettingsSheet({
  cfg,
  editable,
  onSet,
  onClose,
}: {
  cfg: Settings;
  editable: boolean;
  onSet: <K extends keyof Settings>(key: K, value: Settings[K]) => void;
  onClose: () => void;
}): React.ReactElement {
  const look = useLook();
  const onOff = [
    { value: 'on', label: 'On' },
    { value: 'off', label: 'Off' },
  ] as const;
  return (
    <Sheet title="Game settings" onClose={onClose}>
      {!editable ? <span style={{ fontFamily: fontName.sans, fontSize: 14, color: look.sub }}>Join the game to change the settings. Changes apply to the next game.</span> : null}
      <Field label="Ou rien" hint="Playing the same rank as the last play forces the next players to play that rank again or pass.">
        <Segmented
          label="Ou rien"
          options={onOff}
          value={cfg.ouRien ? 'on' : 'off'}
          disabled={!editable}
          onChange={(value) => {
            onSet('ouRien', value === 'on');
          }}
        />
      </Field>
      <Field label="Révolution" hint="Playing four of a kind reverses the order: the 3 becomes the best card, until another four of a kind.">
        <Segmented
          label="Révolution"
          options={onOff}
          value={cfg.revolution ? 'on' : 'off'}
          disabled={!editable}
          onChange={(value) => {
            onSet('revolution', value === 'on');
          }}
        />
      </Field>
      <Field label="Finishing on a 2" hint="When this is not allowed, a player whose last play is a 2 finishes last. During a révolution, the 3 takes that place.">
        <Segmented
          label="Finishing on a 2"
          options={[
            { value: 'yes', label: 'Allowed' },
            { value: 'no', label: 'Sends you last' },
          ]}
          value={cfg.noTwoFinish ? 'no' : 'yes'}
          disabled={!editable}
          onChange={(value) => {
            onSet('noTwoFinish', value === 'no');
          }}
        />
      </Field>
      <Field label="Role names" hint="The last two players are called Vice-pauvre and Pauvre, or the classic Vice-trou du cul and Trou du cul.">
        <Segmented
          label="Role names"
          options={[
            { value: 'family', label: 'Family friendly' },
            { value: 'classic', label: 'Classic' },
          ]}
          value={cfg.names}
          disabled={!editable}
          onChange={(value) => {
            onSet('names', value);
          }}
        />
      </Field>
      <Field label="Game length">
        <Segmented
          label="Game length"
          options={[
            { value: 'rounds', label: 'Number of rounds' },
            { value: 'score', label: 'Play to a score' },
          ]}
          value={cfg.goal}
          disabled={!editable}
          onChange={(value) => {
            onSet('goal', value);
          }}
        />
        {cfg.goal === 'rounds' ? (
          <Segmented
            label="Rounds"
            options={ROUND_CHOICES.map((value) => ({ value, label: `${value} ${value === 1 ? 'round' : 'rounds'}` }))}
            value={cfg.rounds}
            disabled={!editable}
            onChange={(value) => {
              onSet('rounds', value);
            }}
          />
        ) : (
          <Segmented
            label="Points to win"
            options={SCORE_CHOICES.map((value) => ({ value, label: `${value} points` }))}
            value={cfg.score}
            disabled={!editable}
            onChange={(value) => {
              onSet('score', value);
            }}
          />
        )}
      </Field>
      <Field label="Bots" hint="Normal bots keep their 2s and aces for later. Hard bots also count the cards.">
        <Segmented
          label="Bots"
          options={[
            { value: 'easy', label: 'Easy' },
            { value: 'normal', label: 'Normal' },
            { value: 'hard', label: 'Hard' },
          ]}
          value={cfg.bot}
          disabled={!editable}
          onChange={(value) => {
            onSet('bot', value);
          }}
        />
      </Field>
      <Field label="Turn timer" hint="When the time runs out, the game passes for you, or plays your lowest card when you lead.">
        <Segmented
          label="Turn timer"
          options={TIMER_CHOICES.map((value) => ({ value, label: `${value} s` }))}
          value={cfg.timer}
          disabled={!editable}
          onChange={(value) => {
            onSet('timer', value);
          }}
        />
      </Field>
    </Sheet>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }): React.ReactElement {
  const look = useLook();
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <span style={{ fontFamily: fontName.head, fontSize: 16, color: look.text }}>{title}</span>
      <div style={{ fontFamily: fontName.sans, fontSize: 15, lineHeight: '21px', color: look.sub, display: 'flex', flexDirection: 'column', gap: 6 }}>{children}</div>
    </div>
  );
}

export function RulesSheet({ cfg, onClose }: { cfg: Settings; onClose: () => void }): React.ReactElement {
  const last = cfg.names === 'family' ? 'Pauvre' : 'Trou du cul';
  const viceLast = cfg.names === 'family' ? 'Vice-pauvre' : 'Vice-trou du cul';
  return (
    <Sheet title="How to play Président" onClose={onClose}>
      <Section title="Goal">
        <span>Be the first to get rid of all your cards. 3 to 8 players, bots fill the empty seats. The whole deck is dealt.</span>
      </Section>
      <Section title="Card order">
        <span>3 is the lowest, then 4 up to King, Ace, and 2 is the highest. Suits do not matter.</span>
      </Section>
      <Section title="Playing a trick">
        <span>The leader plays one card, a pair, three or four of the same rank. Each next player plays the same number of cards of an equal or higher rank, or passes. You can play again later in the same trick after passing.</span>
        {cfg.ouRien ? <span>Ou rien: when someone plays the same rank as the last play, the next players must play that rank again or pass.</span> : null}
        <span>A 2 closes the trick right away, and so does completing four cards of the same rank. When everyone else passes, the last player to play wins the trick. The trick winner leads the next one.</span>
        {cfg.revolution ? <span>Révolution: playing four of a kind reverses the order until the end of the round or another four of a kind. The 3 becomes the best card.</span> : null}
        {cfg.noTwoFinish ? <span>{`Finishing with a 2 is not allowed: a player whose last play is a 2 finishes last.${cfg.revolution ? ' During a révolution, the 3 takes that place.' : ''}`}</span> : null}
      </Section>
      <Section title="Roles">
        <span>{`The first player out becomes Président, the second Vice-président. The last one becomes ${last}, the one before ${viceLast}. Everyone else is Neutre. With 3 players there is no vice.`}</span>
        <span>Each round gives points: the Président gets one point per other player, the next one point less, down to zero for the last.</span>
      </Section>
      <Section title="Card exchange">
        <span>{`From the second round, the ${last} gives their 2 best cards to the Président, who gives back any 2 cards. The ${viceLast} gives their best card to the Vice-président, who gives back any card. The ${last} starts the round.`}</span>
      </Section>
      <Section title="Leaving and coming back">
        <span>Leave from the game menu, or close the activity, and a bot plays your cards until you take your seat back.</span>
        <span>If your tab closes or your connection drops, nobody can open your cards, so your turns are skipped until you come back. Rejoin from the same browser to pick up your hand where you left it.</span>
      </Section>
      <Section title="Nobody can peek">
        <span>Every player's browser locks and shuffles the deck. A card only opens on its owner's screen, and a played card is opened for everyone with a proof that it is the real card. Bots are played by one player's browser, and the next player in line keeps a copy to take over, so those two could see the bots' cards, and the cards of a player who left from the game menu while a bot plays for them.</span>
      </Section>
    </Sheet>
  );
}
