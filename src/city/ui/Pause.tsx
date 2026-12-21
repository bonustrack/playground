import { translate, useLanguage } from '../../language';
import { Button } from '@stage-labs/kit/react-native/button';
import { CheckBox } from '@stage-labs/kit/react-native/check-box';
import { Slider } from '@stage-labs/kit/react-native/slider';
import { useState } from 'react';
import { Select } from '../../components/Select';
import { SETTING_LIMITS, type CitySettings, type QualityChoice } from '../core/settings';
import { useStore, type Store } from '../core/store';
import { centered, HUD_FONT, HUD_HEAD, useHudLook } from './styles';

const QUALITY_OPTIONS: { value: QualityChoice; label: string }[] = [
  { value: 'auto', get label() { return translate('Automatic'); } },
  { value: 'low', get label() { return translate('Performance'); } },
  { value: 'medium', get label() { return translate('Balanced'); } },
  { value: 'high', get label() { return translate('Native'); } },
  { value: 'ultra', label: 'Ultra' },
];

function Settings({ settings, compact }: { settings: Store<CitySettings>; compact: boolean }): React.ReactElement {
  useLanguage();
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
        translate('Look speed'),
        <Slider
          min={sensitivity.min}
          max={sensitivity.max}
          steps={Math.round((sensitivity.max - sensitivity.min) * 10)}
          value={current}
          showValue={false}
          accessibility={{ label: translate('Look speed') }}
          onChange={(next) => {
            const rounded = Math.round(next * 10) / 10;
            settings.patch(compact ? { touchSensitivity: rounded } : { sensitivity: rounded });
          }}
        />,
        current.toFixed(1),
      )}
      {row(
        translate('Invert look'),
        <CheckBox
          displayStyle="switch"
          value={value.invertY}
          accessibility={{ label: translate('Invert look up and down') }}
          onChange={(next) => {
            settings.patch({ invertY: next });
          }}
        />,
      )}
      {row(
        translate('Field of view'),
        <Slider
          min={SETTING_LIMITS.fov.min}
          max={SETTING_LIMITS.fov.max}
          steps={SETTING_LIMITS.fov.max - SETTING_LIMITS.fov.min}
          value={value.fov}
          showValue={false}
          accessibility={{ label: translate('Field of view') }}
          onChange={(next) => {
            settings.patch({ fov: Math.round(next) });
          }}
        />,
        `${value.fov}°`,
      )}
      {row(
        translate('Volume'),
        <Slider
          min={0}
          max={1}
          steps={20}
          value={value.volume}
          showValue={false}
          accessibility={{ label: translate('Volume') }}
          onChange={(next) => {
            settings.patch({ volume: Math.round(next * 100) / 100, muted: false });
          }}
        />,
        value.muted ? translate('Off') : `${Math.round(value.volume * 100)}%`,
      )}
      {row(
        translate('60 fps'),
        <CheckBox
          displayStyle="switch"
          value={value.fastFrames}
          accessibility={{ label: translate('60 fps') }}
          onChange={(fastFrames) => settings.patch({ fastFrames })}
        />,
      )}
      {row(
        translate('Exposure'),
        <Slider
          min={-2}
          max={2}
          steps={40}
          value={value.exposure}
          showValue={false}
          accessibility={{ label: translate('Exposure in stops') }}
          onChange={(next) => settings.patch({ exposure: Math.round(next * 10) / 10 })}
        />,
        translate('{0} EV', value.exposure),
      )}
      {row(
        translate('Curved lens'),
        <CheckBox displayStyle="switch" value={value.barrel} accessibility={{ label: translate('Barrel distortion') }}
          onChange={(barrel) => settings.patch({ barrel })} />,
      )}
      {'gpu' in navigator && window.matchMedia('(dynamic-range: high)').matches && row(
        translate('Extended HDR'),
        <CheckBox displayStyle="switch" value={value.hdr} accessibility={{ label: translate('Extended HDR output') }}
          onChange={(hdr) => settings.patch({ hdr })} />,
      )}
      {row(
        translate('Graphics'),
        <Select
          label={translate('Graphics')}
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
  useLanguage();
  const look = useHudLook();
  const [showSettings, setShowSettings] = useState(false);
  return (
    <div style={{ ...centered, pointerEvents: 'auto', backgroundColor: 'rgba(6, 8, 14, 0.35)', padding: 16, boxSizing: 'border-box' }}>
      <div role="dialog" aria-label={translate('Match menu')} style={{ ...look.panel, width: 460, maxHeight: '100%', overflowY: 'auto', gap: 12 }}>
        <span style={{ fontFamily: HUD_HEAD, fontSize: 20, color: look.palette.link }}>{translate('Saltworks, Free Run')}</span>
        {showSettings ? (
          <Settings settings={settings} compact={compact} />
        ) : (
          <span style={{ fontFamily: HUD_FONT, fontSize: 14, lineHeight: '20px', color: look.palette.sub }}>
            {compact ? translate('The match keeps going while this menu is open.') : translate('The match keeps going while this menu is open. Click Resume to grab the mouse again.')}
          </span>
        )}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <Button size="md" variant="ghost" color="secondary" pill label={translate('Leave')} accessibility={{ label: translate('Leave Sunset City') }} onPress={onLeave} />
          <div style={{ flex: 1 }} />
          <Button
            size="md"
            variant="outline"
            color="secondary"
            pill
            label={showSettings ? translate('Hide settings') : translate('Settings')}
            onPress={() => {
              setShowSettings((open) => !open);
            }}
          />
          <Button size="md" variant="primary" pill label={translate('Resume')} onPress={onResume} />
        </div>
      </div>
    </div>
  );
}
