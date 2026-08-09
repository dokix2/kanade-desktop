import type { Locale } from '../../i18n/index.js';
import type { PlaybackSnapshot } from './playback-state-observer.js';

/** Serializable renderer observation before main-process metadata resolution. */
export type PlaybackObservation = PlaybackSnapshot & Readonly<{
  uiLang: Locale;
  channelId: string | null;
  channelUrl: string | null;
  canPrevious: boolean;
  canNext: boolean;
  observedAt: number;
}>;
