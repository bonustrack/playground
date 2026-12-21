import { translate, useLanguage } from '../language';
import { withAlpha } from '@stage-labs/kit/badge';
import { Button } from '@stage-labs/kit/react-native/button';
import { fontName } from '@stage-labs/kit/tokens';
import { Avatar } from '../components/Avatar';
import { Field, Segmented, Sheet, Toggle, useLook } from './parts';
import { standings, totalCards, type Game, type Penalty, type Settings } from './rules';

export function settingsSummary(settings: Settings): string[] {
  const items = [translate('{0} cards', settings.deck), translate('Doubles')];
  if (settings.sandwich) items.push(translate('Sandwiches'));
  if (settings.bigmac) items.push(translate('Big Macs'));
  if (settings.ten) items.push(translate('Tens'));
  if (settings.topbottom) items.push(translate('Top and bottom'));
  items.push(
    settings.penalty === 0 ? translate('No false slap penalty') : translate('False slap: {0} {1}', settings.penalty, settings.penalty === 1 ? translate('card') : translate('cards')),
  );
  items.push(settings.back ? translate('Slap back in') : translate('No slapping back in'));
  return items;
}

export function SettingsSheet({
  settings,
  onChange,
  onClose,
}: {
  settings: Settings;
  onChange: (next: Settings) => void;
  onClose: () => void;
}): React.ReactElement {
  useLanguage();
  const set = <K extends keyof Settings>(key: K, value: Settings[K]): void => {
    onChange({ ...settings, [key]: value });
  };
  return (
    <Sheet title={translate('Table rules')} onClose={onClose}>
      <Field label={translate('Deck')} hint={translate('The short game uses 32 cards, from seven to ace.')}>
        <Segmented
          label={translate('Deck')}
          value={settings.deck}
          options={[
            { value: 52, label: translate('52 cards') },
            { value: 32, label: translate('32 cards') },
          ]}
          onChange={(value) => {
            set('deck', value);
          }}
        />
      </Field>
      <Field label={translate('Slap on')} hint={translate('A double, two cards of the same value in a row, can always be slapped.')}>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <Toggle
            label={translate('Sandwich')}
            hint={translate('Same value with one card in between')}
            on={settings.sandwich}
            onChange={(on) => set('sandwich', on)}
          />
          <Toggle label="Big Mac" hint={translate('Same value with two cards in between')} on={settings.bigmac} onChange={(on) => set('bigmac', on)} />
          <Toggle
            label={translate('Ten')}
            hint={translate('Two cards in a row that add up to 10, an ace counts as 1')}
            on={settings.ten}
            onChange={(on) => set('ten', on)}
          />
          <Toggle
            label={translate('Top and bottom')}
            hint={translate('The new card matches the first card of the pile')}
            on={settings.topbottom}
            onChange={(on) => set('topbottom', on)}
          />
        </div>
      </Field>
      <Field label={translate('False slap')} hint={translate('Cards a wrong slap costs, slid face down under the pile.')}>
        <Segmented<Penalty>
          label={translate('False slap penalty')}
          value={settings.penalty}
          options={[
            { value: 0, label: translate('None') },
            { value: 1, label: translate('1 card') },
            { value: 2, label: translate('2 cards') },
            { value: 3, label: translate('3 cards') },
          ]}
          onChange={(value) => {
            set('penalty', value);
          }}
        />
      </Field>
      <Toggle
        label={translate('Slap back in')}
        hint={translate('Players with no cards stay at the table and can win a pile back')}
        on={settings.back}
        onChange={(on) => {
          set('back', on);
        }}
      />
    </Sheet>
  );
}

function Rule({ title, children }: { title: string; children: React.ReactNode }): React.ReactElement {
  const look = useLook();
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <span style={{ fontFamily: fontName.head, fontSize: 16, color: look.text }}>{title}</span>
      <span style={{ fontFamily: fontName.sans, fontSize: 15, lineHeight: 1.45, color: look.sub }}>{children}</span>
    </div>
  );
}

export function RulesSheet({ settings, onClose }: { settings: Settings; onClose: () => void }): React.ReactElement {
  useLanguage();
  const slaps = [translate('a double (two cards of the same value in a row)')];
  if (settings.sandwich) slaps.push(translate('a sandwich (same value with one card between)'));
  if (settings.bigmac) slaps.push(translate('a Big Mac (same value with two cards between)'));
  if (settings.ten) slaps.push(translate('two cards in a row adding up to 10'));
  if (settings.topbottom) slaps.push(translate('a card matching the first card of the pile'));
  return (
    <Sheet title={translate('How to play')} onClose={onClose}>
      <Rule title={translate('Goal')}>{translate('Win every card. The')} {settings.deck} {translate('cards are dealt face down and nobody looks at their own stack.')}</Rule>
      <Rule title={translate('Flip')}>
        {translate('In turn, each player flips the top card of their stack onto the pile, so everyone sees it at the same moment. Play goes to the left.')}
      </Rule>
      <Rule title={translate('Honours')}>
        {translate('An ace gives the next player 4 tries to play an honour, a king 3, a queen 2 and a jack 1. If they play one, the next player has to answer it. If they run out of tries, whoever laid the last honour takes the pile and starts again.')}
      </Rule>
      <Rule title={translate('Slap')}>
        {translate('Slap the pile on')} {slaps.join(', ')}{translate('. The first hand on the pile takes it and starts the next round, even in the middle of an honour.')}
      </Rule>
      <Rule title={translate('False slap')}>
        {settings.penalty === 0
          ? translate('A wrong slap costs nothing at this table.')
          : translate('A wrong slap, or one before the card has landed, costs {0}, slid face down under the pile.', settings.penalty === 1 ? translate('a card') : translate('{0} cards', settings.penalty))}
      </Rule>
      <Rule title={translate('No cards left')}>
        {settings.back
          ? translate('You stay at the table and can slap back in. Slap wrong with no cards and your hand goes under the pile until someone wins it.')
          : translate('You are out of the game.')}
      </Rule>
      <Rule title={translate('Controls')}>{translate('Space to slap and F or Enter to flip. On a phone, tap the pile to slap and tap your cards to flip.')}</Rule>
      <Rule title={translate('Leaving')}>
        {translate('If someone leaves, their turns are skipped and they get their seat back when they return. After 30 seconds away, their cards go face down under the pile. If you do not flip within 10 seconds, your card is flipped for you.')}
      </Rule>
      <Rule title={translate('Fair slaps')}>
        {translate("Your reaction is timed on your own screen, from the moment the card lands face up to your slap. The fastest reaction wins, not the fastest connection: one player's browser referees, waits for every slap to arrive, and holds the next card back while a slap could still beat it. It waits up to 1.5 seconds, so on a very slow connection a faster slap can still arrive too late. If it does, you are told.")}
      </Rule>
      <Rule title={translate('Fair shuffle')}>
        {translate("Each player's browser sends the referee a sealed secret number, and opens it only once every number is sealed. The cards are shuffled from all of them together, and your browser checks that your own number is in the shuffle and that the deal matches. Someone who does not open their number in time sits that game out.")}
      </Rule>
      <Rule title={translate('Known limits')}>
        {translate("The referee's browser decides who slapped first. Someone who modifies their browser could take over as referee, report a fake reaction time, read the next cards or rewrite the shared game. Play with people you trust.")}
      </Rule>
    </Sheet>
  );
}

function duration(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export function Results({
  game,
  mySeat,
  canReplay,
  onReplay,
  onLobby,
}: {
  game: Game;
  mySeat: number;
  canReplay: boolean;
  onReplay: () => void;
  onLobby: () => void;
}): React.ReactElement {
  useLanguage();
  const look = useLook();
  const winner = game.win === null ? null : (game.seats[game.win] ?? null);
  const title = !winner ? translate('Game stopped') : game.win === mySeat ? translate('You win!') : translate('{0} wins!', winner.n);
  const subtitle = winner
    ? translate('All {0} cards after {1}', totalCards(game), duration(game.end - game.at))
    : game.n === 0
      ? translate('Not enough players shared a secret number for the shuffle.')
      : translate('Everyone left the table.');
  const order = standings(game);
  return (
    <div
      style={{ position: 'absolute', inset: 0, zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
    >
      <div className="bc-fade" style={{ position: 'absolute', inset: 0, backgroundColor: 'rgba(5, 8, 18, 0.45)' }} />
      <section
        role="dialog"
        aria-label={translate('Results')}
        className="bc-rise"
        style={{
          position: 'relative',
          width: '100%',
          maxWidth: 420,
          maxHeight: '100%',
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 14,
          padding: '24px 20px 20px',
          borderRadius: 20,
          backgroundColor: look.bg,
          border: `1px solid ${look.border}`,
        }}
      >
        {winner ? (
          <div style={{ borderRadius: 999, padding: 3, backgroundColor: winner.c }}>
            <div style={{ borderRadius: 999, overflow: 'hidden', display: 'flex' }}>
              <Avatar address={winner.a} name={winner.n} color={winner.c} size={64} />
            </div>
          </div>
        ) : null}
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontFamily: fontName.head, fontSize: 26, color: look.text }}>{title}</div>
          <div style={{ marginTop: 4, fontFamily: fontName.sans, fontSize: 15, color: look.sub }}>{subtitle}</div>
        </div>
        <ol style={{ listStyle: 'none', margin: 0, padding: 0, width: '100%', display: 'flex', flexDirection: 'column', gap: 2 }}>
          {order.map((seat, index) => {
            const info = game.seats[seat];
            const stat = game.st[seat];
            if (!info || !stat) return null;
            const parts = [`${stat.w} ${stat.w === 1 ? 'slap' : 'slaps'}`];
            if (stat.best > 0) parts.push(`best ${stat.best} ms`);
            if (stat.f > 0) parts.push(translate('{0} false', stat.f));
            return (
              <li
                key={seat}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  minHeight: 48,
                  padding: '0 10px',
                  borderRadius: 12,
                  backgroundColor: index === 0 && winner ? withAlpha(look.gold, look.dark ? 0.14 : 0.1) : 'transparent',
                }}
              >
                <span
                  style={{
                    width: 16,
                    fontFamily: fontName.head,
                    fontSize: 15,
                    color: index === 0 && winner ? look.gold : look.sub,
                    textAlign: 'center',
                  }}
                >
                  {index + 1}
                </span>
                <Avatar address={info.a} name={info.n} color={info.c} size={32} />
                <span
                  style={{
                    flex: 1,
                    minWidth: 0,
                    fontFamily: fontName.sans,
                    fontSize: 16,
                    color: look.text,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {seat === mySeat ? translate('{0} (you)', info.n) : info.n}
                </span>
                <span style={{ fontFamily: fontName.sans, fontSize: 14, color: look.sub, whiteSpace: 'nowrap' }}>{parts.join(', ')}</span>
              </li>
            );
          })}
        </ol>
        <div style={{ display: 'flex', gap: 8, width: '100%', justifyContent: 'center', marginTop: 4 }}>
          <Button
            size="lg"
            variant="ghost"
            color="secondary"
            pill
            label={translate('Lobby')}
            accessibility={{ label: translate('Back to the lobby') }}
            onPress={onLobby}
          />
          <Button
            size="lg"
            variant="primary"
            pill
            label={translate('Play again')}
            accessibility={{ label: translate('Play again') }}
            disabled={!canReplay}
            onPress={onReplay}
          />
        </div>
      </section>
    </div>
  );
}
