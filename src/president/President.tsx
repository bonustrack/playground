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
import { COURT_ART } from '../poker/cardArt';
import { ACTIVITY_CLOSE_SPACE } from '../ui';
import { computeLayout } from './layout';
import { Lobby, LobbySkeleton, TOP_BAND } from './Lobby';
import { PillButton, RoundButton, STYLES, useLook, useSize } from './parts';
import { Results } from './Results';
import { strength, TOP, sameValue } from './rules';
import { RulesSheet, SettingsSheet } from './Sheets';
import {
  isMuted,
  playDeal,
  playFanfare,
  playGift,
  playOut,
  playPass,
  playRevolution,
  playShuffle,
  playSweep,
  playThrow,
  playTurn,
  playTwo,
  setMuted,
} from './sounds';
import type { Flow } from './state';
import { TableView } from './Table';
import { usePresident, type LobbyPlayer } from './useTable';

type SheetKind = 'rules' | 'settings' | 'menu' | 'end' | null;

function useSounds(flow: Flow | null, mySeat: number, myTurn: boolean, results: { n: number; order: number[] }[]): void {
  const previous = useRef<Flow | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => {
    const prev = previous.current;
    previous.current = flow;
    if (!flow) return;
    if (!prev || prev.h !== flow.h) {
      if (flow.ph === 'deal') playShuffle();
      return;
    }
    if (prev.st === flow.st) return;
    if (prev.ph === 'deal' && flow.ph !== 'deal') playDeal(10);
    if (flow.ph === 'swap' && flow.sw.filter((gift) => gift.p).length > prev.sw.filter((gift) => gift.p).length) playGift();
    const r = flow.r;
    const before = prev.r;
    if (r && before && flow.ph !== 'swap') {
      const grew = r.trick.plays.length > before.trick.plays.length;
      const last = grew ? r.trick.plays.at(-1) : r.closed && flow.prev ? flow.prev.at(-1) : null;
      if (last && last.c.length > 0) {
        const value = sameValue(last.c) ?? 0;
        if (strength(value, before.rev) === TOP) playTwo();
        else playThrow(last.c.length);
      } else if (last) playPass();
      if (r.closed) timers.current.push(setTimeout(playSweep, 900));
      if (r.rev !== before.rev) playRevolution();
      if (r.out.length > before.out.length) timers.current.push(setTimeout(playOut, 250));
    }
    if (flow.ph === 'end' && prev.ph !== 'end') {
      const row = results.at(-1);
      if (row && row.order[0] === mySeat) timers.current.push(setTimeout(playFanfare, 400));
    }
  }, [flow, mySeat, results]);
  const turnKey = myTurn && flow ? `${flow.h}:${flow.st}` : '';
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

export default function President(props: ActivityProps): React.ReactElement {
  useLanguage();
  const t = usePresident(props);
  const look = useLook();
  const [rootRef, size] = useSize();
  const [sheet, setSheet] = useState<SheetKind>(null);
  const [lobbyFor, setLobbyFor] = useState<string | null>(null);
  const [muted, setMutedState] = useState(isMuted);
  const { game, flow } = t;
  useSounds(flow, t.mySeat, t.myTurn, t.results);

  useEffect(() => {
    if (!game) return;
    for (const src of [...COURT_ART, './poker/back.webp', './poker/table.webp']) {
      const image = new Image();
      image.src = src;
    }
  }, [game]);

  const showTable = game !== null && flow !== null && !(flow.over && lobbyFor === game.id);
  const gameStarting = game !== null && flow === null;
  const playing = showTable && t.mySeat >= 0 && flow.ph !== 'end';
  const layout = useMemo(
    () => computeLayout(size.width, size.height, game?.seats.length ?? 4, t.mySeat, playing),
    [game?.seats.length, playing, size.height, size.width, t.mySeat],
  );
  const lobbyPerson = useCallback((player: LobbyPlayer) => (player.bot ? null : t.personOf(player.sid)), [t]);

  const toggleMute = (): void => {
    setMuted(!muted);
    setMutedState(!muted);
  };

  let screen: React.ReactNode;
  if (!t.supported) {
    screen = (
      <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, textAlign: 'center' }}>
        <span style={{ fontFamily: fontName.sans, fontSize: 17, color: look.sub, maxWidth: 360 }}>
          {translate('Président needs a secure connection to keep the hands secret. Open this call with an https link to play.')}
        </span>
      </div>
    );
  } else if (!t.ready || size.width === 0 || gameStarting) {
    screen = <LobbySkeleton narrow={size.width < 600} />;
  } else if (showTable) {
    screen = (
      <>
        <TableView t={t} layout={layout} personFor={t.personFor} />
        {flow.ph === 'end' ? (
          <Results
            t={t}
            compact={layout.narrow || layout.short}
            personFor={t.personFor}
            onLobby={() => {
              setLobbyFor(game.id);
            }}
          />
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
  const title = game && showTable ? translate('Président · Round {0}{1}', t.round?.n ?? 1, game.cfg.goal === 'rounds' ? translate(' of {0}', game.cfg.rounds) : '') : '';
  return (
    <div
      ref={rootRef}
      role="application"
      aria-label="Président"
      style={{ position: 'absolute', inset: 0, overflow: 'hidden', backgroundColor: look.bg, color: look.text, fontFamily: fontName.sans, userSelect: 'none' }}
    >
      <style>{STYLES}</style>
      {screen}
      {title && !layout.narrow ? (
        <span style={{ position: 'absolute', left: '50%', top: 22, transform: 'translateX(-50%)', fontFamily: fontName.sans, fontSize: 14, color: look.sub, whiteSpace: 'nowrap', zIndex: 30 }}>{title}</span>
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
            <div style={{ position: 'relative' }}>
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
                    {t.benched ? (
                      <DropdownMenuItem
                        label={translate('Take my seat back')}
                        onPress={() => {
                          t.backToSeat();
                          setSheet(null);
                        }}
                      />
                    ) : (
                      <DropdownMenuItem
                        label={translate('Leave the game, a bot plays for me')}
                        onPress={() => {
                          t.leaveGame();
                          setSheet(null);
                        }}
                      />
                    )}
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
          editable={t.joined}
          onSet={t.setSetting}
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
