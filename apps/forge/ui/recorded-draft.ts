import type { CaptureEvent, CaptureRecording, GapReason } from '@taughtly/contracts';
import type { CompileResult, CompilerQuestion } from '@taughtly/skill-compiler';
import {
  newInput,
  newResult,
  newStep,
  type ResultDraft,
  type SkillDraft,
  type StepDraft,
  toLocatorDraft,
} from './skill-draft.js';

/** One point the compiler could not settle. The person confirms it, or changes the draft. */
export interface RecordingCheck {
  id: string;
  kind: CompilerQuestion['kind'] | 'result_order';
  message: string;
  /** What the person acted on, in the page's own words. */
  label: string;
  stepKey?: number;
  inputKey?: number;
  resultKey?: number;
  event?: CaptureEvent;
}

export interface RecordedDraft {
  draft: SkillDraft;
  checks: RecordingCheck[];
  /** What the person typed while recording, by input key. Shown as an example, never saved. */
  samples: Record<number, string>;
}

type Compiled = Extract<CompileResult, { status: 'draft' }>;

const labelOf = (event: CaptureEvent | undefined): string => {
  if (!event || !('target' in event)) return '';
  const { name, fieldName, testId, id, tag } = event.target;
  return name ?? fieldName ?? testId ?? id ?? tag;
};

/** Fills the skill form from a compiled recording, and keeps every open question next to it. */
export function fromRecording(recording: CaptureRecording, compiled: Compiled): RecordedDraft {
  const { draft: contract, sources, questions } = compiled;
  let nextKey = 0;

  const inputKeys = new Map<string, number>();
  const inputs = Object.entries(contract.input_schema.properties).map(([name, field]) => {
    const key = nextKey++;
    inputKeys.set(name, key);
    return {
      ...newInput(key),
      title: field.title ?? name,
      type: field.type,
      required: contract.input_schema.required.includes(name),
      choices: field.enum?.join(', ') ?? '',
    };
  });

  const samples: Record<number, string> = {};
  const steps: StepDraft[] = [];
  const stepByEvent = new Map<string, number>();
  const results = new Map<string, ResultDraft>();
  /** Results marked before the last step. The form reads them all after it. */
  const early: ResultDraft[] = [];
  const lastStep = contract.nodes.findLastIndex(({ op }) => op !== 'extract');
  contract.nodes.forEach((node, index) => {
    // Recordings mark single values only (ADR 0015).
    if (node.op === 'extract_list') return;
    if (node.op === 'extract') {
      for (const [name, locator] of Object.entries(node.mapping)) {
        if (results.has(name)) continue;
        const property = contract.output_schema.properties[name];
        const field = property?.type === 'array' ? undefined : property;
        const equal = contract.assertions.find(
          (check) =>
            check.op === 'equal' && 'ref' in check.left && check.left.ref === `output.${name}`,
        );
        const input = equal?.op === 'equal' && 'ref' in equal.right ? equal.right.ref : '';
        const result = {
          ...newResult(nextKey++),
          title: field?.title ?? name,
          type: field?.type ?? 'string',
          required: contract.output_schema.required.includes(name),
          locator: toLocatorDraft(locator),
          mustMatch: inputKeys.get(input.replace('input.', '')),
        };
        results.set(name, result);
        if (index < lastStep) early.push(result);
      }
      return;
    }
    const step = newStep(nextKey++, node.op);
    steps.push(step);
    const source = sources[node.id];
    if (source) stepByEvent.set(source, step.key);
    if (node.op === 'navigate' || node.op === 'sign_in') {
      step.path = node.path;
      if (node.op === 'sign_in') step.loginRef = node.login_ref;
      return;
    }
    step.locator = toLocatorDraft(node.locator);
    if (node.op === 'click') step.effect = node.declared_effect;
    else if ('ref' in node.value) {
      step.inputKey = inputKeys.get(node.value.ref.split('.')[1] ?? '');
      const event = recording.events.find(({ id }) => id === source);
      const text = event?.type === 'input' && event.value.state === 'text' ? event.value.text : '';
      // The recorder writes a placeholder such as [email] over anything it covers.
      if (step.inputKey !== undefined && text && !/\[[^\]]+\]/.test(text)) {
        samples[step.inputKey] ??= text;
      }
    } else if (typeof node.value.literal === 'boolean')
      step.fixed = node.value.literal ? 'on' : 'off';
    else step.text = String(node.value.literal);
  });
  // The recorder skipped a sign-in form, so nothing typed there was kept. The skill signs in with a
  // stored login at that point instead (ADR 0017); the form asks which one.
  const signIn = recording.events.findIndex(
    (event) => event.type === 'gap' && event.reason === 'sign-in',
  );
  if (signIn !== -1) {
    const after = (key: number) => {
      const source = [...stepByEvent].find(([, step]) => step === key)?.[0];
      return recording.events.findIndex(({ id }) => id === source) > signIn;
    };
    const at = steps.findIndex(({ key }) => after(key));
    steps.splice(at === -1 ? steps.length : at, 0, newStep(nextKey++, 'sign_in'));
  }
  if (steps[0]?.action !== 'navigate' && steps[0]?.action !== 'sign_in') {
    // Left empty on purpose: the form asks for the page instead of guessing one.
    steps.unshift({ ...newStep(nextKey++, 'navigate'), path: '' });
  }

  const checks: RecordingCheck[] = questions.map((question, index) => {
    const event = recording.events.find(({ id }) => id === question.eventId);
    const field = question.field ?? '';
    const isResult = event?.type === 'result';
    const key = question.eventId === undefined ? undefined : stepByEvent.get(question.eventId);
    const resultKey = isResult ? resultAt(results, contract, event, sources, field) : undefined;
    const inputKey = isResult ? undefined : inputKeys.get(field);
    return {
      id: `${question.kind}-${index}`,
      kind: question.kind,
      message: question.message,
      label: labelOf(event),
      ...(key === undefined ? {} : { stepKey: key }),
      ...(inputKey === undefined ? {} : { inputKey }),
      ...(resultKey === undefined ? {} : { resultKey }),
      ...(event ? { event } : {}),
    };
  });
  for (const { key, title } of early) {
    checks.push({
      id: `result_order-${key}`,
      kind: 'result_order',
      message: '',
      label: title,
      resultKey: key,
    });
  }

  const [site = '', ...otherSites] = contract.allowed_origins;
  return {
    draft: {
      title: contract.title,
      intent: contract.intent,
      site,
      otherSites,
      inputs,
      steps,
      results: [...results.values()],
      notFound: { by: 'test_id', text: '' },
    },
    checks,
    samples,
  };
}

/** The result a question is about, by field name or by the event that marked it. */
function resultAt(
  results: Map<string, ResultDraft>,
  contract: Compiled['draft'],
  event: CaptureEvent,
  sources: Record<string, string>,
  field: string,
): number | undefined {
  const node = contract.nodes.find(({ id }) => sources[id] === event.id);
  const name = field || (node?.op === 'extract' ? (Object.keys(node.mapping)[0] ?? '') : '');
  return results.get(name)?.key;
}

const gapDetails: Record<GapReason, string> = {
  'sign-in': 'You signed in while recording. Skills only work on pages that need no sign-in.',
  'other-site': 'You used a website that you hadn’t approved for this recording.',
  'embedded-frame': 'Part of the page came from another website, so its steps are missing.',
  file: 'You chose a file. Skills can’t do that yet.',
  'new-tab': 'You continued in a new tab, so the steps there are missing.',
  paused: 'You paused the recorder, so the steps in between are missing.',
};

export interface CheckText {
  title: string;
  detail: string;
  /** Key of the row this is about. */
  row?: number;
}

/**
 * Words a check for the draft as it is now. Returns nothing once an edit has settled it, for example
 * when the input it asks about is gone.
 */
export function describeCheck(check: RecordingCheck, draft: SkillDraft): CheckText | undefined {
  const { kind, label, message, event, stepKey, inputKey, resultKey } = check;
  const stepIndex = draft.steps.findIndex(({ key }) => key === stepKey);
  const step = draft.steps[stepIndex];
  const input = draft.inputs.find(({ key }) => key === inputKey);
  const result = draft.results.find(({ key }) => key === resultKey);
  // What the question was about has been removed.
  if (
    (stepKey !== undefined && !step) ||
    (inputKey !== undefined && !input) ||
    (resultKey !== undefined && !result)
  ) {
    return undefined;
  }
  const stepName = `Step ${stepIndex + 1}`;
  const row = resultKey ?? inputKey ?? stepKey;
  const about = row === undefined ? {} : { row };

  switch (kind) {
    case 'confirm_input':
      return {
        title: `Ask for “${input?.title}” each time.`,
        detail: 'If it never changes, use fixed text in its step and remove this input.',
        ...about,
      };
    case 'multiple_samples':
      return {
        title: `Use one “${input?.title}” for the whole task.`,
        detail: 'You entered more than one value for it while recording.',
        ...about,
      };
    case 'confirm_constant':
      if (!step || step.inputKey !== undefined) return undefined;
      return {
        title:
          step.fixed === 'text'
            ? `${stepName} always uses “${step.text}”.`
            : `${stepName} always turns “${step.locator.text}” ${step.fixed}.`,
        detail: 'If it should change each time, add an input and choose it in this step.',
        ...about,
      };
    case 'confirm_effect':
      return {
        title: `${stepName} only reads data.`,
        detail: `Clicking “${step?.locator.text}” doesn’t create, change or delete anything.`,
        ...about,
      };
    case 'confirm_locator': {
      const locator = (result ?? step)?.locator;
      return {
        title: result
          ? `“${result.title}” is read from the right place.`
          : `${stepName} uses the right element.`,
        detail: locator?.within
          ? `It looks inside “${locator.within}”, which may exist only for the record you used.`
          : 'The recorder found only a weak clue for it. The test shows whether it works.',
        ...about,
      };
    }
    case 'confirm_page':
      return {
        title: `${stepName} opens the right page.`,
        detail:
          'The recorder removed the values after “?” from this address. Add them if the page needs them.',
        ...about,
      };
    case 'confirm_verification':
      if (draft.results.some(({ mustMatch }) => mustMatch !== undefined)) return undefined;
      return draft.inputs.length > 0
        ? {
            title: 'Continue without proof that the right record was read.',
            detail: `A safer choice: also add “${draft.inputs[0]?.title}” as a result, and set its “Must equal”.`,
            ...about,
          }
        : {
            title: 'This page always shows the right data.',
            detail: 'The skill has no inputs, so there is nothing to compare the result with.',
            ...about,
          };
    case 'recording_gap':
      return {
        title: 'The skill works without the part that wasn’t recorded.',
        detail: event?.type === 'gap' ? gapDetails[event.reason] : message,
      };
    case 'unsupported_click':
      return {
        title: `The skill works without clicking “${label}”.`,
        detail: 'That click opened a new tab or a download, which skills can’t do yet.',
      };
    case 'unresolvable_locator':
      return {
        title: `The skill works without the step on “${label}”.`,
        detail: 'The recorder couldn’t identify that element. If it matters, add the step here.',
      };
    case 'hidden_result':
      return {
        title: `The skill works without the result “${label}”.`,
        detail: 'Its value was hidden in the recording, so it was left out.',
      };
    case 'missing_entry_navigation':
      return {
        title: 'Step 1 opens the page where the task starts.',
        detail: 'The recording didn’t start by opening a page.',
      };
    case 'result_order':
      return {
        title: `“${result?.title}” is still on the page after the last step.`,
        detail: 'You marked it earlier, but the skill reads all results at the end.',
        ...about,
      };
    case 'name_collision':
      // Names come from the labels in this form, which must already differ before it can be saved.
      return undefined;
    default:
      return { title: 'The skill works with this change.', detail: message, ...about };
  }
}

/** Says why a recording has no draft. Problems that block it come first. */
export function describeProblems(
  recording: CaptureRecording,
  questions: CompilerQuestion[],
): { blocking: CheckText[]; other: CheckText[] } {
  const blocking: CheckText[] = [];
  const other: CheckText[] = [];
  for (const { kind, message, eventId } of questions) {
    const event = recording.events.find(({ id }) => id === eventId);
    const label = labelOf(event);
    switch (kind) {
      case 'missing_result':
        blocking.push({
          title: 'No result was marked',
          detail: 'Record the task again, and mark the value the skill should return.',
        });
        break;
      case 'hidden_result':
        blocking.push({
          title: `The result “${label}” was hidden`,
          detail: 'Record the task again, and mark a value that isn’t private.',
        });
        break;
      case 'possible_write':
        blocking.push({
          title: `“${label}” looks like it changes data`,
          detail: 'Skills can only read. Record the task again without this step.',
        });
        break;
      case 'connection_needed':
        blocking.push({
          title: `“${label}” holds private information`,
          detail:
            'Skills can’t sign in or use secrets yet. Record a task on pages that need no sign-in.',
        });
        break;
      case 'unresolvable_locator':
        (event?.type === 'result' ? blocking : other).push({
          title: `“${label}” couldn’t be identified`,
          detail:
            'The page gives this element no name. Record the task again with another element.',
        });
        break;
      case 'malformed_recording':
        blocking.push({
          title: 'The recording couldn’t be read',
          detail: 'Update the recorder, then record the task again.',
        });
        break;
      case 'origin_unusable':
        blocking.push({ title: 'A recorded website can’t be used', detail: message });
        break;
      case 'flow_too_long':
        blocking.push({ title: 'The recording is too long', detail: message });
        break;
      case 'internal_validation':
        blocking.push({ title: 'The draft didn’t pass our checks', detail: message });
        break;
      case 'recording_gap':
        other.push({
          title: 'Part of the task wasn’t recorded',
          detail: event?.type === 'gap' ? gapDetails[event.reason] : message,
        });
        break;
      case 'confirm_input':
      case 'multiple_samples':
        other.push({
          title: `Does “${label}” change each time?`,
          detail: 'The skill would ask for it on every run.',
        });
        break;
      case 'confirm_constant':
        other.push({
          title: `Is “${label}” always the same?`,
          detail: 'The skill would use your recorded choice on every run.',
        });
        break;
      case 'confirm_effect':
        other.push({
          title: `Does “${label}” only read data?`,
          detail: 'Skills can’t create, change or delete anything.',
        });
        break;
      case 'confirm_page':
        other.push({
          title: 'Does the page open without its search values?',
          detail: 'The recorder removes the values after “?” from every address.',
        });
        break;
      default:
        other.push({ title: label ? `“${label}”` : 'To confirm', detail: message });
    }
  }
  return { blocking, other };
}
