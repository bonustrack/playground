import { IconQuestionmarkCircle } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconQuestionmarkCircle';
import { IconSettingsSliderThree } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconSettingsSliderThree';
import { fontName } from '@stage-labs/kit/tokens';
import { useState } from 'react';
import type { ActivityProps } from '../activities/types';
import { ACTIVITY_CLOSE_SPACE } from '../ui';
import { Lobby, LobbySkeleton } from './Lobby';
import { HERO, RoundButton, STYLES, useLook, useSize } from './parts';
import { Play } from './Play';
import { Results } from './Results';
import { RulesSheet, SettingsSheet } from './Sheets';
import { useCroquis } from './useCroquis';

function cssId(id: string): string {
  return typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(id) : id.replace(/[^\w-]/g, '');
}

function DrawerSpotlight({ ids, color }: { ids: readonly string[]; color: string }): React.ReactElement | null {
  if (ids.length === 0) return null;
  const tiles = (part: string): string => ids.map((id) => `.pg-tile[data-participant="${cssId(id)}"]${part}`).join(', ');
  return (
    <style>{`${tiles('::before')} { content: ''; position: absolute; inset: 0; z-index: 3; border: 3px solid ${color}; border-radius: inherit; pointer-events: none; }
${tiles('::after')} { content: 'Drawing'; position: absolute; top: 8px; left: 50%; z-index: 4; transform: translateX(-50%); padding: 3px 10px; border-radius: 999px; background: ${color}; color: #ffffff; font-family: ${fontName.head}; font-size: 13px; pointer-events: none; }`}</style>
  );
}

export default function Croquis(props: ActivityProps): React.ReactElement {
  const look = useLook();
  const model = useCroquis(props);
  const [rootRef, size] = useSize();
  const [sheet, setSheet] = useState<'rules' | 'settings' | null>(null);
  const [lobbyFor, setLobbyFor] = useState<string | null>(null);
  const { game, turn } = model;
  const narrow = size.width < 600;
  const short = size.height > 0 && size.height < 480;
  const ready = model.ready && size.width > 0;
  const playing = game !== null && turn !== null && turn.phase !== 'over';
  const results = game !== null && turn !== null && turn.phase === 'over' && lobbyFor !== game.id;
  const waitingTurn = game !== null && turn === null;
  const inLobby = ready && !playing && !results && !waitingTurn;
  let screen: React.ReactNode;
  if (!ready || waitingTurn) screen = <LobbySkeleton narrow={narrow} short={short} />;
  else if (playing) {
    screen = (
      <Play
        model={model}
        width={size.width}
        height={size.height}
        onRules={() => {
          setSheet('rules');
        }}
      />
    );
  } else if (results) {
    screen = (
      <Results
        model={model}
        width={size.width}
        onLobby={() => {
          setLobbyFor(game.id);
        }}
      />
    );
  } else screen = <Lobby model={model} width={size.width} height={size.height} />;
  const spotlight = playing && turn.phase !== 'show' ? turn.d : [];
  return (
    <div
      ref={rootRef}
      role="application"
      aria-label="Croquis"
      style={{ position: 'absolute', inset: 0, overflow: 'hidden', backgroundColor: look.bg, color: look.text, fontFamily: fontName.sans }}
    >
      <style>{STYLES}</style>
      <link rel="preload" as="image" href={HERO} />
      <DrawerSpotlight ids={spotlight} color={look.accent} />
      {screen}
      {ready && !playing ? (
        <div style={{ position: 'absolute', top: 16, right: ACTIVITY_CLOSE_SPACE, display: 'flex', gap: 8, zIndex: 30 }}>
          <RoundButton
            label="How to play"
            icon={IconQuestionmarkCircle}
            onPress={() => {
              setSheet('rules');
            }}
          />
          {inLobby && model.myMember ? (
            <RoundButton
              label="Game settings"
              icon={IconSettingsSliderThree}
              onPress={() => {
                setSheet('settings');
              }}
            />
          ) : null}
        </div>
      ) : null}
      {sheet === 'rules' ? (
        <RulesSheet
          onClose={() => {
            setSheet(null);
          }}
        />
      ) : null}
      {sheet === 'settings' && inLobby && model.myMember ? (
        <SettingsSheet
          settings={model.settings}
          onSetting={(key, value) => {
            model.actions.setSetting(key, value);
          }}
          onClose={() => {
            setSheet(null);
          }}
        />
      ) : null}
    </div>
  );
}
