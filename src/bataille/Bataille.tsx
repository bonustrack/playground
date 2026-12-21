import { translate, useLanguage } from '../language';
import { IconDotGrid1x3Horizontal } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconDotGrid1x3Horizontal';
import { IconLock } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconLock';
import { IconQuestionmarkCircle } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconQuestionmarkCircle';
import { IconSettingsSliderThree } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconSettingsSliderThree';
import { IconVolumeFull } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconVolumeFull';
import { IconVolumeOff } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconVolumeOff';
import { Button } from '@stage-labs/kit/react-native/button';
import { DropdownMenu, DropdownMenuItem } from '@stage-labs/kit/react-native/dropdown-menu';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { fontName } from '@stage-labs/kit/tokens';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useDismiss } from '../components/useDismiss';
import type { ActivityProps } from '../activities/types';
import { FLAT_MENU } from '../components/Select';
import { HoverTip } from '../components/Tips';
import { COURT_ART } from '../poker/cardArt';
import { ACTIVITY_CLOSE_SPACE, ICON_SIZE, POINTER_CAN_HOVER } from '../ui';
import { Lobby, LobbySkeleton } from './Lobby';
import { BACK_ART, RoundButton, STYLES, TABLE_ART, useLook, useSize } from './parts';
import { Results, RulesSheet, SettingsSheet } from './Sheets';
import { isMuted, setMuted } from './sounds';
import { Table } from './Table';
import type { Verdict } from './rules';
import { useBataille } from './useBataille';

const RESULTS_AFTER_MS = 1500;

function preload(): void {
  for (const src of [BACK_ART, TABLE_ART, ...COURT_ART]) {
    const image = new Image();
    image.src = src;
  }
}

export default function Bataille(props: ActivityProps): React.ReactElement {
  useLanguage();
  const look = useLook();
  const [rootRef, size] = useSize();
  const model = useBataille(props);
  const { game, actions } = model;
  const [sheet, setSheet] = useState<'rules' | 'settings' | 'menu' | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const closeMenu = useCallback((): void => {
    setSheet((current) => (current === 'menu' ? null : current));
  }, []);
  useDismiss(menuRef, sheet === 'menu', closeMenu);
  const [muted, setMutedState] = useState(isMuted);
  const [lobbyFor, setLobbyFor] = useState<string | null>(null);

  useEffect(() => {
    preload();
  }, []);

  const narrow = size.width < 600;
  const short = size.height > 0 && size.height < 520;
  const ready = model.settled && size.width > 0;
  const overId = game?.phase === 'over' ? game.id : null;
  const [shownOver, setShownOver] = useState<string | null>(null);
  useEffect(() => {
    if (!overId) return;
    const timer = window.setTimeout(() => {
      setShownOver(overId);
    }, RESULTS_AFTER_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [overId]);
  const finished = game !== null && game.phase === 'over' && lobbyFor !== game.id;
  const results = finished && shownOver === game.id;
  const atTable = game !== null && (game.phase !== 'over' || finished);
  const inLobby = ready && !atTable;
  const playing = game !== null && game.phase === 'play';
  const seated = model.mySeat >= 0 && model.bound;
  const inGame = playing && seated && !game.out.includes(model.mySeat);

  let screen: React.ReactNode;
  if (!ready) screen = <LobbySkeleton narrow={narrow} short={short} />;
  else if (game && atTable)
    screen = (
      <Table
        game={game}
        mySeat={model.mySeat}
        bound={model.bound}
        width={size.width}
        height={size.height}
        keysBlocked={sheet !== null || finished}
        waiting={model.waiting}
        actions={actions}
        probeRef={model.probeRef}
      >
        {results ? (
          <Results
            game={game}
            mySeat={model.mySeat}
            canReplay={model.canStart}
            onReplay={() => {
              actions.start();
            }}
            onLobby={() => {
              setLobbyFor(game.id);
            }}
          />
        ) : null}
      </Table>
    );
  else
    screen = (
      <Lobby
        players={model.lobby}
        watchers={model.watchers}
        joined={model.joined}
        canStart={model.canStart}
        settings={model.settings}
        width={size.width}
        height={size.height}
        onJoin={actions.join}
        onLeave={actions.leave}
        onAddBot={actions.addBot}
        onRemoveBot={actions.removeBot}
        onStart={actions.start}
        onSettings={() => {
          setSheet('settings');
        }}
      />
    );

  const toggleMute = (): void => {
    setMuted(!muted);
    setMutedState(!muted);
  };

  return (
    <div
      ref={rootRef}
      role="application"
      aria-label="Bataille corse"
      style={{ position: 'absolute', inset: 0, overflow: 'hidden', backgroundColor: look.bg, color: look.text, fontFamily: fontName.sans }}
    >
      <style>{STYLES}</style>
      {screen}
      {ready ? (
        <div style={{ position: 'absolute', top: 16, right: ACTIVITY_CLOSE_SPACE, display: 'flex', gap: 8, zIndex: 45 }}>
          <RoundButton
            label={muted ? translate('Turn sounds on') : translate('Mute sounds')}
            icon={muted ? IconVolumeOff : IconVolumeFull}
            onPress={toggleMute}
          />
          <RoundButton
            label={translate('How to play')}
            icon={IconQuestionmarkCircle}
            active={sheet === 'rules'}
            onPress={() => {
              setSheet(sheet === 'rules' ? null : 'rules');
            }}
          />
          {inLobby && model.joined ? (
            <RoundButton
              label={translate('Table rules')}
              icon={IconSettingsSliderThree}
              active={sheet === 'settings'}
              onPress={() => {
                setSheet(sheet === 'settings' ? null : 'settings');
              }}
            />
          ) : null}
          {inGame ? (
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
                <div
                  role="menu"
                  aria-label={translate('Game menu')}
                  style={{ position: 'absolute', top: '100%', right: 0, marginTop: 8, zIndex: 50, display: 'flex', minWidth: 220 }}
                >
                  <DropdownMenu style={FLAT_MENU}>
                    <DropdownMenuItem
                      label={translate('Leave the game')}
                      danger
                      onPress={() => {
                        actions.quit();
                        setSheet(null);
                      }}
                    />
                  </DropdownMenu>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
      {ready && game && atTable && !results && model.mySeat < 0 ? (
        <div
          style={{
            position: 'absolute',
            left: '50%',
            bottom: 12,
            transform: 'translateX(-50%)',
            zIndex: 30,
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '4px 4px 4px 14px',
            borderRadius: 999,
            backgroundColor: look.bg,
            border: `1px solid ${look.border}`,
            whiteSpace: 'nowrap',
          }}
        >
          <span style={{ fontFamily: fontName.sans, fontSize: 15, color: look.sub }}>
            {model.joined ? translate('You are in the next game') : translate('Watching')}
          </span>
          {model.joined ? null : <Button size="sm" variant="primary" pill label={translate('Join next game')} onPress={actions.join} />}
        </div>
      ) : null}
      {ready && game && playing && model.verdict && narrow ? (
        <div style={{ position: 'absolute', left: 12, bottom: 12, zIndex: 30 }}>
          <RoundButton
            label={`${verdictTitle(model.verdict)}. ${verdictDetail(model.verdict, seated)}`}
            icon={IconLock}
            tone={model.verdict === 'ok' ? 'neutral' : 'danger'}
            onPress={() => {
              setSheet('rules');
            }}
          />
        </div>
      ) : null}
      {ready && game && playing && model.verdict && !narrow ? (
        <HoverTip label={verdictDetail(model.verdict, seated)} placement="above">
          <div
            style={{
              position: 'absolute',
              left: 16,
              bottom: 14,
              zIndex: 30,
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              height: 36,
              padding: '0 12px 0 8px',
              borderRadius: 999,
              backgroundColor: look.bg,
              border: `1px solid ${look.border}`,
              color: model.verdict === 'ok' ? look.text : look.danger,
              fontFamily: fontName.sans,
              fontSize: 14,
            }}
          >
            <Glyph icon={IconLock} size={ICON_SIZE} color={model.verdict === 'ok' ? look.sub : look.danger} />
            {verdictTitle(model.verdict)}
          </div>
        </HoverTip>
      ) : null}
      {ready && inGame && POINTER_CAN_HOVER && !narrow ? (
        <div
          aria-hidden
          style={{
            position: 'absolute',
            right: 16,
            bottom: 14,
            zIndex: 30,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            fontFamily: fontName.sans,
            fontSize: 13,
            color: look.sub,
          }}
        >
          <Key label={translate('Space')} /> {translate('slap')} <Key label="F" /> {translate('flip')}
        </div>
      ) : null}
      {sheet === 'rules' ? (
        <RulesSheet
          settings={game && atTable ? game.cfg : model.settings}
          onClose={() => {
            setSheet(null);
          }}
        />
      ) : null}
      {sheet === 'settings' && inLobby && model.joined ? (
        <SettingsSheet
          settings={model.settings}
          onChange={actions.setSettings}
          onClose={() => {
            setSheet(null);
          }}
        />
      ) : null}
    </div>
  );
}

function verdictTitle(verdict: Verdict): string {
  return verdict === 'ok' ? translate('Fair shuffle') : verdict === 'rigged' ? translate('Test deal') : translate('Shuffle not verified');
}

function verdictDetail(verdict: Verdict, seated: boolean): string {
  if (verdict === 'rigged') return translate('This deal was set up for testing');
  if (verdict === 'ok')
    return seated
      ? translate('Your secret number is in this shuffle, locked in before anyone showed theirs, and this browser checked the deal')
      : translate('The players mixed their secret numbers into this shuffle, and this browser checked the deal');
  return seated
    ? translate('This browser could not confirm that your secret number was mixed into this shuffle')
    : translate('This browser could not match the deal to the shuffle');
}

function Key({ label }: { label: string }): React.ReactElement {
  const look = useLook();
  return (
    <span
      style={{
        minWidth: 26,
        height: 24,
        padding: '0 7px',
        boxSizing: 'border-box',
        borderRadius: 6,
        border: `1px solid ${look.border}`,
        borderBottomWidth: 2,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: look.text,
        backgroundColor: look.bg,
        fontFamily: fontName.head,
        fontSize: 12,
      }}
    >
      {label}
    </span>
  );
}
