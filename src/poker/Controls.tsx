import { translate, useLanguage } from '../language';
import { withAlpha } from '@stage-labs/kit/badge';
import { Button } from '@stage-labs/kit/react-native/button';
import { useKitPalette } from '@stage-labs/kit/react-native/theme-context';
import { fontName } from '@stage-labs/kit/tokens';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ActKind, Options } from './rules';
import { formatChips } from './state';
import type { Clock, PreAction } from './usePokerTable';

const PRESETS = [
  { label: 'Min', fraction: 0 },
  { label: '½ Pot', fraction: 0.5 },
  { label: '¾ Pot', fraction: 0.75 },
  { label: 'Pot', fraction: 1 },
  { label: 'All-in', fraction: -1 },
] as const;
const ARROWS = new Set(['arrowright', 'arrowup', 'arrowleft', 'arrowdown']);

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT') return true;
  return target instanceof HTMLInputElement && !['range', 'checkbox', 'radio', 'button'].includes(target.type);
}

function useTableKeys(handler: (key: string, event: KeyboardEvent) => boolean): void {
  const latest = useRef(handler);
  useLayoutEffect(() => {
    latest.current = handler;
  });
  useEffect(() => {
    const handle = (event: KeyboardEvent): void => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const key = event.key.toLowerCase();
      if (event.repeat && !ARROWS.has(key)) return;
      const amountField = event.target instanceof HTMLInputElement && event.target.dataset.pokerAmount === '1';
      if (amountField ? !ARROWS.has(key) : isTyping(event.target)) return;
      if (!latest.current(key, event)) return;
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener('keydown', handle, true);
    return () => {
      window.removeEventListener('keydown', handle, true);
    };
  }, []);
}

export function presetAmount(options: Options, currentBet: number, fraction: number): number {
  if (fraction < 0) return options.maxTo;
  if (fraction === 0) return options.minTo;
  const target = Math.round(currentBet + fraction * options.potAfterCall);
  return Math.max(options.minTo, Math.min(options.maxTo, target));
}

export interface ActionPanelProps {
  options: Options;
  currentBet: number;
  bigBlind: number;
  compact: boolean;
  column: boolean;
  secondsLeft: number | null;
  clock: Clock | null;
  now: number;
  onAct: (kind: ActKind, amount?: number) => void;
}

function TimeBar({ clock, now }: { clock: Clock; now: number }): React.ReactElement | null {
  const elapsed = (now - clock.start) / 1000;
  const inBank = elapsed >= clock.timer;
  if (inBank && clock.bank <= 0) return null;
  const duration = inBank ? clock.bank : clock.timer;
  const offset = inBank ? elapsed - clock.timer : elapsed;
  return (
    <div aria-hidden style={{ position: 'absolute', left: 18, right: 18, top: 0, height: 3, borderRadius: 999, overflow: 'hidden' }}>
      <div
        key={`${clock.start}-${inBank ? 'bank' : 'main'}`}
        style={{
          width: '100%',
          height: '100%',
          transformOrigin: 'left center',
          backgroundColor: inBank ? '#4cc9f0' : '#45d483',
          animation: inBank
            ? `pk-bar ${duration}s linear ${-offset}s both`
            : `pk-bar ${duration}s linear ${-offset}s both, pk-bar-color ${duration}s linear ${-offset}s both`,
        }}
      />
    </div>
  );
}

export function ActionPanel({ options, currentBet, bigBlind, compact, column, secondsLeft, clock, now, onAct }: ActionPanelProps): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  const [amount, setAmount] = useState(options.minTo);
  const [preset, setPreset] = useState<string | null>('Min');
  const [draft, setDraft] = useState<string | null>(null);
  const [confirmFold, setConfirmFold] = useState(false);
  const clamped = Math.max(options.minTo, Math.min(options.maxTo, amount));
  const allIn = clamped >= options.maxTo;
  const raiseLabel = allIn ? translate('All-in {0}', formatChips(options.maxTo)) : currentBet === 0 ? translate('Bet {0}', formatChips(clamped)) : translate('Raise to {0}', formatChips(clamped));
  const callLabel = options.callAllIn ? translate('All-in {0}', formatChips(options.toCall)) : options.canCheck ? translate('Check') : translate('Call {0}', formatChips(options.toCall));
  const foldLabel = confirmFold ? translate('Fold anyway?') : translate('Fold');
  const step = Math.max(1, bigBlind);
  const size = compact || column ? 'md' : 'lg';

  useEffect(() => {
    if (!confirmFold) return;
    const timer = setTimeout(() => {
      setConfirmFold(false);
    }, 2200);
    return () => {
      clearTimeout(timer);
    };
  }, [confirmFold]);

  const fold = (): void => {
    if (options.canCheck && !confirmFold) setConfirmFold(true);
    else onAct('f');
  };

  useTableKeys((key, event) => {
    if (key === 'f') fold();
    else if (key === 'c' || key === 'k') onAct(options.canCheck ? 'x' : 'c');
    else if ((key === 'r' || key === 'b') && options.canRaise) onAct('r', clamped);
    else if (key === 'a' && options.canRaise) {
      setDraft(null);
      setPreset('All-in');
      setAmount(options.maxTo);
    } else if (ARROWS.has(key) && options.canRaise) {
      const delta = (key === 'arrowright' || key === 'arrowup' ? 1 : -1) * step * (event.shiftKey ? 10 : 1);
      setDraft(null);
      setPreset(null);
      setAmount((value) => Math.max(options.minTo, Math.min(options.maxTo, Math.max(options.minTo, Math.min(options.maxTo, value)) + delta)));
    } else return false;
    return true;
  });

  const chipButton = (label: string, active: boolean, onPress: () => void): React.ReactElement => (
    <button
      key={label}
      type="button"
      aria-pressed={active}
      onClick={onPress}
      style={{
        flex: column ? undefined : 1,
        minWidth: 0,
        height: compact || column ? 28 : 30,
        padding: '0 6px',
        borderRadius: 999,
        border: 'none',
        cursor: 'pointer',
        backgroundColor: active ? palette.link : withAlpha(palette.link, 0.08),
        color: active ? palette.bg : palette.link,
        fontFamily: fontName.sans,
        fontSize: 13,
        whiteSpace: 'nowrap',
      }}
    >
      {label}
    </button>
  );

  const presets = PRESETS.map((choice) => {
    const value = presetAmount(options, currentBet, choice.fraction);
    return chipButton(translate(choice.label), preset === choice.label && value === clamped, () => {
      setDraft(null);
      setPreset(choice.label);
      setAmount(value);
    });
  });

  const foldButton = (
    <Button
      size={size}
      variant="soft"
      color="danger"
      pill
      style={{ flex: 1 }}
      label={foldLabel}
      accessibility={{ label: foldLabel }}
      onPress={fold}
    />
  );
  const callButton = (
    <Button
      size={size}
      variant="primary"
      pill
      style={{ flex: 1 }}
      label={callLabel}
      accessibility={{ label: callLabel }}
      onPress={() => {
        onAct(options.canCheck ? 'x' : 'c');
      }}
    />
  );
  const raiseButton = options.canRaise ? (
    <Button
      size={size}
      variant="solid"
      color={allIn ? 'danger' : 'warning'}
      pill
      style={column ? { alignSelf: 'stretch' } : { flex: 1.25 }}
      label={raiseLabel}
      accessibility={{ label: raiseLabel }}
      onPress={() => {
        onAct('r', clamped);
      }}
    />
  ) : null;

  return (
    <div
      role="group"
      aria-label={translate('Your action')}
      style={{
        position: 'relative',
        width: '100%',
        boxSizing: 'border-box',
        padding: compact || column ? 10 : 12,
        borderRadius: 18,
        backgroundColor: palette.bg,
        border: `1px solid ${palette.border}`,
        display: 'flex',
        flexDirection: 'column',
        gap: column ? 8 : compact ? 8 : 10,
      }}
    >
      {clock ? <TimeBar clock={clock} now={now} /> : null}
      {options.canRaise ? (
        <>
          <div style={column ? { display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 6 } : { display: 'flex', gap: 6 }}>
            {column
              ? presets.map((element, index) => (
                  <div key={PRESETS[index]?.label} style={{ gridColumn: index < 3 ? 'span 2' : 'span 3', display: 'flex', flexDirection: 'column' }}>
                    {element}
                  </div>
                ))
              : presets}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: column ? 8 : 10 }}>
            <input
              type="range"
              className="pk-range"
              aria-label={translate('Bet amount')}
              min={options.minTo}
              max={options.maxTo}
              step={1}
              value={clamped}
              onChange={(event) => {
                setDraft(null);
                setPreset(null);
                setAmount(Number(event.target.value));
              }}
              style={{
                flex: 1,
                minWidth: 0,
                ['--pk-fill' as string]: `${((clamped - options.minTo) / Math.max(1, options.maxTo - options.minTo)) * 100}%`,
                ['--pk-track' as string]: withAlpha(palette.link, 0.14),
                ['--pk-thumb' as string]: palette.link,
              }}
            />
            <input
              type="text"
              inputMode="numeric"
              data-poker-amount="1"
              aria-label={translate('Exact amount')}
              value={draft ?? String(clamped)}
              onChange={(event) => {
                const digits = event.target.value.replace(/[^0-9]/g, '');
                setDraft(digits);
                setPreset(null);
                if (digits) setAmount(Number(digits));
              }}
              onBlur={() => {
                setDraft(null);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  event.stopPropagation();
                  onAct('r', clamped);
                }
              }}
              style={{
                width: column ? 64 : 92,
                height: compact || column ? 32 : 36,
                boxSizing: 'border-box',
                padding: '0 10px',
                borderRadius: 999,
                border: 'none',
                outline: 'none',
                backgroundColor: palette.inputBg,
                color: palette.link,
                fontFamily: fontName.head,
                fontSize: 16,
                textAlign: 'center',
              }}
            />
          </div>
        </>
      ) : null}
      {column ? (
        <>
          <div style={{ display: 'flex', gap: 8 }}>
            {foldButton}
            {callButton}
          </div>
          {raiseButton}
        </>
      ) : (
        <div style={{ display: 'flex', gap: 8 }}>
          {foldButton}
          {callButton}
          {raiseButton}
        </div>
      )}
      {secondsLeft !== null && secondsLeft <= 10 ? (
        <div
          role="timer"
          aria-label={translate('{0} seconds left', secondsLeft)}
          style={{
            position: 'absolute',
            top: 0,
            left: '50%',
            transform: 'translate(-50%, -50%)',
            padding: '0 10px',
            borderRadius: 999,
            border: `1px solid ${palette.border}`,
            backgroundColor: palette.bg,
            fontFamily: fontName.head,
            fontSize: 12,
            lineHeight: '20px',
            whiteSpace: 'nowrap',
            color: secondsLeft <= 5 ? '#e5484d' : palette.sub,
          }}
        >
          {translate('{0}s left', secondsLeft)}
        </div>
      ) : null}
    </div>
  );
}

export interface PreActionsProps {
  toCall: number;
  value: PreAction;
  amount: number;
  compact: boolean;
  column: boolean;
  onChange: (action: PreAction, amount?: number) => void;
}

export function PreActions({ toCall, value, amount, compact, column, onChange }: PreActionsProps): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  const choices: { action: Exclude<PreAction, null>; label: string; amount?: number }[] = [
    { action: 'checkFold', label: toCall > 0 ? translate('Fold') : translate('Check/Fold') },
    toCall > 0 ? { action: 'call', label: translate('Call {0}', formatChips(toCall)), amount: toCall } : { action: 'check', label: translate('Check') },
    { action: 'callAny', label: translate('Call any') },
  ];
  const isOn = (choice: (typeof choices)[number]): boolean => value === choice.action && (choice.action !== 'call' || amount === choice.amount);
  const toggle = (choice: (typeof choices)[number] | undefined): void => {
    if (choice) onChange(isOn(choice) ? null : choice.action, choice.amount);
  };

  useTableKeys((key) => {
    if (key === 'f') toggle(choices[0]);
    else if (key === 'c' || key === 'k') toggle(choices[1]);
    else return false;
    return true;
  });

  return (
    <div
      role="group"
      aria-label={translate('Act in advance')}
      style={{
        width: '100%',
        boxSizing: 'border-box',
        padding: compact || column ? 8 : 10,
        borderRadius: 18,
        backgroundColor: palette.bg,
        border: `1px solid ${palette.border}`,
        display: 'flex',
        flexDirection: column ? 'column' : 'row',
        gap: 6,
      }}
    >
      {choices.map((choice) => {
        const active = isOn(choice);
        return (
          <button
            key={choice.action}
            type="button"
            role="checkbox"
            aria-checked={active}
            onClick={() => {
              toggle(choice);
            }}
            style={{
              flex: column ? undefined : 1,
              minWidth: 0,
              height: column ? 36 : 40,
              display: 'flex',
              alignItems: 'center',
              justifyContent: column ? 'flex-start' : 'center',
              gap: compact ? 6 : 8,
              padding: column ? '0 12px' : compact ? '0 6px' : '0 8px',
              borderRadius: 999,
              border: 'none',
              cursor: 'pointer',
              backgroundColor: active ? withAlpha(palette.link, 0.16) : withAlpha(palette.link, 0.06),
              color: palette.link,
              fontFamily: fontName.sans,
              fontSize: compact ? 13 : 14,
              whiteSpace: 'nowrap',
            }}
          >
            <span
              aria-hidden
              style={{
                width: 16,
                height: 16,
                flex: 'none',
                borderRadius: 5,
                boxSizing: 'border-box',
                border: active ? 'none' : `2px solid ${withAlpha(palette.link, 0.35)}`,
                backgroundColor: active ? palette.link : 'transparent',
                color: palette.bg,
                fontSize: 12,
                lineHeight: '16px',
                textAlign: 'center',
              }}
            >
              {active ? '✓' : ''}
            </span>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{choice.label}</span>
          </button>
        );
      })}
    </div>
  );
}
