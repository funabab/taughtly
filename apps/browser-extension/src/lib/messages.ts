import type { CaptureSummary } from '@taughtly/contracts';
import type { PageEvent } from './recording';

/** Page script to background. */
export type PageMessage =
  | { kind: 'page:hello' }
  | { kind: 'page:event'; event: PageEvent; url: string }
  | { kind: 'page:sign-in'; visible: boolean }
  | { kind: 'page:picked' };

/** Side panel to background. */
export type PanelMessage =
  | { kind: 'panel:start'; tabId: number }
  | { kind: 'panel:approve'; tabId: number }
  | { kind: 'panel:pause' }
  | { kind: 'panel:resume' }
  | { kind: 'panel:stop' }
  | { kind: 'panel:discard' }
  | { kind: 'panel:pick'; on: boolean }
  | { kind: 'panel:delete-event'; id: string }
  | { kind: 'panel:hide-value'; id: string }
  | { kind: 'panel:describe-event'; id: string; note?: string; label?: string }
  | { kind: 'panel:describe'; title?: string; goal?: string }
  | { kind: 'panel:sent'; summary: CaptureSummary | null };

export type Mode = 'recording' | 'paused' | 'off';

/** Background to page script. */
export interface ModeMessage {
  kind: 'mode';
  mode: Mode;
  picking: boolean;
}

/** Background to page script: hand over a half-typed field now. */
export interface FlushMessage {
  kind: 'flush';
}

/** The page the person last opened the recorder on. Chrome reveals its address only after that click. */
export interface Candidate {
  tabId: number;
  origin: string | null;
  problem: 'needs-click' | 'unsupported' | 'insecure' | 'sign-in' | null;
}

export const SESSION_KEYS = { recording: 'recording', candidate: 'candidate' } as const;
export const LOCAL_KEYS = { connection: 'connection', consent: 'consent' } as const;
