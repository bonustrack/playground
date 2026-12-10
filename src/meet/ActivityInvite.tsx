import { IconCrossSmall } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCrossSmall';
import { Button } from '@stage-labs/kit/react-native/button';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { useKitPalette } from '@stage-labs/kit/react-native/theme-context';
import { fontName } from '@stage-labs/kit/tokens';
import { useEffect } from 'react';
import type { Activity } from '../presence';
import { ICON_SIZE } from '../ui';
import { AvatarStack, listNames } from './Shell';
import type { ShownInvite } from './useActivityInvites';
import { ACTIVITY_NAMES } from './types';

const STARTED: Partial<Record<Activity, string>> = {
  playground: 'opened the Playground',
  race: 'opened an obstacle race',
  files: 'opened the File explorer',
};

const TOGETHER: Partial<Record<Activity, string>> = {
  playground: 'are in the Playground',
  watch: 'are watching together',
  race: 'are racing',
  files: 'are in the File explorer',
};

function inviteText(invite: ShownInvite): string {
  const [first] = invite.people;
  const name = ACTIVITY_NAMES[invite.activity];
  if (invite.people.length > 1) return `${listNames(invite.people)} ${TOGETHER[invite.activity] ?? `are playing ${name}`}`;
  if (first?.id === invite.startedBy) return `${first.name} ${STARTED[invite.activity] ?? `started ${name}`}`;
  return `${first?.name ?? 'Someone'} is in ${name}`;
}

export interface ActivityInviteProps {
  invite: ShownInvite;
  narrow: boolean;
  onJoin: (activity: Activity) => void;
  onDismiss: () => void;
  onHold: (held: boolean) => void;
}

export function ActivityInvite({ invite, narrow, onJoin, onDismiss, onHold }: ActivityInviteProps): React.ReactElement {
  const palette = useKitPalette();
  const name = ACTIVITY_NAMES[invite.activity];
  const text = inviteText(invite);

  useEffect(
    () => () => {
      onHold(false);
    },
    [onHold],
  );

  return (
    <div
      role="group"
      aria-label={`Invitation to ${name}`}
      onMouseEnter={() => {
        onHold(true);
      }}
      onMouseLeave={() => {
        onHold(false);
      }}
      onFocus={() => {
        onHold(true);
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) onHold(false);
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        onDismiss();
      }}
      style={{
        pointerEvents: 'auto',
        boxSizing: 'border-box',
        width: narrow ? '100%' : 'max-content',
        maxWidth: '100%',
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: narrow ? '8px 6px 8px 10px' : '6px 6px 6px 8px',
        borderRadius: narrow ? 16 : 999,
        backgroundColor: palette.bg,
        border: `1px solid ${palette.border}`,
      }}
    >
      <AvatarStack people={invite.people} size={narrow ? 24 : 32} />
      <span
        style={{
          flex: narrow ? 1 : '0 1 auto',
          minWidth: 0,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          fontFamily: fontName.sans,
          fontSize: 15,
          lineHeight: '20px',
          color: palette.link,
        }}
      >
        {text}
      </span>
      <Button
        size="sm"
        variant="primary"
        pill
        label="Join"
        accessibility={{ label: `Join ${name}` }}
        onPress={() => {
          onJoin(invite.activity);
        }}
      />
      <Button
        size="sm"
        variant="ghost"
        color="secondary"
        uniform
        pill
        accessibility={{ label: `Dismiss the invitation to ${name}` }}
        onPress={onDismiss}
      >
        <Glyph icon={IconCrossSmall} size={ICON_SIZE} color={palette.sub} />
      </Button>
    </div>
  );
}
