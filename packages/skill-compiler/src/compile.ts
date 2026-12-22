import {
  type CaptureEvent,
  type CaptureRecording,
  type CaptureTarget,
  captureRecordingSchema,
  type GapReason,
  type HiddenReason,
} from '@taughtly/contracts';
import { type SkillContract, type SkillLocator, skillContractSchema } from '@taughtly/skill-schema';

/**
 * Compiles a reviewed capture recording into a draft skill contract.
 *
 * Pure and deterministic: the same recording always yields the same result, with no I/O, clock or
 * randomness. Every judgement call is reported as an inference (what the compiler decided and why)
 * or a question (what the user must confirm), so a person can correct the draft in the editor.
 * Page text is data only: it can fill a locator or a sample value, never add steps, sites or
 * permissions. Allowed origins come only from the recording's approved origins.
 *
 * The result is always a draft. Testing and publishing happen elsewhere and are never implied here.
 */

export type CompilerQuestionKind =
  | 'malformed_recording'
  | 'missing_result'
  | 'hidden_result'
  | 'unresolvable_locator'
  | 'unsupported_click'
  | 'recording_gap'
  | 'confirm_input'
  | 'connection_needed'
  | 'confirm_constant'
  | 'confirm_locator'
  | 'confirm_effect'
  | 'possible_write'
  | 'confirm_verification'
  | 'multiple_samples'
  | 'name_collision'
  | 'origin_unusable'
  | 'missing_entry_navigation'
  | 'confirm_page'
  | 'flow_too_long'
  | 'internal_validation';

export type CompilerInferenceKind =
  | 'input_variable'
  | 'input_type'
  | 'hidden_input'
  | 'constant_choice'
  | 'locator_choice'
  | 'effect_choice'
  | 'navigation_path'
  | 'dedupe'
  | 'output_field'
  | 'identity_assertion'
  | 'origin_normalized'
  | 'intent_derived';

export interface CompilerQuestion {
  kind: CompilerQuestionKind;
  message: string;
  eventId?: string;
  field?: string;
}

export interface CompilerInference {
  kind: CompilerInferenceKind;
  message: string;
  eventId?: string;
  field?: string;
}

/**
 * `draft`: a schema-valid contract plus the questions and inferences the reviewer should see.
 * `needs_answers`: no contract could be formed without guessing; questions say what is missing.
 */
export type CompileResult =
  | {
      status: 'draft';
      draft: SkillContract;
      /** Recorded event behind each step, by node ID, so a question can point at its step. */
      sources: Record<string, string>;
      questions: CompilerQuestion[];
      inferences: CompilerInference[];
    }
  | {
      status: 'needs_answers';
      questions: CompilerQuestion[];
      inferences: CompilerInference[];
    };

type ScalarType = 'string' | 'integer' | 'number' | 'boolean';

type FieldDef = {
  type: ScalarType;
  title?: string;
  description?: string;
  minLength?: number;
};

type DraftValue = { ref: string } | { literal: string | number | boolean };

type DraftNode =
  | { op: 'navigate'; path: string }
  | { op: 'fill'; locator: SkillLocator; value: DraftValue }
  | { op: 'click'; locator: SkillLocator; declared_effect: 'lookup' | 'navigation' }
  | { op: 'extract'; mapping: Record<string, SkillLocator> };

interface StepEntry {
  node: DraftNode;
  eventId: string;
}

interface InputEntry {
  name: string;
  key: string;
  locator: SkillLocator;
  target: CaptureTarget;
  title: string;
  type: ScalarType;
  hiddenReason?: HiddenReason;
  samples: string[];
  eventId: string;
}

interface OutputEntry {
  name: string;
  key: string;
  locator: SkillLocator;
  title: string;
  type: ScalarType;
  /** Recorded sample text. Held for verification tying only; never copied into the contract. */
  sample: string;
  eventId: string;
}

interface ResolvedLocator {
  locator: SkillLocator;
  needsConfirm: boolean;
  fallbackReason?: string;
}

const GAP_MESSAGES: Record<GapReason, string> = {
  'sign-in':
    'Sign-in was not recorded. The skill signs in here with a login a Jira site admin stored, so choose that login in the sign-in step.',
  'other-site':
    'Activity on another site was not recorded. The draft covers only the approved sites in this recording.',
  'embedded-frame':
    'Steps inside an embedded frame were not recorded. The draft has no step for that part.',
  file: 'A file step was not recorded. The draft has no step for that part; file handling needs review.',
  'new-tab': 'Steps in a new tab were not recorded. The draft has no step for that part.',
  paused:
    'The recording was paused here, so steps in between are missing. Check the flow is still complete.',
};

/** One line, bounded, safe to show in a review list. Page text is quoted as data, never parsed. */
function quoted(text: string, max = 80): string {
  const cleaned = text.replace(/[\r\n\t]+/g, ' ').trim();
  return cleaned.length > max ? `${cleaned.slice(0, max - 1)}…` : cleaned;
}

/** snake_case field name accepted by the skill schema: ^[a-z][a-z0-9_]{0,63}$ */
export function slugFieldName(raw: string): string {
  const slug = raw
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+/, '')
    .replace(/_+$/, '')
    .slice(0, 64)
    .replace(/_+$/, '');
  if (!slug) return '';
  return /^[0-9]/.test(slug) ? `field_${slug}`.slice(0, 64) : slug;
}

function uniqueFieldName(base: string, taken: ReadonlySet<string>): string {
  if (!taken.has(base)) return base;
  for (let n = 2; ; n += 1) {
    const suffix = `_${n}`;
    const candidate = `${base.slice(0, 64 - suffix.length)}${suffix}`;
    if (!taken.has(candidate)) return candidate;
  }
}

export function cssIdSelector(id: string): string {
  if (/^[A-Za-z_][A-Za-z0-9_-]*$/.test(id)) return `#${id}`;
  let out = '';
  for (let i = 0; i < id.length; i += 1) {
    const ch = id[i] ?? '';
    if (i === 0 && ch >= '0' && ch <= '9') out += `\\3${ch} `;
    else if (/[A-Za-z0-9_-]/.test(ch)) out += ch;
    else out += `\\${ch}`;
  }
  return `#${out}`;
}

export function cssNameSelector(fieldName: string): string {
  return `[name="${fieldName.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"]`;
}

/** Human-readable field title from the recording, bounded for the contract. */
function targetTitle(target: CaptureTarget): string {
  const raw = target.name ?? target.fieldName ?? target.testId ?? target.id ?? target.tag;
  const title = quoted(raw, 120);
  return title || 'Field';
}

/**
 * Pick the most stable locator the recording offers: an explicit test id first, then an ARIA
 * role + accessible name, then the accessible name as a label. Ids and field names become CSS
 * selectors only as a fallback, because they break more often when a page changes.
 */
function resolveLocator(target: CaptureTarget): ResolvedLocator | null {
  const testId = target.testId?.trim();
  if (testId) return { locator: { test_id: testId }, needsConfirm: false };

  const role = target.role?.trim();
  const name = target.name?.trim();
  const within = target.within?.trim();
  if (role && name) {
    return { locator: { role, name, ...(within ? { within } : {}) }, needsConfirm: false };
  }
  if (name) {
    return {
      locator: { label: name },
      needsConfirm: true,
      fallbackReason: 'no role was recorded, so the accessible name is matched as a label',
    };
  }

  const id = target.id?.trim();
  if (id) {
    return {
      locator: { css: cssIdSelector(id) },
      needsConfirm: true,
      fallbackReason: 'only a DOM id was recorded, converted to a CSS selector',
    };
  }

  const fieldName = target.fieldName?.trim();
  if (fieldName) {
    return {
      locator: { css: cssNameSelector(fieldName) },
      needsConfirm: true,
      fallbackReason: 'only a field name was recorded, converted to a CSS selector',
    };
  }

  return null;
}

/** A page that opens this soon after an action counts as the result of that action. */
const PAGE_CHANGE_MS = 10_000;

const FIELD_ROLES: ReadonlySet<string> = new Set([
  'textbox',
  'searchbox',
  'combobox',
  'spinbutton',
  'listbox',
]);

/**
 * The recorder names a plain result after the text beside it, such as its table heading. That text
 * is usually not the element's accessible name, so a role and name may not find it again.
 */
function resolveResultLocator(target: CaptureTarget): ResolvedLocator | null {
  const resolved = resolveLocator(target);
  if (!resolved || !('role' in resolved.locator) || FIELD_ROLES.has(resolved.locator.role)) {
    return resolved;
  }
  const id = target.id?.trim();
  return {
    locator: id ? { css: cssIdSelector(id) } : resolved.locator,
    needsConfirm: true,
    fallbackReason: 'the result is named after the text beside it, not by the page itself',
  };
}

const INTEGER_TEXT = /^-?(?:0|[1-9]\d*)$/;
const DECIMAL_TEXT = /^-?(?:\d+\.\d*|\.\d+)$/;

/**
 * Propose an input type. Numbers are inferred only for numeric controls: digits typed into a text
 * box are usually an identifier, and the next one may not be numeric at all. Outputs are page
 * text and are always typed string by the caller.
 */
function inferScalarType(sample: string | undefined, target: CaptureTarget): ScalarType {
  const inputType = target.inputType?.trim().toLowerCase();
  const role = target.role?.trim().toLowerCase();
  if (
    inputType === 'checkbox' ||
    inputType === 'radio' ||
    role === 'checkbox' ||
    role === 'switch' ||
    role === 'radio'
  ) {
    return 'boolean';
  }
  if (sample === undefined) return 'string';
  const numericControl = inputType === 'number' || role === 'spinbutton';
  if (!numericControl) return 'string';
  const text = sample.trim();
  if (INTEGER_TEXT.test(text) && Number.isSafeInteger(Number(text))) return 'integer';
  if (DECIMAL_TEXT.test(text)) return 'number';
  return 'string';
}

/**
 * Hidden reasons that must never become skill inputs: an input travels through the agent surface,
 * and agents must never receive secrets. These need a signed-in connection instead, which contract
 * v1 cannot express yet. `personal-id` and `user` values may stay required inputs.
 */
const CONNECTION_HIDDEN_REASONS: ReadonlySet<HiddenReason> = new Set([
  'password',
  'credential-field',
  'one-time-code',
  'payment',
]);

const PLACEHOLDER_PATTERN = /\[[^\]]{1,40}\]/;

/** True when recorded text only shows a redaction placeholder such as `[email]`, never a real value. */
function containsPlaceholder(text: string): boolean {
  return PLACEHOLDER_PATTERN.test(text);
}

const SECRET_PLACEHOLDER_WORDS: ReadonlySet<string> = new Set([
  'password',
  'secret',
  'token',
  'credential',
  'credentials',
  'card',
  'payment',
  'otp',
  'pin',
  'cvv',
  'cvc',
  'iban',
]);

/** True when a placeholder names a secret, such as `[password]` or `[card number]`. */
function isSecretPlaceholder(text: string): boolean {
  for (const match of text.matchAll(/\[([^\]]{1,40})\]/g)) {
    const words = (match[1] ?? '')
      .toLowerCase()
      .split(/[^a-z]+/)
      .filter(Boolean);
    if (words.some((word) => SECRET_PLACEHOLDER_WORDS.has(word))) return true;
  }
  return false;
}

/** Whole words that suggest a control changes data. Matched as whole words, never substrings. */
const WRITE_WORDS: ReadonlySet<string> = new Set([
  'delete',
  'remove',
  'save',
  'create',
  'add',
  'update',
  'edit',
  'approve',
  'reject',
  'pay',
  'buy',
  'send',
  'publish',
  'cancel',
  'confirm',
  'sign',
  'upload',
  'checkout',
  'purchase',
  'transfer',
  'withdraw',
  'refund',
  'replace',
  'rename',
  'invite',
]);

/** Pairs that suggest a change although each word alone is common on read-only pages. */
const WRITE_PHRASES: ReadonlySet<string> = new Set([
  'order now',
  'place order',
  'check out',
  'reset password',
]);

/** Lowercase whole words from a control's name and identifiers, splitting camelCase and separators. */
function controlWords(target: CaptureTarget): string[] {
  const words: string[] = [];
  for (const raw of [target.name, target.testId, target.id, target.fieldName]) {
    if (!raw) continue;
    const split = raw
      .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
      .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
      .toLowerCase();
    for (const word of split.split(/[^a-z0-9]+/)) {
      if (word) words.push(word);
    }
  }
  return words;
}

/**
 * The write-suggesting word on a control, if any. This is a safety net, not proof: whole-word
 * matching keeps "Order status", "Orders" and "Search address" out, but the user's confirmation
 * and the runtime's own effect enforcement still decide what may run.
 */
function suggestsWrite(target: CaptureTarget): string | null {
  const words = controlWords(target);
  for (const word of words) {
    if (WRITE_WORDS.has(word)) return word;
  }
  for (let i = 0; i + 1 < words.length; i += 1) {
    const phrase = `${words[i]} ${words[i + 1]}`;
    if (WRITE_PHRASES.has(phrase)) return phrase;
  }
  return null;
}

function makeQuestion(
  kind: CompilerQuestionKind,
  message: string,
  eventId?: string,
  field?: string,
): CompilerQuestion {
  return {
    kind,
    message,
    ...(eventId ? { eventId } : {}),
    ...(field ? { field } : {}),
  };
}

function makeInference(
  kind: CompilerInferenceKind,
  message: string,
  eventId?: string,
  field?: string,
): CompilerInference {
  return {
    kind,
    message,
    ...(eventId ? { eventId } : {}),
    ...(field ? { field } : {}),
  };
}

function locatorKey(locator: SkillLocator): string {
  return JSON.stringify(locator);
}

function deriveFieldName(target: CaptureTarget): string {
  for (const candidate of [target.fieldName, target.name, target.testId, target.id]) {
    if (!candidate) continue;
    const slug = slugFieldName(candidate);
    if (slug) return slug;
  }
  return slugFieldName(`${target.tag}_field`) || 'field';
}

function deriveSkillId(title: string, recordingId: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100)
    .replace(/-+$/, '');
  const base = slug || 'recorded-skill';
  const suffix = recordingId.replace(/-/g, '').slice(0, 8);
  return `${base}-${suffix}`.slice(0, 128);
}

/**
 * Compile a reviewed recording into a draft skill contract. Accepts unknown input so callers can
 * pass parsed JSON directly; malformed recordings come back as `needs_answers`, never a throw.
 */
export function compileRecording(input: unknown): CompileResult {
  const questions: CompilerQuestion[] = [];
  const inferences: CompilerInference[] = [];

  const parsed = captureRecordingSchema.safeParse(input);
  if (!parsed.success) {
    const detail = parsed.error.issues
      .slice(0, 10)
      .map((issue) => `${issue.path.map((p) => String(p)).join('.') || '(root)'}: ${issue.message}`)
      .join('; ');
    questions.push(
      makeQuestion(
        'malformed_recording',
        `The recording does not match the capture schema, so nothing was compiled. ${quoted(detail, 400)}`,
      ),
    );
    return { status: 'needs_answers', questions, inferences };
  }
  const recording: CaptureRecording = parsed.data;

  // Origins: only the recording's approved origins, normalised to exact https origins.
  const allowedOrigins: string[] = [];
  const originByRaw = new Map<string, string>();
  for (const raw of recording.origins) {
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      questions.push(
        makeQuestion(
          'origin_unusable',
          `Approved origin "${quoted(raw, 120)}" is not a usable URL and was left out of the draft.`,
        ),
      );
      continue;
    }
    if (url.protocol !== 'https:') {
      questions.push(
        makeQuestion(
          'origin_unusable',
          `Approved origin "${quoted(url.origin, 120)}" uses http, which the skill contract refuses. ` +
            'Steps on that site cannot be drafted until it is served over https.',
          undefined,
        ),
      );
      continue;
    }
    if (url.origin !== raw) {
      inferences.push(
        makeInference(
          'origin_normalized',
          `Approved origin "${quoted(raw, 120)}" was normalised to "${url.origin}".`,
        ),
      );
    }
    originByRaw.set(raw, url.origin);
    if (!allowedOrigins.includes(url.origin)) allowedOrigins.push(url.origin);
  }

  let blocked = false;
  if (allowedOrigins.length === 0) {
    blocked = true;
    questions.push(
      makeQuestion(
        'origin_unusable',
        'No approved origin is a usable https origin, so no draft can be formed.',
      ),
    );
  } else if (allowedOrigins.length > 5) {
    blocked = true;
    questions.push(
      makeQuestion(
        'origin_unusable',
        `The recording approves ${allowedOrigins.length} https origins but the skill contract allows at most 5. ` +
          'Split the demonstration or drop unused sites, then compile again.',
      ),
    );
  }
  const firstOrigin = allowedOrigins[0];

  // Steps in recording order. Sorting a copy by time keeps the input untouched.
  const ordered = recording.events
    .map((event, index) => ({ event, index }))
    .sort((a, b) => a.event.atMs - b.event.atMs || a.index - b.index)
    .map(({ event }) => event);

  const steps: StepEntry[] = [];
  // Positions of submit events already represented by their preceding click (see the click case).
  const consumedSubmits = new Set<number>();
  const pairedSubmitWrites = new Map<number, { word: string; eventId: string; label: string }>();
  // Locators that already raised a connection question, so repeats stay quiet.
  const connectionQuestionKeys = new Set<string>();
  const inputsByKey = new Map<string, InputEntry>();
  const inputNames = new Set<string>();
  const outputsByKey = new Map<string, OutputEntry>();
  const outputNames = new Set<string>();
  let resultEvents = 0;

  const noteLocatorUse = (target: CaptureTarget, resolved: ResolvedLocator, eventId: string) => {
    if (resolved.fallbackReason) {
      inferences.push(
        makeInference(
          'locator_choice',
          `Locator chosen by fallback: ${resolved.fallbackReason}.`,
          eventId,
        ),
      );
    }
    const within = target.within?.trim();
    if (within && !('within' in resolved.locator)) {
      inferences.push(
        makeInference(
          'locator_choice',
          `The recording scopes this control within "${quoted(within)}", which this kind of locator cannot ` +
            'express. It may match more than one element.',
          eventId,
        ),
      );
    }
    // A section named after the recorded record, such as "Order PO-1001", exists on that page only.
    const namesRecord =
      within !== undefined &&
      'within' in resolved.locator &&
      [...inputsByKey.values()].some((entry) =>
        entry.samples.some((sample) => sample.trim() && within.includes(sample.trim())),
      );
    if (resolved.needsConfirm || namesRecord) {
      questions.push(
        makeQuestion(
          'confirm_locator',
          namesRecord
            ? `This locator looks inside "${quoted(within)}", which contains a value typed while recording. It may not exist for other values.`
            : 'This locator uses fallback information and may break when the page changes. Confirm it, or pick a sturdier one in the editor.',
          eventId,
        ),
      );
    }
  };

  const unresolvable = (target: CaptureTarget, eventId: string, role: string) => {
    questions.push(
      makeQuestion(
        'unresolvable_locator',
        `No usable locator was recorded for ${role} ("${quoted(targetTitle(target))}"): only the tag ` +
          `"${quoted(target.tag, 40)}" is known. Pick the element again in the editor.`,
        eventId,
      ),
    );
  };

  const getOrCreateInput = (
    target: CaptureTarget,
    resolved: ResolvedLocator,
    event: CaptureEvent,
  ): InputEntry => {
    const key = locatorKey(resolved.locator);
    const existing = inputsByKey.get(key);
    if (existing) return existing;
    const base = deriveFieldName(target);
    const name = uniqueFieldName(base, inputNames);
    if (name !== base) {
      questions.push(
        makeQuestion(
          'name_collision',
          `Two different fields would both be named "${base}", so this one is proposed as "${name}". Rename it in the editor if needed.`,
          event.id,
          name,
        ),
      );
    }
    inputNames.add(name);
    const entry: InputEntry = {
      name,
      key,
      locator: resolved.locator,
      target,
      title: targetTitle(target),
      type: 'string',
      samples: [],
      eventId: event.id,
    };
    inputsByKey.set(key, entry);
    return entry;
  };

  const clickEffect = (
    target: CaptureTarget,
    pagePath: string,
    position: number,
  ): 'lookup' | 'navigation' => {
    // A submit consumed by this click is not a page change; look past it.
    let peek = position + 1;
    while (consumedSubmits.has(peek)) peek += 1;
    const next = ordered[peek];
    const navigatesAway = next?.type === 'navigate' && next.page.path !== pagePath;
    const isLink = target.tag.trim().toLowerCase() === 'a';
    return navigatesAway || isLink ? 'navigation' : 'lookup';
  };

  /**
   * The action whose result is this page change, if any. The browser repeats the page change when it
   * repeats the action. Opening the recorded address again would drop what the action produced,
   * because the recorder removes query values.
   */
  const causeOf = (position: number): CaptureEvent | undefined => {
    const landed = ordered[position];
    let index = position - 1;
    // Look past redirects and past submits that belong to a click.
    while (ordered[index]?.type === 'navigate' || consumedSubmits.has(index)) index -= 1;
    const action = ordered[index];
    if (!landed || !action || landed.atMs - action.atMs > PAGE_CHANGE_MS) return undefined;
    const canNavigate = ['click', 'submit', 'select', 'toggle'].includes(action.type);
    // A step that was left out cannot open the page during a run.
    return canNavigate && steps.at(-1)?.eventId === action.id ? action : undefined;
  };

  ordered.forEach((event, position) => {
    switch (event.type) {
      case 'navigate': {
        if (causeOf(position)) {
          inferences.push(
            makeInference(
              'navigation_path',
              'The step before this one opened the page, so the draft has no separate step for it.',
              event.id,
            ),
          );
          return;
        }
        const normalized = originByRaw.get(event.page.origin);
        if (!normalized || !firstOrigin) {
          questions.push(
            makeQuestion(
              'origin_unusable',
              `Navigation to "${quoted(event.page.origin, 120)}" was left out because that origin is not in the draft.`,
              event.id,
            ),
          );
          return;
        }
        const rawPath = event.page.path.startsWith('/') ? event.page.path : `/${event.page.path}`;
        const path = normalized === firstOrigin ? rawPath : `${normalized}${rawPath}`;
        if (normalized !== firstOrigin) {
          inferences.push(
            makeInference(
              'navigation_path',
              'Navigation stays on an approved origin other than the first, so the draft uses an absolute URL.',
              event.id,
            ),
          );
        }
        if (path.includes('?')) {
          questions.push(
            makeQuestion(
              'confirm_page',
              'The recorder removed the values from this address. Confirm the page opens without them, or add them in the editor.',
              event.id,
            ),
          );
        }
        steps.push({ node: { op: 'navigate', path }, eventId: event.id });
        return;
      }
      case 'click':
      case 'submit': {
        // A submit already represented by its preceding click compiles to that one step.
        if (consumedSubmits.has(position)) return;
        if (event.type === 'click' && event.opens) {
          questions.push(
            makeQuestion(
              'unsupported_click',
              event.opens === 'download'
                ? 'This click starts a download, which the draft contract cannot express. The step was left out; confirm the result does not depend on the file.'
                : 'This click opens a new tab, which the draft contract cannot express. The step was left out; record that part as its own demonstration if it matters.',
              event.id,
            ),
          );
          return;
        }
        // The recorder suppresses a submit that follows its button click within 100 ms, but a
        // pair can still arrive together. One action must compile to one step: keep the click
        // (the actionable element) and consume the submit that immediately follows it.
        if (event.type === 'click') {
          const next = ordered[position + 1];
          if (next?.type === 'submit' && next.atMs - event.atMs <= 2000) {
            consumedSubmits.add(position + 1);
            inferences.push(
              makeInference(
                'dedupe',
                'A click and the submit it triggered were recorded as one action, so they compile to one step.',
                event.id,
              ),
            );
            const submitWrite = suggestsWrite(next.target);
            if (submitWrite) {
              pairedSubmitWrites.set(position, {
                word: submitWrite,
                eventId: next.id,
                label: targetTitle(next.target),
              });
            }
          }
        }
        const writeWord = suggestsWrite(event.target);
        if (writeWord) {
          blocked = true;
          questions.push(
            makeQuestion(
              'possible_write',
              `The control "${quoted(targetTitle(event.target))}" looks like it changes data (matched "${writeWord}"). ` +
                'Contract v1 drafts are read-only, so no draft was formed. Record a read-only demonstration, or wait for a write-capable contract.',
              event.id,
            ),
          );
          return;
        }
        const pairedWrite = event.type === 'click' ? pairedSubmitWrites.get(position) : undefined;
        if (pairedWrite) {
          blocked = true;
          questions.push(
            makeQuestion(
              'possible_write',
              `The submitted form "${quoted(pairedWrite.label)}" looks like it changes data (matched "${pairedWrite.word}"). ` +
                'Contract v1 drafts are read-only, so no draft was formed. Record a read-only demonstration, or wait for a write-capable contract.',
              pairedWrite.eventId,
            ),
          );
          return;
        }
        const resolved = resolveLocator(event.target);
        if (!resolved) {
          unresolvable(
            event.target,
            event.id,
            event.type === 'submit' ? 'the submit control' : 'the clicked element',
          );
          return;
        }
        noteLocatorUse(event.target, resolved, event.id);
        const effect = clickEffect(event.target, event.page.path, position);
        inferences.push(
          makeInference(
            'effect_choice',
            effect === 'navigation'
              ? 'Classified as navigation because the recording moves to another page (or the control is a link).'
              : 'Classified as a lookup because the recording stays on the same page.',
            event.id,
          ),
        );
        const isLinkTag = event.target.tag.trim().toLowerCase() === 'a';
        if (event.type === 'submit' || (effect === 'lookup' && !isLinkTag)) {
          questions.push(
            makeQuestion(
              'confirm_effect',
              'This step was drafted as a read-only lookup. Confirm it only reads data and does not create, change or delete anything.',
              event.id,
            ),
          );
        }
        steps.push({
          node: { op: 'click', locator: resolved.locator, declared_effect: effect },
          eventId: event.id,
        });
        return;
      }
      case 'input':
      case 'select': {
        const resolved = resolveLocator(event.target);
        if (!resolved) {
          unresolvable(event.target, event.id, 'the field');
          return;
        }
        noteLocatorUse(event.target, resolved, event.id);
        // A select choice recorded only as a redaction placeholder is never stored as a literal:
        // an ordinary placeholder becomes a proposed input, a secret one needs a connection.
        if (
          event.type === 'select' &&
          event.value.state === 'text' &&
          containsPlaceholder(event.value.text)
        ) {
          const key = locatorKey(resolved.locator);
          if (isSecretPlaceholder(event.value.text)) {
            blocked = true;
            if (!connectionQuestionKeys.has(key)) {
              connectionQuestionKeys.add(key);
              questions.push(
                makeQuestion(
                  'connection_needed',
                  `The choice for "${quoted(targetTitle(event.target))}" was recorded only as a secret placeholder (${quoted(event.value.text, 60)}). ` +
                    'Secrets must not travel as skill inputs, and the skill needs a signed-in connection, which contract v1 cannot express yet. No input or step was created for it.',
                  event.id,
                ),
              );
            }
            return;
          }
          const entry = getOrCreateInput(event.target, resolved, event);
          const firstSample = entry.samples.length === 0 && !entry.hiddenReason;
          entry.samples.push(event.value.text);
          if (firstSample) {
            entry.type = 'string';
            inferences.push(
              makeInference(
                'input_variable',
                `The chosen option was recorded only as a placeholder ("${quoted(event.value.text, 60)}"), so it is proposed as the input "${entry.name}" instead of a stored constant.`,
                event.id,
                entry.name,
              ),
            );
            questions.push(
              makeQuestion(
                'confirm_input',
                `Confirm "${entry.name}" should be asked for on each run. The recording shows only a placeholder, never the real value, so nothing was stored.`,
                event.id,
                entry.name,
              ),
            );
          }
          steps.push({
            node: {
              op: 'fill',
              locator: resolved.locator,
              value: { ref: `input.${entry.name}` },
            },
            eventId: event.id,
          });
          return;
        }
        // A visible select choice is a fixed choice: a constant, not a proposed input.
        if (event.type === 'select' && event.value.state === 'text') {
          inferences.push(
            makeInference(
              'constant_choice',
              `The chosen option "${quoted(event.value.text)}" was fixed as a constant.`,
              event.id,
            ),
          );
          questions.push(
            makeQuestion(
              'confirm_constant',
              'This choice was fixed as a constant from the recording. If it varies between runs, change it to an input in the editor.',
              event.id,
            ),
          );
          steps.push({
            node: {
              op: 'fill',
              locator: resolved.locator,
              value: { literal: event.value.text },
            },
            eventId: event.id,
          });
          return;
        }
        // Secret hidden values never become inputs and get no step: the skill needs a signed-in
        // connection, which contract v1 cannot express yet.
        if (event.value.state === 'hidden' && CONNECTION_HIDDEN_REASONS.has(event.value.reason)) {
          blocked = true;
          const key = locatorKey(resolved.locator);
          if (!connectionQuestionKeys.has(key)) {
            connectionQuestionKeys.add(key);
            questions.push(
              makeQuestion(
                'connection_needed',
                `The value for "${quoted(targetTitle(event.target))}" was hidden (${event.value.reason}). ` +
                  'Secrets must not travel as skill inputs, and the skill needs a signed-in connection, which contract v1 cannot express yet. No input or step was created for it.',
                event.id,
              ),
            );
          }
          return;
        }
        const entry = getOrCreateInput(event.target, resolved, event);
        if (event.value.state === 'hidden') {
          if (!entry.hiddenReason) {
            entry.hiddenReason = event.value.reason;
            inferences.push(
              makeInference(
                'hidden_input',
                `The value for "${entry.name}" was hidden in the recording (${event.value.reason}), so the draft asks for it at run time and stores nothing.`,
                event.id,
                entry.name,
              ),
            );
            questions.push(
              makeQuestion(
                'confirm_input',
                `Confirm "${entry.name}" should be asked for on each run. Its recorded value was hidden (${event.value.reason}) and is not stored anywhere in the draft.`,
                event.id,
                entry.name,
              ),
            );
          }
          steps.push({
            node: {
              op: 'fill',
              locator: resolved.locator,
              value: { ref: `input.${entry.name}` },
            },
            eventId: event.id,
          });
          return;
        }
        const isNewField = entry.samples.length === 0 && !entry.hiddenReason;
        entry.samples.push(event.value.text);
        if (isNewField) {
          entry.type = inferScalarType(event.value.text, event.target);
          inferences.push(
            makeInference(
              'input_variable',
              `Typed value "${quoted(event.value.text)}" is proposed as the input "${entry.name}".`,
              event.id,
              entry.name,
            ),
          );
          inferences.push(
            makeInference(
              'input_type',
              `Input "${entry.name}" is proposed as ${entry.type} from the recorded sample and control kind.`,
              event.id,
              entry.name,
            ),
          );
          questions.push(
            makeQuestion(
              'confirm_input',
              `Confirm "${entry.name}" should be asked for on each run. If this value never changes, fix it as a constant in the editor instead.`,
              event.id,
              entry.name,
            ),
          );
        }
        steps.push({
          node: {
            op: 'fill',
            locator: resolved.locator,
            value: { ref: `input.${entry.name}` },
          },
          eventId: event.id,
        });
        return;
      }
      case 'toggle': {
        const resolved = resolveLocator(event.target);
        if (!resolved) {
          unresolvable(event.target, event.id, 'the toggle');
          return;
        }
        noteLocatorUse(event.target, resolved, event.id);
        inferences.push(
          makeInference(
            'constant_choice',
            `The toggle was recorded ${event.checked ? 'on' : 'off'} and is fixed as a constant. ` +
              'The contract has no dedicated check operation yet, so it is drafted as a fill with a boolean.',
            event.id,
          ),
        );
        questions.push(
          makeQuestion(
            'confirm_constant',
            'This toggle was fixed as a constant. Confirm the runtime should set it the same way on every run, or change it in the editor.',
            event.id,
          ),
        );
        steps.push({
          node: {
            op: 'fill',
            locator: resolved.locator,
            value: { literal: event.checked },
          },
          eventId: event.id,
        });
        return;
      }
      case 'result': {
        resultEvents += 1;
        const resolved = resolveResultLocator(event.target);
        if (!resolved) {
          blocked = true;
          unresolvable(event.target, event.id, 'the marked result');
          return;
        }
        if (event.value.state === 'hidden') {
          questions.push(
            makeQuestion(
              'hidden_result',
              'The marked result was hidden in the recording, so it cannot become the expected output. ' +
                'Mark a result that can be checked openly, or describe the check in the editor.',
              event.id,
            ),
          );
          return;
        }
        noteLocatorUse(event.target, resolved, event.id);
        const key = locatorKey(resolved.locator);
        let entry = outputsByKey.get(key);
        if (!entry) {
          const labelSlug = event.label ? slugFieldName(event.label) : '';
          const base = labelSlug || deriveFieldName(event.target) || 'result';
          const name = uniqueFieldName(base, outputNames);
          if (name !== base) {
            questions.push(
              makeQuestion(
                'name_collision',
                `Two different results would both be named "${base}", so this one is proposed as "${name}". Rename it in the editor if needed.`,
                event.id,
                name,
              ),
            );
          }
          outputNames.add(name);
          entry = {
            name,
            key,
            locator: resolved.locator,
            title: event.label?.trim() ? quoted(event.label, 120) : targetTitle(event.target),
            // Extracted outputs are page text, so they are always strings.
            type: 'string',
            sample: event.value.text,
            eventId: event.id,
          };
          outputsByKey.set(key, entry);
          inferences.push(
            makeInference(
              'output_field',
              `The marked result becomes the output "${entry.name}" (${entry.type}). The recorded sample itself is not asserted.`,
              event.id,
              entry.name,
            ),
          );
        }
        steps.push({
          node: { op: 'extract', mapping: { [entry.name]: resolved.locator } },
          eventId: event.id,
        });
        return;
      }
      case 'gap': {
        questions.push(makeQuestion('recording_gap', GAP_MESSAGES[event.reason], event.id));
        return;
      }
    }
  });

  // Collapse consecutive repeats the recorder emitted twice (same step, same value).
  const deduped: StepEntry[] = [];
  for (const step of steps) {
    const previous = deduped[deduped.length - 1];
    if (previous && JSON.stringify(previous.node) === JSON.stringify(step.node)) {
      inferences.push(
        makeInference(
          'dedupe',
          'A repeated step with the same locator and value was collapsed into one.',
          step.eventId,
        ),
      );
    } else {
      deduped.push(step);
    }
  }

  const inputs = [...inputsByKey.values()];
  const outputs = [...outputsByKey.values()];

  for (const entry of inputs) {
    if (new Set(entry.samples).size > 1) {
      questions.push(
        makeQuestion(
          'multiple_samples',
          `Input "${entry.name}" was typed with different values during this recording. Confirm it is one parameter and which sample shows its usual shape.`,
          entry.eventId,
          entry.name,
        ),
      );
    }
  }

  // Verification ties an output to the input it must match. Two deterministic rules, either of
  // which proposes an equality assertion. Sample text itself is never asserted.
  const equalPairs = new Map<string, [OutputEntry, InputEntry]>();
  const addEqualPair = (output: OutputEntry, input: InputEntry): boolean => {
    const pairKey = `${output.name}\u0000${input.name}`;
    if (equalPairs.has(pairKey)) return false;
    equalPairs.set(pairKey, [output, input]);
    return true;
  };

  // Same-field rule: the result is read from the very element an input fills, under the same name.
  for (const output of outputs) {
    const match = inputs.find((entry) => entry.key === output.key && entry.name === output.name);
    if (match && addEqualPair(output, match)) {
      inferences.push(
        makeInference(
          'identity_assertion',
          `Output "${output.name}" is read from the same field as input "${match.name}", so the draft checks they are equal.`,
          output.eventId,
          output.name,
        ),
      );
    }
  }

  // Recorded-value rule: the marked result's text exactly equals a typed input's text.
  for (const output of outputs) {
    const text = output.sample;
    if (!text.trim() || containsPlaceholder(text)) continue;
    // One check per output: the same-field rule above is the stronger of the two.
    if ([...equalPairs.values()].some(([tied]) => tied === output)) continue;
    const match = inputs.find((entry) => entry.samples.includes(text));
    if (match && addEqualPair(output, match)) {
      inferences.push(
        makeInference(
          'identity_assertion',
          `Output "${output.name}" was recorded with the same text as input "${match.name}", so the draft checks they are equal.`,
          output.eventId,
          output.name,
        ),
      );
    }
  }

  const identityMatches = [...equalPairs.values()];

  if (outputs.length > 0 && equalPairs.size === 0) {
    questions.push(
      makeQuestion(
        'confirm_verification',
        'No output is tied to an input yet, so the checks would also pass on the wrong record. ' +
          'Also mark the identifier shown on the result page, or tie the result to its input in the editor.',
        outputs[0]?.eventId,
        outputs[0]?.name,
      ),
    );
  }

  if (resultEvents === 0) {
    blocked = true;
    questions.push(
      makeQuestion(
        'missing_result',
        'No result was marked in the recording, so the draft has no expected output to verify against. ' +
          'Mark the outcome the skill must produce, then compile again; no check was invented.',
      ),
    );
  } else if (outputs.length === 0) {
    blocked = true;
  }

  const firstMeaningful = ordered.find((event) => event.type !== 'gap');
  if (firstMeaningful && firstMeaningful.type !== 'navigate') {
    questions.push(
      makeQuestion(
        'missing_entry_navigation',
        'The recording does not start with a navigation, so the draft assumes the runtime opens on the right page. Confirm the entry page in the editor.',
        firstMeaningful.id,
      ),
    );
  }

  if (!blocked && deduped.length > 30) {
    blocked = true;
    questions.push(
      makeQuestion(
        'flow_too_long',
        `The recording reduces to ${deduped.length} steps but the draft contract allows at most 30. Split the demonstration into smaller skills.`,
      ),
    );
  }
  if (!blocked && outputs.length + identityMatches.length > 30) {
    blocked = true;
    questions.push(
      makeQuestion(
        'flow_too_long',
        'The recording marks more results than the draft contract can assert (at most 30). Mark only the outcome that must be verified.',
      ),
    );
  }

  if (blocked) {
    return { status: 'needs_answers', questions, inferences };
  }

  const goal = recording.goal?.trim();
  let intent: string;
  if (goal) {
    intent = goal.slice(0, 500);
    if (goal.length > 500) {
      inferences.push(
        makeInference(
          'intent_derived',
          'The recorded goal was truncated to the contract limit of 500 characters.',
        ),
      );
    }
  } else {
    intent = recording.title;
    inferences.push(
      makeInference(
        'intent_derived',
        'No goal was recorded, so the recording title is reused as the intent.',
      ),
    );
  }

  const inputProperties: Record<string, FieldDef> = {};
  for (const entry of inputs) {
    inputProperties[entry.name] = entry.hiddenReason
      ? {
          type: 'string',
          title: entry.title,
          description:
            `The recorded value was hidden (${entry.hiddenReason}) and is never stored in the contract. ` +
            'Supply it at run time through a connection or a run input.',
        }
      : {
          type: entry.type,
          title: entry.title,
          description:
            'Inferred from the recording. Confirm this varies at run time; otherwise fix it as a constant in the editor.',
          ...(entry.type === 'string' ? { minLength: 1 } : {}),
        };
  }

  const outputProperties: Record<string, FieldDef> = {};
  for (const entry of outputs) {
    outputProperties[entry.name] = {
      type: entry.type,
      title: entry.title,
      description: 'Marked as the expected result in the recording.',
    };
  }

  const contract = {
    schema_version: '1' as const,
    skill_id: deriveSkillId(recording.title, recording.recordingId),
    version_id: 'v1',
    title: recording.title,
    intent,
    input_schema: {
      type: 'object' as const,
      properties: inputProperties,
      required: inputs.map((entry) => entry.name),
      additionalProperties: false as const,
    },
    output_schema: {
      type: 'object' as const,
      properties: outputProperties,
      required: outputs.map((entry) => entry.name),
      additionalProperties: false as const,
    },
    allowed_origins: allowedOrigins,
    effect: 'read_only' as const,
    nodes: deduped.map((step, index) => ({ id: `s${index + 1}`, ...step.node })),
    assertions: [
      ...outputs.map((entry) => ({
        op: 'exists' as const,
        value: { ref: `output.${entry.name}` },
      })),
      ...identityMatches.map(([output, input]) => ({
        op: 'equal' as const,
        left: { ref: `output.${output.name}` },
        right: { ref: `input.${input.name}` },
      })),
    ],
  };

  const validated = skillContractSchema.safeParse(contract);
  if (!validated.success) {
    const detail = validated.error.issues
      .slice(0, 10)
      .map((issue) => `${issue.path.map((p) => String(p)).join('.') || '(root)'}: ${issue.message}`)
      .join('; ');
    questions.push(
      makeQuestion(
        'internal_validation',
        `The compiled draft did not pass the skill contract schema, so it was withheld. ${quoted(detail, 400)}`,
      ),
    );
    return { status: 'needs_answers', questions, inferences };
  }

  const sources = Object.fromEntries(deduped.map((step, index) => [`s${index + 1}`, step.eventId]));
  return { status: 'draft', draft: validated.data, sources, questions, inferences };
}
