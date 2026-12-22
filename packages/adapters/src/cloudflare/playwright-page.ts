import type { BrowserContext, Locator, Page } from '@cloudflare/playwright';
import {
  type FormTarget,
  type PageList,
  type SignInOutcome,
  type SkillPagePort,
  type StoredLogin,
  UnsupportedControlError,
} from '@taughtly/contracts';
import type { SkillContract, SkillLocator } from '@taughtly/skill-schema';

const ACTION_MS = 10_000;
/** Browser time is scarce, so a missing element fails sooner than a slow page. */
const APPEAR_MS = 6_000;
const POLL_MS = 150;
const PROOF_QUALITY = 60;
const PROOF_MS = 4_000;
/** Characters kept of one table cell. */
const MAX_CELL = 500;

/** How long a submit click may take to send its one allowed request. */
const SUBMIT_WAIT_MS = 6_000;

/**
 * Stops every request that could change data, except a write skill's one declared submit request,
 * and that only once, while the runtime has opened the gate just before the approved click (ADR 0016).
 *
 * This cannot see what a server does with a GET, so a site that changes data on GET is not covered.
 */
export class RequestGate {
  /** Requests stopped because they could change data, as method and path. */
  readonly blocked: string[] = [];
  /** The one sign-in POST a stored login may send (ADR 0017). */
  readonly signIn = new SignInGate();
  #allowed: { method: string; url: string } | null = null;
  #sent: unknown = null;
  #status: number | null = null;

  /** Lets exactly one request with this method and URL (no query) through. */
  allow(request: { method: string; url: string }): void {
    if (this.#sent === null) this.#allowed = request;
  }

  async waitForSubmit(): Promise<{ sent: boolean; status: number | null }> {
    const deadline = Date.now() + SUBMIT_WAIT_MS;
    while (this.#sent === null && Date.now() < deadline) await sleep(POLL_MS);
    while (this.#sent !== null && this.#status === null && Date.now() < deadline) {
      await sleep(POLL_MS);
    }
    // Too late is never: a request that was not sent in time is blocked from now on.
    this.#allowed = null;
    return { sent: this.#sent !== null, status: this.#status };
  }

  async attach(
    context: BrowserContext,
    skill: Pick<SkillContract, 'allowed_origins' | 'lookup_requests'>,
  ): Promise<void> {
    context.on('response', (response) => {
      if (this.#sent !== null && response.request() === this.#sent) {
        this.#status = response.status();
      }
    });
    await context.route('**/*', async (route) => {
      const request = route.request();
      const method = request.method();
      const { origin, pathname, search } = new URL(request.url());
      const lookup = skill.lookup_requests?.some((r) => r.method === method && r.path === pathname);
      if (
        ['GET', 'HEAD', 'OPTIONS'].includes(method) ||
        (lookup && skill.allowed_origins.includes(origin))
      ) {
        await route.continue();
        return;
      }
      const allowed = this.#allowed;
      const contentType = (await request.headerValue('content-type')) ?? '';
      if (
        allowed &&
        this.#sent === null &&
        method === allowed.method &&
        origin + pathname === allowed.url &&
        !search &&
        skill.allowed_origins.includes(origin) &&
        !/multipart/i.test(contentType)
      ) {
        // Used up before it is sent, so a second request can never follow.
        this.#allowed = null;
        this.#sent = request;
        await route.continue();
        return;
      }
      if (
        skill.allowed_origins.includes(origin) &&
        this.signIn.admit(method, origin, pathname, request)
      ) {
        await route.continue();
        return;
      }
      // Page analytics are stopped too, but they say nothing about the skill, so the run goes on.
      if (request.resourceType() !== 'ping')
        this.blocked.push(`${method} ${pathname}`.slice(0, 200));
      await route.abort('blockedbyclient');
    });
    // A socket can carry a write that looks like nothing, so none is opened.
    await context.routeWebSocket(/.*/, (socket) => {
      void socket.close();
    });
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Stops requests that could change data. Returns the live list of what was stopped. */
export async function enforceReadOnly(
  context: BrowserContext,
  skill: Pick<SkillContract, 'allowed_origins' | 'lookup_requests'>,
): Promise<RequestGate> {
  const gate = new RequestGate();
  await gate.attach(context, skill);
  return gate;
}

/**
 * Lets one sign-in form send its own POST, once, while a stored login is being used (ADR 0017). Closed
 * the rest of the time, so a signed-in skill stays read-only.
 */
export class SignInGate {
  #open: { origin: string; path: string } | null = null;

  openFor(origin: string, path: string): void {
    this.#open = { origin, path };
  }

  close(): void {
    this.#open = null;
  }

  admit(
    method: string,
    origin: string,
    path: string,
    request: { isNavigationRequest(): boolean },
  ): boolean {
    const open = this.#open;
    if (!open || method !== 'POST' || !request.isNavigationRequest()) return false;
    if (open.origin !== origin || open.path !== path) return false;
    this.#open = null;
    return true;
  }
}

/** Fields that ask for a one-time code. */
const CODE_FIELDS =
  'input[autocomplete~=one-time-code], input[name*=otp i], input[name*=code i], input[id*=otp i], input[id*=code i]';
const SIGN_IN_MARK = 'data-taughtly-sign-in';

export class PlaywrightSkillPage implements SkillPagePort {
  readonly #page: Page;
  readonly #gate: RequestGate;
  /** Login text to cover in proof pictures and remove from error text. Kept only for this run. */
  readonly #secrets: string[] = [];

  constructor(page: Page, gate: RequestGate) {
    this.#page = page;
    this.#gate = gate;
  }

  /** Removes any stored login text from a message, for logs. */
  scrub(text: string): string {
    return this.#secrets.reduce((result, secret) => result.split(secret).join('[hidden]'), text);
  }

  async signIn(login: StoredLogin): Promise<SignInOutcome> {
    for (const secret of [login.username, login.password]) {
      if (secret.length >= 3) this.#secrets.push(secret);
    }
    const page = this.#page;
    const form = await page.evaluate(findSignInForm, SIGN_IN_MARK);
    if (form.kind !== 'form') return form;
    if (form.rememberRequired) return { kind: 'needs_person', reason: 'remember_me' };
    if (form.codeField) return { kind: 'needs_person', reason: 'two_factor' };

    const field = (name: string) => page.locator(`[${SIGN_IN_MARK}="${name}"]`);
    try {
      if (form.hasUsername) await field('user').fill(login.username, { timeout: ACTION_MS });
      await field('password').fill(login.password, { timeout: ACTION_MS });
      // Open until the result is known: the form's POST may start after the click returns.
      this.#gate.signIn.openFor(form.origin, form.path);
      if (form.hasSubmit) await field('submit').click({ timeout: ACTION_MS });
      else await field('password').press('Enter', { timeout: ACTION_MS });
      return await this.#afterSignIn();
    } finally {
      this.#gate.signIn.close();
    }
  }

  async #afterSignIn(): Promise<SignInOutcome> {
    const page = this.#page;
    const deadline = Date.now() + ACTION_MS;
    for (;;) {
      const state = await this.#settled(async () => {
        if ((await page.locator(CODE_FIELDS).filter({ visible: true }).count()) > 0) return 2;
        const passwords = page.locator('input[type=password]').filter({ visible: true });
        return (await passwords.count()) > 0 ? 1 : 0;
      }).catch(() => 1);
      // `#settled` gives 0 while a page loads, so a missing form counts only on a loaded page.
      const loaded = await page
        .evaluate(() => (globalThis as { document?: { readyState: string } }).document?.readyState)
        .catch(() => 'loading');
      if (state === 2) return { kind: 'needs_person', reason: 'two_factor' };
      if (state === 0 && loaded === 'complete') return { kind: 'signed_in' };
      if (Date.now() >= deadline) return state === 0 ? { kind: 'signed_in' } : { kind: 'refused' };
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    }
  }

  blockedRequests(): string[] {
    return [...this.#gate.blocked];
  }

  allowSubmit(request: { method: string; url: string }): void {
    this.#gate.allow(request);
  }

  waitForSubmit(): Promise<{ sent: boolean; status: number | null }> {
    return this.#gate.waitForSubmit();
  }

  async value(locator: SkillLocator): Promise<string> {
    const element = await this.#one(locator);
    const control = await element.evaluate(describeControl);
    if (control.kind === 'toggle') return String(await element.isChecked());
    if (control.kind === 'list') return element.evaluate(selectedLabel);
    return element.inputValue({ timeout: ACTION_MS });
  }

  async formTarget(locator: SkillLocator): Promise<FormTarget | null> {
    return (await this.#one(locator)).evaluate(readFormTarget);
  }

  async goto(url: string): Promise<{ status: number; blocked: boolean }> {
    const response = await this.#page.goto(url, {
      timeout: ACTION_MS,
      waitUntil: 'domcontentloaded',
    });
    const blocked = response?.headers()['cf-mitigated'] === 'guardrails';
    return { status: response?.status() ?? 0, blocked };
  }

  currentUrl(): string {
    return this.#page.url();
  }

  async click(locator: SkillLocator): Promise<void> {
    await (await this.#one(locator)).click({ timeout: ACTION_MS });
  }

  async fill(locator: SkillLocator, value: string | number | boolean): Promise<void> {
    const element = await this.#one(locator);
    const control = await element.evaluate(describeControl);
    if (control.locked) throw new UnsupportedControlError('This control cannot be changed.');
    switch (control.kind) {
      case 'toggle':
        if (typeof value !== 'boolean') {
          throw new UnsupportedControlError('A checkbox or switch needs true or false.');
        }
        if (control.radio && !value) {
          throw new UnsupportedControlError('A radio button can only be turned on.');
        }
        await element.setChecked(value, { timeout: ACTION_MS });
        return;
      case 'list': {
        const label = String(value);
        const matches = control.options.filter((option) => option === label).length;
        if (typeof value === 'boolean' || matches !== 1) {
          throw new UnsupportedControlError(
            matches > 1
              ? 'The list has several options with that label.'
              : 'The list has no option with that label.',
          );
        }
        await element.selectOption({ label }, { timeout: ACTION_MS });
        return;
      }
      case 'text':
        if (typeof value === 'boolean') {
          throw new UnsupportedControlError('A text field cannot be turned on or off.');
        }
        await element.fill(String(value), { timeout: ACTION_MS });
        return;
      default:
        throw new UnsupportedControlError('This kind of control cannot be filled in.');
    }
  }

  async waitForAny(locators: SkillLocator[]): Promise<number> {
    const deadline = Date.now() + APPEAR_MS;
    for (;;) {
      for (const [index, locator] of locators.entries()) {
        if ((await this.#settled(() => this.count(locator))) > 0) return index;
      }
      if (Date.now() >= deadline) return -1;
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    }
  }

  async count(locator: SkillLocator): Promise<number> {
    return (await this.#matches(locator)).length;
  }

  async text(locator: SkillLocator): Promise<string> {
    return (await this.#one(locator)).innerText({ timeout: ACTION_MS });
  }

  async readList(locator: SkillLocator, maxRows: number): Promise<PageList | null> {
    const element = await this.#one(locator);
    return element.evaluate(readTableOrList, { maxRows, maxCell: MAX_CELL });
  }

  /**
   * A JPEG of the visible part of the page, for proof (ADR 0011). Null when the page is not on one of
   * these origins or the picture fails: proof is never worth losing a result over.
   */
  async proof(allowedOrigins: readonly string[]): Promise<Uint8Array | null> {
    try {
      if (!allowedOrigins.includes(new URL(this.#page.url()).origin)) return null;
      const image = await this.#page.screenshot({
        type: 'jpeg',
        quality: PROOF_QUALITY,
        fullPage: false,
        scale: 'css',
        animations: 'disabled',
        caret: 'hide',
        timeout: PROOF_MS,
        // A sign-in form and any password box are blacked out, and so is login text the page echoes.
        mask: [
          this.#page.locator('form:has(input[type=password])'),
          this.#page.locator('input[type=password]'),
          ...this.#secrets.map((secret) => this.#page.getByText(secret)),
        ],
        maskColor: '#000000',
      });
      return new Uint8Array(image);
    } catch {
      return null;
    }
  }

  async hasPasswordField(): Promise<boolean> {
    return (await this.#page.locator('input[type=password]').count()) > 0;
  }

  /** A click may still be loading the next page, which makes one look at the page fail. */
  async #settled(look: () => Promise<number>): Promise<number> {
    try {
      return await look();
    } catch (error) {
      if (/context was destroyed|navigat/i.test(String(error))) return 0;
      throw error;
    }
  }

  async #one(locator: SkillLocator): Promise<Locator> {
    const matches = await this.#matches(locator);
    const [only] = matches;
    if (!only || matches.length > 1) throw new Error(`Expected one element, got ${matches.length}`);
    return only;
  }

  async #matches(locator: SkillLocator): Promise<Locator[]> {
    const visible = this.#find(locator).filter({ visible: true });
    const within = 'role' in locator ? locator.within : undefined;
    if (within === undefined) {
      return Array.from({ length: await visible.count() }, (_, index) => visible.nth(index));
    }
    const indexes = await visible.evaluateAll(insideSection, within);
    return indexes.map((index) => visible.nth(index));
  }

  #find(locator: SkillLocator): Locator {
    if ('css' in locator) return this.#page.locator(`css=${locator.css}`);
    if ('test_id' in locator) return this.#page.getByTestId(locator.test_id);
    if ('label' in locator) return this.#page.getByLabel(locator.label, { exact: true });
    return this.#page.getByRole(locator.role as Parameters<Page['getByRole']>[0], {
      name: locator.name,
      exact: true,
    });
  }
}

// The functions below run inside the page, so they cannot use anything outside themselves. This
// package has no DOM types, so the few members they need are described here.

interface PageElement {
  localName: string;
  type?: string;
  disabled?: boolean;
  readOnly?: boolean;
  isContentEditable?: boolean;
  options?: ArrayLike<{ label: string }>;
  textContent: string | null;
  parentElement: PageElement | null;
  ownerDocument: { getElementById(id: string): PageElement | null };
  matches(selector: string): boolean;
  getAttribute(name: string): string | null;
  querySelector(selector: string): PageElement | null;
}

interface SignInForm {
  kind: 'form';
  origin: string;
  path: string;
  hasUsername: boolean;
  hasSubmit: boolean;
  rememberRequired: boolean;
  codeField: boolean;
}

/**
 * Finds the one visible form with exactly one password box, and marks its username field, password box
 * and submit button so they can be filled. A page with only provider buttons is single sign-on.
 */
function findSignInForm(
  mark: string,
): SignInForm | { kind: 'no_form' } | { kind: 'needs_person'; reason: 'single_sign_on' } {
  // biome-ignore lint/suspicious/noExplicitAny: runs in the page, which this package has no types for.
  const doc = (globalThis as any).document;
  // biome-ignore lint/suspicious/noExplicitAny: as above.
  const visible = (element: any) => {
    const box = element.getBoundingClientRect();
    return box.width > 0 && box.height > 0 && element.type !== 'hidden';
  };
  // biome-ignore lint/suspicious/noExplicitAny: as above.
  const all = (root: any, selector: string): any[] => Array.from(root.querySelectorAll(selector));
  const passwords = all(doc, 'input[type=password]').filter(visible);
  if (passwords.length === 0) {
    const provider = /google|microsoft|apple|github|okta|facebook|single sign-on|\bsso\b/i;
    const buttons = all(doc, 'button, a, [role=button]').filter(
      (element) => visible(element) && provider.test(element.textContent ?? ''),
    );
    return buttons.length
      ? { kind: 'needs_person', reason: 'single_sign_on' }
      : { kind: 'no_form' };
  }
  if (passwords.length !== 1) return { kind: 'no_form' };
  const password = passwords[0];
  const form = password.form;
  if (!form) return { kind: 'no_form' };
  const fields = all(form, 'input').filter(visible);
  const before = fields.slice(0, fields.indexOf(password));
  const username = before
    .filter((input) => ['text', 'email', ''].includes(input.getAttribute('type') ?? ''))
    .at(-1);
  const submit = all(
    form,
    'button:not([type=button]):not([type=reset]), input[type=submit]',
  ).filter(visible)[0];
  const remember = all(form, 'input[type=checkbox]').some((box) => {
    const text = `${box.labels?.[0]?.textContent ?? ''} ${box.name ?? ''}`;
    return /remember|keep me|stay signed/i.test(text) && box.required;
  });
  const code = fields.some(
    (input) =>
      /one-time-code/.test(input.getAttribute('autocomplete') ?? '') ||
      /otp|code/i.test(`${input.name ?? ''} ${input.id ?? ''}`),
  );
  password.setAttribute(mark, 'password');
  username?.setAttribute(mark, 'user');
  submit?.setAttribute(mark, 'submit');
  const action = new URL(form.getAttribute('action') || doc.location.href, doc.location.href);
  return {
    kind: 'form',
    origin: action.origin,
    path: action.pathname,
    hasUsername: Boolean(username),
    hasSubmit: Boolean(submit),
    rememberRequired: remember,
    codeField: code,
  };
}

interface FormElement {
  method: string;
  action: string;
  enctype: string;
  querySelector(selector: string): unknown;
}
interface ButtonElement {
  form: FormElement | null;
  formMethod?: string;
  formAction?: string;
  formEnctype?: string;
  hasAttribute(name: string): boolean;
  ownerDocument: { querySelector(selector: string): unknown };
}

/** What pressing this button would send. Runs in the page. */
function readFormTarget(node: unknown): FormTarget | null {
  const button = node as ButtonElement;
  const form = button.form;
  if (!form) return null;
  // A button can override its form's method, address and encoding.
  const method = (button.hasAttribute('formmethod') && button.formMethod) || form.method || 'get';
  const action = (button.hasAttribute('formaction') && button.formAction) || form.action;
  const enctype = (button.hasAttribute('formenctype') && button.formEnctype) || form.enctype;
  const url = String(action).split('#')[0] ?? '';
  return {
    method: String(method),
    url,
    enctype: String(enctype ?? ''),
    hasFile: form.querySelector('input[type=file]') !== null,
    hasPayment:
      button.ownerDocument.querySelector(
        '[autocomplete~="cc-number"],[autocomplete~="cc-csc"],[autocomplete~="cc-exp"],[autocomplete~="cc-name"]',
      ) !== null,
  };
}

/** The visible label of a list's chosen option. Runs in the page. */
function selectedLabel(node: unknown): string {
  const list = node as { selectedOptions?: ArrayLike<{ label: string }> };
  const chosen = list.selectedOptions?.[0];
  return chosen ? chosen.label.replace(/\s+/g, ' ').trim() : '';
}

interface ListElement extends PageElement {
  innerText: string;
  children: ArrayLike<ListElement>;
  querySelectorAll(selector: string): ArrayLike<ListElement>;
  closest(selector: string): ListElement | null;
  checkVisibility?(): boolean;
}

/**
 * Reads a table, an ARIA table or grid, or a list. Rows of a table nested inside this one are left
 * out, and so are hidden rows. A table's headings come from its first row made only of headings.
 */
function readTableOrList(
  node: unknown,
  { maxRows, maxCell }: { maxRows: number; maxCell: number },
): { headers: string[]; rows: string[][]; total: number } | null {
  const root = node as ListElement;
  const role = root.getAttribute('role') ?? '';
  const text = (element: ListElement) =>
    // biome-ignore lint/performance/useDomNodeTextContent: the visible text is what a person reads.
    (element.innerText ?? '').replace(/\s+/g, ' ').trim().slice(0, maxCell);
  const shown = (element: ListElement) => element.checkVisibility?.() ?? true;
  const isTable = root.localName === 'table' || ['table', 'grid', 'treegrid'].includes(role);
  if (isTable) {
    const tables = 'table,[role=table],[role=grid],[role=treegrid]';
    const rows = Array.from(root.querySelectorAll('tr,[role=row]')).filter(
      (row) => row.closest(tables) === root && shown(row),
    );
    const cellsOf = (row: ListElement) =>
      Array.from(row.children).filter((cell) =>
        cell.matches('th,td,[role=cell],[role=gridcell],[role=columnheader],[role=rowheader]'),
      );
    const headingRow = rows.find((row) => {
      const cells = cellsOf(row);
      return cells.length > 0 && cells.every((cell) => cell.matches('th,[role=columnheader]'));
    });
    const data = rows.filter((row) => row !== headingRow && cellsOf(row).length > 0);
    return {
      headers: headingRow ? cellsOf(headingRow).map(text) : [],
      rows: data.slice(0, maxRows).map((row) => cellsOf(row).map(text)),
      total: data.length,
    };
  }
  if (['ul', 'ol'].includes(root.localName) || role === 'list') {
    const items = Array.from(root.children).filter(
      (item) => item.matches('li,[role=listitem]') && shown(item),
    );
    return {
      headers: [],
      rows: items.slice(0, maxRows).map((item) => [text(item)]),
      total: items.length,
    };
  }
  return null;
}

interface Control {
  kind: 'text' | 'list' | 'toggle' | 'other';
  options: string[];
  radio: boolean;
  locked: boolean;
}

function describeControl(node: unknown): Control {
  const element = node as PageElement;
  const role = element.getAttribute('role') ?? '';
  const type = element.localName === 'input' ? (element.type ?? 'text') : '';
  const control: Control = {
    kind: 'other',
    options: [],
    radio: type === 'radio' || role === 'radio',
    locked:
      element.disabled === true ||
      element.readOnly === true ||
      element.getAttribute('aria-disabled') === 'true' ||
      element.getAttribute('aria-readonly') === 'true',
  };
  const textTypes =
    'text search email tel url number date month week time datetime-local color range'.split(' ');
  if (element.localName === 'select') {
    control.kind = 'list';
    control.options = Array.from(element.options ?? [], (option) =>
      option.label.replace(/\s+/g, ' ').trim(),
    );
  } else if (
    ['checkbox', 'radio'].includes(type) ||
    ['checkbox', 'radio', 'switch'].includes(role)
  ) {
    control.kind = 'toggle';
  } else if (
    element.localName === 'textarea' ||
    textTypes.includes(type) ||
    element.isContentEditable
  ) {
    control.kind = 'text';
  }
  return control;
}

/**
 * Indexes of the elements inside a section with this name. The first rule is the recorder's own: the
 * nearest section and its label or first heading. If none matches, any surrounding row, list item,
 * card or group with this name counts.
 */
function insideSection(nodes: unknown[], within: string): number[] {
  const clean = (text: string | null | undefined) =>
    (text ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
  const wanted = clean(within);
  const nameOf = (section: PageElement, content: string) => {
    const ids = (section.getAttribute('aria-labelledby') ?? '').split(/\s+/).filter(Boolean);
    return clean(
      section.getAttribute('aria-label') ||
        ids.map((id) => section.ownerDocument.getElementById(id)?.textContent ?? '').join(' ') ||
        section.querySelector(content)?.textContent,
    );
  };
  const ancestors = (node: unknown) => {
    const list: PageElement[] = [];
    let current = (node as PageElement).parentElement;
    while (current) {
      list.push(current);
      current = current.parentElement;
    }
    return list;
  };
  const headings = 'legend,h1,h2,h3,h4';
  const sections = 'fieldset,dialog,[role=dialog],section,form,nav,aside,[role=region]';
  const nearest = nodes.flatMap((node, index) => {
    const section = ancestors(node).find((element) => element.matches(sections));
    return section && nameOf(section, headings) === wanted ? [index] : [];
  });
  if (nearest.length) return nearest;
  const rows = 'tr,[role=row]';
  const groups = `${sections},li,article,[role=listitem],[role=article],[role=group]`;
  return nodes.flatMap((node, index) =>
    ancestors(node).some(
      (element) =>
        (element.matches(rows) &&
          nameOf(element, 'th,[role=rowheader],td,[role=cell],[role=gridcell]') === wanted) ||
        (element.matches(groups) && nameOf(element, `${headings},h5,h6`) === wanted),
    )
      ? [index]
      : [],
  );
}
