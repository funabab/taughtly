import type { SkillLocator } from '@taughtly/skill-schema';

/** One open page, limited to what a skill may do. Implemented by a browser provider. */
export interface SkillPagePort {
  /** `blocked` means the provider refused the destination. */
  goto(url: string): Promise<{ status: number; blocked: boolean }>;
  currentUrl(): string;
  /** Throws UnsupportedControlError when the control cannot take this value. */
  fill(locator: SkillLocator, value: string | number | boolean): Promise<void>;
  click(locator: SkillLocator): Promise<void>;
  /** Waits until any locator is visible. Returns its index, or -1 when none appears in time. */
  waitForAny(locators: SkillLocator[]): Promise<number>;
  /** Visible matches right now. */
  count(locator: SkillLocator): Promise<number>;
  text(locator: SkillLocator): Promise<string>;
  hasPasswordField(): Promise<boolean>;
  /** Requests stopped because they could change data, as method and path. */
  blockedRequests(): string[];
}

/** The message is safe to show. */
export class UnsupportedControlError extends Error {
  override name = 'UnsupportedControlError';
}

export interface BrowserUsage {
  sessionId: string;
  openedAt: number;
  closedAt: number;
  durationMs: number;
  reason: string;
}
