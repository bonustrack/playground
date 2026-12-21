import { translate, useLanguage } from '../language';
import { IconQuestionmarkCircle } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconQuestionmarkCircle';
import { IconSettingsSliderThree } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconSettingsSliderThree';
import { fontName } from '@stage-labs/kit/tokens';
import { useCallback, useEffect, useState } from 'react';
import type { ActivityProps } from '../activities/types';
import { RoundButton, useSize } from '../misterwhite/parts';
import { ACTIVITY_CLOSE_SPACE } from '../ui';
import { BACK_URL, HERO_URL, preload } from './cards';
import { Lobby, LobbySkeleton } from './Lobby';
import { Over } from './Over';
import { CardZoom, STYLES, ZoomProvider, useLook } from './parts';
import { RulesSheet, SettingsSheet } from './Sheets';
import { Table } from './Table';
import { useGame } from './useGame';

type Zoom = Parameters<React.ComponentProps<typeof ZoomProvider>['value']>[0];

export default function Piste(props: ActivityProps): React.ReactElement {
  useLanguage();
  const look = useLook();
  const [rootRef, size] = useSize();
  const { model, actions } = useGame(props);
  const [sheet, setSheet] = useState<'settings' | 'rules' | null>(null);
  const [lobbyFor, setLobbyFor] = useState<string | null>(null);
  const [zoom, setZoom] = useState<Zoom>(null);
  const closeZoom = useCallback((): void => {
    setZoom(null);
  }, []);

  useEffect(() => {
    void preload(HERO_URL);
    void preload(BACK_URL);
  }, []);

  const flow = model.flow;
  const game = model.game;
  const width = size.width;
  const height = size.height;
  const narrow = width < 600;
  const short = height > 0 && height < 480;
  const ready = model.ready && width > 0;
  const playing = game !== null && flow !== null && flow.phase !== 'over';
  const over = game !== null && flow !== null && flow.phase === 'over' && lobbyFor !== game.id;
  const inLobby = ready && model.supported && !playing && !over;
  const start = (): void => {
    actions.start();
    setSheet(null);
    setLobbyFor(null);
  };

  let screen: React.ReactNode;
  if (!model.supported) {
    screen = (
      <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, textAlign: 'center' }}>
        <span style={{ fontFamily: fontName.sans, fontSize: 17, color: look.sub, maxWidth: 360 }}>
          {translate('Fausse piste needs a secure connection to keep hands and words secret. Open this call with an https link to play.')}
        </span>
      </div>
    );
  } else if (!ready || (game !== null && flow === null)) {
    screen = <LobbySkeleton narrow={narrow} short={short} />;
  } else if (playing) {
    screen = (
      <Table
        model={model}
        actions={actions}
        width={width}
        height={height}
        compact={props.compact}
        onRules={() => {
          setSheet('rules');
        }}
      />
    );
  } else if (over) {
    screen = (
      <Over
        model={model}
        width={width}
        height={height}
        starting={model.starting}
        onPlayAgain={start}
        onLobby={() => {
          setLobbyFor(game.id);
        }}
      />
    );
  } else {
    screen = <Lobby model={model} width={width} height={height} starting={model.starting} onJoin={actions.join} onLeave={actions.leaveLobby} onStart={start} />;
  }

  return (
    <ZoomProvider value={setZoom}>
      <div
        ref={rootRef}
        role="application"
        aria-label="Fausse piste"
        style={{ position: 'absolute', inset: 0, overflow: 'hidden', backgroundColor: look.bg, color: look.text, fontFamily: fontName.sans }}
      >
        <style>{STYLES}</style>
        {screen}
        {ready && !playing && model.supported ? (
          <div style={{ position: 'absolute', top: 16, right: ACTIVITY_CLOSE_SPACE, display: 'flex', gap: 8, zIndex: 30 }}>
            <RoundButton
              label={translate('How to play')}
              icon={IconQuestionmarkCircle}
              onPress={() => {
                setSheet('rules');
              }}
            />
            {inLobby && model.joined ? (
              <RoundButton
                label={translate('Game settings')}
                icon={IconSettingsSliderThree}
                onPress={() => {
                  setSheet('settings');
                }}
              />
            ) : null}
          </div>
        ) : null}
        {zoom ? <CardZoom zoom={zoom} width={width} height={height} onClose={closeZoom} /> : null}
        {sheet === 'rules' ? (
          <RulesSheet
            onClose={() => {
              setSheet(null);
            }}
          />
        ) : null}
        {sheet === 'settings' && inLobby && model.joined ? (
          <SettingsSheet
            settings={model.settings}
            onSetting={actions.setting}
            onClose={() => {
              setSheet(null);
            }}
          />
        ) : null}
      </div>
    </ZoomProvider>
  );
}
