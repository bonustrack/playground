import { translate, useLanguage } from '../language';
import { IconCrown } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCrown';
import { withAlpha } from '@stage-labs/kit/badge';
import { Button } from '@stage-labs/kit/react-native/button';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { fontName } from '@stage-labs/kit/tokens';
import { useEffect } from 'react';
import { Avatar } from '../components/Avatar';
import { Picture } from '../misterwhite/parts';
import { ICON_SIZE } from '../ui';
import { HERO_URL } from './cards';
import { TOP_BAND } from './Lobby';
import { useLook } from './parts';
import { MIN_PLAYERS } from './rules';
import { playOnce } from './sounds';
import type { Model, PlayerView } from './useGame';

export function Over({
  model,
  width,
  height,
  starting,
  onPlayAgain,
  onLobby,
}: {
  model: Model;
  width: number;
  height: number;
  starting: boolean;
  onPlayAgain: () => void;
  onLobby: () => void;
}): React.ReactElement | null {
  useLanguage();
  const look = useLook();
  const flow = model.flow;
  useEffect(() => {
    if (flow) playOnce(`${flow.g}:over`, 'win');
  }, [flow]);
  if (!flow) return null;
  const narrow = width < 600;
  const short = height < 520;
  const side = height < 440 && width >= 600;
  const ranked = [...model.players].sort((a, b) => b.total - a.total || a.seat - b.seat);
  const best = ranked[0]?.total ?? 0;
  const winners = ranked.filter((player) => player.total === best && best > 0);
  const podium = ranked.slice(0, 3);
  const title = winners.length === 0 ? translate('Game over') : winners.length === 1 ? `${winners[0]?.isMe ? translate('You win') : translate('{0} wins', winners[0]?.name ?? '')}!` : translate('It’s a shared win!');
  const subtitle =
    winners.length > 1 ? translate('{0} share the top spot with {1} points.', winners.map((player) => (player.isMe ? translate('You') : player.name)).join(translate(' and ')), best) : translate('After {0} {1} of pictures and bluffs.', flow.round, flow.round === 1 ? translate('round') : translate('rounds'));
  const canPlay = model.lobby.length >= MIN_PLAYERS && model.lobby.some((entry) => entry.isMe);
  const heights = [short ? 64 : 96, short ? 48 : 72, short ? 36 : 54];
  const podiumOrder = podium.length === 3 ? [podium[1], podium[0], podium[2]] : podium;
  const place = (player: PlayerView | undefined): number => (player ? ranked.indexOf(player) : -1);
  const rank = (player: PlayerView): number => ranked.filter((other) => other.total > player.total).length + 1;
  const scores = (
    <section aria-label={translate('Final scores')} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      {ranked.map((player) => {
        const top = best > 0 && player.total === best;
        return (
          <div key={player.seat} style={{ display: 'flex', alignItems: 'center', gap: 12, height: side ? 44 : 52, flex: 'none', padding: '0 12px', borderRadius: 12, backgroundColor: top ? withAlpha(look.gold, look.dark ? 0.14 : 0.1) : 'transparent' }}>
            <span style={{ width: 18, fontFamily: fontName.head, fontSize: 15, color: top ? look.gold : look.sub, textAlign: 'center' }}>{rank(player)}</span>
            <Avatar address={player.avatar} name={player.name} color={player.color} size={32} />
            <span style={{ flex: 1, minWidth: 0, fontFamily: fontName.sans, fontSize: 16, color: look.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {player.isMe ? translate('{0} (you)', player.name) : player.name}
            </span>
            <span style={{ fontFamily: fontName.head, fontSize: 16, color: look.text }}>
              {player.total} {player.total === 1 ? 'pt' : 'pts'}
            </span>
          </div>
        );
      })}
    </section>
  );
  const footer = (
    <footer style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 10, padding: narrow ? '10px 12px' : '12px 20px', borderTop: `1px solid ${look.border}`, backgroundColor: look.bg }}>
      <span style={{ flex: 1, minWidth: 0, fontFamily: fontName.sans, fontSize: 15, color: look.sub }}>
        {canPlay ? translate('{0} players ready for a rematch.', model.lobby.length) : translate('Join the lobby to play again.')}
      </span>
      <Button size="lg" variant="ghost" color="secondary" pill label={translate('Lobby')} accessibility={{ label: translate('Back to the lobby') }} onPress={onLobby} />
      <Button size="lg" variant="primary" pill label={starting ? translate('Shuffling…') : translate('Play again')} disabled={!canPlay || starting} onPress={onPlayAgain} />
    </footer>
  );
  if (side) {
    return (
      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column' }}>
        <div style={{ height: TOP_BAND, flex: 'none' }} />
        <div style={{ flex: 1, minHeight: 0, display: 'flex', gap: 16, padding: '0 20px 12px' }}>
          <div className="mw-rise" style={{ position: 'relative', flex: '0 1 340px', minWidth: 0, borderRadius: 20, overflow: 'hidden', backgroundColor: '#0b1418', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Picture src={HERO_URL} alt="" position="center" style={{ opacity: 0.42 }} />
            <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(4,10,14,0.35) 0%, rgba(4,10,14,0.85) 100%)' }} />
            <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, padding: 16, textAlign: 'center', color: '#ffffff' }}>
              {winners.length > 0 ? (
                <div aria-label={translate('Winners')} role="list" style={{ display: 'flex', gap: 8 }}>
                  {winners.slice(0, 3).map((player) => (
                    <span role="listitem" key={player.seat} aria-label={translate('{0}, {1} points', player.name, player.total)} className="mw-pop" style={{ display: 'flex', borderRadius: 999, border: '2px solid #f2c45a' }}>
                      <Avatar address={player.avatar} name={player.name} color={player.color} size={48} />
                    </span>
                  ))}
                </div>
              ) : null}
              <span style={{ fontFamily: fontName.head, fontSize: 24, lineHeight: 1.1 }}>{title}</span>
              <span style={{ fontFamily: fontName.sans, fontSize: 14, color: 'rgba(255,255,255,0.82)' }}>{subtitle}</span>
            </div>
          </div>
          <div className="mw-scroll" style={{ flex: 1, minWidth: 0, overflowY: 'auto' }}>
            {scores}
          </div>
        </div>
        {footer}
      </div>
    );
  }
  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column' }}>
      <div style={{ height: TOP_BAND, flex: 'none' }} />
      <div className="mw-scroll" style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: narrow ? '0 12px 20px' : '0 20px 24px' }}>
        <div style={{ maxWidth: 760, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div className="mw-rise" style={{ position: 'relative', borderRadius: 20, overflow: 'hidden', backgroundColor: '#0b1418', padding: narrow ? '18px 16px 0' : '24px 24px 0', flex: 'none' }}>
            <Picture src={HERO_URL} alt="" position="center" style={{ opacity: 0.42 }} />
            <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(4,10,14,0.35) 0%, rgba(4,10,14,0.85) 100%)' }} />
            <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, textAlign: 'center', color: '#ffffff' }}>
              <span style={{ fontFamily: fontName.head, fontSize: narrow ? 28 : 36, lineHeight: 1.05 }}>{title}</span>
              <span style={{ fontFamily: fontName.sans, fontSize: 15, color: 'rgba(255,255,255,0.82)' }}>{subtitle}</span>
            </div>
            <div aria-label={translate('Podium')} role="list" style={{ position: 'relative', display: 'flex', justifyContent: 'center', alignItems: 'flex-end', gap: narrow ? 8 : 16, marginTop: short ? 12 : 20 }}>
              {podiumOrder.map((player) => {
                if (!player) return null;
                const rank = place(player);
                const top = player.total === best && best > 0;
                return (
                  <div role="listitem" key={player.seat} aria-label={translate('{0}, {1} points', player.name, player.total)} className="mw-pop" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, width: narrow ? 96 : 128, animationDelay: `${rank * 160}ms` }}>
                    {top ? <Glyph icon={IconCrown} size={ICON_SIZE} color="#f2c45a" /> : <span style={{ height: ICON_SIZE }} />}
                    <span style={{ display: 'flex', borderRadius: 999, border: `2px solid ${top ? '#f2c45a' : 'rgba(255,255,255,0.4)'}` }}>
                      <Avatar address={player.avatar} name={player.name} color={player.color} size={64} />
                    </span>
                    <span style={{ fontFamily: fontName.head, fontSize: 15, color: '#ffffff', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{player.isMe ? translate('You') : player.name}</span>
                    <div
                      style={{
                        width: '100%',
                        height: heights[rank] ?? 36,
                        borderRadius: '12px 12px 0 0',
                        backgroundColor: top ? 'rgba(242,196,90,0.9)' : 'rgba(255,255,255,0.16)',
                        display: 'flex',
                        alignItems: 'flex-start',
                        justifyContent: 'center',
                        paddingTop: 8,
                        fontFamily: fontName.head,
                        fontSize: 18,
                        color: top ? '#2a1d02' : '#ffffff',
                      }}
                    >
                      {player.total}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          {scores}
        </div>
      </div>
      {footer}
    </div>
  );
}
