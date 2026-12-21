import type { CaptureEvent, CaptureTarget, GapReason, HiddenReason } from '@taughtly/contracts';
import type { MarkProblem } from './recording';

export const HIDDEN_LABEL: Record<HiddenReason, string> = {
  password: 'password',
  'one-time-code': 'one-time code',
  payment: 'payment detail',
  'credential-field': 'secret',
  'personal-id': 'personal ID',
  user: 'hidden by you',
};

export const MARK_PROBLEMS: Record<MarkProblem, string> = {
  'no-text': 'Nothing marked: there is no text there. Click the value itself.',
  'no-highlight':
    'Nothing marked: no text is highlighted. Drag over the value on the page, then try again.',
  'too-much': 'Nothing marked: that is a whole section. Click one value in it.',
  private: 'Nothing marked: that value looks private, so a skill can’t return it. Pick another.',
  'not-recording': 'Nothing marked: this page isn’t being recorded.',
  unreachable: 'Nothing marked: Taughtly can’t reach this page. Reload it and try again.',
  'tab-closed': 'The tab you recorded is closed, so its result can’t be marked any more.',
  'tab-moved':
    'The tab you recorded is on another page now. Go back to the site you recorded, then try again.',
  full: 'This recording is full. Delete a step, then mark the result.',
};

const GAP_TEXT: Record<GapReason, string> = {
  'sign-in': 'Sign-in page, not recorded',
  'other-site': 'Another site, not recorded',
  'embedded-frame': 'Embedded content, not recorded',
  file: 'File chosen, name not recorded',
  'new-tab': 'New tab opened, not recorded',
  paused: 'Paused',
};

const KIND: Record<string, string> = {
  button: 'button',
  link: 'link',
  tab: 'tab',
  menuitem: 'menu item',
  option: 'option',
  textbox: 'field',
  searchbox: 'search field',
  combobox: 'list',
  checkbox: 'checkbox',
  radio: 'option',
  switch: 'switch',
};

function subject(target: CaptureTarget): { name: string; kind: string } {
  const kind = KIND[target.role ?? ''] ?? 'item';
  const name = target.name ?? target.fieldName ?? target.testId;
  return name ? { name, kind } : { name: `unnamed ${kind}`, kind: '' };
}

export interface StepText {
  verb: string;
  /** What was acted on, shown with emphasis. */
  object?: string;
  /** Follows the object, such as "button" or "in". */
  detail?: string;
}

export function stepText(event: CaptureEvent): StepText {
  switch (event.type) {
    case 'navigate': {
      const [path = '/'] = event.page.path.split('?');
      return { verb: 'Open', object: path === '/' ? 'the home page' : path };
    }
    case 'click': {
      const { name, kind } = subject(event.target);
      const effect = { 'new-tab': '(opens a new tab)', download: '(starts a download)' };
      const detail = [kind, event.opens && effect[event.opens]].filter(Boolean).join(' ');
      return { verb: 'Click', object: name, ...(detail && { detail }) };
    }
    case 'input':
      return { verb: 'Type in', object: subject(event.target).name };
    case 'select':
      return { verb: 'Choose in', object: subject(event.target).name };
    case 'toggle':
      return { verb: event.checked ? 'Turn on' : 'Turn off', object: subject(event.target).name };
    case 'submit':
      return { verb: 'Submit', object: event.target.name ?? 'the form' };
    case 'result':
      return { verb: 'Result', object: event.label ?? event.target.name ?? 'Unnamed result' };
    case 'gap':
      return { verb: GAP_TEXT[event.reason] };
  }
}

/** The procedure as plain text, for the Copy steps button. */
export function toPlainText(title: string, goal: string, events: readonly CaptureEvent[]): string {
  let number = 0;
  let origin = '';
  const lines: string[] = [];
  for (const event of events) {
    if (event.page.origin !== origin) {
      origin = event.page.origin;
      lines.push(`${lines.length > 0 ? '\n' : ''}On ${origin}`);
    }
    const { verb, object, detail } = stepText(event);
    const text = [verb, object && `“${object}”`, detail].filter(Boolean).join(' ');
    const value =
      'value' in event
        ? event.value.state === 'text'
          ? `: ${event.value.text}`
          : `: [${HIDDEN_LABEL[event.value.reason]}]`
        : '';
    lines.push(event.type === 'gap' ? `   (${text})` : `${++number}. ${text}${value}`);
    if (event.note) lines.push(`   Note: ${event.note}`);
  }
  return [title || 'Recorded steps', goal, lines.join('\n')].filter(Boolean).join('\n\n');
}
