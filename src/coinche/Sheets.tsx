import { translate, useLanguage } from '../language';
import { fontName } from '@stage-labs/kit/tokens';
import { Field, Segmented, Sheet, useLook } from '../president/parts';
import { HAND_CHOICES, TARGET_CHOICES } from './rules';
import { TIMER_CHOICES, type TableSettings } from './state';

const ON_OFF = [
  { value: 'on', get label() { return translate('On'); } },
  { value: 'off', get label() { return translate('Off'); } },
] as const;

type Length = 'p1000' | 'p2000' | 'hands';

export function settingsLine(cfg: TableSettings): string {
  return [
    cfg.goal === 'points' ? translate('First to {0}', cfg.target) : translate('{0} hands', cfg.hands),
    cfg.sansAtout ? translate('Sans atout') : null,
    cfg.toutAtout ? translate('Tout atout') : null,
    cfg.generale ? 'Générale' : null,
    cfg.scoring === 'bid' ? translate('Contract only') : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

export function SettingsSheet({
  cfg,
  editable,
  onSet,
  onClose,
}: {
  cfg: TableSettings;
  editable: boolean;
  onSet: <K extends keyof TableSettings>(key: K, value: TableSettings[K]) => void;
  onClose: () => void;
}): React.ReactElement {
  useLanguage();
  const look = useLook();
  const length: Length = cfg.goal === 'hands' ? 'hands' : cfg.target === 2000 ? 'p2000' : 'p1000';
  const flag = (key: 'sansAtout' | 'toutAtout' | 'generale' | 'beloteCounts', label: string, hint: string): React.ReactElement => (
    <Field label={label} hint={hint}>
      <Segmented
        label={label}
        options={ON_OFF}
        value={cfg[key] ? 'on' : 'off'}
        disabled={!editable}
        onChange={(value) => {
          onSet(key, value === 'on');
        }}
      />
    </Field>
  );
  return (
    <Sheet title={translate('Game settings')} onClose={onClose}>
      {!editable ? <span style={{ fontFamily: fontName.sans, fontSize: 14, color: look.sub }}>{translate('Take a seat to change the settings. Changes apply to the next game.')}</span> : null}
      <Field label={translate('Game length')}>
        <Segmented
          label={translate('Game length')}
          options={[
            { value: 'p1000', label: translate('{0} points', TARGET_CHOICES[0]) },
            { value: 'p2000', label: translate('{0} points', TARGET_CHOICES[1]) },
            { value: 'hands', label: translate('Number of hands') },
          ]}
          value={length}
          disabled={!editable}
          onChange={(value) => {
            if (value === 'hands') onSet('goal', 'hands');
            else {
              onSet('goal', 'points');
              onSet('target', value === 'p2000' ? 2000 : 1000);
            }
          }}
        />
        {cfg.goal === 'hands' ? (
          <Segmented
            label={translate('Hands')}
            options={HAND_CHOICES.map((value) => ({ value, label: translate('{0} hands', value) }))}
            value={cfg.hands}
            disabled={!editable}
            onChange={(value) => {
              onSet('hands', value);
            }}
          />
        ) : null}
      </Field>
      <Field label={translate('Scoring')} hint={translate('Points made: when the contract is made, each team also scores the card points it took. Contract only: the bidding team scores just its contract, and the other team scores nothing.')}>
        <Segmented
          label={translate('Scoring')}
          options={[
            { value: 'made', label: translate('Points made') },
            { value: 'bid', label: translate('Contract only') },
          ]}
          value={cfg.scoring}
          disabled={!editable}
          onChange={(value) => {
            onSet('scoring', value);
          }}
        />
      </Field>
      {flag('sansAtout', translate('Sans atout'), translate('Allow bids with no trumps. Aces are worth 19 and there is no Belote.'))}
      {flag('toutAtout', translate('Tout atout'), translate('Allow bids where every suit is trump. Jacks are worth 14 and nines 9.'))}
      {flag('generale', 'Générale', translate('Allow a 500 point bid where the bidder alone takes every trick and leads the first one.'))}
      {flag('beloteCounts', translate('Belote helps the contract'), translate('When on, the 20 points of Belote count toward making the contract. They are always scored either way.'))}
      <Field label={translate('Trumping when your partner wins')} hint={translate('When your partner is winning the trick and you cannot follow suit, you can play any card, or you must still trump.')}>
        <Segmented
          label={translate('Trumping when your partner wins')}
          options={[
            { value: 'free', label: translate('Play any card') },
            { value: 'must', label: translate('Must trump') },
          ]}
          value={cfg.partnerTrump ? 'must' : 'free'}
          disabled={!editable}
          onChange={(value) => {
            onSet('partnerTrump', value === 'must');
          }}
        />
      </Field>
      <Field label={translate('Dealing')} hint={translate('Cards go out in packets around the table.')}>
        <Segmented
          label={translate('Dealing')}
          options={[
            { value: '332', label: translate('3, 3 then 2') },
            { value: '323', label: translate('3, 2 then 3') },
          ]}
          value={cfg.deal}
          disabled={!editable}
          onChange={(value) => {
            onSet('deal', value);
          }}
        />
      </Field>
      <Field label={translate('Turn timer')} hint={translate('When the time runs out, the game passes for you, or plays a card for you.')}>
        <Segmented
          label={translate('Turn timer')}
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

export function RulesSheet({ cfg, onClose }: { cfg: TableSettings; onClose: () => void }): React.ReactElement {
  useLanguage();
  return (
    <Sheet title={translate('How to play La Coinche')} onClose={onClose}>
      <Section title={translate('Teams and cards')}>
        <span>{translate('Four players in two teams. Your partner sits across from you. Bots fill the empty seats. The 32 card deck runs from 7 to Ace, and each player gets 8 cards, dealt in packets.')}</span>
        <span>{cfg.goal === 'points' ? translate('The first team to reach {0} points wins.', cfg.target) : translate('After {0} hands, the team with more points wins.', cfg.hands)}</span>
      </Section>
      <Section title={translate('Bidding')}>
        <span>{translate("Starting to the dealer's right, each player bids a number of points their team promises to make, from 80 to 160 in steps of 10, and picks a trump suit, or passes. Each bid must be higher than the last one.")}</span>
        <span>{translate('Capot (250) promises every trick.{0}{1}{2}', cfg.generale ? translate(' Générale (500) promises every trick taken by the bidder alone.') : '', cfg.sansAtout ? translate(' Sans atout means no trumps.') : '', cfg.toutAtout ? translate(' Tout atout makes every suit trump.') : '')}</span>
        <span>{translate('An opponent can say Coinche to double the stakes. The bidding team can answer Surcoinche to double them again. After a Coinche, nobody can bid higher.')}</span>
        <span>{translate('Bidding ends after three passes in a row following a bid. If all four players pass, the cards are dealt again by the next player.')}</span>
      </Section>
      <Section title={translate('Card values')}>
        <span>{translate('In trumps: Jack 20, 9 14, Ace 11, 10 10, King 4, Queen 3, 8 and 7 nothing. The Jack is the highest trump, then the 9.')}</span>
        <span>{translate('Other suits: Ace 11, 10 10, King 4, Queen 3, Jack 2, 9, 8 and 7 nothing. The Ace is highest, then the 10.')}</span>
        <span>{translate('The last trick is worth 10 more, so a hand is worth 162 points in all.')}</span>
      </Section>
      <Section title={translate('Playing')}>
        <span>{translate("The player to the dealer's right leads the first trick. You must follow the suit that was led. If you cannot, you must play a trump, and you must beat a trump already on the table when you can.")}</span>
        <span>{cfg.partnerTrump ? translate('You must trump even when your partner is winning the trick.') : translate('When your partner is winning the trick, you can play any card instead.')}</span>
        <span>When trumps are led, you must play a higher trump if you have one. The winner of a trick leads the next one. Cards you cannot play are dimmed; tap one to see why.</span>
      </Section>
      <Section title={translate('Belote and Rebelote')}>
        <span>{`Holding the King and Queen of trumps is worth 20 points. Say Belote when you play the first one and Rebelote with the second; the game says it for you.${cfg.beloteCounts ? translate(' These 20 points count toward the contract.') : translate(' These 20 points are scored but do not count toward the contract.')}`}</span>
      </Section>
      <Section title={translate('Scoring')}>
        <span>{translate('The bidding team makes its contract when its card points reach the bid. Capot needs every trick.')}</span>
        {cfg.scoring === 'made' ? (
          <span>{translate('Points made: when the contract is made, the bidding team scores the bid plus the card points it took, and the other team scores the card points it took. With a Coinche, the bidding team scores the bid times two (or four) plus 160, and the other team scores nothing.')}</span>
        ) : (
          <span>{translate('Contract only: when the contract is made, the bidding team scores just the bid, times two after a Coinche or four after a Surcoinche, and the other team scores nothing.')}</span>
        )}
        <span>{translate('When the contract is not made, the other team scores 160 plus the bid, with the same multiplier. A team that takes every trick without bidding Capot scores 250 instead of its card points. Belote points always go to the team that holds them.')}</span>
      </Section>
      <Section title={translate('Leaving and coming back')}>
        <span>{translate('Leave from the game menu, or close the activity, and a bot plays your cards until you take your seat back.')}</span>
        <span>{translate('If your tab closes or your connection drops, nobody can open your cards. The table waits a few seconds, then deals the hand again with a bot in your seat. Rejoin from the same browser to take it back.')}</span>
      </Section>
      <Section title={translate('Nobody can peek')}>
        <span>{translate("Every player's browser locks and shuffles the deck. A card only opens on its owner's screen, and a played card is opened for everyone with a proof that it is the real card. Bots are played by one player's browser, and the next player in line keeps a copy to take over, so those two could see the bots' cards. Once a hand is over, every browser checks that each card played followed the rules.")}</span>
      </Section>
    </Sheet>
  );
}
