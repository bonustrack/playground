import { translate, useLanguage } from '../language';
import { IconCrossSmall } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCrossSmall';
import { withAlpha } from '@stage-labs/kit/badge';
import { Button } from '@stage-labs/kit/react-native/button';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { Text } from '@stage-labs/kit/react-native/text';
import { useKitPalette } from '@stage-labs/kit/react-native/theme-context';
import { fontName } from '@stage-labs/kit/tokens';
import { useEffect, useState } from 'react';
import { Avatar } from '../components/Avatar';
import { Select } from '../components/Select';
import { ICON_SIZE } from '../ui';
import { cardName, handPhrase, rankLabel, suitOf } from './cards';
import { suitColor } from './cardArt';
import { formatChips, type Summary, type TableConfig } from './state';

const SUIT_SYMBOL = { spades: '♠', hearts: '♥', diamonds: '♦', clubs: '♣' } as const;
const STREETS = ['Preflop', 'Flop', 'Turn', 'River'];
const ABORTS: Record<string, string> = {
  get left() { return translate('Cancelled because a player left. Every chip went back.'); },
  get stuck() { return translate('Cancelled because a player stopped responding. Every chip went back.'); },
  get card() { return translate('Cancelled because a card could not be unlocked. Every chip went back.'); },
};

export interface SheetProps {
  title: string;
  side: 'right' | 'center' | 'bottom';
  onClose: () => void;
  children: React.ReactNode;
  width?: number;
}

export function Sheet({ title, side, onClose, children, width = 380 }: SheetProps): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  useEffect(() => {
    const escape = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', escape);
    return () => {
      window.removeEventListener('keydown', escape);
    };
  }, [onClose]);
  const panel: React.CSSProperties =
    side === 'right'
      ? { position: 'absolute', top: 12, right: 12, bottom: 12, width: Math.min(width, 420) }
      : side === 'bottom'
        ? { position: 'absolute', left: 8, right: 8, bottom: 8, maxHeight: '78%' }
        : { position: 'relative', width: `min(${width}px, calc(100% - 32px))`, maxHeight: 'calc(100% - 48px)' };
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 40,
        display: side === 'center' ? 'flex' : 'block',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'rgba(0,0,0,0.38)',
      }}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-label={title}
        className="pk-sheet"
        style={{
          ...panel,
          boxSizing: 'border-box',
          display: 'flex',
          flexDirection: 'column',
          borderRadius: 20,
          backgroundColor: palette.bg,
          border: `1px solid ${palette.border}`,
          overflow: 'hidden',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', padding: '12px 10px 8px 18px', gap: 8, flex: 'none' }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <Text text={title} size="sm" fontWeight="semibold" color="link" />
          </div>
          <Button size="sm" variant="ghost" color="secondary" uniform pill accessibility={{ label: translate('Close') }} onPress={onClose}>
            <Glyph icon={IconCrossSmall} size={ICON_SIZE} color={palette.sub} />
          </Button>
        </div>
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '0 18px 18px' }}>{children}</div>
      </div>
    </div>
  );
}

export function MiniCard({ card, fourColor }: { card: number; fourColor: boolean }): React.ReactElement {
  const suit = suitOf(card);
  return (
    <span
      role="img"
      aria-label={cardName(card)}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        minWidth: 30,
        height: 24,
        padding: '0 4px',
        boxSizing: 'border-box',
        borderRadius: 6,
        backgroundColor: '#ffffff',
        border: '1px solid #d9d3c6',
        color: suitColor(suit, fourColor),
        fontFamily: fontName.head,
        fontSize: 14,
        lineHeight: '24px',
        whiteSpace: 'nowrap',
      }}
    >
      {`${rankLabel(card)}${SUIT_SYMBOL[suit]}`}
    </span>
  );
}

function verb(kind: string, amount: number): string {
  switch (kind) {
    case 'sb':
      return translate('posts the small blind {0}', formatChips(amount));
    case 'bb':
      return translate('posts the big blind {0}', formatChips(amount));
    case 'ante':
      return translate('posts an ante {0}', formatChips(amount));
    case 'x':
      return 'checks';
    case 'c':
      return translate('calls {0}', formatChips(amount));
    case 'bet':
      return translate('bets {0}', formatChips(amount));
    case 'r':
      return translate('raises to {0}', formatChips(amount));
    case 'allin':
      return translate('goes all-in for {0}', formatChips(amount));
    case 'f':
      return 'folds';
    default:
      return kind;
  }
}

export interface PotLine {
  winners: number[];
  amount: number;
  hand: string;
  returned: boolean;
}

export function potLines(pots: readonly { amount: number; winners: number[]; hand: string; uncalled: boolean }[], uncontested: boolean): PotLine[] {
  const lines: PotLine[] = [];
  for (const pot of pots) {
    const returned = pot.uncalled && !uncontested;
    const same = lines.find((line) => line.returned === returned && line.hand === pot.hand && line.winners.join() === pot.winners.join());
    if (same) same.amount += pot.amount;
    else lines.push({ winners: [...pot.winners], amount: pot.amount, hand: pot.hand, returned });
  }
  return lines.sort((a, b) => Number(a.returned) - Number(b.returned));
}

function HandEntry({ hand, fourColor, open, onToggle }: { hand: Summary; fourColor: boolean; open: boolean; onToggle: () => void }): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  const name = (seat: number): string => hand.players.find((player) => player.s === seat)?.nm ?? translate('Someone');
  const contested = hand.players.filter((player) => !player.folded).length > 1;
  const lines = potLines(hand.pots, !contested);
  return (
    <div style={{ padding: '12px 0', borderTop: `1px solid ${palette.border}` }}>
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        style={{ all: 'unset', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 8, width: '100%' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontFamily: fontName.head, fontSize: 15, color: palette.link }}>{translate('Hand {0}', hand.n)}</span>
          <span style={{ fontFamily: fontName.sans, fontSize: 13, color: palette.sub }}>{translate('Blinds {0}/{1}', formatChips(hand.sb), formatChips(hand.bb))}</span>
          <span style={{ flex: 1 }} />
          <span style={{ fontFamily: fontName.sans, fontSize: 13, color: palette.sub }}>{open ? translate('Hide') : translate('Details')}</span>
        </div>
        {hand.board.length > 0 ? (
          <div style={{ display: 'flex', gap: 4 }}>
            {hand.board.map((card) => (
              <MiniCard key={card} card={card} fourColor={fourColor} />
            ))}
          </div>
        ) : null}
        <div style={{ fontFamily: fontName.sans, fontSize: 14, lineHeight: '19px', color: palette.link }}>
          {hand.aborted
            ? (ABORTS[hand.aborted] ?? translate('Cancelled. Every chip went back.'))
            : lines
                .map((line) =>
                  line.returned
                    ? translate('{0} not called went back to {1}', formatChips(line.amount), line.winners.map(name).join(translate(' and ')))
                    : `${line.winners.map(name).join(translate(' and '))} ${line.winners.length > 1 ? translate('split') : translate('won')} ${formatChips(line.amount)}${line.hand ? translate(' with {0}', handPhrase(line.hand)) : ''}`,
                )
                .join('. ')}
        </div>
      </button>
      {open ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 10 }}>
          {hand.players.map((player) => (
            <div key={player.s} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Avatar address={player.av} name={player.nm} color={player.co} size={24} />
              <span
                style={{
                  flex: 1,
                  minWidth: 0,
                  fontFamily: fontName.sans,
                  fontSize: 14,
                  color: palette.link,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {player.nm}
              </span>
              <span style={{ display: 'flex', gap: 3 }}>
                {player.cards.map((card) => (
                  <MiniCard key={card} card={card} fourColor={fourColor} />
                ))}
              </span>
              <span
                style={{
                  minWidth: 56,
                  textAlign: 'right',
                  fontFamily: fontName.head,
                  fontSize: 14,
                  color: player.net > 0 ? '#1f9d57' : player.net < 0 ? '#d6453d' : palette.sub,
                }}
              >
                {player.net > 0 ? `+${formatChips(player.net)}` : player.net < 0 ? `-${formatChips(-player.net)}` : '0'}
              </span>
            </div>
          ))}
          {hand.streets.map((actions, street) =>
            actions.length === 0 ? null : (
              <div key={STREETS[street]} style={{ fontFamily: fontName.sans, fontSize: 13, lineHeight: '18px', color: palette.sub }}>
                <span style={{ color: palette.link }}>{`${STREETS[street]}: `}</span>
                {actions.map((action) => `${name(action.s)} ${verb(action.k, action.v)}`).join(', ')}
              </div>
            ),
          )}
        </div>
      ) : null}
    </div>
  );
}

export function HistorySheet({
  history,
  fourColor,
  side,
  onClose,
}: {
  history: Summary[];
  fourColor: boolean;
  side: 'right' | 'bottom';
  onClose: () => void;
}): React.ReactElement {
  useLanguage();
  const [open, setOpen] = useState<number | null>(history[0]?.n ?? null);
  return (
    <Sheet title={translate('Hand history')} side={side} onClose={onClose}>
      {history.length === 0 ? (
        <div style={{ paddingTop: 8 }}>
          <Text text={translate('Finished hands show up here, with every action and who won.')} size="2xs" color="secondary" />
        </div>
      ) : (
        history.map((hand) => (
          <HandEntry
            key={hand.n}
            hand={hand}
            fourColor={fourColor}
            open={open === hand.n}
            onToggle={() => {
              setOpen((current) => (current === hand.n ? null : hand.n));
            }}
          />
        ))
      )}
    </Sheet>
  );
}

function NumberField({ label, value, disabled, onChange }: { label: string; value: number; disabled: boolean; onChange: (value: number) => void }): React.ReactElement {
  const palette = useKitPalette();
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 1, minWidth: 0 }}>
      <span style={{ fontFamily: fontName.sans, fontSize: 13, color: palette.sub }}>{label}</span>
      <input
        type="text"
        inputMode="numeric"
        disabled={disabled}
        value={String(value)}
        onChange={(event) => {
          onChange(Number(event.target.value.replace(/[^0-9]/g, '') || '0'));
        }}
        style={{
          height: 40,
          boxSizing: 'border-box',
          padding: '0 14px',
          borderRadius: 999,
          border: 'none',
          outline: 'none',
          backgroundColor: palette.inputBg,
          color: palette.link,
          fontFamily: fontName.sans,
          fontSize: 16,
          opacity: disabled ? 0.6 : 1,
        }}
      />
    </label>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }): React.ReactElement {
  const palette = useKitPalette();
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <span style={{ fontFamily: fontName.sans, fontSize: 13, color: palette.sub }}>{label}</span>
      {children}
    </div>
  );
}

function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (value: boolean) => void }): React.ReactElement {
  const palette = useKitPalette();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={value}
      onClick={() => {
        onChange(!value);
      }}
      style={{
        all: 'unset',
        cursor: 'pointer',
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        padding: '6px 0',
        fontFamily: fontName.sans,
        fontSize: 15,
        color: palette.link,
      }}
    >
      <span style={{ flex: 1 }}>{label}</span>
      <span
        aria-hidden
        style={{
          width: 40,
          height: 24,
          borderRadius: 999,
          backgroundColor: value ? '#1f9d57' : withAlpha(palette.link, 0.16),
          position: 'relative',
          transition: 'background-color 160ms ease',
          flex: 'none',
        }}
      >
        <span
          style={{
            position: 'absolute',
            top: 3,
            left: value ? 19 : 3,
            width: 18,
            height: 18,
            borderRadius: 999,
            backgroundColor: '#ffffff',
            transition: 'left 160ms ease',
          }}
        />
      </span>
    </button>
  );
}

export interface SettingsSheetProps {
  config: TableConfig;
  canEdit: boolean;
  fourColor: boolean;
  showOdds: boolean;
  muted: boolean;
  side: 'right' | 'bottom';
  onFourColor: (value: boolean) => void;
  onShowOdds: (value: boolean) => void;
  onMuted: (value: boolean) => void;
  onSave: (config: Omit<TableConfig, 'since' | 'by'>) => void;
  onClose: () => void;
}

export function SettingsSheet({ config, canEdit, fourColor, showOdds, muted, side, onFourColor, onShowOdds, onMuted, onSave, onClose }: SettingsSheetProps): React.ReactElement {
  useLanguage();
  const [draft, setDraft] = useState({ sb: config.sb, bb: config.bb, ante: config.ante, buyIn: config.buyIn, timer: config.timer, bank: config.bank, rise: config.rise });
  const valid = draft.bb >= 2 && draft.sb >= 1 && draft.sb <= draft.bb && draft.ante <= draft.bb;
  const update = (patch: Partial<typeof draft>): void => {
    setDraft((current) => ({ ...current, ...patch }));
  };
  return (
    <Sheet title={translate('Table settings')} side={side} onClose={onClose}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, paddingTop: 4 }}>
        {canEdit ? null : <Text text={translate('Only players at the table can change these. Take a seat to make changes.')} size="2xs" color="secondary" />}
        <div style={{ display: 'flex', gap: 10 }}>
          <NumberField label={translate('Small blind')} value={draft.sb} disabled={!canEdit} onChange={(sb) => update({ sb })} />
          <NumberField label={translate('Big blind')} value={draft.bb} disabled={!canEdit} onChange={(bb) => update({ bb })} />
          <NumberField label={translate('Ante')} value={draft.ante} disabled={!canEdit} onChange={(ante) => update({ ante })} />
        </div>
        <Field label={translate('Buy-in')}>
          <Select
            label={translate('Buy-in')}
            disabled={!canEdit}
            value={String(draft.buyIn)}
            options={[50, 100, 150, 200].map((value) => ({ value: String(value), label: translate('{0} big blinds ({1})', value, formatChips(value * draft.bb)) }))}
            onChange={(value) => update({ buyIn: Number(value) })}
          />
        </Field>
        <Field label={translate('Time to act')}>
          <Select
            label={translate('Time to act')}
            disabled={!canEdit}
            value={String(draft.timer)}
            options={[10, 15, 20, 30, 45, 60].map((value) => ({ value: String(value), label: translate('{0} seconds', value) }))}
            onChange={(value) => update({ timer: Number(value) })}
          />
        </Field>
        <Field label={translate('Time bank')}>
          <Select
            label={translate('Time bank')}
            disabled={!canEdit}
            value={String(draft.bank)}
            options={[0, 15, 30, 60, 120].map((value) => ({ value: String(value), label: value === 0 ? translate('No time bank') : translate('{0} extra seconds', value) }))}
            onChange={(value) => update({ bank: Number(value) })}
          />
        </Field>
        <Field label={translate('Rising blinds')}>
          <Select
            label={translate('Rising blinds')}
            disabled={!canEdit}
            value={String(draft.rise)}
            options={[0, 5, 10, 15, 20, 30].map((value) => ({ value: String(value), label: value === 0 ? translate('Off') : translate('Up every {0} minutes', value) }))}
            onChange={(value) => update({ rise: Number(value) })}
          />
        </Field>
        {canEdit ? (
          <>
            <Button
              size="lg"
              variant="primary"
              pill
              label={translate('Save for the table')}
              disabled={!valid}
              style={{ alignSelf: 'stretch' }}
              onPress={() => {
                onSave(draft);
                onClose();
              }}
            />
            <Text text={translate('Changes start with the next hand.')} size="3xs" color="secondary" />
          </>
        ) : null}
        <div style={{ height: 1, backgroundColor: 'rgba(127,127,127,0.2)' }} />
        <Toggle label={translate('Four-color deck')} value={fourColor} onChange={onFourColor} />
        <Toggle label={translate('Show win chances')} value={showOdds} onChange={onShowOdds} />
        <Toggle label={translate('Sounds')} value={!muted} onChange={(on) => onMuted(!on)} />
        <div style={{ height: 1, backgroundColor: 'rgba(127,127,127,0.2)' }} />
        <Field label={translate('Bots')}>
          <Text
            text={translate('Add a bot from an empty seat or the menu, so you can play alone or fill the table. Easy bots call a lot and rarely raise. Normal bots weigh their hand against the price of a call. Hard bots play their position, bluff now and then and size their bets to the pot. Bots buy back in when they run out of chips.')}
            size="2xs"
            color="secondary"
          />
          <Text
            text={translate("Bots are played by one player's browser, and the next player at the table keeps a copy to take over if that player leaves. Those two browsers could see the bots' cards, but never yours.")}
            size="2xs"
            color="secondary"
          />
        </Field>
        <Text
          text={translate('Keys on your turn: F fold, C check or call, R bet or raise, A all-in, arrows size your bet. Before your turn, F and C tick the boxes.')}
          size="3xs"
          color="secondary"
        />
      </div>
    </Sheet>
  );
}

export interface BuyInSheetProps {
  title: string;
  action: string;
  bigBlind: number;
  min: number;
  max: number;
  initial: number;
  onConfirm: (amount: number) => void;
  onClose: () => void;
}

export function BuyInSheet({ title, action, bigBlind, min, max, initial, onConfirm, onClose }: BuyInSheetProps): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  const [amount, setAmount] = useState(Math.max(min, Math.min(max, initial)));
  const quick = [50, 100, 200].map((blinds) => blinds * bigBlind).filter((value) => value >= min && value <= max);
  return (
    <Sheet title={title} side="center" width={360} onClose={onClose}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14, paddingTop: 4 }}>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontFamily: fontName.head, fontSize: 34, lineHeight: '40px', color: palette.link }}>{formatChips(amount)}</div>
          <div style={{ fontFamily: fontName.sans, fontSize: 14, color: palette.sub }}>{translate('{0} big blinds', Math.round(amount / bigBlind))}</div>
        </div>
        <input
          type="range"
          className="pk-range"
          aria-label={translate('Chips')}
          min={min}
          max={max}
          step={bigBlind}
          value={amount}
          onChange={(event) => {
            setAmount(Number(event.target.value));
          }}
          style={{
            width: '100%',
            ['--pk-fill' as string]: `${((amount - min) / Math.max(1, max - min)) * 100}%`,
            ['--pk-track' as string]: withAlpha(palette.link, 0.14),
            ['--pk-thumb' as string]: palette.link,
          }}
        />
        <div style={{ display: 'flex', gap: 6 }}>
          {quick.map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => {
                setAmount(value);
              }}
              style={{
                flex: 1,
                height: 32,
                borderRadius: 999,
                border: 'none',
                cursor: 'pointer',
                backgroundColor: value === amount ? palette.link : withAlpha(palette.link, 0.08),
                color: value === amount ? palette.bg : palette.link,
                fontFamily: fontName.sans,
                fontSize: 14,
              }}
            >
              {translate('{0} BB', Math.round(value / bigBlind))}
            </button>
          ))}
        </div>
        <Button
          size="lg"
          variant="primary"
          pill
          label={action}
          style={{ alignSelf: 'stretch' }}
          onPress={() => {
            onConfirm(amount);
            onClose();
          }}
        />
      </div>
    </Sheet>
  );
}

export interface ConfirmSheetProps {
  title: string;
  text: string;
  action: string;
  onConfirm: () => void;
  onClose: () => void;
}

export function ConfirmSheet({ title, text, action, onConfirm, onClose }: ConfirmSheetProps): React.ReactElement {
  useLanguage();
  return (
    <Sheet title={title} side="center" width={360} onClose={onClose}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, paddingTop: 2 }}>
        <Text text={text} size="xs" color="secondary" />
        <div style={{ display: 'flex', gap: 8 }}>
          <Button size="lg" variant="soft" color="secondary" pill label={translate('Stay')} style={{ flex: 1 }} onPress={onClose} />
          <Button
            size="lg"
            variant="primary"
            color="danger"
            pill
            label={action}
            style={{ flex: 1 }}
            onPress={() => {
              onConfirm();
              onClose();
            }}
          />
        </div>
      </div>
    </Sheet>
  );
}
