import { POINTER_CAN_HOVER } from '../../ui';
import type { HudStores } from '../core/hud';
import { useStore } from '../core/store';
import type { GameContext } from '../core/types';
import { FullMap } from './FullMap';
import { Hud } from './Hud';
import { CAR_HINT, FOOT_HINT, PauseMenu, Scoreboard, SettingsPanel } from './Menus';
import { Minimap } from './Minimap';
import { useHudLook } from './styles';
import { TouchControls } from './TouchControls';

export function CityUi({
  ctx,
  stores,
  compact,
  onLeave,
}: {
  ctx: GameContext;
  stores: HudStores;
  compact: boolean;
  onLeave: () => void;
}): React.ReactElement {
  const look = useHudLook();
  const ui = useStore(ctx.ui);
  const mapOpen = useStore(ctx.map.store, (state) => state.open);
  const inCar = useStore(ctx.hudState, (state) => state.inCar);
  const showScores = ui.tabHeld || ui.scoresOpen;
  return (
    <>
      <Hud ctx={ctx} stores={stores} compact={compact} />
      {mapOpen ? null : <Minimap ctx={ctx} compact={compact} />}
      {POINTER_CAN_HOVER && ui.locked && !mapOpen ? (
        <div
          style={{
            ...look.pill,
            position: 'absolute',
            right: 16,
            bottom: 20,
            fontSize: 13,
            color: look.palette.sub,
            pointerEvents: 'none',
          }}
        >
          {inCar ? CAR_HINT : FOOT_HINT}
        </div>
      ) : null}
      {POINTER_CAN_HOVER || mapOpen ? null : <TouchControls ctx={ctx} stores={stores} />}
      {mapOpen ? <FullMap ctx={ctx} compact={compact} /> : null}
      {ui.paused ? <PauseMenu ctx={ctx} onLeave={onLeave} /> : null}
      {showScores && !mapOpen ? <Scoreboard ctx={ctx} onLeave={onLeave} peek={!ui.scoresOpen} /> : null}
      {ui.settingsOpen ? <SettingsPanel ctx={ctx} /> : null}
    </>
  );
}
