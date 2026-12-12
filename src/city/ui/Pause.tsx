import { Button } from '@stage-labs/kit/react-native/button';
import { CheckBox } from '@stage-labs/kit/react-native/check-box';
import { Slider } from '@stage-labs/kit/react-native/slider';
import { useState } from 'react';
import { Select } from '../../components/Select';
import { SETTING_LIMITS, type CitySettings, type QualityChoice } from '../core/settings';
import { useStore, type Store } from '../core/store';
import { centered, HUD_FONT, HUD_HEAD, useHudLook } from './styles';

const QUALITY_OPTIONS: { value: QualityChoice; label: string }[] = [
  { value: 'auto', label: 'Automatic' },
  { value: 'low', label: 'Performance' },
  { value: 'medium', label: 'Balanced' },
  { value: 'high', label: 'Native' },
  { value: 'ultra', label: 'Ultra' },
];

function Settings({ settings, compact }: { settings: Store<CitySettings>; compact: boolean }): React.ReactElement {
  const look = useHudLook();
  const value = useStore(settings);
  const row = (label: string, control: React.ReactElement, shown?: string): React.ReactElement => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 36 }}>
      <span style={{ width: 120, flex: 'none', fontFamily: HUD_FONT, fontSize: 14, color: look.palette.link }}>{label}</span>
      <div style={{ flex: 1, minWidth: 0 }}>{control}</div>
      {shown === undefined ? null : <span style={{ width: 44, flex: 'none', textAlign: 'right', fontFamily: HUD_FONT, fontSize: 14, color: look.palette.sub }}>{shown}</span>}
    </div>
  );
  const sensitivity = compact ? SETTING_LIMITS.touchSensitivity : SETTING_LIMITS.sensitivity;
  const current = compact ? value.touchSensitivity : value.sensitivity;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {row(
        'Look speed',
        <Slider
          min={sensitivity.min}
          max={sensitivity.max}
          steps={Math.round((sensitivity.max - sensitivity.min) * 10)}
          value={current}
          showValue={false}
          accessibility={{ label: 'Look speed' }}
          onChange={(next) => {
            const rounded = Math.round(next * 10) / 10;
            settings.patch(compact ? { touchSensitivity: rounded } : { sensitivity: rounded });
          }}
        />,
        current.toFixed(1),
      )}
      {row(
        'Invert look',
        <CheckBox
          displayStyle="switch"
          value={value.invertY}
          accessibility={{ label: 'Invert look up and down' }}
          onChange={(next) => {
            settings.patch({ invertY: next });
          }}
        />,
      )}
      {row(
        'Field of view',
        <Slider
          min={SETTING_LIMITS.fov.min}
          max={SETTING_LIMITS.fov.max}
          steps={SETTING_LIMITS.fov.max - SETTING_LIMITS.fov.min}
          value={value.fov}
          showValue={false}
          accessibility={{ label: 'Field of view' }}
          onChange={(next) => {
            settings.patch({ fov: Math.round(next) });
          }}
        />,
        `${value.fov}°`,
      )}
      {row(
        'Volume',
        <Slider
          min={0}
          max={1}
          steps={20}
          value={value.volume}
          showValue={false}
          accessibility={{ label: 'Volume' }}
          onChange={(next) => {
            settings.patch({ volume: Math.round(next * 100) / 100, muted: false });
          }}
        />,
        value.muted ? 'Off' : `${Math.round(value.volume * 100)}%`,
      )}
      {row(
        '60 fps',
        <CheckBox
          displayStyle="switch"
          value={value.fastFrames}
          accessibility={{ label: '60 fps' }}
          onChange={(fastFrames) => settings.patch({ fastFrames })}
        />,
      )}
      {row(
        'Exposure',
        <Slider
          min={-2}
          max={2}
          steps={40}
          value={value.exposure}
          showValue={false}
          accessibility={{ label: 'Exposure in stops' }}
          onChange={(next) => settings.patch({ exposure: Math.round(next * 10) / 10 })}
        />,
        `${value.exposure} EV`,
      )}
      {row(
        'Curved lens',
        <CheckBox displayStyle="switch" value={value.barrel} accessibility={{ label: 'Barrel distortion' }}
          onChange={(barrel) => settings.patch({ barrel })} />,
      )}
      {'gpu' in navigator && window.matchMedia('(dynamic-range: high)').matches && row(
        'Extended HDR',
        <CheckBox displayStyle="switch" value={value.hdr} accessibility={{ label: 'Extended HDR output' }}
          onChange={(hdr) => settings.patch({ hdr })} />,
      )}
      {row(
        'Graphics',
        <Select
          label="Graphics"
          options={QUALITY_OPTIONS}
          value={value.quality}
          onChange={(next) => {
            settings.patch({ quality: next as QualityChoice });
          }}
        />,
      )}
    </div>
  );
}

export function PauseMenu({
  settings,
  compact,
  onResume,
  onLeave,
}: {
  settings: Store<CitySettings>;
  compact: boolean;
  onResume: () => void;
  onLeave: () => void;
}): React.ReactElement {
  const look = useHudLook();
  const [showSettings, setShowSettings] = useState(false);
  return (
    <div style={{ ...centered, pointerEvents: 'auto', backgroundColor: 'rgba(6, 8, 14, 0.35)', padding: 16, boxSizing: 'border-box' }}>
      <div role="dialog" aria-label="Match menu" style={{ ...look.panel, width: 460, maxHeight: '100%', overflowY: 'auto', gap: 12 }}>
        <span style={{ fontFamily: HUD_HEAD, fontSize: 20, color: look.palette.link }}>Saltworks, Free Run</span>
        {showSettings ? (
          <Settings settings={settings} compact={compact} />
        ) : (
          <span style={{ fontFamily: HUD_FONT, fontSize: 14, lineHeight: '20px', color: look.palette.sub }}>
            {compact ? 'The match keeps going while this menu is open.' : 'The match keeps going while this menu is open. Click Resume to grab the mouse again.'}
          </span>
        )}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <Button size="md" variant="ghost" color="secondary" pill label="Leave" accessibility={{ label: 'Leave Sunset City' }} onPress={onLeave} />
          <div style={{ flex: 1 }} />
          <Button
            size="md"
            variant="outline"
            color="secondary"
            pill
            label={showSettings ? 'Hide settings' : 'Settings'}
            onPress={() => {
              setShowSettings((open) => !open);
            }}
          />
          <Button size="md" variant="primary" pill label="Resume" onPress={onResume} />
        </div>
      </div>
    </div>
  );
}
