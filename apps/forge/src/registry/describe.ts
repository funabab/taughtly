import type {
  DescribedSkill,
  PageShows,
  RegistryActor,
  SkillDrafterPort,
} from '@taughtly/contracts';
import { parseInputs, type Registry, RegistryFailure } from './service.js';

/** What the agent gets back from `draft-skill`. Either a saved draft or what is still missing. */
export type DescribedDraftData =
  | {
      drafted: true;
      skillId: string;
      name: string;
      status: 'draft';
      inputs: string[];
      results: string[];
      site: string;
      /** Choices made from the page, for the person to check while testing. */
      notes: string[];
      message: string;
    }
  | {
      drafted: false;
      missing: string[];
      pageShows: PageShows;
      message: string;
    };

const OPEN_APP =
  'Open Taughtly in Jira (Apps, then Taughtly), find this draft in the library, test it with a value whose answer you already know, then publish it. It cannot run before that.';

function text(value: unknown, max: number): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

/**
 * Turns the agent's flat inputs into a described skill, then asks the runtime to read the page.
 * Every missing piece is reported at once, so the agent can ask the person one question.
 */
export function createDescribedDrafts({
  registry,
  drafter,
}: {
  registry: Registry;
  drafter: SkillDrafterPort;
}) {
  return {
    async draft(
      actor: RegistryActor,
      payload: Record<string, unknown>,
    ): Promise<DescribedDraftData> {
      const pageUrl = text(payload.pageUrl, 2000);
      const purpose = text(payload.purpose, 500);
      const title = text(payload.name, 120) || purpose.slice(0, 120);
      const examples = parseInputs(payload.inputsJson);
      const inputs = Object.entries(examples)
        .map(([name, example]) => ({
          name: text(name, 120),
          example: typeof example === 'number' ? String(example) : text(example, 200),
        }))
        .filter((input) => input.name);
      const results = text(payload.results, 1000)
        .split(/[,;\n]/)
        .map((name) => name.trim())
        .filter(Boolean);

      const missing: string[] = [];
      if (!pageUrl) missing.push('The address of the page with the search form.');
      if (!purpose) missing.push('What the skill is for, in a sentence.');
      if (!inputs.length) missing.push('What the person types in to look something up.');
      for (const input of inputs.filter((entry) => !entry.example)) {
        missing.push(
          `One real ${input.name} that exists on the site, so Taughtly can see where the answer appears. It is not saved in the skill.`,
        );
      }
      if (!results.length) missing.push('Which values to read from the result, such as a status.');
      if (inputs.length > 3) missing.push('A described skill can have at most 3 inputs.');
      if (results.length > 10) missing.push('A described skill can read at most 10 results.');
      if (missing.length) {
        return {
          drafted: false,
          missing,
          pageShows: { fields: [], results: [] },
          message:
            'Taughtly needs more details before it can read the page. Ask the person for them.',
        };
      }

      const request: DescribedSkill = {
        page_url: pageUrl,
        title,
        intent: purpose,
        inputs,
        results,
      };
      const answer = await drafter.draft(request);
      if (!answer.ok) {
        throw new RegistryFailure({
          code: answer.error.code === 'INPUT_INVALID' ? 'INPUT_INVALID' : 'PROVIDER_UNAVAILABLE',
          message:
            answer.error.code === 'INPUT_INVALID'
              ? `Some details are not valid: ${answer.error.message}`
              : 'Taughtly could not read the page right now.',
          nextAction: 'Try again in a moment, or record the task with the browser extension.',
        });
      }
      const { outcome } = answer;
      if (outcome.status === 'needs_answers') {
        return {
          drafted: false,
          missing: outcome.missing,
          pageShows: outcome.page_shows,
          message:
            'No draft was saved. Tell the person what is missing, and what the page shows, then try again with their answer. Do not guess.',
        };
      }
      const record = await registry.create(actor, { contract: outcome.contract });
      const { contract } = record;
      const titles = (schema: typeof contract.input_schema | typeof contract.output_schema) =>
        Object.entries(schema.properties).map(([name, field]) => field.title ?? name);
      return {
        drafted: true,
        skillId: contract.skill_id,
        name: contract.title,
        status: 'draft',
        inputs: titles(contract.input_schema),
        results: titles(contract.output_schema),
        site: contract.allowed_origins[0] ?? '',
        notes: outcome.notes,
        message: `Saved the draft “${contract.title}”. ${OPEN_APP}`,
      };
    },
  };
}
