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
  /**
   * The cells of the one table or list this locator matches, as visible text. A table gives its
   * column headings; a list gives none and one cell per item. At most `maxRows` rows are returned,
   * and `total` counts them all. Null when the element is neither a table nor a list.
   */
  readList(locator: SkillLocator, maxRows: number): Promise<PageList | null>;
  hasPasswordField(): Promise<boolean>;
  /**
   * Fills the one visible sign-in form with a stored login and submits it. Only during this call may
   * the page send the form's own POST. Never puts the login in an error message.
   */
  signIn(login: StoredLogin): Promise<SignInOutcome>;
  /** Requests stopped because they could change data, as method and path. */
  blockedRequests(): string[];
  /** The current value of a field, as text, or a checkbox's state as `true` or `false`. */
  value(locator: SkillLocator): Promise<string>;
  /** Where the form around this button would send its data, without sending it. Null without a form. */
  formTarget(locator: SkillLocator): Promise<FormTarget | null>;
  /** Lets exactly one request with this method and URL through, until it has been sent once. */
  allowSubmit(request: { method: string; url: string }): void;
  /**
   * After the click: waits briefly for the allowed request. Returns whether it was sent and the site's
   * HTTP status when known. If it was not sent in time, the gate closes again, so it never goes later.
   */
  waitForSubmit(): Promise<{ sent: boolean; status: number | null }>;
}

/** What the browser would send if this button were pressed. */
export interface FormTarget {
  method: string;
  /** Absolute URL without query or fragment. */
  url: string;
  enctype: string;
  /** The form has a file field. */
  hasFile: boolean;
  /** The page has a payment card field, by its autocomplete hint. */
  hasPayment: boolean;
}

export interface PageList {
  headers: string[];
  rows: string[][];
  total: number;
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

/** A decrypted login. Exists only inside a run, for the length of one sign-in. */
export interface StoredLogin {
  username: string;
  password: string;
}

export type SignInOutcome =
  | { kind: 'signed_in' }
  /** The page has no sign-in form with exactly one password field. */
  | { kind: 'no_form' }
  /** The sign-in form is still there after submitting. */
  | { kind: 'refused' }
  | { kind: 'needs_person'; reason: 'two_factor' | 'remember_me' | 'single_sign_on' };

/** Opens a stored login for one origin, inside a run. Null when it does not exist. */
export type LoginOpener = (loginRef: string, origin: string) => Promise<StoredLogin | null>;
