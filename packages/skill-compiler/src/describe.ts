import type { DescribedSkill, DescribeOutcome, PageShows } from '@taughtly/contracts';
import { type SkillLocator, skillContractSchema } from '@taughtly/skill-schema';
import { cssIdSelector, cssNameSelector, slugFieldName } from './compile.js';
import {
  normalizeText,
  type OutlineField,
  type OutlineForm,
  type OutlineValue,
  outlinePage,
  type PageOutline,
} from './page-outline.js';

/**
 * Turns a description into a draft by reading the page it names (ADR 0011).
 *
 * The person, through Rovo, names the page, the inputs with one real example each, and the results.
 * This reads the page, the page's search for the example, and its search for a value that should
 * match nothing. Every step and locator comes from those pages, never from the description. When a
 * name does not match exactly one thing on the page, it says what is missing instead of guessing.
 *
 * The caller passes the page reader, so this module does no I/O of its own.
 */

export type PageRead = { ok: true; html: string } | { ok: false; reason: string };
/** GETs one page on the described page's origin. */
export type PageReader = (url: string) => Promise<PageRead>;

/** Made up, so the site's search should find nothing and show its "no match" message. */
export const NO_MATCH_PROBE = 'ZZ-NO-MATCH-0000';

const TEXT_TYPES = new Set(['', 'text', 'search', 'email', 'tel', 'url', 'number']);

function words(text: string): string[] {
  return normalizeText(text)
    .toLowerCase()
    .replace(/['’]s\b/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .split(' ')
    .filter((word) => word && !['the', 'a', 'an', 'of', 'its', 'their'].includes(word));
}

/**
 * Exact match first. Otherwise a label whose words all appear in the name, or the reverse, but only
 * when exactly one label fits, so "status" finds "Delivery status" and never picks between two.
 */
function matchByName<T>(name: string, items: T[], labelOf: (item: T) => string): T[] {
  const wanted = words(name).join(' ');
  const exact = items.filter((item) => words(labelOf(item)).join(' ') === wanted);
  if (exact.length) return exact;
  const nameWords = new Set(words(name));
  return items.filter((item) => {
    const labelWords = words(labelOf(item));
    if (!labelWords.length || !nameWords.size) return false;
    return (
      labelWords.every((word) => nameWords.has(word)) ||
      [...nameWords].every((word) => labelWords.includes(word))
    );
  });
}

const quote = (text: string) => `“${normalizeText(text).slice(0, 80)}”`;
const list = (items: string[]) => items.map(quote).join(', ') || 'nothing';

function showsOf(outline: PageOutline, values: OutlineValue[] = []): PageShows {
  const fields = outline.forms.flatMap((form) =>
    form.fields.filter((field) => field.type !== 'hidden' && field.label).map((f) => f.label ?? ''),
  );
  return {
    fields: [...new Set(fields)].slice(0, 20),
    results: [...new Set(values.map((value) => value.label))].slice(0, 20),
  };
}

function needs(missing: string[], shows: PageShows): DescribeOutcome {
  return { status: 'needs_answers', missing, page_shows: shows };
}

function fieldLocator(field: OutlineField, page: PageOutline): SkillLocator | undefined {
  if (field.label && page.fieldLabels[field.label] === 1) return { label: field.label };
  if (field.id && page.ids[field.id] === 1) return { css: cssIdSelector(field.id) };
  if (field.name) return { css: cssNameSelector(field.name) };
  return undefined;
}

function valueLocator(value: OutlineValue, page: PageOutline): SkillLocator | undefined {
  if (value.testId && page.testIds[value.testId] === 1) return { test_id: value.testId };
  if (value.id && page.ids[value.id] === 1) return { css: cssIdSelector(value.id) };
  return undefined;
}

/** The URL a browser opens when this form is sent with these values in these fields. */
function submissionUrl(
  pageUrl: URL,
  form: OutlineForm,
  values: Map<OutlineField, string>,
  button: OutlineForm['buttons'][number],
): URL {
  const target = new URL(form.action || pageUrl.href, pageUrl);
  target.hash = '';
  const query = new URLSearchParams();
  for (const field of form.fields) {
    if (!field.name) continue;
    if ((field.type === 'checkbox' || field.type === 'radio') && !field.checked) continue;
    const value = values.get(field) ?? field.value;
    query.append(field.name, field.type === 'checkbox' && !value ? 'on' : value);
  }
  if (button.fieldName) query.append(button.fieldName, button.fieldValue ?? '');
  target.search = query.toString();
  return target;
}

/** Values the example's page shows that the empty form does not, so they belong to the record. */
function newValues(result: PageOutline, before: PageOutline): OutlineValue[] {
  const seen = new Set(before.values.map((value) => `${value.label}\n${value.text}`));
  return result.values.filter((value) => !seen.has(`${value.label}\n${value.text}`));
}

export async function draftFromDescription(
  request: DescribedSkill,
  read: PageReader,
): Promise<DescribeOutcome> {
  const empty: PageShows = { fields: [], results: [] };
  let pageUrl: URL;
  try {
    pageUrl = new URL(request.page_url);
  } catch {
    return needs([`${quote(request.page_url)} is not a web address.`], empty);
  }
  if (pageUrl.protocol !== 'https:') {
    return needs(['The page must use https.'], empty);
  }
  pageUrl.hash = '';

  const first = await read(pageUrl.href);
  if (!first.ok) return needs([`Taughtly could not read the page: ${first.reason}`], empty);
  const page = outlinePage(first.html);
  const shows = showsOf(page);

  // 1. The form: one that has a text field for every named input.
  const textFields = (form: OutlineForm) =>
    form.fields.filter((field) => TEXT_TYPES.has(field.type) || field.tag === 'textarea');
  const candidates = page.forms.flatMap((form) => {
    const fields = textFields(form);
    const chosen = new Map<string, OutlineField>();
    for (const input of request.inputs) {
      let matches = matchByName(input.name, fields, (field) => field.label ?? field.name ?? '');
      // One input, one field and a shared word, such as "PO number" and "Order number".
      if (!matches.length && request.inputs.length === 1 && fields.length === 1) {
        const [only] = fields as [OutlineField];
        const shared = words(only.label ?? '').some((word) => words(input.name).includes(word));
        if (shared) matches = [only];
      }
      if (matches.length !== 1) return [];
      chosen.set(input.name, matches[0] as OutlineField);
    }
    return [{ form, chosen }];
  });
  if (!page.forms.length) {
    return needs(
      [
        page.hasScripts
          ? 'The page has no form Taughtly can read. It may build its form with JavaScript. Record the task with the browser extension instead.'
          : 'The page has no form to search with. Give the address of the page with the search box.',
      ],
      shows,
    );
  }
  if (candidates.length !== 1) {
    const names = request.inputs.map((input) => quote(input.name)).join(' and ');
    return needs(
      [
        candidates.length
          ? `More than one form on the page has fields named like ${names}. Say which field to use, as the page labels it.`
          : `No form on the page has one field for each of ${names}. The page’s fields are ${list(shows.fields)}.`,
      ],
      shows,
    );
  }
  const { form, chosen } = candidates[0] as (typeof candidates)[number];

  if (form.method !== 'get') {
    return needs(
      [
        'The form sends its search with POST, which a described skill cannot check is read-only. Record the task with the browser extension instead.',
      ],
      shows,
    );
  }
  const submits = form.buttons.filter((button) => button.submits && button.name);
  if (submits.length !== 1) {
    return needs(
      [
        submits.length
          ? `The form has ${submits.length} buttons that send it: ${list(submits.map((b) => b.name))}. Taughtly cannot tell which one searches.`
          : 'The form has no button with a name to press. Record the task with the browser extension instead.',
      ],
      shows,
    );
  }
  const button = submits[0] as OutlineForm['buttons'][number];
  if (page.buttonNames[button.name] !== 1) {
    return needs([`The page has more than one ${quote(button.name)} button.`], shows);
  }

  const inputs = request.inputs.map((input) => {
    const field = chosen.get(input.name) as OutlineField;
    return { ...input, field, locator: fieldLocator(field, page) };
  });
  const unpointed = inputs.filter((input) => !input.locator);
  if (unpointed.length) {
    return needs(
      unpointed.map(
        (input) => `The field for ${quote(input.name)} has no label, ID or name to find it by.`,
      ),
      shows,
    );
  }

  // 2. The example's page, and a search that should find nothing.
  const exampleUrl = submissionUrl(
    pageUrl,
    form,
    new Map(inputs.map((input) => [input.field, input.example])),
    button,
  );
  const probeUrl = submissionUrl(
    pageUrl,
    form,
    new Map(inputs.map((input) => [input.field, NO_MATCH_PROBE])),
    button,
  );
  if (exampleUrl.origin !== pageUrl.origin) {
    return needs(
      [
        `The form sends its search to another site, ${exampleUrl.origin}. A described skill stays on one site.`,
      ],
      shows,
    );
  }
  const exampleRead = await read(exampleUrl.href);
  if (!exampleRead.ok) {
    return needs([`Taughtly could not read the search result: ${exampleRead.reason}`], shows);
  }
  const example = outlinePage(exampleRead.html);
  const recordValues = newValues(example, page);
  const resultShows = showsOf(page, recordValues);
  const examples = inputs.map((input) => quote(input.example)).join(' and ');
  if (!recordValues.length) {
    return needs(
      [
        `The search for ${examples} showed no labelled values. Check that ${examples} exists on the site. If it does, the page may build its results with JavaScript; record the task instead.`,
      ],
      resultShows,
    );
  }

  // 3. Each named result: one labelled value that Taughtly can point at.
  const missing: string[] = [];
  const outputs: { name: string; title: string; locator: SkillLocator; text: string }[] = [];
  const taken = new Set<string>();
  const addOutput = (value: OutlineValue, locator: SkillLocator) => {
    const base = slugFieldName(value.label) || `result_${outputs.length + 1}`;
    let name = base;
    for (let n = 2; taken.has(name); n += 1) name = `${base.slice(0, 60)}_${n}`;
    taken.add(name);
    outputs.push({ name, title: value.label.slice(0, 120), locator, text: value.text });
  };
  for (const wanted of request.results) {
    const matches = matchByName(wanted, recordValues, (value) => value.label);
    if (matches.length !== 1) {
      missing.push(
        matches.length
          ? `${quote(wanted)} matches more than one result: ${list(matches.map((m) => m.label))}.`
          : `The result for ${examples} has nothing labelled ${quote(wanted)}.`,
      );
      continue;
    }
    const value = matches[0] as OutlineValue;
    const locator = valueLocator(value, example);
    if (!locator) {
      missing.push(
        `${quote(value.label)} has no test ID or ID on the page, so Taughtly cannot point at it reliably. Record the task instead.`,
      );
      continue;
    }
    if (outputs.some((output) => output.title === value.label)) continue;
    addOutput(value, locator);
  }
  if (missing.length) return needs(missing, resultShows);

  const notes: string[] = [];
  // A result showing the example value exactly proves the page shows the record that was asked for.
  const identities: { output: string; input: string }[] = [];
  const inputNames = new Map(
    inputs.map((input) => [input, slugFieldName(input.field.label ?? input.name) || 'input']),
  );
  for (const input of inputs) {
    const echo = recordValues.filter((value) => value.text === input.example);
    if (echo.length !== 1) continue;
    const value = echo[0] as OutlineValue;
    let output = outputs.find((entry) => entry.title === value.label);
    if (!output) {
      const locator = valueLocator(value, example);
      if (!locator) continue;
      addOutput(value, locator);
      output = outputs.at(-1);
    }
    if (!output) continue;
    identities.push({ output: output.name, input: inputNames.get(input) ?? 'input' });
    notes.push(
      `The run checks that ${quote(value.label)} on the page is the ${quote(input.field.label ?? input.name)} that was entered.`,
    );
  }

  // 4. The site's "no match" message, when it has one Taughtly can point at.
  let notFound: SkillLocator | undefined;
  if (probeUrl.origin === pageUrl.origin) {
    const probeRead = await read(probeUrl.href);
    if (probeRead.ok) {
      const probe = outlinePage(probeRead.html);
      const known = new Set(
        [...page.marked, ...example.marked].map((m) => `${m.testId}\n${m.id}\n${m.text}`),
      );
      const messages = probe.marked.filter(
        (marked) =>
          (marked.testId || marked.id) &&
          !known.has(`${marked.testId}\n${marked.id}\n${marked.text}`) &&
          (marked.text.includes(NO_MATCH_PROBE) ||
            /\b(no|not|nothing|none|0 results|unknown|could ?n[o']t)\b/i.test(marked.text)),
      );
      const showsResults = outputs.some(({ locator }) =>
        'test_id' in locator
          ? (probe.testIds[locator.test_id] ?? 0) > 0
          : 'css' in locator && probe.ids[locator.css.slice(1)] !== undefined,
      );
      const message = messages.length === 1 ? messages[0] : undefined;
      if (message && !showsResults) {
        notFound =
          message.testId && probe.testIds[message.testId] === 1
            ? { test_id: message.testId }
            : message.id && probe.ids[message.id] === 1
              ? { css: cssIdSelector(message.id) }
              : undefined;
      }
      if (notFound && message) {
        notes.push(
          `When nothing matches, the site says ${quote(message.text.replaceAll(NO_MATCH_PROBE, '…'))}, and the run reports that.`,
        );
      }
    }
  }
  if (!notFound) {
    notes.push(
      'Taughtly found no "nothing matches" message, so a value the site does not have ends the run without a result.',
    );
  }

  const contract = {
    schema_version: '1' as const,
    skill_id: 'draft',
    version_id: 'v1',
    title: normalizeText(request.title).slice(0, 120),
    intent: normalizeText(request.intent).slice(0, 500),
    input_schema: {
      type: 'object' as const,
      properties: Object.fromEntries(
        inputs.map((input) => [
          inputNames.get(input) ?? 'input',
          {
            type: 'string' as const,
            title: (input.field.label ?? input.name).slice(0, 120),
            minLength: 1,
          },
        ]),
      ),
      required: inputs.map((input) => inputNames.get(input) ?? 'input'),
      additionalProperties: false as const,
    },
    output_schema: {
      type: 'object' as const,
      properties: Object.fromEntries(
        outputs.map((output) => [output.name, { type: 'string' as const, title: output.title }]),
      ),
      required: outputs.map((output) => output.name),
      additionalProperties: false as const,
    },
    allowed_origins: [pageUrl.origin],
    effect: 'read_only' as const,
    nodes: [
      { id: 's1', op: 'navigate' as const, path: `${pageUrl.pathname}${pageUrl.search}` },
      ...inputs.map((input, index) => ({
        id: `s${index + 2}`,
        op: 'fill' as const,
        locator: input.locator as SkillLocator,
        value: { ref: `input.${inputNames.get(input) ?? 'input'}` },
      })),
      {
        id: `s${inputs.length + 2}`,
        op: 'click' as const,
        locator: { role: 'button', name: button.name },
        declared_effect: 'lookup' as const,
      },
      {
        id: `s${inputs.length + 3}`,
        op: 'extract' as const,
        mapping: Object.fromEntries(outputs.map((output) => [output.name, output.locator])),
        ...(notFound ? { not_found: notFound } : {}),
      },
    ],
    assertions: [
      ...outputs.map((output) => ({
        op: 'exists' as const,
        value: { ref: `output.${output.name}` },
      })),
      ...identities.map(({ output, input }) => ({
        op: 'equal' as const,
        left: { ref: `output.${output}` },
        right: { ref: `input.${input}` },
      })),
    ],
  };

  const parsed = skillContractSchema.safeParse(contract);
  if (!parsed.success) {
    const detail = parsed.error.issues
      .slice(0, 3)
      .map((issue) => `${issue.path.join('.') || 'skill'}: ${issue.message}`)
      .join('; ');
    return needs(
      [`The draft did not pass the skill checks, so it was not saved. ${detail}`],
      shows,
    );
  }
  const { skill_id: _id, version_id: _version, ...withoutIds } = parsed.data;
  return { status: 'draft', contract: withoutIds, notes };
}
