import { IconCrossSmall } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCrossSmall';
import { IconFlashcards } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconFlashcards';
import { IconShuffle } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconShuffle';
import { Button } from '@stage-labs/kit/react-native/button';
import { Column } from '@stage-labs/kit/react-native/column';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { Row } from '@stage-labs/kit/react-native/row';
import { Text } from '@stage-labs/kit/react-native/text';
import { useKitPalette, useKitScheme } from '@stage-labs/kit/react-native/theme-context';
import type { CardItem } from '../board';
import type { DeckView } from '../deckEngine';
import { ICON_SIZE } from '../ui';
import { Avatar } from './Avatar';
import { HoverTip } from './Tips';

export interface Person {
  name: string;
  color: string;
  avatar: string;
}

export interface DeckPanelProps {
  deckId: string;
  view: DeckView | null;
  cards: CardItem[];
  people: Record<string, Person>;
  mySessionId: string;
  onShuffle: (deckId: string) => void;
  onDealRound: (deckId: string) => void;
  onRemove: (deckId: string) => void;
}

function listNames(names: string[]): string {
  return names.length <= 2 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names.at(-1) ?? ''}`;
}

export function DeckPanel({
  deckId,
  view,
  cards,
  people,
  mySessionId,
  onShuffle,
  onDealRound,
  onRemove,
}: DeckPanelProps): React.ReactElement {
  const palette = useKitPalette();
  const scheme = useKitScheme();
  const nameOf = (id: string): string => (id === mySessionId ? 'You' : (people[id]?.name ?? 'Someone who left'));

  const lockers = view?.lockers ?? [];
  const gone = lockers.filter((locker) => !(locker in people));
  const latecomers = Object.keys(people).filter((id) => !lockers.includes(id));
  const handSizes = new Map<string, number>();
  for (const card of cards) {
    if (card.holder) handSizes.set(card.holder, (handSizes.get(card.holder) ?? 0) + 1);
  }
  const pileSize = cards.filter((card) => !card.holder && !card.faceUp).length;

  let status = 'Preparing the deck...';
  if (view && !view.ready) {
    status = view.waitingFor === mySessionId || !view.waitingFor ? 'Shuffling...' : `Shuffling, waiting for ${nameOf(view.waitingFor)}...`;
  } else if (view) {
    status = lockers.length === 1 ? 'Locked by one player' : `Locked by ${lockers.length} players`;
  }

  return (
    <Column
      gap={8}
      padding={12}
      style={{ backgroundColor: palette.bg, borderColor: palette.border, borderWidth: 1, borderRadius: 16, width: '100%' }}
    >
      <Row align="center" gap={8}>
        <Glyph icon={IconFlashcards} size={ICON_SIZE} color={palette.link} />
        <Column weight={1}>
          <Text text="Cards" size="2xs" fontWeight="semibold" color="link" />
          <Text text={status} size="3xs" color="secondary" />
          <Text text="Drag here to move the deck" size="3xs" color="secondary" />
        </Column>
        <div
          onPointerDown={(event) => {
            event.stopPropagation();
          }}
        >
          <HoverTip label="Remove the cards">
            <Button
              size="sm"
              variant="ghost"
              color="secondary"
              uniform
              pill
              accessibility={{ label: 'Remove the cards' }}
              onPress={() => {
                onRemove(deckId);
              }}
            >
              <Glyph icon={IconCrossSmall} size={ICON_SIZE} color={palette.sub} />
            </Button>
          </HoverTip>
        </div>
      </Row>

      {view?.ready && gone.length > 0 ? (
        <Text text={`${listNames(gone.map(nameOf))} left with a key. Shuffle to keep playing.`} size="3xs" color="danger" />
      ) : null}
      {view?.ready && latecomers.length > 0 ? (
        <Text
          text={
            latecomers.includes(mySessionId)
              ? 'You joined after the shuffle. Shuffle to be dealt in.'
              : `${listNames(latecomers.map(nameOf))} joined after the shuffle. Shuffle to deal them in.`
          }
          size="3xs"
          color="secondary"
        />
      ) : null}

      <div
        onPointerDown={(event) => {
          event.stopPropagation();
        }}
      >
        <Row gap={6} wrap>
          <HoverTip label="Collect every card and shuffle">
            <Button
              size="sm"
              variant="primary"
              iconStart={<Glyph icon={IconShuffle} size={ICON_SIZE} color={scheme === 'dark' ? '#000000' : '#ffffff'} />}
              label="Shuffle"
              accessibility={{ label: 'Collect every card and shuffle' }}
              onPress={() => {
                onShuffle(deckId);
              }}
            />
          </HoverTip>
          <HoverTip label="Deal one card to every player">
            <Button
              size="sm"
              variant="outline"
              color="secondary"
              label="Deal 1 each"
              disabled={!view?.ready || pileSize === 0}
              accessibility={{ label: 'Deal one card to every player' }}
              onPress={() => {
                onDealRound(deckId);
              }}
            />
          </HoverTip>
        </Row>
      </div>

      {handSizes.size > 0 ? (
        <Column gap={4}>
          {[...handSizes].map(([holder, size]) => (
            <Row key={holder} align="center" gap={6}>
              <Avatar address={people[holder]?.avatar ?? ''} name={nameOf(holder)} color={people[holder]?.color ?? palette.sub} size={24} />
              <Text text={nameOf(holder)} size="3xs" color="link" truncate style={{ flexShrink: 1 }} />
              <Text text={size === 1 ? '1 card' : `${size} cards`} size="3xs" color="secondary" />
            </Row>
          ))}
        </Column>
      ) : null}
    </Column>
  );
}
