import type { CapturedValue, CaptureTarget } from '@taughtly/contracts';
import { isAuthUrl, redactText, sensitiveField } from '@taughtly/shared-utils';

/** Reading the page: what an element is, what it is called, and whether it may be captured. */

type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

const INPUT_ROLES: Record<string, string> = {
  button: 'button',
  checkbox: 'checkbox',
  image: 'button',
  number: 'spinbutton',
  radio: 'radio',
  range: 'slider',
  reset: 'button',
  search: 'searchbox',
  submit: 'button',
};
const TAG_ROLES: Record<string, string> = {
  article: 'article',
  button: 'button',
  dd: 'definition',
  h1: 'heading',
  h2: 'heading',
  h3: 'heading',
  img: 'img',
  li: 'listitem',
  option: 'option',
  select: 'combobox',
  summary: 'button',
  table: 'table',
  td: 'cell',
  textarea: 'textbox',
  th: 'columnheader',
  tr: 'row',
};
const INTERACTIVE = [
  'a[href]',
  'button',
  'summary',
  'input',
  'select',
  'textarea',
  'label',
  '[role=button]',
  '[role=link]',
  '[role=tab]',
  '[role=menuitem]',
  '[role=menuitemcheckbox]',
  '[role=menuitemradio]',
  '[role=option]',
  '[role=checkbox]',
  '[role=radio]',
  '[role=switch]',
  '[role=treeitem]',
  '[contenteditable=""]',
  '[contenteditable=true]',
].join(',');

/** Closest ancestor that matches, crossing open shadow roots. */
export function closest(element: Element, selector: string): Element | null {
  const found = element.closest(selector);
  if (found) return found;
  const root = element.getRootNode();
  return root instanceof ShadowRoot ? closest(root.host, selector) : null;
}

export function isInteractive(element: Element): boolean {
  return closest(element, INTERACTIVE) !== null;
}

export function actedOn(element: Element): Element {
  return closest(element, INTERACTIVE) ?? element;
}

/** Narrows only when true: a select or button is still an element afterwards. */
export function isTextField(
  element: Element,
): element is (HTMLInputElement | HTMLTextAreaElement) & { type: string } {
  if (element instanceof HTMLTextAreaElement) return true;
  return (
    element instanceof HTMLInputElement &&
    ![
      'button',
      'checkbox',
      'color',
      'file',
      'hidden',
      'image',
      'radio',
      'range',
      'reset',
      'submit',
    ].includes(element.type)
  );
}

export function editableRoot(element: Element): HTMLElement | null {
  const root = closest(element, '[contenteditable=""],[contenteditable=true],[role=textbox]');
  return root instanceof HTMLElement && root.isContentEditable ? root : null;
}

function byIds(element: Element, ids: string): string {
  const root = element.getRootNode() as Document | ShadowRoot;
  return ids
    .split(/\s+/)
    .map((id) => root.getElementById?.(id)?.textContent ?? '')
    .join(' ');
}

/** Text without anything typed into it: a label can wrap the field it names. */
function ownText(element: Element): string {
  if (!element.querySelector('input,textarea,select,[contenteditable],script,style')) {
    return element.textContent ?? '';
  }
  const copy = element.cloneNode(true) as Element;
  for (const child of copy.querySelectorAll(
    'input,textarea,select,[contenteditable],script,style',
  )) {
    child.remove();
  }
  return copy.textContent ?? '';
}

function rawName(element: Element): string {
  const labelledBy = element.getAttribute('aria-labelledby');
  const labels = 'labels' in element ? (element as Field).labels : null;
  const candidates = [
    () => labelledBy && byIds(element, labelledBy),
    () => element.getAttribute('aria-label'),
    () => labels?.length && [...labels].map(ownText).join(' '),
    () => element instanceof HTMLInputElement && isButton(element) && element.value,
    () => element.getAttribute('alt'),
    () => !isEditable(element) && ownText(element),
    () => element.querySelector('img[alt]')?.getAttribute('alt'),
    () => element.getAttribute('title'),
    () => element.getAttribute('placeholder') ?? element.getAttribute('aria-placeholder'),
  ];
  for (const candidate of candidates) {
    const name = candidate();
    if (typeof name === 'string' && name.trim()) return name;
  }
  return '';
}

function isButton(input: HTMLInputElement): boolean {
  return ['button', 'submit', 'reset', 'image'].includes(input.type);
}

function isEditable(element: Element): boolean {
  return (
    element instanceof HTMLInputElement ||
    element instanceof HTMLTextAreaElement ||
    element instanceof HTMLSelectElement ||
    (element instanceof HTMLElement && element.isContentEditable)
  );
}

function roleOf(element: Element): string | undefined {
  const explicit = element.getAttribute('role')?.trim().split(/\s+/)[0];
  if (explicit) return explicit.toLowerCase();
  if (element instanceof HTMLInputElement) return INPUT_ROLES[element.type] ?? 'textbox';
  if (element instanceof HTMLAnchorElement) return element.href ? 'link' : undefined;
  if (element instanceof HTMLElement && element.isContentEditable) return 'textbox';
  return TAG_ROLES[element.localName];
}

const SECTIONS = 'fieldset,dialog,[role=dialog],section,form,nav,aside,[role=region]';

/** The nearest section that has a name: a plain form inside a titled section says nothing itself. */
function sectionOf(element: Element): string | undefined {
  let section = element.parentElement && closest(element.parentElement, SECTIONS);
  while (section) {
    const labelledBy = section.getAttribute('aria-labelledby');
    const text =
      section.getAttribute('aria-label') ||
      (labelledBy && byIds(section, labelledBy)) ||
      section.querySelector('legend,h1,h2,h3,h4')?.textContent;
    const name = text ? redactText(text, 120) : '';
    if (name) return name;
    section = section.parentElement && closest(section.parentElement, SECTIONS);
  }
  return undefined;
}

export function describeTarget(element: Element): CaptureTarget {
  const target: CaptureTarget = { tag: element.localName.slice(0, 40) };
  const role = roleOf(element);
  const name = redactText(rawName(element), 120);
  const within = sectionOf(element);
  const testId =
    element.getAttribute('data-testid') ??
    element.getAttribute('data-test') ??
    element.getAttribute('data-test-id');
  if (role) target.role = role.slice(0, 40);
  if (name) target.name = name;
  if (within && within !== name) target.within = within;
  if (testId) target.testId = redactText(testId, 100);
  if (element.id) target.id = redactText(element.id, 100);
  if (isEditable(element)) {
    const fieldName = element.getAttribute('name');
    if (fieldName) target.fieldName = redactText(fieldName, 100);
    if (element instanceof HTMLInputElement) target.inputType = element.type.slice(0, 40);
  }
  return target;
}

/** Fields that were ever a password box, so a "show password" button does not expose them. */
const secretFields = new WeakSet<Element>();

function hiddenReason(element: Element) {
  if (secretFields.has(element)) return 'password' as const;
  return sensitiveField({
    type: element instanceof HTMLInputElement ? element.type : undefined,
    autocomplete: element.getAttribute('autocomplete') ?? undefined,
    names: [
      element.getAttribute('name'),
      element.id,
      element.getAttribute('placeholder'),
      rawName(element),
    ],
  });
}

/** Whether a person marked this part of the page as private with a common masking attribute. */
function isMarkedPrivate(element: Element): boolean {
  return closest(element, '[data-private],[data-sensitive],[data-taughtly-ignore]') !== null;
}

export function readValue(element: Element, text: string): CapturedValue {
  const reason = hiddenReason(element) ?? (isMarkedPrivate(element) ? 'user' : null);
  return reason ? { state: 'hidden', reason } : { state: 'text', text: redactText(text) };
}

function isVisible(element: Element): boolean {
  if (!element.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
  const { width, height } = element.getBoundingClientRect();
  return width > 1 && height > 1;
}

const SIGN_IN_FIELDS = [
  'input[type=password]',
  'input[autocomplete~=current-password]',
  'input[autocomplete~=new-password]',
  'input[autocomplete~=one-time-code]',
  'input[autocomplete~=webauthn]',
  'input[autocomplete~=username]',
].join(',');

const seenSignInFields = new Set<WeakRef<Element>>();

/** True while the page asks for credentials. The whole page is off limits then, not just the field. */
export function isSignInPage(extraRoot?: Node): boolean {
  if (isAuthUrl(location.href)) return true;
  const roots: ParentNode[] = [document];
  if (extraRoot instanceof ShadowRoot) roots.push(extraRoot);
  for (const root of roots) {
    for (const field of root.querySelectorAll(SIGN_IN_FIELDS)) {
      if (secretFields.has(field)) continue;
      secretFields.add(field);
      seenSignInFields.add(new WeakRef(field));
    }
  }
  for (const reference of seenSignInFields) {
    const field = reference.deref();
    if (!field?.isConnected) seenSignInFields.delete(reference);
    else if (isVisible(field)) return true;
  }
  return false;
}
