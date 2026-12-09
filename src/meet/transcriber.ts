export type OnDeviceStatus = 'available' | 'downloadable' | 'downloading' | 'unavailable';

interface RecognitionAlternative {
  transcript: string;
}

interface RecognitionResult {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: RecognitionAlternative;
}

interface RecognitionResultEvent {
  readonly resultIndex: number;
  readonly results: { readonly length: number; [index: number]: RecognitionResult };
}

interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  processLocally?: boolean;
  onresult: ((event: RecognitionResultEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: (track?: MediaStreamTrack) => void;
  stop: () => void;
  abort: () => void;
}

interface RecognitionClass {
  new (): Recognition;
  available?: (options: { langs: string[]; processLocally: boolean }) => Promise<OnDeviceStatus>;
  install?: (options: { langs: string[]; processLocally: boolean }) => Promise<boolean>;
}

const RESTART_AFTER_MS = 300;
const FATAL_ERRORS = new Set(['not-allowed', 'service-not-allowed', 'language-not-supported', 'audio-capture']);

export const TRANSCRIPT_LANGUAGES = [
  { code: 'en-US', name: 'English' },
  { code: 'fr-FR', name: 'Français' },
  { code: 'es-ES', name: 'Español' },
  { code: 'de-DE', name: 'Deutsch' },
  { code: 'it-IT', name: 'Italiano' },
  { code: 'pt-BR', name: 'Português' },
  { code: 'ja-JP', name: '日本語' },
  { code: 'zh-CN', name: '中文' },
] as const;

const TRUSTED_BRANDS = new Set(['Google Chrome', 'Microsoft Edge']);

function onDeviceTrusted(): boolean {
  const brands = (navigator as Navigator & { userAgentData?: { brands?: { brand: string }[] } }).userAgentData?.brands;
  if (brands) return brands.some((entry) => TRUSTED_BRANDS.has(entry.brand));
  return /Firefox\/\d+/.test(navigator.userAgent);
}

function recognitionClass(): RecognitionClass | null {
  if (!onDeviceTrusted()) return null;
  const scope = window as unknown as { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null;
}

export function defaultTranscriptLanguage(): string {
  const preferred = navigator.language.toLowerCase();
  const exact = TRANSCRIPT_LANGUAGES.find((language) => language.code.toLowerCase() === preferred);
  const sameLanguage = TRANSCRIPT_LANGUAGES.find((language) => language.code.slice(0, 2) === preferred.slice(0, 2));
  return (exact ?? sameLanguage ?? TRANSCRIPT_LANGUAGES[0]).code;
}

export async function onDeviceStatus(lang: string): Promise<OnDeviceStatus> {
  const Ctor = recognitionClass();
  if (!Ctor?.available) return 'unavailable';
  try {
    return await Ctor.available({ langs: [lang], processLocally: true });
  } catch {
    return 'unavailable';
  }
}

export async function installOnDevice(lang: string): Promise<boolean> {
  const Ctor = recognitionClass();
  if (!Ctor?.install) return false;
  try {
    return await Ctor.install({ langs: [lang], processLocally: true });
  } catch {
    return false;
  }
}

export interface TranscriberOptions {
  lang: string;
  track: MediaStreamTrack;
  onText: (text: string, final: boolean) => void;
  onFailure: (reason: string) => void;
}

export function startTranscriber({ lang, track, onText, onFailure }: TranscriberOptions): () => void {
  const Ctor = recognitionClass();
  if (!Ctor) {
    onFailure('unsupported');
    return () => undefined;
  }
  let active = true;
  let restartTimer = 0;
  const recognition = new Ctor();
  recognition.lang = lang;
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.processLocally = true;

  recognition.onresult = (event) => {
    let interim = '';
    for (let index = event.resultIndex; index < event.results.length; index++) {
      const result = event.results[index];
      const text = result?.[0]?.transcript.trim() ?? '';
      if (!result || !text) continue;
      if (result.isFinal) onText(text, true);
      else interim = `${interim} ${text}`.trim();
    }
    if (interim) onText(interim, false);
  };
  recognition.onerror = (event) => {
    if (!FATAL_ERRORS.has(event.error)) return;
    active = false;
    onFailure(event.error);
  };
  recognition.onend = () => {
    if (!active || track.readyState !== 'live') return;
    restartTimer = window.setTimeout(begin, RESTART_AFTER_MS);
  };

  function begin(): void {
    if (!active) return;
    try {
      recognition.start(track);
    } catch {
      active = false;
      onFailure('unsupported');
    }
  }
  begin();

  return () => {
    active = false;
    window.clearTimeout(restartTimer);
    recognition.onend = null;
    try {
      recognition.abort();
    } catch {
      return;
    }
  };
}
