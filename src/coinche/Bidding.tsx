import { translate, useLanguage } from '../language';
import { withAlpha } from '@stage-labs/kit/badge';
import { fontName } from '@stage-labs/kit/tokens';
import { useState } from 'react';
import { useLook } from '../president/parts';
import { SIDE_ROOM, type Layout } from './layout';
import { TRUMP_NAMES, TrumpMark } from './parts';
import { bidLabel, bidValues, trumpChoices, type Trump } from './rules';
import type { CoincheTable } from './useTable';

function Chip({ label, selected, disabled, height, onPress, children }: { label: string; selected: boolean; disabled: boolean; height: number; onPress: () => void; children: React.ReactNode }): React.ReactElement {
  const look = useLook();
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      aria-label={label}
      disabled={disabled}
      className="pr-press co-chip"
      onClick={onPress}
      style={{
        height,
        minWidth: 0,
        padding: '0 6px',
        borderRadius: 10,
        border: 'none',
        backgroundColor: selected ? look.text : withAlpha(look.text, 0.07),
        color: selected ? look.bg : look.text,
        fontFamily: fontName.head,
        fontSize: height < 32 ? 13 : 15,
        cursor: disabled ? 'default' : 'pointer',
        opacity: disabled ? 0.3 : 1,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        whiteSpace: 'nowrap',
      }}
    >
      {children}
    </button>
  );
}

function Action({ label, tone, disabled, height, onPress, children }: { label: string; tone: 'gold' | 'plain' | 'red'; disabled: boolean; height: number; onPress: () => void; children?: React.ReactNode }): React.ReactElement {
  const look = useLook();
  const colors = tone === 'gold' ? { bg: '#f2c14e', fg: '#2a1d00' } : tone === 'red' ? { bg: '#e5484d', fg: '#ffffff' } : { bg: withAlpha(look.text, 0.08), fg: look.text };
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      className="pr-press"
      onClick={onPress}
      style={{ height, flex: 1, minWidth: 0, padding: '0 10px', borderRadius: 999, border: 'none', backgroundColor: colors.bg, color: colors.fg, fontFamily: fontName.head, fontSize: height < 34 ? 14 : 15, cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.35 : 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4, whiteSpace: 'nowrap' }}
    >
      {children ?? label}
    </button>
  );
}

export function BidBox({ t, layout }: { t: CoincheTable; layout: Layout }): React.ReactElement | null {
  useLanguage();
  const look = useLook();
  const options = t.options;
  const cfg = t.game?.cfg;
  const [points, setPoints] = useState<number | null>(options?.bids[0] ?? null);
  const [trump, setTrump] = useState<Trump | null>(null);
  if (!options || !cfg || !t.g) return null;
  const values = bidValues(cfg);
  const trumps = trumpChoices(cfg);
  const side = layout.controlsSide;
  const compact = side || layout.short || layout.narrow;
  const chip = side ? 30 : compact ? 32 : 36;
  const columns = side ? 5 : 6;
  const coinched = (t.g.contract?.coinche ?? 0) > 0;
  const canBid = points !== null && trump !== null && options.bids.includes(points) && options.trumps.includes(trump);
  const width = side ? SIDE_ROOM - 12 : Math.min(layout.width - 16, compact ? 360 : 380);
  const place: React.CSSProperties = side
    ? { right: 6, bottom: 6 }
    : { left: layout.handCenter, bottom: layout.height - layout.controlsY - 18, transform: 'translateX(-50%)' };
  return (
    <div style={{ position: 'absolute', ...place, width, zIndex: 32 }}>
      <section
        role="dialog"
        aria-label={translate('Your bid')}
        className="pr-rise"
        style={{ width, boxSizing: 'border-box', padding: compact ? 10 : 14, borderRadius: 18, backgroundColor: look.bg, border: `1px solid ${look.border}`, display: 'flex', flexDirection: 'column', gap: compact ? 8 : 10 }}
      >
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
          <span style={{ fontFamily: fontName.head, fontSize: compact ? 15 : 17, color: look.text }}>{translate('Your bid')}</span>
          <span style={{ fontFamily: fontName.sans, fontSize: 13, color: look.sub, whiteSpace: 'nowrap' }}>{coinched ? translate('Bidding is closed') : t.g.contract ? translate('Beat {0}', bidLabel(t.g.contract.points)) : translate('Open the bidding')}</span>
        </div>
        <div role="radiogroup" aria-label={translate('Points')} style={{ display: 'grid', gridTemplateColumns: `repeat(${columns}, 1fr)`, gap: 5 }}>
          {values.map((value) => {
            const legal = options.bids.includes(value);
            return (
                <Chip
                  key={value}
                  label={value === 250 || value === 500 ? translate('{0}, all the tricks{1}', bidLabel(value), value === 500 ? translate(' by the bidder alone') : '') : translate('{0} points', value)}
                  selected={points === value && legal}
                  disabled={!legal}
                  height={chip}
                  onPress={() => {
                    setPoints(value);
                  }}
                >
                  {value === 500 ? (compact ? 'Gén.' : 'Générale') : bidLabel(value)}
                </Chip>
            );
          })}
        </div>
        <div role="radiogroup" aria-label={translate('Trump')} style={{ display: 'grid', gridTemplateColumns: `repeat(${trumps.length}, 1fr)`, gap: 5 }}>
          {trumps.map((item) => (
            <Chip
              key={item}
              label={TRUMP_NAMES[item]}
              selected={trump === item}
              disabled={!options.trumps.includes(item)}
              height={chip}
              onPress={() => {
                setTrump(item);
              }}
            >
              <span style={{ display: 'inline-flex', padding: 3, borderRadius: 6, backgroundColor: trump === item && (item !== 'none' && item !== 'all') ? '#fbf9f3' : 'transparent' }}>
                <TrumpMark trump={item} size={compact ? 18 : 20} light={look.dark && trump !== item} />
              </span>
            </Chip>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <Action
            label={translate('Pass')}
            tone="plain"
            disabled={!options.pass}
            height={chip}
            onPress={() => {
              t.call('pass');
            }}
          />
          {coinched ? (
            <Action
              label={translate('Surcoinche')}
              tone="red"
              disabled={!options.surcoinche}
              height={chip}
              onPress={() => {
                t.call('surcoinche');
              }}
            />
          ) : (
            <Action
              label={translate('Coinche')}
              tone="red"
              disabled={!options.coinche}
              height={chip}
              onPress={() => {
                t.call('coinche');
              }}
            />
          )}
          <div style={{ flex: 1.4, minWidth: 0, display: 'flex' }}>
            <Action
              label={canBid && points !== null && trump !== null ? translate('Bid {0} {1}', bidLabel(points), TRUMP_NAMES[trump].toLowerCase()) : translate('Bid')}
              tone="gold"
              disabled={!canBid}
              height={chip}
              onPress={() => {
                if (canBid && points !== null && trump !== null) t.call('bid', points, trump);
              }}
            >
              {canBid && points !== null && trump !== null ? (
                <>
                  {translate('Bid {0}', bidLabel(points))}
                  <TrumpMark trump={trump} size={16} />
                </>
              ) : (
                side ? translate('Bid') : trump === null ? translate('Pick a trump') : translate('Pick points')
              )}
            </Action>
          </div>
        </div>
      </section>
    </div>
  );
}
