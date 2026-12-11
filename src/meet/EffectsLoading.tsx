import { EFFECTS_TASK } from '../effects/status';
import { LoadBar } from '../loading/LoadBar';

export const PICKER_TASK = 'meet/EffectsPicker';
export const THUMBS_TASK = 'effects-thumbs';

export function PickerBar({ task, hold = true }: { task: string; hold?: boolean }): React.ReactElement {
  return <LoadBar task={task} hold={hold} label="Loading visual effects" style={{ position: 'absolute', left: 0, right: 4, top: 0 }} />;
}

export function EffectsLoading({ over }: { over?: { top: number } | { bottom: number } }): React.ReactElement {
  if (!over) return <LoadBar task={EFFECTS_TASK} label="Loading visual effects" percent width={180} />;
  return (
    <div
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        zIndex: 1,
        display: 'flex',
        justifyContent: 'center',
        pointerEvents: 'none',
        ...over,
      }}
    >
      <LoadBar
        task={EFFECTS_TASK}
        label="Loading visual effects"
        percent
        hold={false}
        width={176}
        color="#ffffff"
        track="rgba(255, 255, 255, 0.3)"
        style={{ padding: '6px 12px', borderRadius: 999, backgroundColor: 'rgba(0, 0, 0, 0.55)', boxSizing: 'border-box' }}
      />
    </div>
  );
}
