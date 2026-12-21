import { translate, useLanguage } from '../language';
import { IconArrowRotateClockwise } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconArrowRotateClockwise';
import { IconCheckmark1 } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCheckmark1';
import { IconCrossSmall } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCrossSmall';
import { IconDotGrid1x3Horizontal } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconDotGrid1x3Horizontal';
import { IconEyeOpen } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconEyeOpen';
import { IconEyeSlash } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconEyeSlash';
import { withAlpha } from '@stage-labs/kit/badge';
import { Button } from '@stage-labs/kit/react-native/button';
import { DropdownMenu, DropdownMenuItem } from '@stage-labs/kit/react-native/dropdown-menu';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { fontName } from '@stage-labs/kit/tokens';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Avatar } from '../components/Avatar';
import { FLAT_MENU } from '../components/Select';
import { Announce, Face, RoundButton, Sheet, TextInput, TimerRing, useClock, useSize } from '../misterwhite/parts';
import { ACTIVITY_CLOSE_SPACE, ICON_SIZE } from '../ui';
import { BACK_URL } from './cards';
import { Badge, CARD_RATIO, EmptySlot, PictureCard, TimerChip, WordFace, preloadCards, useLook, useZoom } from './parts';
import { DRUMROLL_MS, MAX_GUESS_LENGTH, REVEAL_INTRO_MS, VOTE_STAGGER_MS, explainOrder, tallyVotes } from './rules';
import { playOnce, playSound } from './sounds';
import type { Actions, Model, PlayerView, TrailCard } from './useGame';
import { MAX_WORD_LENGTH, cleanWord, suggestions, wordProblem } from './words';

const TOP = 64;

type Flow = NonNullable<Model['flow']>;

function nameOf(player: PlayerView | undefined, fallback = translate('Someone')): string {
  return player ? (player.isMe ? translate('You') : player.name) : fallback;
}

function possessive(player: PlayerView | undefined): string {
  return player?.isMe ? 'your' : `${player?.name ?? 'their'}’s`;
}

function currentPlayer(flow: Flow): number {
  if (flow.phase === 'play') return flow.order[flow.turn % Math.max(1, flow.order.length)] ?? -1;
  if (flow.phase === 'explain') return explainOrder(flow)[flow.turn] ?? -1;
  return -1;
}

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

const PHASE_LABEL: Record<Flow['phase'], string> = {
  get deal() { return translate('Shuffling'); },
  get pick() { return translate('Pick a word'); },
  get secret() { return translate('Your secret'); },
  get play() { return translate('Play cards'); },
  get explain() { return translate('Explain'); },
  get vote() { return translate('Vote'); },
  get tally() { return translate('Vote'); },
  get reveal() { return translate('Reveal'); },
  get guess() { return translate('Bluffer’s guess'); },
  get answer() { return translate('The word'); },
  get points() { return translate('Points'); },
  get over() { return translate('Final scores'); },
};

function heading(model: Model): string {
  const flow = model.flow;
  if (!flow) return '';
  const players = model.players;
  const giver = players[flow.giver];
  const current = players[currentPlayer(flow)];
  const bluffer = players[flow.bluffer];
  const mine = model.mySeat;
  switch (flow.phase) {
    case 'deal':
      return flow.fresh ? translate('Shuffling the deck') : translate('Dealing new cards');
    case 'pick':
      return flow.giver === mine ? translate('Pick a secret word') : translate('{0} is picking a word', giver?.name ?? translate('The clue giver'));
    case 'secret':
      return mine >= 0 && flow.part.includes(mine) ? translate('Your secret') : translate('Secrets are being handed out');
    case 'play':
      return current?.isMe ? translate('Your turn: play a picture') : translate('{0} is playing a picture', nameOf(current));
    case 'explain':
      return current?.isMe ? translate('Your turn to explain') : translate('{0} is explaining', nameOf(current));
    case 'vote':
      return flow.giver === mine ? translate('The others are voting') : translate('Who is the bluffer?');
    case 'tally':
      return translate('Counting the votes');
    case 'reveal':
      return translate('The votes are in');
    case 'guess':
      return bluffer?.isMe ? translate('Guess the word') : translate('{0} gets one guess', nameOf(bluffer));
    case 'answer':
      return translate('The word was…');
    case 'points':
      return flow.void !== '' ? translate('This round doesn’t count') : translate('Points');
    case 'over':
      return translate('Final scores');
  }
}

function WordChip({ model, compact = false }: { model: Model; compact?: boolean }): React.ReactElement | null {
  useLanguage();
  const look = useLook();
  const [hidden, setHidden] = useState(false);
  const flow = model.flow;
  if (!flow || model.mySeat < 0 || !flow.part.includes(model.mySeat)) return null;
  const at = ['secret', 'play', 'explain', 'vote', 'tally', 'reveal', 'guess'].includes(flow.phase);
  if (!at && !(flow.phase === 'pick' && model.role === 'giver' && model.word)) return null;
  if (model.role === null || (model.role !== 'bluffer' && model.word === null)) {
    return <span className="pg-skeleton" style={{ width: compact ? 110 : 150, height: 36, borderRadius: 999, backgroundColor: look.border, flex: 'none' }} />;
  }
  if (model.role === 'bluffer') {
    return (
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          height: 36,
          padding: '0 14px',
          borderRadius: 999,
          backgroundColor: withAlpha(look.danger, look.dark ? 0.18 : 0.1),
          color: look.danger,
          fontFamily: fontName.head,
          fontSize: 15,
          whiteSpace: 'nowrap',
          flex: 'none',
        }}
      >
        {translate('You’re the bluffer')}
      </span>
    );
  }
  const label = model.role === 'giver' ? translate('Your word') : translate('The word');
  return (
    <button
      type="button"
      className="mw-press"
      aria-label={hidden ? translate('Show {0}', label.toLowerCase()) : translate('{0}: {1}. Tap to hide', label, model.word ?? '')}
      onClick={() => {
        setHidden((current) => !current);
      }}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 8,
        height: 36,
        padding: '0 8px 0 14px',
        borderRadius: 999,
        border: 'none',
        cursor: 'pointer',
        backgroundColor: withAlpha(look.accent, look.dark ? 0.2 : 0.11),
        color: look.text,
        fontFamily: fontName.sans,
        fontSize: 15,
        whiteSpace: 'nowrap',
        flex: 'none',
        maxWidth: '100%',
      }}
    >
      {compact ? null : <span style={{ color: look.sub }}>{label}</span>}
      <span style={{ fontFamily: fontName.head, color: look.accent, overflow: 'hidden', textOverflow: 'ellipsis' }}>{hidden ? '••••••' : model.word}</span>
      <Glyph icon={hidden ? IconEyeOpen : IconEyeSlash} size={ICON_SIZE} color={look.sub} />
    </button>
  );
}

function DealStage({ model, width, height }: { model: Model; width: number; height: number }): React.ReactElement {
  useLanguage();
  const look = useLook();
  const flow = model.flow;
  const showLine = height >= 300;
  const reserve = 22 + 28 + (showLine ? 52 : 0) + (model.progress.total > 0 ? 54 : 0) + 8;
  const cardWidth = Math.round(Math.max(48, Math.min(150, width * 0.22, (height - reserve) / CARD_RATIO)));
  const fresh = flow?.fresh === true;
  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 22 }}>
      <div style={{ position: 'relative', width: cardWidth * 1.8, height: Math.round(cardWidth * CARD_RATIO), display: 'flex', justifyContent: 'center' }}>
        {[0, 1, 2].map((index) => (
          <div
            key={index}
            className={index === 1 ? undefined : 'ps-shuffle'}
            style={{ position: 'absolute', top: 0, animationDelay: `${index * 0.4}s`, animationDirection: index === 2 ? 'reverse' : undefined }}
          >
            <PictureCard card={null} faceDown width={cardWidth} />
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, textAlign: 'center', padding: '0 16px' }}>
        <span style={{ fontFamily: fontName.head, fontSize: 20, color: look.text }}>
          {fresh ? translate('Shuffling the deck. Nobody can peek.') : translate('Shuffling the discards. Nobody can peek.')}
        </span>
        {showLine ? (
          <span style={{ fontFamily: fontName.sans, fontSize: 15, color: look.sub, maxWidth: 420 }}>
            {translate('Every player locks and shuffles the pictures in turn, so no one, not even this app, knows who holds what.')}
          </span>
        ) : null}
      </div>
      {model.progress.total > 0 ? (
        <div role="status" aria-label={translate('{0} of {1} shuffles done', model.progress.done, model.progress.total)} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
          {model.progress.holders.map((holder) => {
            const player = model.players[holder.seat];
            return (
              <span
                key={holder.seat}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  height: 32,
                  padding: '0 10px 0 4px',
                  borderRadius: 999,
                  backgroundColor: holder.done ? withAlpha(look.accent, look.dark ? 0.2 : 0.11) : withAlpha(look.text, 0.05),
                  opacity: holder.done ? 1 : 0.75,
                }}
              >
                <Avatar address={player?.avatar ?? ''} name={player?.name ?? ''} color={player?.color ?? '#888888'} size={24} />
                <span style={{ fontFamily: fontName.sans, fontSize: 14, color: look.text }}>{nameOf(player)}</span>
                {holder.done ? <Glyph icon={IconCheckmark1} size={ICON_SIZE} color={look.accent} /> : <span className="ps-pulse" style={{ width: 8, height: 8, borderRadius: 999, backgroundColor: look.sub }} />}
              </span>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

function PickStage({ model, actions, width, height, compact }: { model: Model; actions: Actions; width: number; height: number; compact: boolean }): React.ReactElement {
  useLanguage();
  const look = useLook();
  const flow = model.flow;
  const giver = flow ? model.players[flow.giver] : undefined;
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [ideas, setIdeas] = useState(() => suggestions(4, []));
  const [locked, setLocked] = useState(false);
  if (flow?.giver !== model.mySeat) {
    const size = height >= 220 && width >= 460 ? 64 : 48;
    return (
      <div style={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: height >= 220 ? 14 : 8, textAlign: 'center', padding: '0 16px' }}>
        <span className="ps-pulse" style={{ display: 'flex', borderRadius: 999 }}>
          <Avatar address={giver?.avatar ?? ''} name={giver?.name ?? ''} color={giver?.color ?? '#888888'} size={size} />
        </span>
        <span style={{ fontFamily: fontName.head, fontSize: 20, color: look.text }}>{giver?.name ?? translate('The clue giver')} {translate('is choosing a secret word')}</span>
        <span style={{ fontFamily: fontName.sans, fontSize: 15, color: look.sub, maxWidth: 420 }}>
          {model.mySeat >= 0 ? translate('Look through your pictures while you wait. One of you will not get the word.') : translate('One player will not get the word. Watch closely.')}
        </span>
      </div>
    );
  }
  const submit = (word: string): void => {
    const problem = wordProblem(word);
    if (problem) {
      setError(problem);
      return;
    }
    setLocked(true);
    actions.lockWord(cleanWord(word));
    playSound('flip');
  };
  if (locked || model.word !== null) {
    return (
      <div style={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, textAlign: 'center', padding: '0 16px' }}>
        <span style={{ fontFamily: fontName.head, fontSize: 22, color: look.text }}>{translate('Word locked in')}</span>
        <span className="ps-pulse" style={{ fontFamily: fontName.sans, fontSize: 15, color: look.sub }}>
          {translate('Handing out the secret. One player gets nothing…')}
        </span>
      </div>
    );
  }
  const narrow = width < 520;
  const roomy = height >= 220;
  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: narrow ? 12 : 16, padding: '0 8px' }}>
      <div style={{ width: '100%', maxWidth: 520, display: 'flex', flexDirection: 'column', gap: narrow || !roomy ? 10 : 14 }}>
        {roomy ? (
          <span style={{ fontFamily: fontName.sans, fontSize: 15, color: look.sub, textAlign: 'center' }}>
            {translate('Pick a word inspired by one of your pictures. Clear enough for the others, vague enough to keep the bluffer guessing.')}
          </span>
        ) : null}
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <TextInput
            label={translate('Your secret word')}
            value={text}
            placeholder={translate('Type a word')}
            maxLength={MAX_WORD_LENGTH}
            autoFocus={!compact && height > 300}
            onChange={(value) => {
              setText(value);
              setError(null);
            }}
            onSubmit={() => {
              submit(text);
            }}
          />
          <Button size="lg" variant="primary" pill label={translate('Lock it in')} disabled={text.trim() === ''} onPress={() => submit(text)} />
        </div>
        {error ? (
          <span role="alert" style={{ fontFamily: fontName.sans, fontSize: 14, color: look.danger, paddingLeft: 16 }}>
            {error}
          </span>
        ) : null}
        <div role="group" aria-label={translate('Suggestions')} style={{ display: 'flex', flexWrap: 'wrap', gap: 6, justifyContent: 'center' }}>
          {ideas.map((idea) => (
            <button
              key={idea}
              type="button"
              className="mw-press"
              aria-label={translate('Use {0}', idea)}
              onClick={() => {
                submit(idea);
              }}
              style={{
                height: 36,
                padding: '0 14px',
                borderRadius: 999,
                border: 'none',
                cursor: 'pointer',
                backgroundColor: withAlpha(look.accent, look.dark ? 0.18 : 0.1),
                color: look.text,
                fontFamily: fontName.sans,
                fontSize: 15,
              }}
            >
              {idea}
            </button>
          ))}
          <Button
            size="md"
            variant="ghost"
            color="secondary"
            pill
            label={translate('More ideas')}
            iconStart={<Glyph icon={IconArrowRotateClockwise} size={ICON_SIZE} color={look.sub} />}
            onPress={() => {
              setIdeas((current) => suggestions(4, current));
            }}
          />
        </div>
      </div>
    </div>
  );
}

function SecretStage({ model, width, height }: { model: Model; width: number; height: number }): React.ReactElement {
  useLanguage();
  const look = useLook();
  const flow = model.flow;
  const column = width <= 560;
  const cardWidth = Math.round(Math.max(48, Math.min(240, width * 0.5, (height - (column ? 140 : 12)) / CARD_RATIO)));
  const inRound = flow !== null && model.mySeat >= 0 && flow.part.includes(model.mySeat);
  const known = model.role === 'bluffer' || (model.role !== null && model.word !== null);
  const [flipped, setFlipped] = useState(false);
  useEffect(() => {
    if (!known) return;
    const timer = window.setTimeout(() => {
      setFlipped(true);
      playSound('flip');
    }, 450);
    return () => {
      window.clearTimeout(timer);
    };
  }, [known]);
  if (!inRound) {
    return (
      <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: 16 }}>
        <span style={{ fontFamily: fontName.sans, fontSize: 16, color: look.sub, maxWidth: 380 }}>
          {translate('Every player but one now knows the secret word. Nobody knows who the bluffer is, not even the clue giver.')}
        </span>
      </div>
    );
  }
  const bluffer = model.role === 'bluffer';
  const title = bluffer ? translate('You’re the bluffer') : model.role === 'giver' ? translate('Your word') : translate('The word is');
  const note = bluffer
    ? translate('You don’t know the word. Play along and blend in.')
    : model.role === 'giver'
      ? translate('Someone is bluffing and you don’t know who.')
      : translate('Keep it to yourself. Someone at the table doesn’t know it.');
  const cardHeight = Math.round(cardWidth * CARD_RATIO);
  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: column ? 'column' : 'row', alignItems: 'center', justifyContent: 'center', gap: column ? 14 : 22, padding: '0 12px' }}>
      <div style={{ width: cardWidth, height: cardHeight, perspective: 1200, flex: 'none' }}>
        <div
          style={{
            position: 'relative',
            width: '100%',
            height: '100%',
            transformStyle: 'preserve-3d',
            transition: 'transform 700ms cubic-bezier(0.2, 0.8, 0.2, 1)',
            transform: flipped ? 'rotateY(180deg)' : 'none',
          }}
        >
          <div style={{ position: 'absolute', inset: 0, backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden' }}>
            <PictureCard card={null} faceDown width={cardWidth} />
          </div>
          <div aria-hidden={!flipped} style={{ position: 'absolute', inset: 0, backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden', transform: 'rotateY(180deg)' }}>
            <WordFace title={bluffer ? translate('Secret role') : title} word={bluffer ? translate('Bluffer') : (model.word ?? '')} tone={bluffer ? 'danger' : 'accent'} width={cardWidth} />
          </div>
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxWidth: 320, textAlign: width > 560 ? 'left' : 'center' }}>
        {known ? (
          <>
            <span className="mw-rise" style={{ fontFamily: fontName.head, fontSize: 22, color: bluffer ? look.danger : look.text }}>
              {bluffer ? title : `${title}: ${model.word ?? ''}`}
            </span>
            <span className="mw-rise" style={{ fontFamily: fontName.sans, fontSize: 16, color: look.sub }}>
              {note}
            </span>
          </>
        ) : (
          <span className="ps-pulse" style={{ fontFamily: fontName.sans, fontSize: 16, color: look.sub }}>
            {translate('Opening your secret…')}
          </span>
        )}
      </div>
    </div>
  );
}

function sweepState(flow: Flow, candidates: readonly number[], now: number): { landed: number; sweeping: number; flipped: boolean; ballots: { voter: number; target: number }[] } {
  const elapsed = flow.phase === 'reveal' ? now - flow.at : Number.MAX_SAFE_INTEGER;
  const ballots = flow.votes.map((target, voter) => ({ voter, target })).filter((ballot) => ballot.target >= 0);
  const landed = Math.max(0, Math.min(ballots.length, Math.floor((elapsed - REVEAL_INTRO_MS) / VOTE_STAGGER_MS) + 1));
  const votesDone = REVEAL_INTRO_MS + ballots.length * VOTE_STAGGER_MS;
  const flipAt = votesDone + DRUMROLL_MS;
  const sweepIndex = elapsed >= votesDone && elapsed < flipAt ? Math.floor((elapsed - votesDone) / 140) : -1;
  return {
    landed: flow.phase === 'reveal' ? landed : ballots.length,
    sweeping: sweepIndex >= 0 && candidates.length > 0 ? (candidates[sweepIndex % candidates.length] ?? -1) : -1,
    flipped: elapsed >= flipAt,
    ballots,
  };
}

const COLUMN_INSET = 16;
const NAME_ROW = 32;
const SIDE_ROW = 28;
const ROW_GAP = 6;
const VOTER_ROW = 24;

function TrailColumn({
  player,
  cards,
  cardWidth,
  columnWidth,
  side,
  revealed,
  flow,
  model,
  state,
  onVote,
  voters,
}: {
  player: PlayerView;
  cards: TrailCard[];
  cardWidth: number;
  columnWidth: number;
  side: boolean;
  revealed: boolean;
  flow: Flow;
  model: Model;
  state: { active: boolean; spotlight: boolean; dim: boolean; ring: string | null; badge: React.ReactNode };
  onVote: (() => void) | null;
  voters: PlayerView[];
}): React.ReactElement {
  useLanguage();
  const look = useLook();
  const zoom = useZoom();
  const giver = flow.giver === player.seat;
  const big = !side && cardWidth >= 96;
  const badge = state.badge ?? (!player.present && !player.out ? <Badge tone="muted">{translate('Away')}</Badge> : giver ? <Badge tone="accent">{translate('Clue giver')}</Badge> : null);
  const name = (
    <span
      style={{
        flex: 1,
        minWidth: 0,
        fontFamily: state.active ? fontName.head : fontName.sans,
        fontSize: big ? 15 : 13,
        color: player.out ? look.sub : look.text,
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        textAlign: 'left',
        textDecoration: player.out ? 'line-through' : undefined,
      }}
    >
      {player.isMe ? translate('You') : player.name}
    </span>
  );
  const pictures = [1, 2].map((lap) => {
    const card = cards.find((entry) => entry.lap === lap);
    if (!card) return <EmptySlot key={lap} width={cardWidth} label={translate('{0} card {1}, not played yet', possessive(player), lap)} />;
    return (
      <PictureCard
        key={lap}
        card={card.card}
        width={cardWidth}
        className="ps-land"
        label={card.card === null ? translate('{0} card {1}, turning over', possessive(player), lap) : undefined}
        onPress={
          card.card !== null && onVote === null
            ? () => {
                if (card.card !== null) zoom({ card: card.card });
              }
            : undefined
        }
      />
    );
  });
  const content = (
    <>
      {side ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, width: '100%', minWidth: 0, height: SIDE_ROW }}>
          <Avatar address={player.avatar} name={player.name} color={player.color} size={24} />
          {name}
          {badge}
        </div>
      ) : (
        <>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, width: '100%', minWidth: 0, height: NAME_ROW }}>
            <Avatar address={player.avatar} name={player.name} color={player.color} size={big ? 32 : 24} />
            {name}
          </div>
          <div style={{ height: 24, display: 'flex', alignItems: 'center', gap: 4, alignSelf: 'flex-start', minWidth: 0 }}>{badge}</div>
        </>
      )}
      {revealed ? (
        <div aria-label={`${voters.length} ${voters.length === 1 ? 'vote' : 'votes'}`} style={{ display: 'flex', height: VOTER_ROW, alignSelf: 'flex-start', overflow: 'hidden', maxWidth: '100%' }}>
          {voters.map((voter, index) => (
            <span
              key={voter.seat}
              className="ps-chip"
              style={{ display: 'flex', flex: 'none', marginLeft: index === 0 ? 0 : -6, borderRadius: 999, border: `2px solid ${look.bg}`, boxSizing: 'border-box', width: 24, height: 24, overflow: 'hidden' }}
            >
              <Avatar address={voter.avatar} name={voter.name} color={voter.color} size={24} />
            </span>
          ))}
        </div>
      ) : null}
      {side ? <div style={{ display: 'flex', gap: ROW_GAP }}>{pictures}</div> : pictures}
    </>
  );
  const shell: React.CSSProperties = {
    position: 'relative',
    width: columnWidth,
    flex: 'none',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: ROW_GAP,
    padding: 6,
    borderRadius: 16,
    border: `2px solid ${state.ring ?? (state.spotlight ? look.accent : 'transparent')}`,
    backgroundColor: state.spotlight ? withAlpha(look.accent, look.dark ? 0.14 : 0.07) : state.ring ? withAlpha(state.ring, look.dark ? 0.12 : 0.06) : 'transparent',
    opacity: state.dim ? 0.5 : 1,
    transition: 'opacity 260ms ease, background-color 200ms ease, border-color 200ms ease',
    boxSizing: 'border-box',
  };
  if (onVote) {
    const selected = model.myVote === player.seat;
    return (
      <button
        type="button"
        className="mw-tile"
        aria-label={selected ? translate('Your vote: {0}', player.name) : translate('Vote for {0}', player.name)}
        aria-pressed={selected}
        onClick={onVote}
        style={{ ...shell, cursor: 'pointer', font: 'inherit', color: 'inherit' }}
      >
        {content}
      </button>
    );
  }
  return (
    <div role="group" aria-label={player.isMe ? translate('Your cards') : translate('{0}’s cards', player.name)} style={shell}>
      {content}
    </div>
  );
}

export function trailLayout(width: number, height: number, count: number, revealed: boolean): { side: boolean; cardWidth: number; columnWidth: number; gap: number } {
  const gap = width < 520 ? 6 : 10;
  const slots = Math.max(1, count);
  const span = Math.floor((width - gap * (slots - 1)) / slots);
  const voters = revealed ? VOTER_ROW + ROW_GAP : 0;
  const room = height - 4 - COLUMN_INSET;
  const stacked = Math.min(170, span - COLUMN_INSET, Math.floor((room - NAME_ROW - 24 - ROW_GAP * 3 - voters) / (2 * CARD_RATIO)));
  const paired = Math.min(150, Math.floor((span - COLUMN_INSET - ROW_GAP) / 2), Math.floor((room - SIDE_ROW - ROW_GAP - voters) / CARD_RATIO));
  const side = paired > stacked * 1.15;
  const cardWidth = Math.max(side ? 40 : 48, side ? paired : stacked);
  const columnWidth = side ? Math.max(cardWidth * 2 + ROW_GAP + COLUMN_INSET, Math.min(span, cardWidth * 2 + ROW_GAP + COLUMN_INSET + 120)) : cardWidth + COLUMN_INSET;
  return { side, cardWidth, columnWidth, gap };
}

function Trail({ model, actions, width, height }: { model: Model; actions: Actions; width: number; height: number }): React.ReactElement | null {
  useLanguage();
  const look = useLook();
  const flow = model.flow;
  const now = useClock(100, flow?.phase === 'reveal');
  const order = flow?.order ?? [];
  const candidates = useMemo(() => (flow ? flow.part.filter((seat) => seat !== flow.giver) : []), [flow]);
  const sweep = flow ? sweepState(flow, candidates, now) : null;
  useEffect(() => {
    if (!flow || flow.phase !== 'reveal' || !sweep) return;
    const key = `${flow.g}:${flow.step}`;
    if (sweep.landed > 0) playOnce(`${key}:thunk:${sweep.landed}`, 'thunk');
    if (sweep.sweeping >= 0) playOnce(`${key}:roll`, 'drumroll');
    if (sweep.flipped) playOnce(`${key}:flip`, flow.caught ? 'caught' : 'slipped', 40);
  }, [flow, sweep]);
  if (!flow || !sweep) return null;
  const revealed = ['reveal', 'guess', 'answer'].includes(flow.phase);
  const { side, cardWidth, columnWidth, gap } = trailLayout(width, height, order.length, revealed);
  const current = currentPlayer(flow);
  const voting = flow.phase === 'vote';
  const canVote = voting && model.mySeat >= 0 && flow.part.includes(model.mySeat) && flow.giver !== model.mySeat && model.voteReady && !flow.out.includes(model.mySeat);
  const shownBallots = sweep.ballots.slice(0, sweep.landed);
  const counts = revealed ? tallyVotes(flow, flow.bluffer).counts : new Map<number, number>();
  return (
    <div className="mw-scroll" style={{ width: '100%', height: '100%', overflowX: 'auto', overflowY: 'auto', display: 'flex' }}>
      <div role="list" aria-label={translate('The trail')} style={{ display: 'flex', gap, margin: 'auto', padding: '2px 0' }}>
        {order.map((seat, index) => {
          const player = model.players[seat];
          if (!player) return null;
          const isBluffer = revealed && sweep.flipped && seat === flow.bluffer;
          const votes = shownBallots.filter((ballot) => ballot.target === seat).map((ballot) => model.players[ballot.voter]).filter((voter): voter is PlayerView => voter !== undefined);
          const voteBadge = voting && model.myVote === seat ? <Badge tone="accent">{translate('Your vote')}</Badge> : null;
          const revealBadge = isBluffer ? <Badge tone="danger">{translate('Bluffer')}</Badge> : revealed && sweep.flipped && seat !== flow.giver ? <Badge tone="muted">{(counts.get(seat) ?? 0) === 1 ? translate('1 vote') : translate('{0} votes', counts.get(seat) ?? 0)}</Badge> : null;
          const state = {
            active: seat === current,
            spotlight: seat === current || sweep.sweeping === seat || (voting && model.myVote === seat),
            dim: (flow.phase === 'explain' && current >= 0 && seat !== current) || (revealed && sweep.flipped && seat !== flow.bluffer),
            ring: isBluffer ? look.danger : null,
            badge: revealBadge ?? voteBadge,
          };
          const votable = canVote && seat !== model.mySeat && seat !== flow.giver && !flow.out.includes(seat);
          return (
            <div role="listitem" key={seat} style={{ display: 'flex' }}>
              <TrailColumn
                player={player}
                cards={model.trail[index] ?? []}
                cardWidth={cardWidth}
                columnWidth={columnWidth}
                side={side}
                revealed={revealed}
                flow={flow}
                model={model}
                state={state}
                voters={votes}
                onVote={
                  votable
                    ? () => {
                        actions.vote(seat);
                        playSound('vote');
                      }
                    : null
                }
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}

function SpeakingOrder({ model, flow, speakers, current, thumb }: { model: Model; flow: Flow; speakers: number[]; current: number; thumb: number }): React.ReactElement {
  useLanguage();
  const look = useLook();
  const zoom = useZoom();
  const listRef = useRef<HTMLOListElement | null>(null);
  useEffect(() => {
    const list = listRef.current;
    const item = list?.querySelector<HTMLElement>('[aria-current="step"]');
    if (!list || !item || list.scrollWidth <= list.clientWidth) return;
    list.scrollTo({ left: item.offsetLeft - (list.clientWidth - item.offsetWidth) / 2, behavior: 'smooth' });
  }, [current]);
  return (
    <ol ref={listRef} aria-label={translate('Speaking order')} className="mw-scroll" style={{ position: 'relative', margin: 0, padding: '2px 4px', listStyle: 'none', display: 'flex', gap: 8, maxWidth: '100%', overflowX: 'auto', overflowY: 'hidden', flex: 'none' }}>
      {speakers.map((seat, index) => {
        const player = model.players[seat];
        if (!player) return null;
        const done = index < flow.turn;
        const active = seat === current;
        const own = model.trail[flow.order.indexOf(seat)] ?? [];
        return (
          <li
            key={seat}
            aria-label={`${player.isMe ? translate('You') : player.name}${active ? translate(', explaining now') : done ? translate(', done') : ''}`}
            aria-current={active ? 'step' : undefined}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 4,
              padding: 4,
              borderRadius: 12,
              border: `2px solid ${active ? look.accent : 'transparent'}`,
              backgroundColor: active ? withAlpha(look.accent, look.dark ? 0.16 : 0.08) : withAlpha(look.text, 0.04),
              opacity: done ? 0.55 : player.out ? 0.35 : 1,
              flex: 'none',
            }}
          >
            <span style={{ position: 'relative', display: 'flex', marginRight: 2 }}>
              <Avatar address={player.avatar} name={player.name} color={player.color} size={thumb >= 34 ? 32 : 24} />
            </span>
            {[1, 2].map((lap) => {
              const card = own.find((entry) => entry.lap === lap);
              return (
                <PictureCard
                  key={lap}
                  card={card?.card ?? null}
                  width={thumb}
                  label={card?.card !== null && card ? undefined : translate('{0} card {1}', possessive(player), lap)}
                  onPress={
                    card && card.card !== null
                      ? () => {
                          if (card.card !== null) zoom({ card: card.card });
                        }
                      : undefined
                  }
                />
              );
            })}
          </li>
        );
      })}
    </ol>
  );
}

function ExplainStage({ model, width, height }: { model: Model; width: number; height: number }): React.ReactElement | null {
  useLanguage();
  const look = useLook();
  const zoom = useZoom();
  const flow = model.flow;
  if (!flow) return null;
  const speakers = explainOrder(flow);
  const current = speakers[flow.turn] ?? -1;
  const speaker = model.players[current];
  if (!speaker) return null;
  const cards = model.trail[flow.order.indexOf(current)] ?? [];
  const thumb = width < 520 || height < 300 ? 24 : 34;
  const strip = Math.round(thumb * CARD_RATIO) + 16;
  const showInfo = height >= 300;
  const info = 48;
  const gap = width < 520 ? 10 : 18;
  const room = height - strip - 14 - (showInfo ? info + 14 : 0) - 6;
  const size = Math.round(Math.max(64, Math.min(280, (width - gap * 2 - 8) / 2.44, room / 1.08)));
  const cardWidth = Math.round(size * 0.72);
  const status = speaker.isMe
    ? translate('Explain out loud why your two pictures fit. Don’t say the word.')
    : speaker.present
      ? translate('Listen to {0}. Do they really know the word?', speaker.name)
      : translate('{0} is away. Skipping in a moment.', speaker.name);
  const face = (
    <Face person={speaker.person} name={speaker.name} color={speaker.color} avatar={speaker.avatar} avatarSize={size >= 200 ? 128 : 64} dim={!speaker.present} />
  );
  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, minHeight: 0 }}>
      <div key={flow.step} className="mw-pop" style={{ display: 'flex', alignItems: 'center', gap, flex: 'none' }}>
        <div style={{ position: 'relative', display: 'flex', flex: 'none' }}>
          <div
            className="mw-spot"
            style={{
              position: 'absolute',
              inset: -size * 0.2,
              borderRadius: 999,
              background: `radial-gradient(circle, ${withAlpha(look.accent, look.dark ? 0.3 : 0.2)} 0%, ${withAlpha(look.accent, 0)} 68%)`,
              pointerEvents: 'none',
            }}
          />
          {flow.ms > 0 ? (
            <TimerRing at={flow.at} ms={flow.ms} size={size} stroke={5} color={look.accent} track={withAlpha(look.text, 0.1)}>
              {face}
            </TimerRing>
          ) : (
            <div role="img" aria-label={translate('{0}’s camera', speaker.name)} style={{ position: 'relative', width: size, height: size, borderRadius: 999, overflow: 'hidden', border: `4px solid ${look.accent}`, boxSizing: 'border-box' }}>
              {face}
            </div>
          )}
        </div>
        {[1, 2].map((lap) => {
          const card = cards.find((entry) => entry.lap === lap);
          return (
            <PictureCard
              key={lap}
              card={card?.card ?? null}
              width={cardWidth}
              label={card?.card === null || !card ? translate('{0} card {1}, turning over', possessive(speaker), lap) : undefined}
              onPress={
                card && card.card !== null
                  ? () => {
                      if (card.card !== null) zoom({ card: card.card });
                    }
                  : undefined
              }
            />
          );
        })}
      </div>
      {showInfo ? (
        <span style={{ fontFamily: fontName.sans, fontSize: 16, lineHeight: 1.3, color: look.sub, textAlign: 'center', maxWidth: 460, padding: '0 12px', minHeight: info - 12 }}>{status}</span>
      ) : null}
      <SpeakingOrder model={model} flow={flow} speakers={speakers} current={current} thumb={thumb} />
    </div>
  );
}

function RevealBanner({ model, compact }: { model: Model; compact: boolean }): React.ReactElement | null {
  useLanguage();
  const look = useLook();
  const flow = model.flow;
  const now = useClock(150, flow?.phase === 'reveal');
  if (!flow || !['reveal', 'guess'].includes(flow.phase)) return null;
  const ballots = flow.votes.filter((target) => target >= 0).length;
  const flipAt = REVEAL_INTRO_MS + ballots * VOTE_STAGGER_MS + DRUMROLL_MS;
  if (flow.phase === 'reveal' && now - flow.at < flipAt) return null;
  const bluffer = model.players[flow.bluffer];
  const caught = flow.caught === true;
  const title = caught ? translate('Caught!') : translate('Slipped away');
  const subtitle = caught
    ? translate('{0} the bluffer. One guess at the word left.', bluffer?.isMe ? translate('You were') : translate('{0} was', bluffer?.name ?? translate('The bluffer')))
    : translate('{0} the bluffer and got away with it.', bluffer?.isMe ? translate('You were') : translate('{0} was', bluffer?.name ?? translate('The bluffer')));
  return (
    <div
      className="ps-banner"
      role="status"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        padding: compact ? '8px 14px' : '10px 18px',
        borderRadius: 999,
        backgroundColor: caught ? (look.dark ? '#c4323a' : look.danger) : look.accent,
        color: caught ? '#ffffff' : look.onAccent,
        maxWidth: '100%',
      }}
    >
      {bluffer ? <Avatar address={bluffer.avatar} name={bluffer.name} color={bluffer.color} size={32} /> : null}
      <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        <span style={{ fontFamily: fontName.head, fontSize: compact ? 17 : 20, lineHeight: 1.1 }}>{title}</span>
        <span style={{ fontFamily: fontName.sans, fontSize: 14, opacity: 0.9 }}>{subtitle}</span>
      </span>
    </div>
  );
}

function AnswerStage({ model, width, height }: { model: Model; width: number; height: number }): React.ReactElement | null {
  useLanguage();
  const look = useLook();
  const flow = model.flow;
  const word = flow?.word ?? null;
  const [flipped, setFlipped] = useState(false);
  useEffect(() => {
    if (word === null || !flow) return;
    const key = `${flow.g}:${flow.rid}:answer`;
    const timer = window.setTimeout(() => {
      setFlipped(true);
      playOnce(`${key}:flip`, 'flip');
      if (flow.caught) window.setTimeout(() => playOnce(`${key}:verdict`, flow.ok ? 'right' : 'wrong'), 700);
    }, 250);
    return () => {
      window.clearTimeout(timer);
    };
  }, [flow, word]);
  if (!flow) return null;
  const cardWidth = Math.round(Math.max(48, Math.min(220, width * 0.4, (height - (width > 560 ? 12 : 150)) / CARD_RATIO)));
  const bluffer = model.players[flow.bluffer];
  const guess = flow.guess;
  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: width > 560 ? 'row' : 'column', alignItems: 'center', justifyContent: 'center', gap: 24, padding: '0 12px' }}>
      <div style={{ width: cardWidth, height: Math.round(cardWidth * CARD_RATIO), perspective: 1200, flex: 'none' }}>
        <div style={{ position: 'relative', width: '100%', height: '100%', transformStyle: 'preserve-3d', transition: 'transform 800ms cubic-bezier(0.2, 0.8, 0.2, 1)', transform: flipped ? 'rotateY(180deg)' : 'none' }}>
          <div style={{ position: 'absolute', inset: 0, backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden', borderRadius: 12, overflow: 'hidden' }}>
            <img src={BACK_URL} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          </div>
          <div style={{ position: 'absolute', inset: 0, backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden', transform: 'rotateY(180deg)' }}>
            <WordFace title={translate('The word')} word={word ?? ''} tone="accent" width={cardWidth} />
          </div>
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxWidth: 340, alignItems: width > 560 ? 'flex-start' : 'center', textAlign: width > 560 ? 'left' : 'center' }}>
        {word === null ? (
          <span className="ps-pulse" style={{ fontFamily: fontName.sans, fontSize: 16, color: look.sub }}>
            {translate('Revealing the word…')}
          </span>
        ) : (
          <span className="mw-rise" style={{ fontFamily: fontName.head, fontSize: 24, color: look.text }}>
            {word}
          </span>
        )}
        {flow.caught && flipped && word !== null ? (
          <span className="mw-rise" style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: fontName.sans, fontSize: 16, color: look.text }}>
            <span style={{ width: 32, height: 32, borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: flow.ok ? look.success : look.danger, flex: 'none' }}>
              <Glyph icon={flow.ok ? IconCheckmark1 : IconCrossSmall} size={ICON_SIZE} color={look.dark ? '#0b1418' : '#ffffff'} />
            </span>
            {guess === null || guess === '' ? translate('{0} didn’t guess in time.', bluffer?.isMe ? translate('You') : (bluffer?.name ?? translate('The bluffer'))) : translate('{0} guessed “{1}”. {2}', bluffer?.isMe ? translate('You') : (bluffer?.name ?? translate('The bluffer')), guess, flow.ok ? translate('Right!') : translate('Wrong.'))}
          </span>
        ) : null}
        {!flow.caught && flipped && word !== null ? (
          <span className="mw-rise" style={{ fontFamily: fontName.sans, fontSize: 16, color: look.sub }}>
            {bluffer?.isMe ? translate('You') : (bluffer?.name ?? translate('The bluffer'))} {translate('bluffed without knowing it.')}
          </span>
        ) : null}
      </div>
    </div>
  );
}

function PointsStage({ model, height }: { model: Model; height: number }): React.ReactElement | null {
  useLanguage();
  const look = useLook();
  const flow = model.flow;
  useEffect(() => {
    if (flow) playOnce(`${flow.g}:${flow.step}:points`, 'points');
  }, [flow]);
  if (!flow) return null;
  const rows = [...model.players].filter((player) => !player.out || (flow.pts[player.seat] ?? 0) > 0 || player.total > 0).sort((a, b) => b.total - a.total || a.seat - b.seat);
  const best = rows[0]?.total ?? 0;
  const rowHeight = height < 260 ? 44 : 52;
  const bluffer = model.players[flow.bluffer];
  const reason =
    flow.void === 'giver'
      ? translate('The clue giver left, so nobody scores this round.')
      : flow.void === 'bluffer'
        ? bluffer
          ? translate('{0} the bluffer and left, so this round doesn’t count.', bluffer.isMe ? translate('You were') : translate('{0} was', bluffer.name))
          : translate('The bluffer left, so this round doesn’t count.')
        : flow.void === 'check'
          ? translate('This round couldn’t be checked, so nobody scores.')
          : null;
  return (
    <div className="mw-scroll" style={{ height: '100%', overflowY: 'auto', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
      {reason ? <span style={{ fontFamily: fontName.sans, fontSize: 16, color: look.sub, textAlign: 'center', maxWidth: 420 }}>{reason}</span> : null}
      {reason === null && flow.word && bluffer ? (
        <span style={{ fontFamily: fontName.sans, fontSize: 16, color: look.sub, textAlign: 'center', maxWidth: 460 }}>
          {translate('The word was')} <span style={{ fontFamily: fontName.head, color: look.text }}>{flow.word}</span>. {bluffer.isMe ? translate('You were') : translate('{0} was', bluffer.name)} {translate('the bluffer and')} {flow.caught ? (flow.ok ? translate('got caught, then guessed it.') : translate('got caught.')) : translate('slipped away.')}
        </span>
      ) : null}
      {flow.word && flow.void !== '' ? <span style={{ fontFamily: fontName.sans, fontSize: 15, color: look.sub }}>{translate('The word was')} {flow.word}.</span> : null}
      <ol role="list" aria-label={translate('Scores')} style={{ margin: 0, padding: 0, listStyle: 'none', width: '100%', maxWidth: 460, display: 'flex', flexDirection: 'column', gap: 4 }}>
        {rows.map((player, index) => {
          const gain = flow.pts[player.seat] ?? 0;
          const rank = rows.filter((other) => other.total > player.total).length + 1;
          const top = best > 0 && player.total === best;
          const role = flow.void !== '' ? '' : player.seat === flow.giver ? translate('Clue giver') : player.seat === flow.bluffer ? translate('Bluffer') : flow.votes[player.seat] === flow.bluffer ? translate('Found the bluffer') : '';
          return (
            <li
              key={player.seat}
              className="ps-float"
              style={{ display: 'flex', alignItems: 'center', gap: 12, height: rowHeight, flex: 'none', padding: '0 12px', borderRadius: 12, backgroundColor: top ? withAlpha(look.gold, look.dark ? 0.14 : 0.1) : withAlpha(look.text, 0.03), animationDelay: `${index * 80}ms` }}
            >
              <span style={{ width: 18, fontFamily: fontName.head, fontSize: 15, color: top ? look.gold : look.sub, textAlign: 'center' }}>{rank}</span>
              <Avatar address={player.avatar} name={player.name} color={player.color} size={32} />
              <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
                <span style={{ fontFamily: fontName.sans, fontSize: 16, color: look.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{player.isMe ? translate('{0} (you)', player.name) : player.name}</span>
                {role ? <span style={{ fontFamily: fontName.sans, fontSize: 13, color: look.sub }}>{role}</span> : null}
              </span>
              {gain > 0 ? (
                <span className="mw-pop" style={{ fontFamily: fontName.head, fontSize: 15, color: look.success, animationDelay: `${300 + index * 80}ms` }}>
                  +{gain}
                </span>
              ) : null}
              <span style={{ fontFamily: fontName.head, fontSize: 16, color: look.text, minWidth: 54, textAlign: 'right' }}>
                {player.total} {player.total === 1 ? 'pt' : 'pts'}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export function fanSize(cardWidth: number, count: number, width: number, flat = false): { step: number; width: number; height: number; bend: number; lift: number } {
  const slots = Math.max(1, count);
  const step = slots === 1 ? 0 : Math.max(cardWidth * 0.32, Math.min(cardWidth * 0.82, (width - cardWidth - 24) / (slots - 1)));
  const bend = flat ? 0.6 : 1.8;
  const lift = flat ? 4 : 6;
  const arc = ((slots - 1) / 2) ** 2 * bend;
  return { step, width: Math.round(cardWidth + step * (slots - 1) + 24), height: Math.round(cardWidth * CARD_RATIO + arc + lift + (flat ? 6 : 14)), bend, lift };
}

function HandFan({ model, actions, width, cardWidth, flat }: { model: Model; actions: Actions; width: number; cardWidth: number; flat: boolean }): React.ReactElement {
  useLanguage();
  const look = useLook();
  const zoom = useZoom();
  const flow = model.flow;
  const cards = model.hand;
  const [shown, setShown] = useState(false);
  const opened = cards.filter((card) => card.card !== null).map((card) => card.card);
  const ready = cards.length > 0 && opened.length === cards.length;
  const key = opened.join(',');
  useEffect(() => {
    if (shown || cards.length === 0) return;
    let live = true;
    const timer = window.setTimeout(() => {
      if (live) setShown(true);
    }, 8000);
    if (ready) {
      void preloadCards(key.split(',').map(Number)).then(() => {
        if (live) setShown(true);
      });
    }
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [cards.length, key, ready, shown]);
  const myTurn = flow?.phase === 'play' && flow.order[flow.turn % Math.max(1, flow.order.length)] === model.mySeat;
  const count = Math.max(1, cards.length);
  const fan = fanSize(cardWidth, count, width, flat);
  const cardHeight = Math.round(cardWidth * CARD_RATIO);
  return (
    <div className="ps-fan" role="list" aria-label={translate('Your hand')} style={{ position: 'relative', width: fan.width, height: fan.height, flex: 'none' }}>
      {cards.map((card, index) => {
        const offset = index - (count - 1) / 2;
        const visible = shown && card.card !== null;
        return (
          <div
            role="listitem"
            key={`${card.slot}:${card.pos}`}
            style={{
              position: 'absolute',
              left: 12 + index * fan.step,
              top: fan.height - cardHeight - fan.lift - (((count - 1) / 2) ** 2 - offset * offset) * fan.bend,
              transform: `rotate(${offset * (flat ? 1.4 : 2.6)}deg)`,
              transformOrigin: 'center bottom',
              zIndex: index,
            }}
          >
            <PictureCard
              card={visible ? card.card : null}
              width={cardWidth}
              className="ps-deal"
              style={{ animationDelay: `${index * 70}ms` }}
              ring={myTurn && visible ? look.accent : null}
              label={visible && card.card !== null ? undefined : translate('Card being dealt')}
              onPress={
                visible && card.card !== null
                  ? () => {
                      if (card.card === null) return;
                      zoom({
                        card: card.card,
                        action: myTurn
                          ? {
                              label: translate('Play this card'),
                              onPress: () => {
                                actions.play(card.slot, card.pos);
                                playSound('place');
                              },
                            }
                          : undefined,
                      });
                    }
                  : undefined
              }
            />
          </div>
        );
      })}
    </div>
  );
}

function Progress({ done, total, label }: { done: number; total: number; label: string }): React.ReactElement {
  useLanguage();
  const look = useLook();
  return (
    <div role="status" aria-label={translate('{0} of {1} {2}', done, total, label)} style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 100, flex: 'none' }}>
      <span style={{ fontFamily: fontName.sans, fontSize: 15, color: look.text, whiteSpace: 'nowrap' }}>
        {done} {translate('of')} {total} {label}
      </span>
      <div style={{ height: 4, borderRadius: 999, backgroundColor: withAlpha(look.text, 0.1), overflow: 'hidden' }}>
        <div style={{ width: `${total === 0 ? 0 : (done / total) * 100}%`, height: '100%', borderRadius: 999, backgroundColor: look.accent, transition: 'width 300ms ease' }} />
      </div>
    </div>
  );
}

function GuessBox({ actions, compact }: { actions: Actions; compact: boolean }): React.ReactElement {
  useLanguage();
  const [text, setText] = useState('');
  const submit = (): void => {
    if (text.trim() === '') return;
    actions.guess(text);
  };
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flex: 1, minWidth: 0 }}>
      <TextInput label={translate('Your guess')} value={text} placeholder={translate('What was the word?')} maxLength={MAX_GUESS_LENGTH} autoFocus={!compact} onChange={setText} onSubmit={submit} />
      <Button size="lg" variant="primary" pill label={translate('Guess')} disabled={text.trim() === ''} onPress={submit} />
    </div>
  );
}

function hasActions(model: Model): boolean {
  const flow = model.flow;
  if (!flow) return false;
  if (model.mySeat < 0 || flow.out.includes(model.mySeat)) return true;
  return !['reveal', 'answer', 'over'].includes(flow.phase);
}

const NOTICE_MS = 9000;

function LeftNotice({ model, place, single }: { model: Model; place: React.CSSProperties; single: boolean }): React.ReactElement | null {
  useLanguage();
  const look = useLook();
  const flow = model.flow;
  const seat = model.trackersLeft.at(-1) ?? -1;
  const key = flow && seat >= 0 ? `${flow.g}:${flow.rid}:${seat}` : '';
  const [expired, setExpired] = useState<readonly string[]>([]);
  useEffect(() => {
    if (!key) return;
    const timer = window.setTimeout(() => {
      setExpired((current) => [...current, key]);
    }, NOTICE_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [key]);
  const player = model.players[seat];
  if (!key || !player || expired.includes(key)) return null;
  return (
    <div style={{ position: 'absolute', display: 'flex', alignItems: 'center', justifyContent: 'flex-start', zIndex: 40, pointerEvents: 'none', backgroundColor: look.bg, ...place }}>
      <span
        role="status"
        className="mw-pop"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 8,
          maxWidth: '100%',
          minHeight: 40,
          whiteSpace: single ? 'nowrap' : undefined,
          overflow: 'hidden',
          padding: '6px 14px 6px 6px',
          borderRadius: 999,
          border: `1px solid ${look.border}`,
          backgroundColor: look.bg,
          boxSizing: 'border-box',
          fontFamily: fontName.sans,
          fontSize: 15,
          lineHeight: 1.25,
          color: look.text,
        }}
      >
        <span style={{ display: 'flex', flex: 'none' }}>
          <Avatar address={player.avatar} name={player.name} color={player.color} size={24} />
        </span>
        <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{player.name} {translate('left. They weren’t the bluffer, so the round goes on.')}</span>
      </span>
    </div>
  );
}

function ActionArea({ model, actions, compact, narrow }: { model: Model; actions: Actions; compact: boolean; narrow: boolean }): React.ReactElement | null {
  useLanguage();
  const look = useLook();
  const flow = model.flow;
  if (!flow) return null;
  const note = (text: string): React.ReactElement => <span style={{ fontFamily: fontName.sans, fontSize: 15, color: look.sub, minWidth: 0 }}>{text}</span>;
  const me = model.mySeat;
  const inRound = me >= 0 && flow.part.includes(me) && !flow.out.includes(me);
  if (me < 0 || flow.out.includes(me)) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', justifyContent: 'space-between' }}>
        {note(model.joined ? translate('You’ll be dealt in next round.') : translate('You’re watching. Join to be dealt in next round.'))}
        <Button size="md" variant={model.joined ? 'ghost' : 'outline'} color="secondary" pill label={model.joined ? translate('In next round') : narrow ? translate('Join') : translate('Join next round')} disabled={model.joined} onPress={actions.joinNext} />
      </div>
    );
  }
  const current = currentPlayer(flow);
  const here = flow.part.filter((seat) => !flow.out.includes(seat) && model.players[seat]?.present === true);
  switch (flow.phase) {
    case 'deal':
      return note(model.progress.total > 0 ? translate('{0} of {1} shuffles done', model.progress.done, model.progress.total) : translate('Dealing your cards…'));
    case 'pick':
      return note(flow.giver === me ? translate('Find a word in your pictures. Tap one to see it larger.') : translate('Tap a picture to see it larger.'));
    case 'secret': {
      const ready = here.filter((seat) => model.acked[seat] === true).length;
      return (
        <>
          <Progress done={ready} total={here.length} label={translate('ready')} />
          <div style={{ flex: 1 }} />
          {inRound ? <Button size="lg" variant="primary" pill label={model.acked[me] ? translate('Ready') : translate('Got it')} disabled={model.acked[me] === true || (model.role !== 'bluffer' && model.word === null)} onPress={actions.ack} /> : null}
        </>
      );
    }
    case 'play': {
      const player = model.players[current];
      if (current === me) return note(translate('Tap a picture, then play it.'));
      return note(player && !player.present ? translate('{0} is away. Skipping their turn in a moment.', player.name) : translate('Waiting for {0}.', player?.name ?? translate('the next player')));
    }
    case 'explain':
      if (current === me)
        return (
          <>
            {note(narrow ? translate('Don’t say the word.') : translate('Explain why your two pictures fit. Don’t say the word.'))}
            <div style={{ flex: 1 }} />
            <Button size="lg" variant="primary" pill label={translate('Done')} accessibility={{ label: translate('Done explaining') }} onPress={actions.ack} />
          </>
        );
      return note(
        model.players[current] && model.players[current]?.present === false
          ? translate('{0} is away. Skipping in a moment.', model.players[current]?.name ?? translate('The speaker'))
          : translate('Listen to {0}.', model.players[current]?.name ?? translate('the speaker')),
      );
    case 'vote':
    case 'tally': {
      const eligible = flow.part.filter((seat) => seat !== flow.giver && !flow.out.includes(seat) && model.players[seat]?.present === true);
      const voted = eligible.filter((seat) => model.voted[seat] === true).length;
      const text =
        flow.phase === 'tally'
          ? translate('Everyone has voted. Opening the ballots…')
          : flow.giver === me
            ? translate('You don’t vote this round.')
            : model.myVote === null
              ? translate('Tap the player you think is bluffing.')
              : narrow
                ? translate('You can change it until everyone votes.')
                : translate('Votes stay sealed until everyone has voted. You can still change yours.');
      return (
        <>
          <Progress done={flow.phase === 'tally' ? eligible.length : voted} total={eligible.length} label={translate('voted')} />
          <span style={{ flex: 1, minWidth: 0, fontFamily: fontName.sans, fontSize: 15, color: look.sub, textAlign: 'right' }}>{text}</span>
        </>
      );
    }
    case 'guess':
      if (flow.bluffer === me) return model.guessSent === null ? <GuessBox actions={actions} compact={compact} /> : note(translate('Guess sent. Fingers crossed…'));
      return note(translate('{0} is guessing the word…', model.players[flow.bluffer]?.name ?? translate('The bluffer')));
    case 'points': {
      const active = flow.seats.map((_, seat) => seat).filter((seat) => !flow.out.includes(seat) && model.players[seat]?.present === true);
      const ready = active.filter((seat) => model.acked[seat] === true).length;
      const last = flow.queue.filter((seat) => !flow.out.includes(seat)).length === 0;
      return (
        <>
          <Progress done={ready} total={active.length} label={translate('ready')} />
          <div style={{ flex: 1 }} />
          <Button size="lg" variant="primary" pill label={model.acked[me] ? translate('Waiting…') : last ? translate('Final scores') : translate('Next round')} disabled={model.acked[me] === true} onPress={actions.ack} />
        </>
      );
    }
    default:
      return null;
  }
}

export function Table({
  model,
  actions,
  width,
  height,
  compact,
  onRules,
}: {
  model: Model;
  actions: Actions;
  width: number;
  height: number;
  compact: boolean;
  onRules: () => void;
}): React.ReactElement | null {
  useLanguage();
  const look = useLook();
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [stageRef, stage] = useSize();
  const flow = model.flow;
  const narrow = width < 640;
  const short = height < 520;
  const tight = height < 440;
  const seated = model.mySeat >= 0 && flow !== null && !flow.out.includes(model.mySeat);
  const sideActions = width >= 760 || (tight && width >= 520);
  const actionWidth = sideActions ? Math.min(380, Math.round(width * 0.36)) : width;
  const fanRoom = sideActions ? width - actionWidth - 56 : width - 24;
  const handPhases: readonly Flow['phase'][] = tight ? ['pick', 'play'] : ['deal', 'pick', 'secret', 'play', 'explain', 'vote'];
  const showHand = seated && model.hand.length > 0 && flow !== null && handPhases.includes(flow.phase);
  const handCard = tight ? 48 : Math.round(Math.max(54, Math.min(108, (fanRoom - 24) / 4.2, height * (short ? 0.14 : 0.16))));
  const fan = fanSize(handCard, model.hand.length, fanRoom, tight);
  const actionHeight = tight ? 56 : 64;
  const withActions = hasActions(model);
  const footer = showHand ? (sideActions ? fan.height + 8 : fan.height + actionHeight) : withActions ? actionHeight + 8 : 0;
  const top = tight ? 60 : TOP;
  const current = flow ? currentPlayer(flow) : -1;
  useEffect(() => {
    if (!flow) return;
    const key = `${flow.g}:${flow.step}`;
    if (flow.phase === 'deal') playOnce(`${flow.g}:${flow.round}:deal`, 'deal');
    else if (flow.phase === 'pick' || flow.phase === 'vote') playOnce(key, 'phase');
    else if (flow.phase === 'play' || flow.phase === 'explain') playOnce(key, current === model.mySeat ? 'myTurn' : 'turn', current === model.mySeat ? 40 : 0);
  }, [current, flow, model.mySeat]);
  const tableCount = model.trail.flat().length;
  useEffect(() => {
    if (flow && tableCount > 0) playOnce(`${flow.g}:${flow.rid}:card:${tableCount}`, 'place');
  }, [flow, tableCount]);
  if (!flow) return null;
  const timed = flow.ms > 0 && ['secret', 'play', 'explain', 'vote', 'guess', 'points'].includes(flow.phase);
  const title = heading(model);
  const total = flow.round + flow.queue.length;
  const menu = [
    { label: translate('How to play'), onPress: onRules },
    ...(seated ? [{ label: translate('Leave game'), danger: true, onPress: () => setConfirmLeave(true) }] : []),
  ];
  const stageWidth = stage.width > 0 ? stage.width : width - 24;
  const stageHeight = stage.height > 0 ? stage.height : height - top - footer - 60;
  const trailPhase = ['play', 'vote', 'tally', 'reveal', 'guess'].includes(flow.phase);
  const bannerRoom = flow.phase === 'reveal' || (flow.phase === 'guess' && !tight);
  const compactBanner = narrow || tight;
  const titleText = (
    <span
      key={title}
      className="mw-fade"
      style={{
        flex: 1,
        minWidth: tight ? 0 : 160,
        fontFamily: fontName.head,
        fontSize: tight ? 18 : narrow ? 20 : 26,
        lineHeight: 1.15,
        color: look.text,
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
      }}
    >
      {title}
    </span>
  );
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <Announce text={title} />
      <div style={{ position: 'absolute', top: 16, right: ACTIVITY_CLOSE_SPACE, left: narrow ? 12 : 20, height: 40, display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 8, zIndex: 30 }}>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: tight ? 10 : 8, overflow: 'hidden' }}>
          {flow.round > 0 && (!tight || width >= 760) ? (
            <span style={{ fontFamily: fontName.head, fontSize: 15, color: tight ? look.sub : look.text, whiteSpace: 'nowrap', flex: 'none' }}>
              {translate('Round')} {flow.round} {translate('of')} {total}
            </span>
          ) : null}
          {tight ? (
            titleText
          ) : narrow ? null : (
            <span style={{ height: 28, padding: '0 10px', display: 'flex', alignItems: 'center', borderRadius: 999, backgroundColor: withAlpha(look.accent, look.dark ? 0.2 : 0.12), fontFamily: fontName.sans, fontSize: 14, color: look.text, whiteSpace: 'nowrap' }}>
              {PHASE_LABEL[flow.phase]}
            </span>
          )}
        </div>
        {tight ? <WordChip model={model} compact /> : null}
        {timed ? <TimerChip key={flow.step} at={flow.at} ms={flow.ms} /> : null}
        <MoreMenu items={menu} />
      </div>
      <LeftNotice
        model={model}
        single={tight}
        place={tight ? { top: 16, left: narrow ? 12 : 20, right: ACTIVITY_CLOSE_SPACE + 48, height: 40 } : { top: top - 4, left: narrow ? 12 : 20, right: narrow ? 12 : 20, minHeight: narrow ? 88 : 44 }}
      />
      <div style={{ position: 'absolute', top, left: 0, right: 0, bottom: footer, display: 'flex', flexDirection: 'column', gap: 8, padding: narrow ? '0 12px 8px' : '0 20px 10px' }}>
        {tight ? null : (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', minHeight: 36, flex: 'none' }}>
            {titleText}
            <WordChip model={model} />
          </div>
        )}
        {bannerRoom ? (
          <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', flex: 'none', minHeight: compactBanner ? 52 : 60 }}>
            <RevealBanner model={model} compact={compactBanner} />
          </div>
        ) : null}
        <div ref={stageRef} style={{ position: 'relative', flex: 1, minHeight: 0 }}>
          {flow.phase === 'deal' ? <DealStage model={model} width={stageWidth} height={stageHeight} /> : null}
          {flow.phase === 'pick' ? <PickStage key={flow.rid} model={model} actions={actions} width={stageWidth} height={stageHeight} compact={compact} /> : null}
          {flow.phase === 'secret' ? <SecretStage key={flow.rid} model={model} width={stageWidth} height={stageHeight} /> : null}
          {trailPhase ? <Trail model={model} actions={actions} width={stageWidth} height={stageHeight} /> : null}
          {flow.phase === 'explain' ? <ExplainStage model={model} width={stageWidth} height={stageHeight} /> : null}
          {flow.phase === 'answer' ? <AnswerStage key={flow.rid} model={model} width={stageWidth} height={stageHeight} /> : null}
          {flow.phase === 'points' ? <PointsStage model={model} height={stageHeight} /> : null}
        </div>
      </div>
      {footer > 0 ? (
        <footer
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            height: footer,
            display: 'flex',
            flexDirection: sideActions ? 'row' : 'column-reverse',
            alignItems: sideActions ? 'center' : 'stretch',
            gap: sideActions ? 16 : 0,
            padding: narrow ? '0 12px' : '0 20px',
            borderTop: `1px solid ${look.border}`,
            backgroundColor: look.bg,
            overflow: 'visible',
          }}
        >
          {showHand ? (
            <div style={{ flex: sideActions ? 1 : 'none', minWidth: 0, display: 'flex', justifyContent: 'center', alignSelf: sideActions ? 'flex-end' : 'center' }}>
              <HandFan model={model} actions={actions} width={fanRoom} cardWidth={handCard} flat={tight} />
            </div>
          ) : null}
          <div style={{ flex: sideActions && showHand ? 'none' : 1, width: sideActions && showHand ? actionWidth : '100%', minWidth: 0, height: actionHeight, display: 'flex', alignItems: 'center', gap: 12 }}>
            <ActionArea model={model} actions={actions} compact={compact} narrow={narrow} />
          </div>
        </footer>
      ) : null}
      {confirmLeave ? (
        <Sheet
          title={translate('Leave the game?')}
          onClose={() => {
            setConfirmLeave(false);
          }}
        >
          <span style={{ fontFamily: fontName.sans, fontSize: 16, color: look.sub }}>
            {translate('The others keep playing. If you are the clue giver or the bluffer, this round won’t count.')}
          </span>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
            <Button size="md" variant="ghost" color="secondary" pill label={translate('Keep playing')} onPress={() => setConfirmLeave(false)} />
            <Button
              size="md"
              variant="primary"
              color="danger"
              pill
              label={translate('Leave game')}
              onPress={() => {
                setConfirmLeave(false);
                actions.leaveGame();
              }}
            />
          </div>
        </Sheet>
      ) : null}
    </div>
  );
}
