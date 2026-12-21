import {
  type RunErrorCode,
  type RunResult,
  type SkillPagePort,
  UnsupportedControlError,
} from '@taughtly/contracts';
import {
  type FieldValues,
  type SkillAssertion,
  type SkillContract,
  type SkillLocator,
  type SkillValue,
  validateFields,
} from '@taughtly/skill-schema';

/** A run that stopped without a verified result. The message is safe to show. */
export class SkillRunError extends Error {
  override name = 'SkillRunError';
  readonly code: RunErrorCode;

  constructor(code: RunErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

/**
 * Runs one read-only skill on an open page. It performs only the declared nodes, stays on the allowed
 * origins, and returns a result only when every assertion passed.
 */
export async function runSkill(
  skill: SkillContract,
  inputs: FieldValues,
  page: SkillPagePort,
  now: () => number = Date.now,
): Promise<RunResult> {
  const raw: Record<string, string> = {};
  let evidenceUrl = '';

  for (const node of skill.nodes) {
    switch (node.op) {
      case 'navigate': {
        const url = resolveUrl(node.path, skill.allowed_origins);
        const { status, blocked } = await page.goto(url);
        if (blocked) throw offOrigin();
        assertSafe(page, skill);
        if (status >= 400) {
          throw new SkillRunError('PROVIDER_UNAVAILABLE', `The site answered with HTTP ${status}.`);
        }
        break;
      }
      case 'fill':
        await requireOne(page, skill, node.locator, node.id);
        await fill(page, node, resolveValue(node.value, inputs, {}));
        break;
      case 'click':
        await requireOne(page, skill, node.locator, node.id);
        await page.click(node.locator);
        assertNothingBlocked(page);
        break;
      case 'extract': {
        const fields = Object.entries(node.mapping);
        const first = fields[0]?.[1];
        const candidates = [first, node.not_found].filter((l) => l !== undefined);
        const found = await page.waitForAny(candidates);
        assertSafe(page, skill);
        if (found === -1) throw await missing(page, node.id);
        evidenceUrl = page.currentUrl();
        if (node.not_found && (await page.count(node.not_found)) > 0) {
          for (const [, locator] of fields) {
            if ((await page.count(locator)) > 0) {
              throw new SkillRunError(
                'ASSERTION_FAILED',
                'The page showed both a record and a "not found" message.',
              );
            }
          }
          return {
            outcome: 'not_found',
            output: null,
            evidence: evidence(evidenceUrl, now(), [
              { check: 'site reported no matching record', passed: true },
            ]),
          };
        }
        for (const [name, locator] of fields) {
          const count = await page.count(locator);
          if (count === 0 && !skill.output_schema.required.includes(name)) continue;
          if (count !== 1) {
            throw new SkillRunError('SELECTOR_CHANGED', `Expected one "${name}", found ${count}.`);
          }
          raw[name] = (await page.text(locator)).trim();
        }
        break;
      }
    }
  }

  assertSafe(page, skill);
  const typed = validateFields(skill.output_schema, coerce(skill, raw));
  if (!typed.ok) throw new SkillRunError('OUTPUT_INVALID', typed.problems.join('; '));

  const checks = skill.assertions.map((a) => evaluate(a, inputs, typed.values));
  const failed = checks.filter((c) => !c.passed);
  if (failed.length) {
    throw new SkillRunError(
      'ASSERTION_FAILED',
      `Check failed: ${failed.map((c) => c.check).join('; ')}.`,
    );
  }
  return {
    outcome: 'completed',
    output: typed.values,
    evidence: evidence(evidenceUrl, now(), checks),
  };
}

function resolveUrl(path: string, origins: string[]): string {
  let url: URL;
  try {
    url = new URL(path, origins[0]);
  } catch {
    throw new SkillRunError('CONTRACT_INVALID', 'The skill contains an invalid address.');
  }
  if (!origins.includes(url.origin)) throw offOrigin();
  return url.href;
}

async function fill(
  page: SkillPagePort,
  node: { id: string; locator: SkillLocator },
  value: string | number | boolean | undefined,
): Promise<void> {
  // An optional input that was not given leaves the control as it is.
  if (value === undefined) return;
  try {
    await page.fill(node.locator, value);
  } catch (error) {
    if (!(error instanceof UnsupportedControlError)) throw error;
    throw new SkillRunError('UNSUPPORTED_OPERATION', `Step ${node.id}: ${error.message}`);
  }
}

function assertNothingBlocked(page: SkillPagePort): void {
  const blocked = page.blockedRequests()[0];
  if (blocked) {
    throw new SkillRunError(
      'EFFECT_BLOCKED',
      `The page tried to send ${blocked}, which could change data. This skill may only read.`,
    );
  }
}

function assertSafe(page: SkillPagePort, skill: SkillContract): void {
  assertNothingBlocked(page);
  assertOrigin(page, skill);
}

function assertOrigin(page: SkillPagePort, skill: SkillContract): void {
  let origin = '';
  try {
    origin = new URL(page.currentUrl()).origin;
  } catch {
    // Not a web address, so not allowed.
  }
  if (!skill.allowed_origins.includes(origin)) throw offOrigin();
}

const offOrigin = () =>
  new SkillRunError('DOMAIN_BLOCKED', 'The site led to an address this skill may not open.');

async function requireOne(
  page: SkillPagePort,
  skill: SkillContract,
  locator: SkillLocator,
  nodeId: string,
): Promise<void> {
  const found = await page.waitForAny([locator]);
  assertSafe(page, skill);
  if (found === -1) throw await missing(page, nodeId);
  const count = await page.count(locator);
  if (count !== 1) {
    throw new SkillRunError('SELECTOR_CHANGED', `Step ${nodeId} matches ${count} elements.`);
  }
}

async function missing(page: SkillPagePort, nodeId: string): Promise<SkillRunError> {
  return (await page.hasPasswordField())
    ? new SkillRunError('AUTH_REQUIRED', 'The site is asking for a sign-in.')
    : new SkillRunError('SELECTOR_CHANGED', `Step ${nodeId} did not find its element.`);
}

function resolveValue(value: SkillValue, inputs: FieldValues, output: FieldValues) {
  if ('literal' in value) return value.literal;
  const [scope, name] = value.ref.split('.') as [string, string];
  const source = scope === 'input' ? inputs : output;
  return Object.hasOwn(source, name) ? source[name] : undefined;
}

function evaluate(assertion: SkillAssertion, inputs: FieldValues, output: FieldValues) {
  if (assertion.op === 'equal') {
    const left = resolveValue(assertion.left, inputs, output);
    return {
      check: `${label(assertion.left)} equals ${label(assertion.right)}`,
      passed: left !== undefined && left === resolveValue(assertion.right, inputs, output),
    };
  }
  const actual = resolveValue(assertion.value, inputs, output);
  if (assertion.op === 'exists') {
    return {
      check: `${label(assertion.value)} exists`,
      passed: actual !== undefined && actual !== '',
    };
  }
  return {
    check: `${label(assertion.value)} is an expected value`,
    passed: assertion.allowed.includes(String(actual)),
  };
}

const label = (value: SkillValue) => ('ref' in value ? value.ref : JSON.stringify(value.literal));

/** Page text is always a string. Only an exact number or boolean converts. */
function coerce(skill: SkillContract, raw: Record<string, string>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(raw).map(([name, text]) => {
      const type = skill.output_schema.properties[name]?.type;
      if ((type === 'number' || type === 'integer') && /^-?\d+(\.\d+)?$/.test(text)) {
        return [name, Number(text)];
      }
      if (type === 'boolean' && (text === 'true' || text === 'false')) {
        return [name, text === 'true'];
      }
      return [name, text];
    }),
  );
}

function evidence(url: string, at: number, checks: RunResult['evidence']['checks']) {
  const { origin, pathname } = new URL(url);
  return { source_url: origin + pathname, observed_at: new Date(at).toISOString(), checks };
}
