import { Button } from '@stage-labs/kit/react-native/button';
import { useCallback, useState } from 'react';
import { CheckBox } from '@stage-labs/kit/react-native/check-box';
import { Slider } from '@stage-labs/kit/react-native/slider';
import { POINTER_CAN_HOVER } from '../../ui';
import { Select } from '../../components/Select';
import { SETTING_LIMITS, type QualityChoice, type TimeChoice } from '../core/settings';
import { useStore } from '../core/store';
import type { GameContext } from '../core/types';
import { centered, HUD_FONT, HUD_HEAD, percent, useEscape, useHudLook, useShortFrame } from './styles';

const QUALITY_OPTIONS: { value: QualityChoice; label: string }[] = [
  { value: 'auto', label: 'Automatic' },
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
  { value: 'ultra', label: 'Ultra' },
];

const UNIT_OPTIONS: { value: string; label: string }[] = [
  { value: 'kmh', label: 'km/h' },
  { value: 'mph', label: 'mph' },
];

const TIME_OPTIONS: { value: TimeChoice; label: string }[] = [
  { value: 'live', label: 'Shared clock' },
  { value: 'morning', label: 'Morning' },
  { value: 'noon', label: 'Noon' },
  { value: 'sunset', label: 'Sunset' },
  { value: 'night', label: 'Night' },
];

export const FOOT_HINT = 'Right click aim · R reload · G grenade · Hold Q weapons · E use · M map';
export const CAR_HINT = 'W S drive · A D steer · Space brake · H horn · Right click aim out the window · E get out';

const CONTROLS: readonly (readonly [string, string])[] = [
  ['W A S D', 'Move'],
  ['Click', 'Shoot'],
  ['Shift', 'Sprint, steady scope'],
  ['Right click', 'Aim and scope'],
  ['Space', 'Jump, brake'],
  ['R', 'Reload'],
  ['E', 'Drive, steal, doors'],
  ['G', 'Grenade'],
  ['H', 'Horn'],
  ['Q', 'Weapon wheel'],
  ['V', 'Camera'],
  ['1 to 9', 'Pick a weapon'],
  ['M', 'Map'],
  ['Tab', 'Scores'],
];

const SHORT_PAUSE = 580;

function KeyRow({ keys, action, look }: { keys: string; action: string; look: ReturnType<typeof useHudLook> }): React.ReactElement {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
      <span
        style={{
          flex: 'none',
          padding: '2px 8px',
          borderRadius: 6,
          backgroundColor: look.palette.inputBg,
          fontFamily: HUD_HEAD,
          fontSize: 13,
          lineHeight: '20px',
          color: look.palette.link,
          whiteSpace: 'nowrap',
        }}
      >
        {keys}
      </span>
      <span
        style={{
          fontFamily: HUD_FONT,
          fontSize: 14,
          lineHeight: '20px',
          color: look.palette.sub,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
      >
        {action}
      </span>
    </div>
  );
}

export function PauseMenu({ ctx, onLeave }: { ctx: GameContext; onLeave: () => void }): React.ReactElement {
  const look = useHudLook();
  const short = useShortFrame(ctx.root, SHORT_PAUSE);
  const [controls, setControls] = useState(false);
  const showControls = !short || controls;
  return (
    <div style={{ ...centered, padding: short ? '68px 16px 12px' : 16, boxSizing: 'border-box' }}>
      <div
        role="dialog"
        aria-label="Sunset City"
        style={{ ...look.panel, width: 520, maxHeight: '100%', gap: short ? 10 : 14, overflow: 'hidden' }}
      >
        <span style={{ flex: 'none', fontFamily: HUD_HEAD, fontSize: short ? 20 : 22, color: look.palette.link }}>Sunset City</span>
        <div style={{ minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <span style={{ fontFamily: HUD_FONT, fontSize: 15, lineHeight: '22px', color: look.palette.sub }}>
            {short
              ? 'Take any car, buy guns at Sunset Arms and knock out your friends.'
              : 'Take any car, buy guns at Sunset Arms, get a mustache or a beard at Sunset Barbers, rob the bank and knock out your friends. Weapons, armor and ammo glow around the city. Stay out of sight to lose the police.'}
          </span>
          {showControls ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', columnGap: 16, rowGap: 6 }}>
              {CONTROLS.map(([keys, action]) => (
                <KeyRow key={keys} keys={keys} action={action} look={look} />
              ))}
            </div>
          ) : null}
          {short ? null : (
            <span style={{ fontFamily: HUD_FONT, fontSize: 13, lineHeight: '18px', color: look.palette.sub }}>
              Press Esc to get your mouse back.
            </span>
          )}
        </div>
        <div style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 8 }}>
          <Button
            size="md"
            variant="ghost"
            color="secondary"
            pill
            label="Leave"
            accessibility={{ label: 'Leave Sunset City' }}
            onPress={onLeave}
          />
          <div style={{ flex: 1 }} />
          {short ? (
            <Button
              size="md"
              variant="ghost"
              color="secondary"
              pill
              label={controls ? 'Hide keys' : 'Keys'}
              accessibility={{ label: controls ? 'Hide the controls' : 'Show the controls' }}
              onPress={() => {
                setControls((value) => !value);
              }}
            />
          ) : null}
          <Button
            size="md"
            variant="outline"
            color="secondary"
            pill
            label="Settings"
            onPress={() => {
              ctx.ui.patch({ settingsOpen: true });
            }}
          />
          <Button
            size="md"
            variant="primary"
            pill
            label="Play"
            onPress={() => {
              ctx.input.lock();
            }}
          />
        </div>
      </div>
    </div>
  );
}

export function Scoreboard({ ctx, onLeave, peek }: { ctx: GameContext; onLeave: () => void; peek: boolean }): React.ReactElement {
  const look = useHudLook();
  const scores = useStore(ctx.hudState, (state) => state.scores);
  const close = useCallback((): void => {
    ctx.ui.patch({ scoresOpen: false });
  }, [ctx]);
  useEscape(close);
  return (
    <div style={{ ...centered, padding: 16, boxSizing: 'border-box' }}>
      <div role="dialog" aria-label="Scores" style={{ ...look.panel, maxHeight: '100%', overflow: 'hidden' }}>
        <span style={{ flex: 'none', fontFamily: HUD_HEAD, fontSize: 20, color: look.palette.link }}>Scores</span>
        <div style={{ minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 12 }}>
          {scores.map((row) => (
            <div key={row.id} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ width: 12, height: 12, borderRadius: 999, backgroundColor: row.color, flex: 'none' }} />
              <span
                style={{
                  flex: 1,
                  minWidth: 0,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  fontFamily: HUD_FONT,
                  fontSize: 15,
                  color: look.palette.link,
                }}
              >
                {row.me ? `${row.name} (you)` : row.name}
              </span>
              <span style={{ fontFamily: HUD_HEAD, fontSize: 15, color: look.palette.link }}>{`${row.kos} KO`}</span>
            </div>
          ))}
        </div>
        {peek ? null : (
          <div style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 8 }}>
            <Button
              size="md"
              variant="ghost"
              color="secondary"
              pill
              label="Leave game"
              accessibility={{ label: 'Leave Sunset City' }}
              onPress={onLeave}
            />
            <div style={{ flex: 1 }} />
            <Button
              size="md"
              variant="primary"
              pill
              label="Close"
              onPress={() => {
                close();
                if (POINTER_CAN_HOVER) ctx.input.lock();
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}

export function SettingsPanel({ ctx }: { ctx: GameContext }): React.ReactElement {
  const look = useHudLook();
  const settings = useStore(ctx.settings);
  const short = useShortFrame(ctx.root, SHORT_PAUSE);
  const row = (label: string, control: React.ReactElement, value?: string): React.ReactElement => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 36 }}>
      <span style={{ width: 120, flex: 'none', fontFamily: HUD_FONT, fontSize: 14, color: look.palette.link }}>{label}</span>
      <div style={{ flex: 1, minWidth: 0 }}>{control}</div>
      {value === undefined ? null : (
        <span style={{ width: 44, flex: 'none', textAlign: 'right', fontFamily: HUD_FONT, fontSize: 14, color: look.palette.sub }}>
          {value}
        </span>
      )}
    </div>
  );
  const close = useCallback((): void => {
    ctx.ui.patch({ settingsOpen: false });
  }, [ctx]);
  useEscape(close, true);
  return (
    <div
      style={{
        ...centered,
        pointerEvents: 'auto',
        backgroundColor: 'rgba(0, 0, 0, 0.18)',
        padding: short ? '68px 16px 12px' : 16,
        boxSizing: 'border-box',
      }}
    >
      <div role="dialog" aria-label="Game settings" style={{ ...look.panel, width: 440, gap: 10, maxHeight: '100%', overflowY: 'auto' }}>
        <span style={{ fontFamily: HUD_HEAD, fontSize: 20, color: look.palette.link }}>Settings</span>
        {row(
          'Look speed',
          <Slider
            min={SETTING_LIMITS.sensitivity.min}
            max={SETTING_LIMITS.sensitivity.max}
            steps={28}
            value={settings.sensitivity}
            showValue={false}
            accessibility={{ label: 'Look speed' }}
            onChange={(value) => {
              ctx.settings.patch({ sensitivity: Math.round(value * 10) / 10 });
            }}
          />,
          `${settings.sensitivity.toFixed(1)}x`,
        )}
        {row(
          'Invert look',
          <CheckBox
            displayStyle="switch"
            value={settings.invertY}
            accessibility={{ label: 'Invert look up and down' }}
            onChange={(value) => {
              ctx.settings.patch({ invertY: value });
            }}
          />,
        )}
        {row(
          'Field of view',
          <Slider
            min={SETTING_LIMITS.fov.min}
            max={SETTING_LIMITS.fov.max}
            steps={SETTING_LIMITS.fov.max - SETTING_LIMITS.fov.min}
            value={settings.fov}
            showValue={false}
            accessibility={{ label: 'Field of view' }}
            onChange={(value) => {
              ctx.settings.patch({ fov: Math.round(value) });
            }}
          />,
          `${settings.fov}°`,
        )}
        {row(
          'Volume',
          <Slider
            min={0}
            max={1}
            steps={20}
            value={settings.volume}
            showValue={false}
            accessibility={{ label: 'Volume' }}
            onChange={(value) => {
              ctx.settings.patch({ volume: Math.round(value * 100) / 100, muted: false });
            }}
          />,
          settings.muted ? 'Off' : percent(settings.volume),
        )}
        {row(
          'City sounds',
          <Slider
            min={0}
            max={1}
            steps={20}
            value={settings.ambience}
            showValue={false}
            accessibility={{ label: 'City sounds volume' }}
            onChange={(value) => {
              ctx.settings.patch({ ambience: Math.round(value * 100) / 100 });
            }}
          />,
          percent(settings.ambience),
        )}
        {row(
          'Headphones',
          <CheckBox
            displayStyle="switch"
            value={settings.spatial}
            accessibility={{ label: 'Use 3D sound for headphones' }}
            onChange={(value) => {
              ctx.settings.patch({ spatial: value });
            }}
          />,
        )}
        {row(
          'Graphics',
          <Select
            label="Graphics"
            options={QUALITY_OPTIONS}
            value={settings.quality}
            onChange={(value) => {
              ctx.settings.patch({ quality: value as QualityChoice });
            }}
          />,
        )}
        {row(
          'Speed',
          <Select
            label="Speed"
            options={UNIT_OPTIONS}
            value={settings.units}
            onChange={(value) => {
              ctx.settings.patch({ units: value === 'mph' ? 'mph' : 'kmh' });
            }}
          />,
        )}
        {row(
          'Time of day',
          <Select
            label="Time of day"
            options={TIME_OPTIONS}
            value={settings.time}
            onChange={(value) => {
              ctx.settings.patch({ time: value as TimeChoice });
            }}
          />,
        )}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
          <Button
            size="md"
            variant="primary"
            pill
            label="Done"
            onPress={() => {
              close();
              if (POINTER_CAN_HOVER) ctx.input.lock();
            }}
          />
        </div>
      </div>
    </div>
  );
}
