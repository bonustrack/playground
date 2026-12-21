import { translate, useLanguage } from '../../language';
import { useEffect, useState } from 'react';
import type { FaceInput } from '../../race/faces';
import type { Engine } from '../core/engine';
import type { CitySettings } from '../core/settings';
import { useStore, type Store } from '../core/store';
import { FREE_RUN } from '../match/rules';
import type { Session } from '../match/session';
import { Hud } from './Hud';
import { PauseMenu } from './Pause';
import { Results, Scoreboard } from './Scoreboard';
import { TouchControls } from './TouchControls';

function useResultsCountdown(session: Session, active: boolean): number {
  const read = (): number => Math.max(0, Math.ceil((session.endTick() + FREE_RUN.resultsTicks - session.matchTick(performance.now())) / 60));
  const [left, setLeft] = useState(read);
  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => {
      setLeft(Math.max(0, Math.ceil((session.endTick() + FREE_RUN.resultsTicks - session.matchTick(performance.now())) / 60)));
    }, 250);
    return () => {
      window.clearInterval(timer);
    };
  }, [session, active]);
  return left;
}

export function CityUi({
  session,
  engine,
  settings,
  faces,
  compact,
  onLeave,
}: {
  session: Session;
  engine: Engine;
  settings: Store<CitySettings>;
  faces: Record<string, FaceInput>;
  compact: boolean;
  onLeave: () => void;
}): React.ReactElement {
  useLanguage();
  const phase = useStore(session.store, (state) => state.phase);
  const locked = useStore(engine.hud, (state) => state.locked);
  const held = useStore(engine.hud, (state) => state.scoresHeld);
  const [menu, setMenu] = useState(false);
  const [scores, setScores] = useState(false);
  const ended = phase === 'ended';
  const paused = !ended && (compact ? menu : !locked);
  const secondsLeft = useResultsCountdown(session, ended);
  return (
    <>
      {compact && !paused && !ended ? <TouchControls input={engine.input} /> : null}
      <Hud
        session={session}
        hud={engine.hud}
        settings={settings}
        compact={compact}
        onView={() => {
          engine.input.tap('view');
        }}
        onScores={() => {
          setScores((open) => !open);
        }}
        onMenu={() => {
          setMenu(true);
        }}
      />
      {(held || scores) && !ended && !paused ? <Scoreboard session={session} faces={faces} title={translate('Scores')} /> : null}
      {ended ? <Results session={session} faces={faces} secondsLeft={secondsLeft} onLeave={onLeave} /> : null}
      {paused ? (
        <PauseMenu
          settings={settings}
          compact={compact}
          onResume={() => {
            if (compact) setMenu(false);
            else engine.input.lock();
          }}
          onLeave={onLeave}
        />
      ) : null}
    </>
  );
}
