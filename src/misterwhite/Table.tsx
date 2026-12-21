import { translate, useLanguage } from '../language';
import { IconBubbleText } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconBubbleText';
import { IconDotGrid1x3Horizontal } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconDotGrid1x3Horizontal';
import { withAlpha } from '@stage-labs/kit/badge';
import { Button } from '@stage-labs/kit/react-native/button';
import { DropdownMenu, DropdownMenuItem } from '@stage-labs/kit/react-native/dropdown-menu';
import { fontName } from '@stage-labs/kit/tokens';
import { useEffect, useRef, useState } from 'react';
import { Avatar } from '../components/Avatar';
import { FLAT_MENU } from '../components/Select';
import { ACTIVITY_CLOSE_SPACE } from '../ui';
import type { TableActions, TableModel } from './model';
import { MAX_CLUE_LENGTH, ROLE_NAMES, clueGivesAway, remainingCounts, type Role } from './rules';
import {
  Face,
  FaceThumb,
  RoleChip,
  RoundButton,
  SecretCard,
  Sheet,
  TextInput,
  TimerChip,
  pluralRole,
  remainingMs,
  useClock,
  useLook,
  useSize,
} from './parts';
import { CardsStage, CluesStage, DiscussStage, GuessStage, ResultStage, VoteStage } from './Stages';
import { playOnce } from './sounds';

const LOG_WIDTH = 300;
const TIMER_WIDTH = 86;

function MoreMenu({ items }: { items: { label: string; danger?: boolean; onPress: () => void }[] }): React.ReactElement {
  useLanguage();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent): void => {
      if (event.target instanceof Node && rootRef.current?.contains(event.target)) return;
      setOpen(false);
    };
    const escape = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', close, true);
    window.addEventListener('keydown', escape);
    return () => {
      window.removeEventListener('pointerdown', close, true);
      window.removeEventListener('keydown', escape);
    };
  }, [open]);
  return (
    <div ref={rootRef} style={{ position: 'relative', flex: 'none' }}>
      <RoundButton
        label={translate('Game menu')}
        icon={IconDotGrid1x3Horizontal}
        expanded={open}
        onPress={() => {
          setOpen((current) => !current);
        }}
      />
      {open ? (
        <div role="menu" style={{ position: 'absolute', top: 48, right: 0, zIndex: 60, display: 'flex', minWidth: 220 }}>
          <DropdownMenu style={FLAT_MENU}>
            {items.map((item) => (
              <DropdownMenuItem
                key={item.label}
                label={item.label}
                danger={item.danger}
                onPress={() => {
                  setOpen(false);
                  item.onPress();
                }}
              />
            ))}
          </DropdownMenu>
        </div>
      ) : null}
    </div>
  );
}

function hiddenSummary(model: TableModel): string {
  const { game, flow, seats } = model;
  const left = remainingCounts(
    game,
    flow.out,
    seats.map((seat) => seat.role),
  );
  const hidden = (['uc', 'mw'] as const)
    .filter((role) => left[role] > 0)
    .map((role) => `${left[role]} ${left[role] === 1 ? ROLE_NAMES[role] : pluralRole(role)}`);
  if (flow.phase === 'guess') return translate('Mister White is guessing the word');
  return hidden.length > 0 ? translate('Still hidden: {0}', hidden.join(translate(' and '))) : translate('Every impostor is out');
}

function ClueLog({ model }: { model: TableModel }): React.ReactElement {
  useLanguage();
  const look = useLook();
  const { flow, seats, game } = model;
  const rounds = flow.phase === 'cards' ? [] : Array.from({ length: flow.round }, (_, index) => flow.round - index);
  const out = flow.out.map((index) => seats[index]).filter((seat) => seat !== undefined);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {flow.phase === 'cards' ? null : (
        <span style={{ fontFamily: fontName.sans, fontSize: 15, color: look.sub }}>{hiddenSummary(model)}</span>
      )}
      {rounds.length === 0 ? (
        <span style={{ fontFamily: fontName.sans, fontSize: 15, color: look.sub }}>{translate('Clues show up here as players type them.')}</span>
      ) : null}
      {rounds.map((round) => {
        const current = round === flow.round;
        const order = current
          ? flow.order
          : game.seats.map((_, index) => index).filter((index) => (seats[index]?.clues[round - 1] ?? '') !== '');
        return (
          <section key={round} aria-label={translate('Round {0}', round)} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span style={{ fontFamily: fontName.head, fontSize: 14, color: look.sub, textTransform: 'uppercase', letterSpacing: 1 }}>
              {translate('Round')} {round}
            </span>
            {order.length === 0 ? <span style={{ fontFamily: fontName.sans, fontSize: 15, color: look.sub }}>{translate('No typed clues.')}</span> : null}
            {order.map((index, position) => {
              const seat = seats[index];
              if (!seat) return null;
              const clue = seat.clues[round - 1] ?? '';
              const speaking = current && flow.phase === 'clues' && position === flow.turn;
              const waiting = current && flow.phase === 'clues' && position > flow.turn;
              const note = clue !== '' ? null : speaking ? translate('Speaking…') : waiting ? translate('Waiting') : translate('Said it out loud');
              return (
                <div key={index} style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 32, opacity: waiting ? 0.55 : 1 }}>
                  <Avatar address={seat.avatar} name={seat.name} color={seat.color} size={24} />
                  <span
                    style={{
                      flex: 1,
                      minWidth: 0,
                      fontFamily: fontName.sans,
                      fontSize: 15,
                      color: look.sub,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {seat.isMe ? translate('You') : seat.name}
                  </span>
                  {note === null ? (
                    <span
                      style={{
                        fontFamily: fontName.head,
                        fontSize: 16,
                        color: look.text,
                        maxWidth: '55%',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {clue}
                    </span>
                  ) : (
                    <span style={{ fontFamily: fontName.sans, fontSize: 14, color: speaking ? look.gold : look.sub }}>{note}</span>
                  )}
                </div>
              );
            })}
          </section>
        );
      })}
      {out.length > 0 ? (
        <section aria-label={translate('Out of the game')} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span style={{ fontFamily: fontName.head, fontSize: 14, color: look.sub, textTransform: 'uppercase', letterSpacing: 1 }}>
            {translate('Out')}
          </span>
          {out.map((seat) => (
            <div key={seat.index} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Avatar address={seat.avatar} name={seat.name} color={seat.color} size={24} />
              <span
                style={{
                  flex: 1,
                  minWidth: 0,
                  fontFamily: fontName.sans,
                  fontSize: 15,
                  color: look.text,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {seat.isMe ? translate('You') : seat.name}
              </span>
              {seat.role ? (
                <RoleChip role={seat.role} size="sm" />
              ) : (
                <span className="pg-skeleton" style={{ width: 96, height: 28, borderRadius: 999, backgroundColor: look.border }} />
              )}
            </div>
          ))}
        </section>
      ) : null}
    </div>
  );
}

function title(model: TableModel): string {
  const { flow, seats, mySeat } = model;
  switch (flow.phase) {
    case 'cards':
      return mySeat >= 0 ? translate('Your secret card') : translate('Players are checking their cards');
    case 'clues':
      return translate('One word each');
    case 'discuss':
      return translate('Who is bluffing?');
    case 'vote':
      return flow.revote > 0 ? translate('Tie! Vote again') : seats[mySeat]?.alive ? translate('Vote someone out') : translate('Players are voting');
    case 'tally':
      return translate('Counting the votes');
    case 'result':
      return translate('The votes are in');
    case 'guess':
      return translate('Mister White’s last chance');
    case 'over':
      return '';
  }
}

const ROLE_ORDER: readonly Role[] = ['civ', 'uc', 'mw'];

function InfoRow({ model }: { model: TableModel }): React.ReactElement | null {
  useLanguage();
  const look = useLook();
  const { game, flow, seats } = model;
  if (flow.phase === 'cards') {
    return (
      <div className="mw-scroll" style={{ display: 'flex', gap: 6, overflowX: 'auto', flex: 'none' }}>
        {ROLE_ORDER.map((role) => (game.counts[role] > 0 ? <RoleChip key={role} role={role} count={game.counts[role]} size="sm" /> : null))}
      </div>
    );
  }
  if (flow.phase === 'result') return null;
  const out = flow.out.map((index) => seats[index]).filter((seat) => seat !== undefined);
  return (
    <div className="mw-scroll" style={{ display: 'flex', alignItems: 'center', gap: 8, overflowX: 'auto', flex: 'none', minHeight: 28 }}>
      <span style={{ fontFamily: fontName.sans, fontSize: 14, color: look.sub, whiteSpace: 'nowrap' }}>{hiddenSummary(model)}</span>
      {out.map((seat) =>
        seat.role ? (
          <span
            key={seat.index}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              height: 28,
              padding: '0 10px 0 2px',
              borderRadius: 999,
              backgroundColor: withAlpha(look.text, 0.05),
              whiteSpace: 'nowrap',
              flex: 'none',
            }}
          >
            <FaceThumb role={seat.role} size={24} />
            <span style={{ fontFamily: fontName.sans, fontSize: 13, color: look.sub, textDecoration: 'line-through' }}>
              {seat.isMe ? translate('You') : seat.name}
            </span>
            <span style={{ fontFamily: fontName.head, fontSize: 13, color: look.role[seat.role] }}>{ROLE_NAMES[seat.role]}</span>
          </span>
        ) : null,
      )}
    </div>
  );
}

const STEPS = ['Clues', 'Discuss', 'Vote', 'Reveal'] as const;

function stepOf(phase: TableModel['flow']['phase']): number {
  return phase === 'clues'
    ? 0
    : phase === 'discuss'
      ? 1
      : phase === 'vote' || phase === 'tally'
        ? 2
        : phase === 'result' || phase === 'guess'
          ? 3
          : -1;
}

function PhaseSteps({ model, wide }: { model: TableModel; wide: boolean }): React.ReactElement {
  useLanguage();
  const look = useLook();
  const current = stepOf(model.flow.phase);
  if (current < 0) return <span style={{ fontFamily: fontName.sans, fontSize: 15, color: look.sub, whiteSpace: 'nowrap' }}>{translate('Get ready')}</span>;
  return (
    <div
      role="list"
      aria-label={translate('Round {0}, {1}', model.flow.round, translate(STEPS[current] ?? ''))}
      style={{ display: 'flex', alignItems: 'center', gap: wide ? 6 : 4, minWidth: 0 }}
    >
      <span
        style={{ fontFamily: fontName.head, fontSize: wide ? 15 : 14, color: look.text, whiteSpace: 'nowrap', marginRight: wide ? 4 : 6 }}
      >
        {translate('Round')} {model.flow.round}
      </span>
      {STEPS.map((step, index) =>
        wide ? (
          <span
            key={step}
            role="listitem"
            aria-current={index === current ? 'step' : undefined}
            style={{
              height: 28,
              padding: '0 10px',
              display: 'flex',
              alignItems: 'center',
              borderRadius: 999,
              backgroundColor: index === current ? withAlpha(look.gold, look.dark ? 0.2 : 0.14) : 'transparent',
              color: index === current ? look.text : index < current ? look.sub : withAlpha(look.sub, 0.7),
              fontFamily: index === current ? fontName.head : fontName.sans,
              fontSize: 14,
              whiteSpace: 'nowrap',
            }}
          >
            {translate(step ?? '')}
          </span>
        ) : (
          <span
            key={step}
            role="listitem"
            aria-current={index === current ? 'step' : undefined}
            style={{
              width: index === current ? 22 : 10,
              height: 6,
              flex: 'none',
              borderRadius: 999,
              backgroundColor: index <= current ? look.gold : withAlpha(look.text, 0.14),
              transition: 'width 240ms ease',
            }}
          />
        ),
      )}
      {wide ? null : (
        <span style={{ marginLeft: 6, fontFamily: fontName.sans, fontSize: 14, color: look.sub, whiteSpace: 'nowrap' }}>
          {translate(STEPS[current] ?? '')}
        </span>
      )}
    </div>
  );
}

function Progress({ done, total, label }: { done: number; total: number; label: string }): React.ReactElement {
  useLanguage();
  const look = useLook();
  return (
    <div
      role="status"
      aria-label={translate('{0} of {1} {2}', done, total, label)}
      style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 110, flex: 'none' }}
    >
      <span style={{ fontFamily: fontName.sans, fontSize: 15, color: look.text, whiteSpace: 'nowrap' }}>
        {done} {translate('of')} {total} {label}
      </span>
      <div style={{ height: 4, borderRadius: 999, backgroundColor: withAlpha(look.text, 0.1), overflow: 'hidden' }}>
        <div
          style={{
            width: `${total === 0 ? 0 : (done / total) * 100}%`,
            height: '100%',
            borderRadius: 999,
            backgroundColor: look.gold,
            transition: 'width 300ms ease',
          }}
        />
      </div>
    </div>
  );
}

function ClueComposer({
  model,
  actions,
  narrow,
  compact,
}: {
  model: TableModel;
  actions: TableActions;
  narrow: boolean;
  compact: boolean;
}): React.ReactElement {
  useLanguage();
  const look = useLook();
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const word = model.secret?.w ?? '';
  const submit = (): void => {
    const clue = text.trim().replace(/\s+/g, ' ');
    if (clue !== '' && word !== '' && clueGivesAway(clue, word)) {
      setError(translate('That gives your word away. Try another.'));
      return;
    }
    actions.onClue(clue);
  };
  return (
    <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <TextInput
          label={translate('Your clue')}
          value={text}
          placeholder={narrow ? translate('Type it (optional)') : translate('Type your clue for the log (optional)')}
          maxLength={MAX_CLUE_LENGTH}
          autoFocus={!compact}
          onChange={(value) => {
            setText(value);
            setError(null);
          }}
          onSubmit={submit}
        />
        <Button size="lg" variant="primary" pill label={translate('Done')} accessibility={{ label: translate('Done with my clue') }} onPress={submit} />
      </div>
      {error ? (
        <span role="alert" style={{ fontFamily: fontName.sans, fontSize: 14, color: look.danger, paddingLeft: 16 }}>
          {error}
        </span>
      ) : null}
    </div>
  );
}

function useTicks(active: boolean, at: number, ms: number, key: string): void {
  const now = useClock(250, active);
  const left = Math.ceil(remainingMs(at, ms, now) / 1000);
  useEffect(() => {
    if (active && left > 0 && left <= 5) playOnce(`${key}:tick:${left}`, 'tick');
  }, [active, key, left]);
}

function guessNote(model: TableModel): string {
  const { flow, mySeat } = model;
  const mine = flow.elim === mySeat;
  if (flow.guess === null) return mine ? translate('One guess. Make it count.') : translate('Mister White is thinking…');
  if (flow.ok === null) return translate('Fingers crossed.');
  if (flow.ok) return mine ? translate('You guessed it!') : translate('Mister White guessed the word.');
  if (flow.guess === '') return translate('No guess in time.');
  return flow.checked ? translate('Wrong guess. The game goes on.') : translate('The guess could not be checked.');
}

function Footer({
  model,
  actions,
  narrow,
  short,
  compact,
  peekWidth,
}: {
  model: TableModel;
  actions: TableActions;
  narrow: boolean;
  short: boolean;
  compact: boolean;
  peekWidth: number;
}): React.ReactElement | null {
  useLanguage();
  const look = useLook();
  const { flow, seats, mySeat } = model;
  const me = seats[mySeat];
  const alive = seats.filter((seat) => seat.alive);
  const present = alive.filter((seat) => seat.present);
  const speaker = seats[flow.order[flow.turn] ?? -1];
  const myTurn = flow.phase === 'clues' && speaker !== undefined && speaker.index === mySeat;
  const mustVote = flow.phase === 'vote' && me?.alive === true && model.myVote === null;
  useTicks(myTurn || mustVote, flow.at, flow.ms, `${flow.g}:${flow.step}`);
  let action: React.ReactNode = null;
  if (!me) {
    action = (
      <div style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <span style={{ fontFamily: fontName.sans, fontSize: 15, color: look.sub, minWidth: 0 }}>{translate('You are watching this game.')}</span>
        {model.myClaim ? null : (
          <Button
            size="md"
            variant={model.joinedNext ? 'ghost' : 'outline'}
            color="secondary"
            pill
            label={model.joinedNext ? translate('In the next game') : narrow ? translate('Play next') : translate('Join the next game')}
            onPress={actions.onToggleNext}
          />
        )}
      </div>
    );
  } else if (flow.phase === 'cards') {
    const ready = seats.filter((seat) => seat.acked).length;
    action = (
      <>
        <Progress done={ready} total={seats.length} label={translate('ready')} />
        <div style={{ flex: 1 }} />
        <Button size="lg" variant="primary" pill label={me.acked ? translate('Ready') : translate("I'm ready")} disabled={me.acked} onPress={actions.onAck} />
      </>
    );
  } else if (myTurn) {
    action = <ClueComposer key={flow.step} model={model} actions={actions} narrow={narrow} compact={compact} />;
  } else if (flow.phase === 'discuss' && me.alive) {
    const ready = present.filter((seat) => seat.acked).length;
    action = (
      <>
        <Progress done={ready} total={present.length} label={translate('ready to vote')} />
        <div style={{ flex: 1 }} />
        <Button size="lg" variant="primary" pill label={me.acked ? translate('Ready') : translate('Ready to vote')} disabled={me.acked} onPress={actions.onAck} />
      </>
    );
  } else if (flow.phase === 'vote' || flow.phase === 'tally') {
    const voted = present.filter((seat) => seat.voted).length;
    const note =
      flow.phase === 'tally'
        ? translate('Everyone has voted. Counting…')
        : !me.alive
          ? translate('You are out, but you can still talk.')
          : model.myVote === null
            ? flow.revote > 0
              ? translate('Tie! Tap one of the tied players.')
              : translate('Tap a player to vote.')
            : narrow
              ? translate('You can change it until everyone votes.')
              : translate('Votes stay sealed until everyone has voted. You can still change yours.');
    action = (
      <>
        <Progress done={flow.phase === 'tally' ? present.length : voted} total={present.length} label={translate('voted')} />
        <span style={{ flex: 1, minWidth: 0, fontFamily: fontName.sans, fontSize: 15, color: look.sub, textAlign: 'right' }}>{note}</span>
      </>
    );
  } else {
    const note =
      flow.phase === 'result'
        ? flow.elim === mySeat
          ? translate('The room voted you out.')
          : ''
        : flow.phase === 'guess'
          ? guessNote(model)
          : !me.alive
            ? translate('You are out, but you can still talk.')
            : flow.phase === 'clues'
              ? translate('Hold your card to check your word.')
              : '';
    action = <span style={{ flex: 1, minWidth: 0, fontFamily: fontName.sans, fontSize: 15, color: look.sub }}>{note}</span>;
  }
  return (
    <footer
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        height: short ? 64 : 76,
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        padding: narrow ? '0 12px' : '0 16px',
        borderTop: `1px solid ${look.border}`,
        backgroundColor: look.bg,
      }}
    >
      {me && flow.phase !== 'cards' ? (
        <SecretCard secret={model.secret} width={short ? 32 : 40} peekWidth={peekWidth} label={translate('Your card')} />
      ) : null}
      {action}
    </footer>
  );
}

function ClaimFace({
  person,
  name,
  color,
  avatar,
}: {
  person: TableModel['seats'][number]['person'];
  name: string;
  color: string;
  avatar: string;
}): React.ReactElement {
  return (
    <span style={{ position: 'relative', width: 48, height: 48, flex: 'none', borderRadius: 999, overflow: 'hidden' }}>
      <Face person={person} name={name} color={color} avatar={avatar} avatarSize={32} />
    </span>
  );
}

function ClaimBar({ model, actions, narrow }: { model: TableModel; actions: TableActions; narrow: boolean }): React.ReactElement | null {
  useLanguage();
  const look = useLook();
  const ask = model.asks[0];
  const offer = model.offers[0];
  const shell = (children: React.ReactNode, label: string): React.ReactElement => (
    <div role="region" aria-label={label} className="mw-rise" style={{ display: 'flex', justifyContent: 'center', flex: 'none' }}>
      <div
        style={{
          width: '100%',
          maxWidth: 560,
          display: 'flex',
          alignItems: 'center',
          flexWrap: narrow ? 'wrap' : 'nowrap',
          gap: 10,
          padding: '10px 12px',
          borderRadius: 18,
          backgroundColor: look.bg,
          border: `1px solid ${withAlpha(look.gold, 0.55)}`,
        }}
      >
        {children}
      </div>
    </div>
  );
  const textBlock = (head: string, sub: string): React.ReactElement => (
    <div style={{ flex: 1, minWidth: narrow ? 'calc(100% - 64px)' : 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
      <span style={{ fontFamily: fontName.head, fontSize: 15, color: look.text }}>{head}</span>
      <span style={{ fontFamily: fontName.sans, fontSize: 14, color: look.sub }}>{sub}</span>
    </div>
  );
  if (ask) {
    const seat = model.seats[ask.claim.seat];
    const name = ask.claim.name;
    return shell(
      <>
        <ClaimFace person={ask.person} name={name} color={seat?.color ?? '#888888'} avatar={ask.person?.avatar ?? seat?.avatar ?? ''} />
        {textBlock(
          translate('{0} is back on another device', name),
          translate('Is this really {0}? {1} of {2} confirmed.', name, ask.claim.confirmers.length, ask.claim.need),
        )}
        <div style={{ display: 'flex', gap: 6, marginLeft: 'auto' }}>
          <Button size="sm" variant="ghost" color="secondary" pill label={translate('Not them')} onPress={() => actions.onDismiss(ask.claim)} />
          <Button size="sm" variant="primary" pill label={translate("Yes, it's {0}", name)} onPress={() => actions.onConfirm(ask.claim)} />
        </div>
      </>,
      translate('Confirm a returning player'),
    );
  }
  if (model.myClaim) {
    const claim = model.myClaim;
    return shell(
      <>
        {textBlock(translate('Waiting for the others'), translate("They need to confirm it's really you. {0} of {1} so far.", claim.confirmers.length, claim.need))}
        <Button
          size="sm"
          variant="ghost"
          color="secondary"
          pill
          label={translate('Cancel')}
          accessibility={{ label: translate('Cancel taking my seat back') }}
          onPress={actions.onCancelClaim}
        />
      </>,
      translate('Taking your seat back'),
    );
  }
  if (model.mySeat < 0 && offer) {
    return shell(
      <>
        {textBlock(translate('Were you playing as {0}?', offer.name), translate('Take your seat back. The other players will confirm it’s you.'))}
        <Button
          size="sm"
          variant="primary"
          pill
          label={`I'm ${offer.name}`}
          accessibility={{ label: translate("I'm {0}, take my seat back", offer.name) }}
          onPress={() => actions.onClaim(offer.index)}
        />
      </>,
      translate('Take your seat back'),
    );
  }
  return null;
}

export function Table({
  model,
  actions,
  width,
  height,
  compact,
  onRules,
}: {
  model: TableModel;
  actions: TableActions;
  width: number;
  height: number;
  compact: boolean;
  onRules: () => void;
}): React.ReactElement {
  useLanguage();
  const look = useLook();
  const narrow = width < 640;
  const short = height < 480;
  const sideLog = width >= 1000 && height >= 460 && model.flow.phase !== 'cards';
  const [logOpen, setLogOpen] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const { flow } = model;
  const heading = title(model);
  const timed =
    flow.ms > 0 && (['cards', 'clues', 'discuss', 'vote'].includes(flow.phase) || (flow.phase === 'guess' && flow.guess === null));
  const top = 64;
  const footer = short ? 64 : 76;
  const barLeft = narrow || short ? 12 : 20;
  const barRoom = width - barLeft - ACTIVITY_CLOSE_SPACE - (timed ? TIMER_WIDTH + 8 : 0) - 48;
  const logButton = !sideLog && barRoom - 48 >= 150;
  const stepsRoom = barRoom - (logButton ? 48 : 0);
  const stepsInBar = stepsRoom >= 150 || short;
  const stepsWide = stepsRoom >= 360;
  const headerHeight = short ? 0 : (narrow ? 34 : 40) + (stepsInBar ? 0 : 22);
  const [stageRef, stageSize] = useSize();
  const stageWidth = stageSize.width > 0 ? stageSize.width : width - (sideLog ? LOG_WIDTH : 0) - (narrow ? 24 : 40);
  const stageHeight = stageSize.height > 0 ? stageSize.height : height - top - footer - headerHeight - 40;
  const peekWidth = Math.round(Math.max(140, Math.min(240, width * 0.62, (height - 40) / 1.5)));
  const menuItems = [
    ...(sideLog || logButton ? [] : [{ label: translate('Clue log'), onPress: () => setLogOpen(true) }]),
    { label: translate('How to play'), onPress: onRules },
    ...(model.canEnd ? [{ label: translate('End the game for everyone'), danger: true, onPress: () => setConfirmEnd(true) }] : []),
  ];
  const stageProps = { model, width: stageWidth, height: stageHeight, short };
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <div
        style={{
          position: 'absolute',
          top: 16,
          right: ACTIVITY_CLOSE_SPACE,
          left: barLeft,
          height: 40,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'flex-end',
          gap: 8,
          zIndex: 30,
        }}
      >
        {stepsInBar ? (
          <div style={{ flex: 1, minWidth: 0, display: 'flex', overflow: 'hidden' }}>
            <PhaseSteps model={model} wide={stepsWide} />
          </div>
        ) : null}
        {timed ? <TimerChip key={flow.step} at={flow.at} ms={flow.ms} /> : null}
        {logButton ? (
          <RoundButton
            label={translate('Clue log')}
            icon={IconBubbleText}
            onPress={() => {
              setLogOpen(true);
            }}
          />
        ) : null}
        <MoreMenu items={menuItems} />
      </div>
      <div
        style={{
          position: 'absolute',
          top,
          left: 0,
          right: sideLog ? LOG_WIDTH : 0,
          bottom: footer,
          display: 'flex',
          flexDirection: 'column',
          padding: short ? '0 12px 8px' : narrow ? '0 12px 12px' : '0 20px 16px',
          gap: narrow || short ? 6 : 10,
        }}
      >
        {short ? null : (
          <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 6, flex: 'none' }}>
            {stepsInBar ? null : <PhaseSteps model={model} wide={false} />}
            <span
              key={heading}
              className="mw-fade"
              style={{
                fontFamily: fontName.head,
                fontSize: narrow ? 22 : 28,
                lineHeight: 1.15,
                color: look.text,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {heading}
            </span>
          </div>
        )}
        {short ? null : <InfoRow model={model} />}
        <div ref={stageRef} style={{ position: 'relative', flex: 1, minHeight: 0 }}>
          {flow.phase === 'cards' ? <CardsStage {...stageProps} /> : null}
          {flow.phase === 'clues' ? <CluesStage {...stageProps} /> : null}
          {flow.phase === 'discuss' ? <DiscussStage {...stageProps} /> : null}
          {flow.phase === 'vote' || flow.phase === 'tally' ? <VoteStage {...stageProps} actions={actions} /> : null}
          {flow.phase === 'result' ? <ResultStage {...stageProps} /> : null}
          {flow.phase === 'guess' ? <GuessStage key={flow.elim} {...stageProps} actions={actions} compact={compact} /> : null}
        </div>
        <ClaimBar model={model} actions={actions} narrow={narrow} />
      </div>
      {sideLog ? (
        <aside
          aria-label={translate('Clue log')}
          className="mw-scroll"
          style={{
            position: 'absolute',
            top,
            right: 0,
            bottom: footer,
            width: LOG_WIDTH,
            padding: '6px 20px 16px',
            overflowY: 'auto',
            borderLeft: `1px solid ${look.border}`,
          }}
        >
          <span style={{ display: 'block', fontFamily: fontName.head, fontSize: 18, color: look.text, marginBottom: 12 }}>{translate('Clue log')}</span>
          <ClueLog model={model} />
        </aside>
      ) : null}
      <Footer model={model} actions={actions} narrow={narrow} short={short} compact={compact} peekWidth={peekWidth} />
      {logOpen && !sideLog ? (
        <Sheet
          title={translate('Clue log')}
          onClose={() => {
            setLogOpen(false);
          }}
        >
          <ClueLog model={model} />
        </Sheet>
      ) : null}
      {confirmEnd && model.canEnd ? (
        <Sheet
          title={translate('End the game?')}
          onClose={() => {
            setConfirmEnd(false);
          }}
        >
          <span style={{ fontFamily: fontName.sans, fontSize: 16, color: look.sub }}>
            {translate('Everyone’s role and word will be revealed and no points will be given.')}
          </span>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
            <Button size="md" variant="ghost" color="secondary" pill label={translate('Keep playing')} onPress={() => setConfirmEnd(false)} />
            <Button
              size="md"
              variant="primary"
              color="danger"
              pill
              label={translate('End the game')}
              onPress={() => {
                setConfirmEnd(false);
                actions.onEnd();
              }}
            />
          </div>
        </Sheet>
      ) : null}
    </div>
  );
}
