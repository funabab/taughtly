import type { CaptureSummary } from '@taughtly/contracts';
import type { MarkProblem, PageEvent } from './recording';

/** Page script to background. */
export type PageMessage =
  | { kind: 'page:hello' }
  | { kind: 'page:event'; event: PageEvent; url: string }
  | { kind: 'page:sign-in'; visible: boolean }
  /** Marking was cancelled. */
  | { kind: 'page:picked' }
  | { kind: 'page:mark'; event: ResultEvent; url: string }
  | { kind: 'page:mark-failed'; problem: MarkProblem };

export type ResultEvent = Extract<PageEvent, { type: 'result' }>;

/** Background to page script, once a mark was saved or refused. */
export type MarkAnswer = { saved: true } | { saved: false; problem: MarkProblem };

/** Side panel to background. */
export type PanelMessage =
  | { kind: 'panel:start'; tabId: number }
  | { kind: 'panel:approve'; tabId: number }
  | { kind: 'panel:pause' }
  | { kind: 'panel:resume' }
  | { kind: 'panel:stop' }
  /** Goes back from review to the page, to mark a result in the same recording. */
  | { kind: 'panel:reopen' }
  | { kind: 'panel:discard' }
  | { kind: 'panel:pick'; on: boolean }
  /** Marks the text that is highlighted on the page, without another click there. */
  | { kind: 'panel:mark-highlighted' }
  | { kind: 'panel:show-tab' }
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

/** Background to page script: mark the highlighted text now. */
export interface MarkHighlightedMessage {
  kind: 'mark-highlighted';
}

/** The page the person last opened the recorder on. Chrome reveals its address only after that click. */
export interface Candidate {
  tabId: number;
  origin: string | null;
  problem: 'needs-click' | 'unsupported' | 'insecure' | 'sign-in' | null;
}

export const SESSION_KEYS = { recording: 'recording', candidate: 'candidate' } as const;
export const LOCAL_KEYS = { connection: 'connection', consent: 'consent' } as const;
