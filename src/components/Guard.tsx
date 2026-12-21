import { translate, useLanguage } from '../language';
import { Button } from '@stage-labs/kit/react-native/button';
import { useKitPalette, useKitScheme } from '@stage-labs/kit/react-native/theme-context';
import { fontName } from '@stage-labs/kit/tokens';
import { Component, Fragment, useEffect, useState, type ErrorInfo, type ReactNode } from 'react';
import { retryFailedLoads } from './lazy';

type GuardLook = 'page' | 'fill' | 'inline' | 'hidden';

interface GuardProps {
  label: string;
  look?: GuardLook;
  children: ReactNode;
}

interface GuardState {
  failed: boolean;
  loadFailure: boolean;
  attempt: number;
}

const UPDATE_CHECK_AFTER_MS = 20_000;
const UPDATE_CHECK_EVERY_MS = 300_000;
const LOAD_FAILURE = /dynamically imported module|module script failed|importing a module script|error loading dynamically|failed to fetch|load failed|networkerror|chunk/i;

function isLoadFailure(error: unknown): boolean {
  const text = error instanceof Error ? `${error.name} ${error.message}` : String(error);
  return LOAD_FAILURE.test(text);
}

function currentBuild(): string | null {
  const script = document.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/index-"]');
  return script ? new URL(script.src).pathname : null;
}

async function newerBuildLive(): Promise<boolean> {
  const mine = currentBuild();
  if (!mine) return false;
  try {
    const response = await fetch(`${window.location.pathname}?build=${Date.now()}`, { cache: 'no-store' });
    if (!response.ok) return false;
    const html = await response.text();
    const live = /\/assets\/index-[\w-]+\.js/.exec(html)?.[0] ?? null;
    return live !== null && live !== mine;
  } catch {
    return false;
  }
}

export function useNewerBuild(waiting: boolean): boolean {
  const [newer, setNewer] = useState(false);
  useEffect(() => {
    if (!waiting || newer) return;
    let live = true;
    const check = (): void => {
      void newerBuildLive().then((found) => {
        if (live && found) setNewer(true);
      });
    };
    const first = setTimeout(check, UPDATE_CHECK_AFTER_MS);
    const every = setInterval(check, UPDATE_CHECK_EVERY_MS);
    return () => {
      live = false;
      clearTimeout(first);
      clearInterval(every);
    };
  }, [waiting, newer]);
  return newer;
}

function reload(): void {
  window.location.reload();
}

function Fallback({ label, look, loadFailure, onRetry }: { label: string; look: GuardLook; loadFailure: boolean; onRetry: () => void }): React.ReactElement | null {
  useLanguage();
  const palette = useKitPalette();
  const scheme = useKitScheme();
  const [updated, setUpdated] = useState(false);

  useEffect(() => {
    if (!loadFailure) return;
    let live = true;
    void newerBuildLive().then((newer) => {
      if (live) setUpdated(newer);
    });
    return () => {
      live = false;
    };
  }, [loadFailure]);

  if (look === 'hidden') return null;
  const page = look === 'page';
  const title = updated ? translate('Playground was updated') : page ? translate('Something went wrong') : translate("{0} couldn't load", label);
  const detail = updated
    ? translate('Reload the page to get the new version.')
    : page
      ? translate('Reload the page to get back to the call.')
      : loadFailure
        ? translate('Check your connection and try again.')
        : translate('Try again, or reload the page if it keeps happening.');
  const box: React.CSSProperties =
    look === 'inline' ? { padding: '16px 12px' } : { position: page ? 'fixed' : 'absolute', inset: 0, padding: 16, backgroundColor: page ? (scheme === 'dark' ? '#111113' : '#eef0f3') : undefined };
  return (
    <div role="alert" style={{ ...box, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8, textAlign: 'center', boxSizing: 'border-box' }}>
      <span style={{ fontFamily: fontName.head, fontSize: look === 'inline' ? 15 : 18, lineHeight: look === 'inline' ? '20px' : '24px', color: palette.link }}>{title}</span>
      <span style={{ fontFamily: fontName.sans, fontSize: 14, lineHeight: '20px', color: palette.sub, maxWidth: 320 }}>{detail}</span>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 8 }}>
        {updated || page ? <Button size="sm" variant="primary" pill label={translate('Reload')} onPress={reload} /> : null}
        {page ? null : <Button size="sm" variant={updated ? 'outline' : 'primary'} color={updated ? 'secondary' : undefined} pill label={translate('Try again')} onPress={onRetry} />}
      </div>
    </div>
  );
}

export class Guard extends Component<GuardProps, GuardState> {
  override state: GuardState = { failed: false, loadFailure: false, attempt: 0 };

  static getDerivedStateFromError(error: unknown): Partial<GuardState> {
    return { failed: true, loadFailure: isLoadFailure(error) };
  }

  override componentDidCatch(error: unknown, info: ErrorInfo): void {
    console.error(`[${this.props.label}]`, error, info.componentStack);
  }

  retry = (): void => {
    retryFailedLoads();
    this.setState((state) => ({ failed: false, attempt: state.attempt + 1 }));
  };

  override render(): ReactNode {
    if (this.state.failed) return <Fallback label={this.props.label} look={this.props.look ?? 'fill'} loadFailure={this.state.loadFailure} onRetry={this.retry} />;
    return <Fragment key={this.state.attempt}>{this.props.children}</Fragment>;
  }
}
