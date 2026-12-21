import { translate, useLanguage } from '../language';
import { IconDotGrid1x3Horizontal } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconDotGrid1x3Horizontal';
import { IconQuestionmarkCircle } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconQuestionmarkCircle';
import { IconSettingsSliderThree } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconSettingsSliderThree';
import { IconVolumeFull } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconVolumeFull';
import { IconVolumeOff } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconVolumeOff';
import { DropdownMenu, DropdownMenuItem } from '@stage-labs/kit/react-native/dropdown-menu';
import { fontName } from '@stage-labs/kit/tokens';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ActivityProps } from '../activities/types';
import { FLAT_MENU } from '../components/Select';
import { useDismiss } from '../components/useDismiss';
import { COURT_ART } from '../poker/cardArt';
import { ACTIVITY_CLOSE_SPACE } from '../ui';
import { PillButton, RoundButton, STYLES, useLook, useSize } from '../president/parts';
import { computeLayout, TOP_BAND } from './layout';
import { Lobby, LobbySkeleton } from './Lobby';
import { COINCHE_STYLES, HERO } from './parts';
import { teamOf } from './rules';
import { RulesSheet, SettingsSheet } from './Sheets';
import { isMuted, playBelote, playBid, playDeal, playFail, playFanfare, playKnock, playPass, playShuffle, playSweep, playThrow, playTurn, setMuted } from './sounds';
import { GameOver, HandSummary, ScoreSheet } from './Summary';
import { ContractChip, ScoreChip, TableView } from './Table';
import { DEAL_STEP_MS, PACKET_PAUSE_MS, useCoinche, type CoincheTable, type LobbySeat } from './useTable';

type SheetKind = 'rules' | 'settings' | 'menu' | 'end' | 'scores' | null;

const SUMMARY_DELAY_MS = 1900;

function useFirstSeen(key: string): number | null {
  const [seen, setSeen] = useState<{ key: string; at: number } | null>(null);
  useEffect(() => {
    if (!key || seen?.key === key) return;
    const timer = setTimeout(() => {
      setSeen({ key, at: Date.now() });
    }, 0);
    return () => {
      clearTimeout(timer);
    };
  }, [key, seen?.key]);
  return seen?.key === key ? seen.at : null;
}

function useSounds(t: CoincheTable): void {
  const previous = useRef<CoincheTable['flow']>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const { flow, mySeat } = t;
  useEffect(() => {
    const prev = previous.current;
    previous.current = flow;
    if (!flow) return;
    const later = (ms: number, run: () => void): void => {
      timers.current.push(setTimeout(run, ms));
    };
    if (!prev || prev.h !== flow.h) {
      if (flow.ph === 'deal') playShuffle();
      return;
    }
    if (prev.st === flow.st) return;
    const g = flow.g;
    const before = prev.g;
    if (prev.ph === 'deal' && flow.ph !== 'deal') {
      const second = flow.g.cfg.deal === '332' ? 12 : 8;
      playDeal(6);
      later(12 * DEAL_STEP_MS + PACKET_PAUSE_MS, () => {
        playDeal(5);
      });
      later((12 + second) * DEAL_STEP_MS + 2 * PACKET_PAUSE_MS, () => {
        playDeal(5);
      });
    }
    if (g.calls.length > before.calls.length) {
      const call = g.calls.at(-1);
      if (call?.kind === 'pass') playPass();
      else if (call?.kind === 'bid') playBid();
      else if (call) playKnock(call.kind === 'surcoinche' ? 3 : 2);
    }
    const added = g.trick.length > before.trick.length ? g.trick.at(-1) : g.tricks.length > before.tricks.length ? g.tricks.at(-1)?.plays.at(-1) : null;
    if (added) {
      playThrow(1);
      if (added.say) later(220, () => {
        playBelote(added.say === 'rebelote');
      });
    }
    if (g.tricks.length > before.tricks.length) later(1000, playSweep);
    if (flow.ph === 'end' && prev.ph !== 'end' && g.result?.contract) {
      const mine = mySeat >= 0 ? teamOf(mySeat) : null;
      if (flow.over && g.winner === mine) later(SUMMARY_DELAY_MS, playFanfare);
      else if (mine !== null && teamOf(g.result.contract.seat) === mine && g.result.made === false) later(SUMMARY_DELAY_MS, playFail);
    }
  }, [flow, mySeat]);
  const turnKey = t.myTurn && flow ? `${flow.h}:${flow.st}` : '';
  useEffect(() => {
    if (!turnKey) return;
    const timer = setTimeout(playTurn, 350);
    return () => {
      clearTimeout(timer);
    };
  }, [turnKey]);
  useEffect(() => {
    const list = timers.current;
    return () => {
      for (const timer of list) clearTimeout(timer);
    };
  }, []);
}

export default function Coinche(props: ActivityProps): React.ReactElement {
  useLanguage();
  const t = useCoinche(props);
  const look = useLook();
  const [rootRef, size] = useSize();
  const [sheet, setSheet] = useState<SheetKind>(null);
  const [lobbyFor, setLobbyFor] = useState<string | null>(null);
  const [muted, setMutedState] = useState(isMuted);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const { game, flow } = t;
  useSounds(t);
  useDismiss(menuRef, sheet === 'menu', () => {
    setSheet(null);
  });

  useEffect(() => {
    if (!game) return;
    for (const src of [...COURT_ART, './poker/back.webp', './poker/table.webp']) {
      const image = new Image();
      image.src = src;
    }
  }, [game]);

  const showTable = game !== null && flow !== null && !(flow.over && lobbyFor === game.id);
  const gameStarting = game !== null && flow === null;
  const seated = showTable && t.mySeat >= 0 && !flow.over;
  const layout = useMemo(() => computeLayout(size.width, size.height, t.mySeat, seated), [seated, size.height, size.width, t.mySeat]);
  const endSeen = useFirstSeen(flow?.ph === 'end' ? `${flow.h}:end` : '');
  const summaryReady = flow?.ph === 'end' && endSeen !== null && (!flow.g.contract || t.now - endSeen > SUMMARY_DELAY_MS || t.now - flow.at > SUMMARY_DELAY_MS);
  const lobbyPerson = useCallback((seat: LobbySeat) => (seat.kind === 'human' ? t.personOf(seat.sid) : null), [t]);
  const compact = layout.narrow || layout.short;
  const hudCompact = compact || size.width < 900;

  const toggleMute = (): void => {
    setMuted(!muted);
    setMutedState(!muted);
  };

  let screen: React.ReactNode;
  if (!t.supported) {
    screen = (
      <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, textAlign: 'center' }}>
        <span style={{ fontFamily: fontName.sans, fontSize: 17, color: look.sub, maxWidth: 360 }}>{translate('La Coinche needs a secure connection to keep the hands secret. Open this call with an https link to play.')}</span>
      </div>
    );
  } else if (!t.ready || size.width === 0 || gameStarting) {
    screen = <LobbySkeleton narrow={size.width < 600} />;
  } else if (showTable) {
    screen = (
      <>
        <TableView t={t} layout={layout} personFor={t.personFor} />
        {summaryReady && flow.over ? (
          <GameOver
            t={t}
            compact={compact}
            personFor={t.personFor}
            onLobby={() => {
              setLobbyFor(game.id);
            }}
          />
        ) : summaryReady ? (
          <HandSummary t={t} compact={compact} />
        ) : null}
        {t.tampered ? (
          <div role="alert" style={{ position: 'absolute', left: '50%', top: TOP_BAND, transform: 'translateX(-50%)', padding: '6px 14px', borderRadius: 999, backgroundColor: look.danger, color: '#ffffff', fontFamily: fontName.head, fontSize: 14, zIndex: 50 }}>
            {translate('A played card does not match its proof')}
          </div>
        ) : null}
      </>
    );
  } else {
    screen = (
      <Lobby
        t={t}
        width={size.width}
        personFor={lobbyPerson}
        onSettings={() => {
          setSheet('settings');
        }}
      />
    );
  }

  const inGame = showTable && flow.ph !== 'end';
  const canLeave = game !== null && game.seats.some((seat, index) => !seat.bot && index !== t.mySeat && t.present(index));
  const hud = showTable && t.ready;
  return (
    <div
      ref={rootRef}
      role="application"
      aria-label="La Coinche"
      style={{ position: 'absolute', inset: 0, overflow: 'hidden', backgroundColor: look.bg, color: look.text, fontFamily: fontName.sans, userSelect: 'none' }}
    >
      <style>{STYLES + COINCHE_STYLES}</style>
      <link rel="preload" as="image" href={HERO} />
      {screen}
      {hud ? (
        <div style={{ position: 'absolute', left: '50%', top: layout.narrow ? 62 : 16, transform: 'translateX(-50%)', display: 'flex', alignItems: 'center', gap: 8, zIndex: 34, whiteSpace: 'nowrap' }}>
          <ScoreChip
            t={t}
            compact={hudCompact}
            onOpen={() => {
              setSheet('scores');
            }}
          />
          <ContractChip t={t} compact={hudCompact} />
        </div>
      ) : null}
      {t.supported && t.ready ? (
        <div style={{ position: 'absolute', top: 16, right: ACTIVITY_CLOSE_SPACE, display: 'flex', gap: 8, zIndex: 35 }}>
          <RoundButton
            label={translate('How to play')}
            icon={IconQuestionmarkCircle}
            onPress={() => {
              setSheet('rules');
            }}
          />
          <RoundButton label={muted ? translate('Turn sounds on') : translate('Mute sounds')} icon={muted ? IconVolumeOff : IconVolumeFull} onPress={toggleMute} />
          {!showTable ? (
            <RoundButton
              label={translate('Game settings')}
              icon={IconSettingsSliderThree}
              onPress={() => {
                setSheet('settings');
              }}
            />
          ) : null}
          {inGame && (t.mySeat >= 0 || t.benched) ? (
            <div ref={menuRef} style={{ position: 'relative' }}>
              <RoundButton
                label={translate('Game menu')}
                icon={IconDotGrid1x3Horizontal}
                active={sheet === 'menu'}
                onPress={() => {
                  setSheet(sheet === 'menu' ? null : 'menu');
                }}
              />
              {sheet === 'menu' ? (
                <div role="menu" aria-label={translate('Game menu')} style={{ position: 'absolute', top: '100%', right: 0, marginTop: 8, zIndex: 40, display: 'flex', minWidth: 230 }}>
                  <DropdownMenu style={FLAT_MENU}>
                    <DropdownMenuItem
                      label={translate('Score sheet')}
                      onPress={() => {
                        setSheet('scores');
                      }}
                    />
                    {t.benched ? (
                      <DropdownMenuItem
                        label={translate('Take my seat back')}
                        onPress={() => {
                          t.backToSeat();
                          setSheet(null);
                        }}
                      />
                    ) : canLeave ? (
                      <DropdownMenuItem
                        label={translate('Leave the game, a bot plays for me')}
                        onPress={() => {
                          t.leaveGame();
                          setSheet(null);
                        }}
                      />
                    ) : null}
                    <DropdownMenuItem
                      label={translate('End the game for everyone')}
                      onPress={() => {
                        setSheet('end');
                      }}
                    />
                  </DropdownMenu>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
      {sheet === 'rules' ? (
        <RulesSheet
          cfg={game && showTable ? game.cfg : t.cfg}
          onClose={() => {
            setSheet(null);
          }}
        />
      ) : null}
      {sheet === 'settings' && !showTable ? (
        <SettingsSheet
          cfg={t.cfg}
          editable={t.lobbySeat >= 0}
          onSet={t.setSetting}
          onClose={() => {
            setSheet(null);
          }}
        />
      ) : null}
      {sheet === 'scores' && showTable ? (
        <ScoreSheet
          t={t}
          onClose={() => {
            setSheet(null);
          }}
        />
      ) : null}
      {sheet === 'end' ? (
        <div style={{ position: 'absolute', inset: 0, zIndex: 60, display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(5,8,18,0.5)', padding: 16 }}>
          <div role="dialog" aria-label={translate('End the game')} className="pr-rise" style={{ maxWidth: 360, padding: 20, borderRadius: 20, backgroundColor: look.bg, border: `1px solid ${look.border}`, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <span style={{ fontFamily: fontName.head, fontSize: 18, color: look.text }}>{translate('End the game for everyone?')}</span>
            <span style={{ fontFamily: fontName.sans, fontSize: 15, color: look.sub }}>{translate('Everyone goes back to the lobby and the scores of this game are lost.')}</span>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <PillButton
                label={translate('Keep playing')}
                tone="secondary"
                onPress={() => {
                  setSheet(null);
                }}
              />
              <PillButton
                label={translate('End the game')}
                tone="danger"
                onPress={() => {
                  t.endGame();
                  setSheet(null);
                }}
              />
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
