import { fontName } from '@stage-labs/kit/tokens';
import { Field, Segmented, Sheet, useLook } from '../president/parts';
import { HAND_CHOICES, TARGET_CHOICES } from './rules';
import { TIMER_CHOICES, type TableSettings } from './state';

const ON_OFF = [
  { value: 'on', label: 'On' },
  { value: 'off', label: 'Off' },
] as const;

type Length = 'p1000' | 'p2000' | 'hands';

export function settingsLine(cfg: TableSettings): string {
  return [
    cfg.goal === 'points' ? `First to ${cfg.target}` : `${cfg.hands} hands`,
    cfg.sansAtout ? 'Sans atout' : null,
    cfg.toutAtout ? 'Tout atout' : null,
    cfg.generale ? 'Générale' : null,
    cfg.scoring === 'bid' ? 'Contract only' : null,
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
    <Sheet title="Game settings" onClose={onClose}>
      {!editable ? <span style={{ fontFamily: fontName.sans, fontSize: 14, color: look.sub }}>Take a seat to change the settings. Changes apply to the next game.</span> : null}
      <Field label="Game length">
        <Segmented
          label="Game length"
          options={[
            { value: 'p1000', label: `${TARGET_CHOICES[0]} points` },
            { value: 'p2000', label: `${TARGET_CHOICES[1]} points` },
            { value: 'hands', label: 'Number of hands' },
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
            label="Hands"
            options={HAND_CHOICES.map((value) => ({ value, label: `${value} hands` }))}
            value={cfg.hands}
            disabled={!editable}
            onChange={(value) => {
              onSet('hands', value);
            }}
          />
        ) : null}
      </Field>
      <Field label="Scoring" hint="Points made: when the contract is made, each team also scores the card points it took. Contract only: the bidding team scores just its contract, and the other team scores nothing.">
        <Segmented
          label="Scoring"
          options={[
            { value: 'made', label: 'Points made' },
            { value: 'bid', label: 'Contract only' },
          ]}
          value={cfg.scoring}
          disabled={!editable}
          onChange={(value) => {
            onSet('scoring', value);
          }}
        />
      </Field>
      {flag('sansAtout', 'Sans atout', 'Allow bids with no trumps. Aces are worth 19 and there is no Belote.')}
      {flag('toutAtout', 'Tout atout', 'Allow bids where every suit is trump. Jacks are worth 14 and nines 9.')}
      {flag('generale', 'Générale', 'Allow a 500 point bid where the bidder alone takes every trick and leads the first one.')}
      {flag('beloteCounts', 'Belote helps the contract', 'When on, the 20 points of Belote count toward making the contract. They are always scored either way.')}
      <Field label="Trumping when your partner wins" hint="When your partner is winning the trick and you cannot follow suit, you can play any card, or you must still trump.">
        <Segmented
          label="Trumping when your partner wins"
          options={[
            { value: 'free', label: 'Play any card' },
            { value: 'must', label: 'Must trump' },
          ]}
          value={cfg.partnerTrump ? 'must' : 'free'}
          disabled={!editable}
          onChange={(value) => {
            onSet('partnerTrump', value === 'must');
          }}
        />
      </Field>
      <Field label="Dealing" hint="Cards go out in packets around the table.">
        <Segmented
          label="Dealing"
          options={[
            { value: '332', label: '3, 3 then 2' },
            { value: '323', label: '3, 2 then 3' },
          ]}
          value={cfg.deal}
          disabled={!editable}
          onChange={(value) => {
            onSet('deal', value);
          }}
        />
      </Field>
      <Field label="Turn timer" hint="When the time runs out, the game passes for you, or plays a card for you.">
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

export function RulesSheet({ cfg, onClose }: { cfg: TableSettings; onClose: () => void }): React.ReactElement {
  return (
    <Sheet title="How to play La Coinche" onClose={onClose}>
      <Section title="Teams and cards">
        <span>Four players in two teams. Your partner sits across from you. Bots fill the empty seats. The 32 card deck runs from 7 to Ace, and each player gets 8 cards, dealt in packets.</span>
        <span>{cfg.goal === 'points' ? `The first team to reach ${cfg.target} points wins.` : `After ${cfg.hands} hands, the team with more points wins.`}</span>
      </Section>
      <Section title="Bidding">
        <span>Starting to the dealer's right, each player bids a number of points their team promises to make, from 80 to 160 in steps of 10, and picks a trump suit, or passes. Each bid must be higher than the last one.</span>
        <span>{`Capot (250) promises every trick.${cfg.generale ? ' Générale (500) promises every trick taken by the bidder alone.' : ''}${cfg.sansAtout ? ' Sans atout means no trumps.' : ''}${cfg.toutAtout ? ' Tout atout makes every suit trump.' : ''}`}</span>
        <span>An opponent can say Coinche to double the stakes. The bidding team can answer Surcoinche to double them again. After a Coinche, nobody can bid higher.</span>
        <span>Bidding ends after three passes in a row following a bid. If all four players pass, the cards are dealt again by the next player.</span>
      </Section>
      <Section title="Card values">
        <span>In trumps: Jack 20, 9 14, Ace 11, 10 10, King 4, Queen 3, 8 and 7 nothing. The Jack is the highest trump, then the 9.</span>
        <span>Other suits: Ace 11, 10 10, King 4, Queen 3, Jack 2, 9, 8 and 7 nothing. The Ace is highest, then the 10.</span>
        <span>The last trick is worth 10 more, so a hand is worth 162 points in all.</span>
      </Section>
      <Section title="Playing">
        <span>The player to the dealer's right leads the first trick. You must follow the suit that was led. If you cannot, you must play a trump, and you must beat a trump already on the table when you can.</span>
        <span>{cfg.partnerTrump ? 'You must trump even when your partner is winning the trick.' : 'When your partner is winning the trick, you can play any card instead.'}</span>
        <span>When trumps are led, you must play a higher trump if you have one. The winner of a trick leads the next one. Cards you cannot play are dimmed; tap one to see why.</span>
      </Section>
      <Section title="Belote and Rebelote">
        <span>{`Holding the King and Queen of trumps is worth 20 points. Say Belote when you play the first one and Rebelote with the second; the game says it for you.${cfg.beloteCounts ? ' These 20 points count toward the contract.' : ' These 20 points are scored but do not count toward the contract.'}`}</span>
      </Section>
      <Section title="Scoring">
        <span>The bidding team makes its contract when its card points reach the bid. Capot needs every trick.</span>
        {cfg.scoring === 'made' ? (
          <span>Points made: when the contract is made, the bidding team scores the bid plus the card points it took, and the other team scores the card points it took. With a Coinche, the bidding team scores the bid times two (or four) plus 160, and the other team scores nothing.</span>
        ) : (
          <span>Contract only: when the contract is made, the bidding team scores just the bid, times two after a Coinche or four after a Surcoinche, and the other team scores nothing.</span>
        )}
        <span>When the contract is not made, the other team scores 160 plus the bid, with the same multiplier. A team that takes every trick without bidding Capot scores 250 instead of its card points. Belote points always go to the team that holds them.</span>
      </Section>
      <Section title="Leaving and coming back">
        <span>Leave from the game menu, or close the activity, and a bot plays your cards until you take your seat back.</span>
        <span>If your tab closes or your connection drops, nobody can open your cards. The table waits a few seconds, then deals the hand again with a bot in your seat. Rejoin from the same browser to take it back.</span>
      </Section>
      <Section title="Nobody can peek">
        <span>Every player's browser locks and shuffles the deck. A card only opens on its owner's screen, and a played card is opened for everyone with a proof that it is the real card. Bots are played by one player's browser, and the next player in line keeps a copy to take over, so those two could see the bots' cards. Once a hand is over, every browser checks that each card played followed the rules.</span>
      </Section>
    </Sheet>
  );
}
