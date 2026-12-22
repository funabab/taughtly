import type {
  ObjectSchema,
  OutputSchema,
  SkillAssertion,
  SkillContract,
  SkillLocator,
  SkillNode,
  SkillValue,
} from '@taughtly/skill-schema';
import { listColumns } from '@taughtly/skill-schema';

export type ChangePart =
  'Name' | 'Description' | 'Websites' | 'Inputs' | 'Steps' | 'Results' | 'Checks';

/** One difference between two versions, in words a skill's owner can check. */
export interface Change {
  part: ChangePart;
  kind: 'added' | 'removed' | 'changed';
  /** What changed, such as "Order number" or "Step 2". */
  subject: string;
  before?: string;
  after?: string;
}

type Contract = Pick<
  SkillContract,
  'title' | 'intent' | 'allowed_origins' | 'input_schema' | 'output_schema' | 'nodes' | 'assertions'
>;

const quote = (text: string) => `“${text}”`;

export function describeLocator(locator: SkillLocator): string {
  if ('label' in locator) return `the field labelled ${quote(locator.label)}`;
  if ('test_id' in locator) return `the element with test ID ${quote(locator.test_id)}`;
  if ('css' in locator) return `the element matching ${quote(locator.css)}`;
  const { role, name, within } = locator;
  const where = within ? ` in ${quote(within)}` : '';
  if (role === 'button' || role === 'link') return `the ${quote(name)} ${role}${where}`;
  return `the ${role} ${quote(name)}${where}`;
}

function describeValue(value: SkillValue, contract: Contract): string {
  if ('literal' in value) {
    if (value.literal === true) return 'on';
    if (value.literal === false) return 'off';
    return quote(String(value.literal));
  }
  const [scope, name = ''] = value.ref.split('.');
  const schema = scope === 'input' ? contract.input_schema : contract.output_schema;
  return `the ${scope} ${quote(schema.properties[name]?.title ?? name)}`;
}

function describeStep(
  node: Exclude<SkillNode, { op: 'extract' | 'extract_list' }>,
  contract: Contract,
): string {
  switch (node.op) {
    case 'navigate':
      return `Open ${node.path}`;
    case 'fill':
      return `Fill in ${describeLocator(node.locator)} with ${describeValue(node.value, contract)}`;
    case 'click':
      return `Click ${describeLocator(node.locator)}`;
    case 'sign_in':
      // The reference is opaque, so a changed login shows as a changed step.
      return `Sign in at ${node.path} with stored login ${node.login_ref.slice(-6)}`;
  }
}

function describeCheck(check: SkillAssertion, contract: Contract): string {
  switch (check.op) {
    case 'exists':
      return `${describeValue(check.value, contract)} must be found`;
    case 'equal':
      return `${describeValue(check.left, contract)} must equal ${describeValue(check.right, contract)}`;
    case 'one_of':
      return `${describeValue(check.value, contract)} must be one of ${check.allowed.map(quote).join(', ')}`;
    case 'every_row': {
      const list = contract.output_schema.properties[check.list.ref.split('.')[1] ?? ''];
      const column =
        list?.type === 'array' ? (list.items.properties[check.column]?.title ?? check.column) : '';
      return `every row of ${describeValue(check.list, contract)} must have ${describeValue(check.equals, contract)} as its ${quote(column)}`;
    }
  }
}

const typeNames: Record<string, string> = {
  string: 'text',
  integer: 'whole number',
  number: 'number',
  boolean: 'yes or no',
};

function describeField(
  schema: ObjectSchema | OutputSchema,
  name: string,
  where?: SkillLocator,
): string {
  const field = schema.properties[name];
  const type =
    field?.type === 'array'
      ? `list of ${listColumns(field)
          .map(([column, { title, type }]) => `${quote(title ?? column)} (${typeNames[type]})`)
          .join(', ')}`
      : (typeNames[field?.type ?? 'string'] ?? field?.type);
  const parts = [
    type,
    schema.required.includes(name) ? 'required' : 'optional',
    ...(where ? [`read from ${describeLocator(where)}`] : []),
  ];
  return parts.join(', ');
}

/** Where each result is read from. A skill reads each result once. */
function resultLocators(contract: Contract): Map<string, SkillLocator> {
  const found = new Map<string, SkillLocator>();
  for (const node of contract.nodes) {
    if (node.op === 'extract_list' && !found.has(node.field)) found.set(node.field, node.locator);
    if (node.op !== 'extract') continue;
    for (const [name, locator] of Object.entries(node.mapping)) {
      if (!found.has(name)) found.set(name, locator);
    }
  }
  return found;
}

function notFoundOf(contract: Contract): SkillLocator | undefined {
  for (const node of contract.nodes) {
    if (node.op === 'extract' && node.not_found) return node.not_found;
    if (node.op === 'extract_list' && node.empty) return node.empty;
  }
  return undefined;
}

function compareFields(part: 'Inputs' | 'Results', before: Contract, after: Contract): Change[] {
  const schemaOf = (contract: Contract) =>
    part === 'Inputs' ? contract.input_schema : contract.output_schema;
  const where = (contract: Contract) =>
    part === 'Results' ? resultLocators(contract) : new Map<string, SkillLocator>();
  const [oldSchema, newSchema] = [schemaOf(before), schemaOf(after)];
  const [oldWhere, newWhere] = [where(before), where(after)];
  const names = [
    ...new Set([...Object.keys(oldSchema.properties), ...Object.keys(newSchema.properties)]),
  ];
  return names.flatMap((name): Change[] => {
    const old = oldSchema.properties[name];
    const now = newSchema.properties[name];
    const subject = now?.title ?? old?.title ?? name;
    const was = old && describeField(oldSchema, name, oldWhere.get(name));
    const is = now && describeField(newSchema, name, newWhere.get(name));
    if (!was && is) return [{ part, kind: 'added', subject, after: is }];
    if (was && !is) return [{ part, kind: 'removed', subject, before: was }];
    if (was && is && (was !== is || old?.title !== now?.title)) {
      const label = (title: string | undefined, text: string) =>
        old?.title !== now?.title ? `${quote(title ?? name)}: ${text}` : text;
      return [
        {
          part,
          kind: 'changed',
          subject,
          before: label(old?.title, was),
          after: label(now?.title, is),
        },
      ];
    }
    return [];
  });
}

/**
 * Lines that are in both lists keep their place; the rest are added or removed. Uses the longest
 * common subsequence, which is plenty for at most 30 steps.
 */
function compareLists(part: ChangePart, before: string[], after: string[], name: string): Change[] {
  const rows = before.length;
  const cols = after.length;
  const common: number[][] = Array.from({ length: rows + 1 }, () => Array(cols + 1).fill(0));
  for (let i = rows - 1; i >= 0; i--) {
    for (let j = cols - 1; j >= 0; j--) {
      const row = common[i] as number[];
      const below = common[i + 1] as number[];
      row[j] =
        before[i] === after[j]
          ? (below[j + 1] as number) + 1
          : Math.max(below[j] as number, row[j + 1] as number);
    }
  }
  const changes: Change[] = [];
  let i = 0;
  let j = 0;
  while (i < rows || j < cols) {
    if (i < rows && j < cols && before[i] === after[j]) {
      i++;
      j++;
    } else if (
      j < cols &&
      (i === rows || (common[i]?.[j + 1] as number) > (common[i + 1]?.[j] as number))
    ) {
      changes.push({ part, kind: 'added', subject: `${name} ${j + 1}`, after: after[j] as string });
      j++;
    } else {
      changes.push({
        part,
        kind: 'removed',
        subject: `${name} ${i + 1}`,
        before: before[i] as string,
      });
      i++;
    }
  }
  return changes;
}

function compareText(part: ChangePart, before: string, after: string): Change[] {
  return before === after ? [] : [{ part, kind: 'changed', subject: part, before, after }];
}

const steps = (contract: Contract) =>
  contract.nodes.flatMap((node) =>
    node.op === 'extract' || node.op === 'extract_list' ? [] : [describeStep(node, contract)],
  );
const checks = (contract: Contract) =>
  contract.assertions.map((check) => describeCheck(check, contract));

/** Everything a person changed between two versions, in the order the edit form shows it. */
export function diffContracts(before: Contract, after: Contract): Change[] {
  const oldMissing = notFoundOf(before);
  const newMissing = notFoundOf(after);
  const missing = (locator: SkillLocator | undefined) =>
    locator ? describeLocator(locator) : 'none';
  return [
    ...compareText('Name', before.title, after.title),
    ...compareText('Description', before.intent, after.intent),
    ...compareList('Websites', before.allowed_origins, after.allowed_origins, 'Website'),
    ...compareFields('Inputs', before, after),
    ...compareLists('Steps', steps(before), steps(after), 'Step'),
    ...compareFields('Results', before, after),
    ...(missing(oldMissing) === missing(newMissing)
      ? []
      : [
          {
            part: 'Results' as const,
            kind: 'changed' as const,
            subject: 'Nothing found message',
            before: missing(oldMissing),
            after: missing(newMissing),
          },
        ]),
    ...compareList('Checks', checks(before), checks(after), 'Check'),
  ];
}

/** Set-like lists where order does not matter. */
function compareList(part: ChangePart, before: string[], after: string[], name: string): Change[] {
  return [
    ...before
      .filter((item) => !after.includes(item))
      .map((item) => ({ part, kind: 'removed' as const, subject: name, before: item })),
    ...after
      .filter((item) => !before.includes(item))
      .map((item) => ({ part, kind: 'added' as const, subject: name, after: item })),
  ];
}
