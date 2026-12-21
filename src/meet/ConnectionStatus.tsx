import { translate, useLanguage } from '../language';
import { IconArrowRotateClockwise } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconArrowRotateClockwise';
import { IconChainLink3 } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconChainLink3';
import { IconCheckmark1 } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCheckmark1';
import { IconChevronDownSmall } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconChevronDownSmall';
import { IconClipboard } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconClipboard';
import { IconClockAlert } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconClockAlert';
import { IconCloudOff } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCloudOff';
import { IconExclamationTriangle } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconExclamationTriangle';
import { IconGlobe } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconGlobe';
import { Button } from '@stage-labs/kit/react-native/button';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { useKitPalette } from '@stage-labs/kit/react-native/theme-context';
import { fontName } from '@stage-labs/kit/tokens';
import { memo, useEffect, useMemo, useState } from 'react';
import { type ConnectionStatus, type StatusPerson, type SupportDetails, type SupportResult } from '../net/support';
import { ICON_SIZE } from '../ui';
import { AvatarStack, listNames } from './Shell';

type IconType = Parameters<typeof Glyph>[0]['icon'];
type Tone = 'danger' | 'warning';
type NoticeAction = 'copy-link' | 'copy-details' | 'retry' | 'reload';

interface Notice {
  tone: Tone;
  icon: IconType;
  title: string;
  body: string;
  actions: readonly NoticeAction[];
}

type LobbyRow =
  | { kind: 'placeholder'; text: string; connecting?: boolean }
  | { kind: 'note'; text: string; dashed: boolean }
  | { kind: 'people'; people: readonly StatusPerson[]; text: string; extra: string | null };

export type PillPlacement = 'float' | 'contents' | 'row';

interface PillView {
  tone: Tone | 'progress';
  text: string;
  short: string;
  notice: Notice | null;
}

function noticePill(notice: Notice): PillView {
  return { tone: notice.tone, text: notice.title, short: notice.title, notice };
}

const WARNING = '#e07a0c';
const COPIED_FEEDBACK_MS = 1800;
const CONNECTING_ROW_DELAY_MS = 400;
const BRAVE_SETTING = "open brave://settings/privacy and change 'Disable non-proxied UDP' back to Default";

function plural(count: number, one: string, many: string): string {
  return count === 1 ? one : `${count} ${many}`;
}

function isAre(people: readonly StatusPerson[]): string {
  return people.length === 1 ? translate('is') : translate('are');
}

function clockSkewed(status: ConnectionStatus): boolean {
  return status.clockWrong;
}

function browserBlocked(status: ConnectionStatus): boolean {
  return status.turn === 'off' && status.localBlock === 'no-candidates';
}

function cannotCall(status: ConnectionStatus, support: SupportResult): boolean {
  return (support.problem !== null && support.problem !== 'in-app') || support.details.webrtc !== 'ok' || status.localBlock === 'no-webrtc';
}

function connectHint(status: ConnectionStatus, details: SupportDetails): string {
  if (details.brave) return translate('Turn off your VPN, or {0}. You can also try another network.', BRAVE_SETTING);
  if (status.localBlock) return translate('Your browser or network is blocking it. Turn off your VPN or privacy extensions, or try another network.');
  return translate('Try turning off your VPN or switching networks. If the other person uses Brave, they can {0}.', BRAVE_SETTING);
}

function blockedWindowNotice(details: SupportDetails): Notice {
  return {
    tone: 'danger',
    icon: IconExclamationTriangle,
    title: translate("This window can't make calls"),
    body: details.brave
      ? translate("Private windows with Tor can't make calls. Open the link in a normal Brave window.")
      : translate('Calls are turned off in this window, for example in a private window with Tor or by an extension. Open the link in a normal window or another browser.'),
    actions: ['copy-link'],
  };
}

function supportNotice(support: SupportResult): Notice | null {
  const { problem, details } = support;
  if (problem === 'insecure') {
    return {
      tone: 'danger',
      icon: IconExclamationTriangle,
      title: translate('Open the secure link'),
      body: translate('Calls only work on pages whose address starts with https://. Open the link that way and try again.'),
      actions: [],
    };
  }
  if (problem === 'in-app') {
    const target = details.platform === 'ios' ? 'Safari' : details.platform === 'android' ? 'Chrome' : translate('your browser');
    return {
      tone: 'warning',
      icon: IconGlobe,
      title: translate('Open this link in {0}', target),
      body: translate("Calls {0}don't work inside {1}. Copy the link, then paste it in {2}.", details.webrtc === 'ok' ? translate('often ') : '', details.inApp ?? translate('this app'), target),
      actions: ['copy-link'],
    };
  }
  if (problem === 'old-browser') {
    return {
      tone: 'danger',
      icon: IconExclamationTriangle,
      title: translate('Your browser needs an update'),
      body:
        details.platform === 'ios'
          ? translate('Calls need a newer version of iOS. Update your iPhone or iPad in Settings, then open the link again.')
          : translate('This version of {0} is too old for calls. Update it, or open the link in another browser.', details.browser === 'unknown' ? translate('your browser') : details.browser),
      actions: ['copy-link'],
    };
  }
  return problem === 'no-webrtc' ? blockedWindowNotice(details) : null;
}

const OFFLINE_NOTICE: Notice = {
  tone: 'danger',
  icon: IconCloudOff,
  get title() { return translate("Can't reach the meeting network"); },
  get body() { return translate('Check your internet connection. A VPN or a work or school network can also block it, so try turning off the VPN or switching networks.'); },
  actions: ['retry'],
};

const CLOCK_NOTICE: Notice = {
  tone: 'warning',
  icon: IconClockAlert,
  get title() { return translate('Your device clock looks wrong'); },
  get body() { return translate("Calls can't connect until it's right. Turn on automatic date and time in your settings, then try again."); },
  actions: ['retry', 'copy-details'],
};

const UPDATED_NOTICE: Notice = {
  tone: 'warning',
  icon: IconArrowRotateClockwise,
  get title() { return translate('Playground was updated'); },
  get body() { return translate('Reload the page to get the new version.'); },
  actions: ['reload'],
};

const JOIN_FAILED_NOTICE: Notice = {
  tone: 'danger',
  icon: IconExclamationTriangle,
  get title() { return translate('Something went wrong joining the call'); },
  get body() { return translate('Try again. If it keeps happening, copy the connection details and send them to the person who invited you.'); },
  actions: ['retry', 'copy-details'],
};

function connectingText(count: number): string {
  return count <= 1 ? translate('Connecting to someone…') : translate('Connecting to {0} people…', count);
}

function failedNotice(status: ConnectionStatus, details: SupportDetails, title: string): Notice {
  return { tone: 'warning', icon: IconExclamationTriangle, title, body: connectHint(status, details), actions: ['copy-details'] };
}

function localBlockNotice(status: ConnectionStatus, details: SupportDetails): Notice | null {
  if (status.turn !== 'off' || (status.localBlock !== 'no-candidates' && status.localBlock !== 'udp-blocked')) return null;
  return failedNotice(
    status,
    details,
    status.localBlock === 'no-candidates' ? translate('Your browser is blocking calls') : translate('Your network may block calls'),
  );
}

function lobbyNotice(status: ConnectionStatus, support: SupportResult, known: boolean): Notice | null {
  const blocked = supportNotice(support) ?? (cannotCall(status, support) ? blockedWindowNotice(support.details) : null);
  if (blocked) return blocked;
  if (status.phase === 'failed') return JOIN_FAILED_NOTICE;
  if (status.phase === 'offline' && !known) return OFFLINE_NOTICE;
  if (clockSkewed(status)) return CLOCK_NOTICE;
  if (status.updated) return UPDATED_NOTICE;
  if (status.peersFailed > 0) {
    const title = known
      ? translate("Can't connect to {0}", plural(status.peersFailed, translate('1 more person'), translate('more people')))
      : translate("Someone is here, but your networks can't connect");
    return failedNotice(status, support.details, title);
  }
  return localBlockNotice(status, support.details);
}

function lobbyRow(status: ConnectionStatus, support: SupportResult, people: readonly StatusPerson[]): LobbyRow | null {
  if (cannotCall(status, support)) return null;
  const waiting = status.lobbyPeople;
  if (people.length > 0 || waiting.length > 0) {
    const extra =
      people.length > 0 && waiting.length > 0
        ? translate('{0} {1} waiting too', listNames(waiting), isAre(waiting))
        : status.phase === 'offline'
          ? translate('Reconnecting to the meeting network…')
          : status.peersConnecting > 0
            ? translate('Connecting to someone else…')
            : null;
    return people.length > 0
      ? { kind: 'people', people, text: translate('{0} {1} in the call', listNames(people), isAre(people)), extra }
      : { kind: 'people', people: waiting, text: translate('{0} {1} waiting too', listNames(waiting), isAre(waiting)), extra };
  }
  if (status.phase === 'offline' || status.phase === 'failed' || status.peersFailed > 0) return null;
  if (status.phase === 'connected') return { kind: 'placeholder', text: translate('Someone is here. Connecting…'), connecting: true };
  if (status.peersConnecting > 0) {
    return browserBlocked(status)
      ? { kind: 'note', text: translate('Someone is here'), dashed: false }
      : { kind: 'placeholder', text: translate('Someone is here. Connecting…'), connecting: true };
  }
  if (status.phase === 'alone') return clockSkewed(status) ? null : { kind: 'note', text: translate('No one else is here yet'), dashed: true };
  return { kind: 'placeholder', text: translate('Looking for people…') };
}

function pillView(status: ConnectionStatus, support: SupportResult, others: number): PillView | null {
  if (cannotCall(status, support)) return noticePill(supportNotice(support) ?? blockedWindowNotice(support.details));
  if (status.phase === 'offline')
    return others > 0 ? { tone: 'progress', text: translate('Reconnecting…'), short: translate('Reconnecting…'), notice: null } : noticePill(OFFLINE_NOTICE);
  if (status.phase === 'failed') return noticePill(JOIN_FAILED_NOTICE);
  if (clockSkewed(status)) return noticePill(CLOCK_NOTICE);
  if (status.reconnecting.length > 0) {
    return { tone: 'progress', text: translate('Reconnecting to {0}…', listNames(status.reconnecting)), short: translate('Reconnecting…'), notice: null };
  }
  if (status.peersFailed > 0) {
    return noticePill(failedNotice(status, support.details, translate("Can't connect to {0}", plural(status.peersFailed, 'someone', 'people'))));
  }
  if (others === 0 && status.updated) return noticePill(UPDATED_NOTICE);
  const blocked = others === 0 ? localBlockNotice(status, support.details) : null;
  if (blocked) return noticePill(blocked);
  if (status.peersConnecting > 0)
    return { tone: 'progress', text: connectingText(status.peersConnecting), short: translate('Connecting…'), notice: null };
  return null;
}

export function useCopied(copy: (() => Promise<boolean>) | undefined): { copied: boolean; onCopy: (() => void) | undefined } {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => {
      setCopied(false);
    }, COPIED_FEEDBACK_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [copied]);
  return {
    copied,
    onCopy: copy
      ? () => {
          void copy().then(setCopied);
        }
      : undefined,
  };
}

function useToneColor(tone: Tone | 'progress'): string {
  const palette = useKitPalette();
  return tone === 'danger' ? palette.danger : tone === 'warning' ? WARNING : palette.link;
}

interface NoticeActionsProps {
  linkCopied?: boolean;
  onCopyLink?: () => void;
  onCopyDetails?: () => Promise<boolean>;
  onRetry?: () => void;
}

function reload(): void {
  window.location.reload();
}

function NoticeCard({
  notice,
  inPill,
  linkCopied = false,
  onCopyLink,
  onCopyDetails,
  onRetry = reload,
  showTitle = !inPill,
}: NoticeActionsProps & { notice: Notice; inPill: boolean; showTitle?: boolean }): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  const color = useToneColor(notice.tone);
  const details = useCopied(onCopyDetails);
  const buttons = notice.actions.flatMap((action) => {
    if (action === 'copy-link' && onCopyLink) {
      return [
        <Button
          key={action}
          size="sm"
          variant="outline"
          color="secondary"
          pill
          iconStart={
            <Glyph
              icon={linkCopied ? IconCheckmark1 : IconChainLink3}
              size={ICON_SIZE}
              color={linkCopied ? palette.success : palette.link}
            />
          }
          label={linkCopied ? translate('Invite link copied') : translate('Copy the invite link')}
          onPress={onCopyLink}
        />,
      ];
    }
    if (action === 'copy-details' && details.onCopy) {
      return [
        <Button
          key={action}
          size="sm"
          variant="outline"
          color="secondary"
          pill
          iconStart={
            <Glyph
              icon={details.copied ? IconCheckmark1 : IconClipboard}
              size={ICON_SIZE}
              color={details.copied ? palette.success : palette.link}
            />
          }
          label={details.copied ? translate('Connection details copied') : translate('Copy connection details')}
          onPress={details.onCopy}
        />,
      ];
    }
    if (action === 'retry')
      return [<Button key={action} size="sm" variant="outline" color="secondary" pill label={translate('Try again')} onPress={onRetry} />];
    if (action === 'reload') return [<Button key={action} size="sm" variant="primary" pill label={translate('Reload')} onPress={reload} />];
    return [];
  });
  return (
    <div
      role="status"
      aria-label={notice.title}
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        gap: 12,
        padding: 16,
        borderRadius: 16,
        border: `1px solid ${palette.border}`,
        backgroundColor: palette.bg,
        boxSizing: 'border-box',
        width: '100%',
      }}
    >
      {inPill ? null : <Glyph icon={notice.icon} size={ICON_SIZE} color={color} />}
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
        {showTitle ? (
          <span style={{ fontFamily: fontName.head, fontSize: 17, lineHeight: '24px', color: palette.link }}>{notice.title}</span>
        ) : null}
        <span style={{ fontFamily: fontName.sans, fontSize: 15, lineHeight: '22px', color: palette.sub, overflowWrap: 'anywhere' }}>
          {notice.body}
        </span>
        {buttons.length > 0 ? <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>{buttons}</div> : null}
      </div>
    </div>
  );
}

function RowView({ row }: { row: LobbyRow }): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  const line = { display: 'flex', alignItems: 'center', gap: 10, minHeight: 36 } as const;
  const text = (value: string, color: string): React.ReactElement => (
    <span style={{ fontFamily: fontName.sans, fontSize: 15, lineHeight: '20px', color }}>{value}</span>
  );
  if (row.kind === 'placeholder') {
    return (
      <div role="status" aria-label={translate('Checking who is in the call')} style={line}>
        <div className="pg-skeleton" style={{ width: 32, height: 32, flex: 'none', borderRadius: 999, backgroundColor: palette.border }} />
        {text(row.text, palette.sub)}
      </div>
    );
  }
  if (row.kind === 'note') {
    return (
      <div role="status" aria-label={translate('Who is in the call')} style={line}>
        <div
          style={{
            width: 32,
            height: 32,
            flex: 'none',
            borderRadius: 999,
            border: row.dashed ? `1px dashed ${palette.border}` : undefined,
            backgroundColor: row.dashed ? undefined : palette.border,
            boxSizing: 'border-box',
          }}
        />
        {text(row.text, palette.sub)}
      </div>
    );
  }
  return (
    <div role="status" aria-label={translate('Who is in the call')} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      <div style={line}>
        <AvatarStack people={row.people} size={32} />
        {text(row.text, palette.link)}
      </div>
      {row.extra ? <div style={{ paddingLeft: 2 }}>{text(row.extra, palette.sub)}</div> : null}
    </div>
  );
}

export interface LobbyStatusProps extends NoticeActionsProps {
  status: ConnectionStatus;
  support: SupportResult;
  people: readonly StatusPerson[];
}

function useDelayedFlag(on: boolean, delayMs: number): boolean {
  const [due, setDue] = useState(false);
  useEffect(() => {
    if (!on) return;
    const timer = setTimeout(() => {
      setDue(true);
    }, delayMs);
    return () => {
      clearTimeout(timer);
      setDue(false);
    };
  }, [on, delayMs]);
  return on && due;
}

function useSettledRow(row: LobbyRow | null): LobbyRow | null {
  const connecting = row?.kind === 'placeholder' && row.connecting === true;
  const due = useDelayedFlag(connecting, CONNECTING_ROW_DELAY_MS);
  const [settled, setSettled] = useState(row);
  if (!connecting && settled !== row) setSettled(row);
  return connecting && !due ? settled : row;
}

export function LobbyStatus({ status, support, people, ...actions }: LobbyStatusProps): React.ReactElement {
  const palette = useKitPalette();
  const row = useSettledRow(useMemo(() => lobbyRow(status, support, people), [status, support, people]));
  const notice = lobbyNotice(status, support, people.length > 0 || status.lobbyPeople.length > 0);
  const { linkCopied = false, onCopyLink } = actions;
  return (
    <>
      {row ? <RowView row={row} /> : null}
      {notice ? (
        <div style={{ marginTop: row ? 8 : 4, marginBottom: 4 }}>
          <NoticeCard key={notice.title} notice={notice} inPill={false} {...actions} />
        </div>
      ) : null}
      {onCopyLink && !notice?.actions.includes('copy-link') ? (
        <div style={{ display: 'flex' }}>
          <Button
            size="sm"
            variant="ghost"
            color="secondary"
            pill
            iconStart={
              <Glyph
                icon={linkCopied ? IconCheckmark1 : IconChainLink3}
                size={ICON_SIZE}
                color={linkCopied ? palette.success : palette.sub}
              />
            }
            label={linkCopied ? translate('Invite link copied') : translate('Copy the invite link')}
            onPress={onCopyLink}
            style={{ paddingHorizontal: 0 }}
          />
        </div>
      ) : null}
    </>
  );
}

function PillIndicator({ view }: { view: PillView }): React.ReactElement {
  const palette = useKitPalette();
  const color = useToneColor(view.tone);
  if (!view.notice) {
    return (
      <span style={{ width: ICON_SIZE, height: ICON_SIZE, flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <span className="pg-skeleton" style={{ width: 10, height: 10, borderRadius: 999, backgroundColor: palette.link }} />
      </span>
    );
  }
  return <Glyph icon={view.notice.icon} size={ICON_SIZE} color={color} />;
}

function PillBody({ view, compact, ...actions }: NoticeActionsProps & { view: PillView; compact: boolean }): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  const [open, setOpen] = useState(false);
  const { notice } = view;
  const label = compact ? (notice ? null : view.short) : view.text;
  const content = (
    <>
      <PillIndicator view={view} />
      {label ? (
        <span
          style={{
            fontFamily: fontName.sans,
            fontSize: 15,
            lineHeight: '20px',
            color: palette.link,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {label}
        </span>
      ) : null}
    </>
  );
  const pill = {
    pointerEvents: 'auto',
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    maxWidth: '100%',
    height: 40,
    padding: notice ? '0 8px 0 10px' : '0 14px 0 10px',
    boxSizing: 'border-box',
    borderRadius: 999,
    border: `1px solid ${palette.border}`,
    backgroundColor: palette.bg,
  } as const;
  return (
    <>
      {notice ? (
        <button
          type="button"
          aria-expanded={open}
          aria-label={translate('{0}. {1} what to do', view.text, open ? translate('Hide') : translate('Show'))}
          onClick={() => {
            setOpen((value) => !value);
          }}
          style={{ ...pill, cursor: 'pointer', fontFamily: fontName.sans }}
        >
          {content}
          <span style={{ display: 'flex', flex: 'none', transform: open ? 'rotate(180deg)' : undefined }}>
            <Glyph icon={IconChevronDownSmall} size={ICON_SIZE} color={palette.sub} />
          </span>
        </button>
      ) : (
        <div style={pill} title={view.text}>
          {content}
        </div>
      )}
      {open && notice ? (
        <div style={{ pointerEvents: 'auto', width: 360, maxWidth: '100%', flexBasis: compact ? '100%' : undefined }}>
          <NoticeCard notice={notice} inPill showTitle={compact} {...actions} />
        </div>
      ) : null}
    </>
  );
}

export interface ConnectionPillProps extends NoticeActionsProps {
  status: ConnectionStatus;
  support: SupportResult;
  others: number;
  top?: number;
  placement?: PillPlacement;
}

export const ConnectionPill = memo(function ConnectionPill({
  status,
  support,
  others,
  top = 16,
  placement = 'float',
  ...actions
}: ConnectionPillProps): React.ReactElement | null {
  useLanguage();
  const view = pillView(status, support, others);
  if (!view) return null;
  if (placement !== 'float') {
    return (
      <div
        role="status"
        aria-live="polite"
        aria-label={translate('Connection')}
        style={placement === 'row' ? { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 } : { display: 'contents' }}
      >
        <PillBody key={view.text} view={view} compact={placement === 'contents'} {...actions} />
      </div>
    );
  }
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={translate('Connection')}
      style={{
        position: 'absolute',
        top,
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 44,
        width: 'max-content',
        maxWidth: 'calc(100% - 32px)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 8,
        pointerEvents: 'none',
      }}
    >
      <PillBody key={view.text} view={view} compact={false} {...actions} />
    </div>
  );
});
