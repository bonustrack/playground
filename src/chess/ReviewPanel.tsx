import { translate, useLanguage } from '../language';
import { IconCrossSmall } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCrossSmall';
import { useKitPalette, useKitScheme } from '@stage-labs/kit/react-native/theme-context';
import { fontName } from '@stage-labs/kit/tokens';
import { useEffect, useEffectEvent, useState } from 'react';
import { callCache } from '../history';
import { sharedEngine } from './engine';
import { ClassIcon, SanText } from './MoveList';
import { PersonAvatar } from './PlayerBar';
import { playerName, type Game } from './protocol';
import { analyzeGame, CLASS_INFO, MOVE_CLASSES, scoreText, summarize, winChance, type GameReview, type PositionEval, type Score } from './analysis';
import type { Side } from './rules';
import { IconButton, Skeleton } from './ui';
import { gameKey } from './useChess';

export type ReviewStatus = 'loading' | 'analyzing' | 'done' | 'error';

export interface ReviewState {
  status: ReviewStatus;
  done: number;
  total: number;
  review: GameReview | null;
  evals: readonly PositionEval[];
}

const reviews = callCache(new Map<string, GameReview>());

export function useReview(game: Game | null, active: boolean): ReviewState {
  const key = game ? gameKey(game) : '';
  const [progress, setProgress] = useState<(ReviewState & { key: string }) | null>(null);
  const [, setFinished] = useState(0);
  const currentReplay = useEffectEvent(() => game?.replay ?? null);

  useEffect(() => {
    if (!active || !key || reviews.has(key)) return;
    const replay = currentReplay();
    if (!replay) return;
    let cancelled = false;
    void sharedEngine('review')
      .then(async (engine) => {
        if (cancelled) return;
        setProgress({ key, status: 'analyzing', done: 0, total: replay.fens.length, review: null, evals: [] });
        const result = await analyzeGame(
          engine,
          replay,
          (done, total, evals) => {
            if (!cancelled) setProgress({ key, status: 'analyzing', done, total, review: null, evals: [...evals] });
          },
          () => cancelled,
        );
        if (!result || cancelled) return;
        reviews.set(key, result);
        setFinished((count) => count + 1);
      })
      .catch(() => {
        if (!cancelled) setProgress({ key, status: 'error', done: 0, total: replay.fens.length, review: null, evals: [] });
      });
    return () => {
      cancelled = true;
      void sharedEngine('review').then(
        (engine) => {
          engine.stop();
        },
        () => undefined,
      );
    };
  }, [active, key]);

  const cached = reviews.get(key);
  if (cached) return { status: 'done', done: cached.evals.length, total: cached.evals.length, review: cached, evals: cached.evals };
  if (progress && progress.key === key) return progress;
  return { status: 'loading', done: 0, total: game?.replay.fens.length ?? 0, review: null, evals: [] };
}

export function partialReview(game: Game, evals: readonly PositionEval[]): GameReview | null {
  if (evals.length < 2) return null;
  const known = summarize(game.replay, [...evals]);
  return { ...known, moves: known.moves.slice(0, evals.length - 1) };
}

export function EvalBar({ score, orientation, height, width }: { score: Score | null; orientation: Side; height: number; width: number }): React.ReactElement {
  useLanguage();
  const white = score ? winChance(score) : 50;
  const whiteAhead = white >= 50;
  const label = score ? scoreText({ cp: score.cp === null ? null : Math.abs(score.cp), mate: score.mate === null ? null : Math.abs(score.mate) }) : '';
  const fromBottom = orientation === 'w';
  const labelAtBottom = whiteAhead === fromBottom;
  return (
    <div
      role="meter"
      aria-label={translate('Evaluation')}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(white)}
      aria-valuetext={score ? `${whiteAhead ? translate('White') : translate('Black')} ${label.replace('+', '')}` : translate('Equal')}
      style={{ position: 'relative', width, height, borderRadius: 6, overflow: 'hidden', backgroundColor: '#403d39', flex: 'none' }}
    >
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          [fromBottom ? 'bottom' : 'top']: 0,
          height: `${white}%`,
          backgroundColor: '#f4f3f1',
          transition: 'height 400ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      />
      <div style={{ position: 'absolute', left: 0, right: 0, top: '50%', height: 1, backgroundColor: 'rgba(214, 69, 61, 0.5)' }} />
      {label ? (
        <span
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            [labelAtBottom ? 'bottom' : 'top']: 5,
            textAlign: 'center',
            fontFamily: fontName.head,
            fontSize: width >= 22 ? 11 : 9,
            color: whiteAhead ? '#403d39' : '#f4f3f1',
            letterSpacing: -0.3,
          }}
        >
          {label.replace('+', '')}
        </span>
      ) : null}
    </div>
  );
}

function EvalGraph({
  evals,
  total,
  current,
  review,
  onSelect,
}: {
  evals: readonly PositionEval[];
  total: number;
  current: number;
  review: GameReview | null;
  onSelect: (ply: number) => void;
}): React.ReactElement {
  useLanguage();
  const scheme = useKitScheme();
  const height = 84;
  const last = Math.max(1, total - 1);
  const points = evals.map((evaluation, index) => ({ x: (index / last) * 100, y: 100 - winChance(evaluation) }));
  const line = points.map((point) => `${point.x},${point.y}`).join(' ');
  const area = points.length > 0 ? `0,100 ${line} ${points[points.length - 1]?.x ?? 0},100` : '';
  const marks = (review?.moves ?? []).filter((move) => move.cls === 'blunder' || move.cls === 'mistake' || move.cls === 'brilliant' || move.cls === 'great');
  return (
    <div
      role="img"
      aria-label={translate('Evaluation graph')}
      style={{ position: 'relative', height, borderRadius: 10, overflow: 'hidden', backgroundColor: scheme === 'dark' ? '#2b2926' : '#403d39', cursor: 'pointer' }}
      onPointerDown={(event) => {
        const box = event.currentTarget.getBoundingClientRect();
        const ratio = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
        onSelect(Math.round(ratio * last));
      }}
    >
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" width="100%" height="100%" style={{ display: 'block' }}>
        {area ? <polygon points={area} fill="#f4f3f1" /> : null}
        <line x1="0" y1="50" x2="100" y2="50" stroke="rgba(127,127,127,0.5)" strokeWidth={0.6} vectorEffect="non-scaling-stroke" />
        <line x1={(current / last) * 100} y1="0" x2={(current / last) * 100} y2="100" stroke="#8a929d" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
      </svg>
      {marks.map((move) => {
        const point = points[move.ply + 1];
        if (!point) return null;
        return (
          <span
            key={move.ply}
            style={{
              position: 'absolute',
              left: `${point.x}%`,
              top: `${point.y}%`,
              width: 8,
              height: 8,
              marginLeft: -4,
              marginTop: -4,
              borderRadius: 999,
              backgroundColor: CLASS_INFO[move.cls].color,
              border: '1.5px solid #ffffff',
              pointerEvents: 'none',
            }}
          />
        );
      })}
    </div>
  );
}

export interface ReviewPanelProps {
  game: Game;
  state: ReviewState;
  current: number;
  compact: boolean;
  onSelect: (ply: number) => void;
  onClose: () => void;
}

export function ReviewPanel({ game, state, current, compact, onSelect, onClose }: ReviewPanelProps): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  const review = state.review ?? partialReview(game, state.evals);
  const total = game.replay.fens.length;
  const move = current > 0 ? review?.moves[current - 1] : undefined;
  const ply = current > 0 ? game.replay.plies[current - 1] : undefined;
  const people = (['w', 'b'] as const).map((side) => {
    const record = game[side];
    return { side, name: playerName(game, side), color: record?.color ?? '#888888', avatar: record?.avatar ?? '', bot: Boolean(record?.bot) };
  });
  const analyzing = state.status !== 'done';
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <span style={{ fontFamily: fontName.head, fontSize: 17, color: palette.link }}>{translate('Game review')}</span>
        <IconButton icon={IconCrossSmall} label={translate('Close the review')} size="sm" onPress={onClose} />
      </div>
      {state.status === 'error' ? (
        <div style={{ fontFamily: fontName.sans, fontSize: 14, color: palette.sub }}>{translate('The analysis engine could not start on this device.')}</div>
      ) : analyzing ? (
        <div role="status" aria-label={translate('Analyzing the game')} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: fontName.sans, fontSize: 14, color: palette.sub }}>
            <span>{state.status === 'loading' ? translate('Starting Stockfish') : translate('Analyzing move {0} of {1}', Math.max(1, Math.ceil(state.done / 2)), Math.ceil(total / 2))}</span>
            <span style={{ fontVariantNumeric: 'tabular-nums' }}>{Math.round((state.done / Math.max(1, total)) * 100)}%</span>
          </div>
          <div style={{ height: 8, borderRadius: 999, overflow: 'hidden', backgroundColor: palette.inputBg }}>
            <div
              className="pg-chess-progress"
              style={{ width: `${Math.max(4, (state.done / Math.max(1, total)) * 100)}%`, height: '100%', borderRadius: 999, backgroundColor: '#7fa650', transition: 'width 200ms ease' }}
            />
          </div>
        </div>
      ) : null}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        {people.map((person) => (
          <div key={person.side} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: 10, borderRadius: 14, backgroundColor: palette.inputBg, minWidth: 0 }}>
            <PersonAvatar name={person.name} color={person.color} avatar={person.avatar} kind={person.bot ? 'bot' : 'person'} size={32} />
            <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
              <span style={{ fontFamily: fontName.sans, fontSize: 13, color: palette.sub, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {person.name}
              </span>
              {state.review ? (
                <span style={{ fontFamily: fontName.head, fontSize: 22, color: palette.link, fontVariantNumeric: 'tabular-nums' }}>
                  {state.review.accuracy[person.side].toFixed(1)}
                </span>
              ) : (
                <div style={{ paddingTop: 6 }}>
                  <Skeleton width={56} height={18} />
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
      <EvalGraph evals={state.evals} total={total} current={current} review={review} onSelect={onSelect} />
      <div
        className="pg-chess-rise"
        key={current}
        style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 44, padding: '8px 12px', borderRadius: 12, backgroundColor: palette.inputBg }}
      >
        {move && ply ? (
          <>
            <ClassIcon cls={move.cls} size={24} />
            <span style={{ fontFamily: fontName.sans, fontSize: 15, color: palette.link, lineHeight: '20px' }}>
              <SanText san={ply.san} color={palette.link} size={13} /> {coachLine(move.cls)}
              {move.bestSan && move.cls !== 'best' && move.cls !== 'brilliant' && move.cls !== 'great' ? (
                <span style={{ color: palette.sub }}>
                  {' '}
                  {translate('Best was')} <SanText san={move.bestSan} color={palette.sub} size={13} />
                </span>
              ) : null}
            </span>
          </>
        ) : (
          <span style={{ fontFamily: fontName.sans, fontSize: 15, color: palette.sub }}>
            {current === 0 ? translate('Step through the moves to see how each one was rated.') : translate('Analyzing this move')}
          </span>
        )}
      </div>
      {!compact || state.review ? (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 44px 44px', rowGap: 2, alignItems: 'center' }}>
          <span />
          <span style={{ textAlign: 'center', fontFamily: fontName.sans, fontSize: 12, color: palette.sub }}>{translate('White')}</span>
          <span style={{ textAlign: 'center', fontFamily: fontName.sans, fontSize: 12, color: palette.sub }}>{translate('Black')}</span>
          {MOVE_CLASSES.map((cls) => (
            <div key={cls} style={{ display: 'contents' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: fontName.sans, fontSize: 14, color: palette.link, minHeight: 28 }}>
                <ClassIcon cls={cls} size={20} />
                {CLASS_INFO[cls].label}
              </span>
              {(['w', 'b'] as const).map((side) => (
                <span
                  key={side}
                  style={{ textAlign: 'center', fontFamily: fontName.head, fontSize: 15, color: CLASS_INFO[cls].color, fontVariantNumeric: 'tabular-nums' }}
                >
                  {state.review ? state.review.counts[side][cls] : '·'}
                </span>
              ))}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function coachLine(cls: string): string {
  switch (cls) {
    case 'brilliant':
      return translate('is brilliant!');
    case 'great':
      return translate('is a great find.');
    case 'best':
      return translate('is the best move.');
    case 'excellent':
      return translate('is excellent.');
    case 'good':
      return translate('is good.');
    case 'inaccuracy':
      return translate('is an inaccuracy.');
    case 'mistake':
      return translate('is a mistake.');
    default:
      return translate('is a blunder.');
  }
}
