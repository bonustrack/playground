import { translate, useLanguage } from '../../language';
import type { Session } from '../match/session';
import { HUD_FONT, HUD_HEAD, useHudLook } from '../ui/styles';
import { DIFFICULTIES, type Bot, type Difficulty } from './roster';

export function BotCard({ bot, host, portrait, narrow }: { bot: Bot; host: Session | null; portrait: string; narrow: boolean }): React.ReactElement {
  useLanguage();
  const { palette } = useHudLook();
  const size = narrow ? 48 : 64;
  const look = bot.look === 'breakwater' ? 'Breakwater' : 'Solstice';
  return (
    <div
      role="listitem"
      aria-label={translate('{0}, Bot, {1}, {2}', bot.name, bot.difficulty, look)}
      style={{
        position: 'relative',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 5,
        padding: '12px 6px',
        borderRadius: 16,
        backgroundColor: palette.inputBg,
        fontFamily: HUD_FONT,
        color: palette.link,
      }}
    >
      <img src={portrait} alt="" width={size} height={size} draggable={false} style={{ borderRadius: 999, backgroundColor: palette.bg }} />
      {host ? (
        <button
          type="button"
          aria-label={translate('Remove bot {0}', bot.name)}
          onClick={() => host.removeBot(bot.id)}
          style={{ position: 'absolute', right: 0, top: 0, width: 40, height: 40, fontFamily: HUD_FONT, fontSize: 24, cursor: 'pointer', color: palette.sub, border: 0, background: 'transparent' }}
        >
          ×
        </button>
      ) : null}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontFamily: HUD_HEAD, fontSize: 14 }}>
        {bot.name}
        <span style={{ padding: '1px 7px', backgroundColor: palette.bg, borderRadius: 999, fontSize: 12 }}>{translate('Bot')}</span>
      </div>
      <span style={{ fontSize: 12, color: palette.sub }}>{look}</span>
      {host ? (
        <select
          aria-label={translate('Difficulty for {0}', bot.name)}
          value={bot.difficulty}
          onChange={(event) => host.setDifficulty(bot.id, event.currentTarget.value as Difficulty)}
          style={{ backgroundColor: palette.bg, color: palette.link, border: 0, borderRadius: 10, fontFamily: HUD_FONT, fontSize: 14, height: 32, padding: '0 8px', cursor: 'pointer' }}
        >
          {DIFFICULTIES.map((level) => <option key={level} value={level}>{translate(level)}</option>)}
        </select>
      ) : (
        <span style={{ fontSize: 14, lineHeight: '32px' }}>{bot.difficulty}</span>
      )}
    </div>
  );
}
