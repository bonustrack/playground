import { translate, useLanguage } from '../../language';
import { Button } from '@stage-labs/kit/react-native/button';
import { useMemo, useSyncExternalStore } from 'react';
import type { FaceInput } from '../../race/faces';
import { isBotId } from '../bots/roster';
import { useStore } from '../core/store';
import type { FeedEntry, ScoreRow } from '../match/ledger';
import type { Session } from '../match/session';
import { Portrait } from './Portrait';
import { centered, HUD_FONT, HUD_HEAD, useHudLook } from './styles';

const NO_SUBSCRIPTION = (): (() => void) => () => undefined;

function useLedgerVersion(session: Session): number {
  const ledger = session.ledger();
  return useSyncExternalStore(ledger ? ledger.subscribe : NO_SUBSCRIPTION, () => ledger?.version ?? -1);
}

export function useLedgerRows(session: Session): ScoreRow[] {
  const version = useLedgerVersion(session);
  return useMemo(() => (version >= -1 ? (session.ledger()?.rows() ?? []) : []), [session, version]);
}

export function useLedgerFeed(session: Session): readonly FeedEntry[] {
  const version = useLedgerVersion(session);
  return useMemo(() => (version >= -1 ? [...(session.ledger()?.feed ?? [])] : []), [session, version]);
}

export function Scoreboard({
  session,
  faces,
  title,
  footer,
}: {
  session: Session;
  faces: Record<string, FaceInput>;
  title: string;
  footer?: React.ReactNode;
}): React.ReactElement {
  useLanguage();
  const look = useHudLook();
  const rows = useLedgerRows(session);
  const botsLeft = useStore(session.store, (state) => state.botsLeft);
  const limit = session.ledger()?.config.killLimit ?? 0;
  return (
    <div style={{ ...centered, padding: 16, boxSizing: 'border-box', pointerEvents: footer ? 'auto' : 'none' }}>
      <div role="dialog" aria-label={translate('Scores')} style={{ ...look.panel, width: 520, maxHeight: '100%', overflow: 'hidden', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
          <span style={{ flex: 1, fontFamily: HUD_HEAD, fontSize: 20, color: look.palette.link }}>{title}</span>
          <span style={{ fontFamily: HUD_FONT, fontSize: 13, color: look.palette.sub }}>{translate('Free Run, first to {0}', limit)}</span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '16px 32px minmax(0, 1fr) 32px 40px', alignItems: 'center', columnGap: 6, rowGap: 8, minHeight: 0, overflowY: 'auto' }}>
          <span />
          <span />
          <span style={{ fontFamily: HUD_FONT, fontSize: 12, color: look.palette.sub }}>{translate('Player')}</span>
          <span style={{ fontFamily: HUD_FONT, fontSize: 12, color: look.palette.sub, textAlign: 'right' }}>{translate('Kills')}</span>
          <span style={{ fontFamily: HUD_FONT, fontSize: 12, color: look.palette.sub, textAlign: 'right' }}>{translate('Deaths')}</span>
          {rows.map((row, index) => {
            const person = session.person(row.id);
            const me = row.id === session.myId;
            return (
              <div key={row.id} role="row" aria-label={translate('{0}{1}: {2} kills, {3} deaths', person.name, me ? translate(' (you)') : '', row.kills, row.deaths)} style={{ display: 'contents' }}>
                <span style={{ fontFamily: HUD_HEAD, fontSize: 14, color: look.palette.sub }}>{index + 1}</span>
                <Portrait face={isBotId(row.id) ? undefined : faces[row.id]} name={person.name} color={person.color} size={32} me={me} />
                <span
                  style={{
                    minWidth: 0,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    fontFamily: me ? HUD_HEAD : HUD_FONT,
                    fontSize: 15,
                    color: row.left || row.away ? look.palette.sub : look.palette.link,
                  }}
                >
                  {`${person.name}${me ? translate(' (you)') : ''}${row.left ? translate(', left') : row.away ? translate(', away') : ''}`}
                </span>
                <span data-kills={row.kills} style={{ fontFamily: HUD_HEAD, fontSize: 16, color: look.palette.link, textAlign: 'right' }}>
                  {row.kills}
                </span>
                <span data-deaths={row.deaths} style={{ fontFamily: HUD_FONT, fontSize: 16, color: look.palette.sub, textAlign: 'right' }}>
                  {row.deaths}
                </span>
              </div>
            );
          })}
        </div>
        {botsLeft ? <span style={{ fontFamily: HUD_FONT, fontSize: 14, color: look.palette.sub }}>{translate('The bots left with the host.')}</span> : null}
        {footer}
      </div>
    </div>
  );
}

export function Results({ session, faces, secondsLeft, onLeave }: { session: Session; faces: Record<string, FaceInput>; secondsLeft: number; onLeave: () => void }): React.ReactElement {
  useLanguage();
  const rows = useLedgerRows(session);
  const [first, second] = rows;
  const winner = first && second && first.kills > second.kills ? first : null;
  const title = winner ? (winner.id === session.myId ? translate('You won') : translate('{0} won', session.person(winner.id).name)) : first && second ? translate('Draw') : translate('Match over');
  const look = useHudLook();
  return (
    <Scoreboard
      session={session}
      faces={faces}
      title={title}
      footer={
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Button size="md" variant="ghost" color="secondary" pill label={translate('Leave')} accessibility={{ label: translate('Leave Sunset City') }} onPress={onLeave} />
          <span style={{ flex: 1, fontFamily: HUD_FONT, fontSize: 13, color: look.palette.sub, textAlign: 'right' }}>{translate('Lobby in {0}', secondsLeft)}</span>
          <Button
            size="md"
            variant="primary"
            pill
            label={translate('Back to lobby')}
            onPress={() => {
              session.backToLobby();
            }}
          />
        </div>
      }
    />
  );
}
