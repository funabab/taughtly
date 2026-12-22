import {
  Add01Icon,
  Calendar03Icon,
  Delete02Icon,
  Message01Icon,
  PencilEdit02Icon,
  PlayIcon,
  TestTube01Icon,
} from '@hugeicons/core-free-icons';
import type { AgentCall, AgentTool } from '@taughtly/contracts';
import { Icon } from '@taughtly/shared-ui';
import type { RegisteredSkill } from '@taughtly/skill-schema';
import type { ReactNode } from 'react';
import { Button, IconButton, Lozenge } from './components.js';

const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

const toolLabels: Record<AgentTool, string> = {
  'discover-skills': 'Searched for skills',
  'get-skill-details': 'Read skill details',
  'run-skill': 'Asked to run a skill',
  'check-run': 'Checked a run',
  'add-result-to-work-item': 'Asked to add a result to a work item',
  'check-identity': 'Checked who you are',
  'draft-skill': 'Drafted a skill from a description',
  'check-change': 'Checked a change waiting for approval',
};

const outcomeLabels: Record<AgentCall['outcome'], string> = {
  ok: 'Answered',
  SKILL_NOT_FOUND: 'Skill not found',
  ACCESS_DENIED: 'Access denied',
  INPUT_INVALID: 'Inputs not valid',
  INPUT_REQUIRED: 'Inputs missing',
  TEST_REQUIRED: 'Test needed',
  RUN_NOT_FOUND: 'Run not found',
  RESULT_NOT_VERIFIED: 'No verified result',
  BROWSER_ALLOWANCE_USED: 'Browser time used up',
  UNAUTHENTICATED: 'Failed',
  CONTRACT_INVALID: 'Skill not valid',
  IDEMPOTENCY_CONFLICT: 'Failed',
  DOMAIN_BLOCKED: 'Website blocked',
  AUTH_REQUIRED: 'Sign-in needed',
  LOGIN_MISSING: 'Stored login missing',
  SIGN_IN_REFUSED: 'Sign-in refused',
  NEEDS_PERSON: 'Needs a person',
  SELECTOR_CHANGED: 'Website changed',
  UNSUPPORTED_OPERATION: 'Step not supported',
  EFFECT_BLOCKED: 'Change blocked',
  EFFECT_MISMATCH: 'Change differed',
  APPROVAL_REQUIRED: 'Approval needed',
  APPROVAL_EXPIRED: 'Approval expired',
  APPROVAL_INVALID: 'Approval refused',
  OUTPUT_INVALID: 'Result not valid',
  ASSERTION_FAILED: 'Check failed',
  UNKNOWN_OUTCOME: 'Not confirmed',
  TIMEOUT: 'Timed out',
  INTERNAL: 'Failed',
  RESOURCE_CONFLICT: 'Skill changed',
  QUOTA: 'Limit reached',
  PROVIDER_UNAVAILABLE: 'Failed',
};

const headerCell = 'px-4 py-2 text-left font-semibold text-subtle text-xs';
const cell = 'px-4 py-3 align-middle';

export function Table({
  label,
  columns,
  children,
}: {
  label: string;
  columns: string[];
  children: ReactNode;
}) {
  return (
    <div className="relative overflow-x-auto rounded-xl border border-line">
      <table aria-label={label} className="w-full border-collapse">
        <thead className="bg-sunken">
          <tr>
            {columns.map((column) => (
              <th key={column} scope="col" className={headerCell}>
                {column === 'Actions' ? <span className="sr-only">{column}</span> : column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line border-line border-t">{children}</tbody>
      </table>
    </div>
  );
}

function SkillStatus({
  skill: { status, test, contract, nextVersion },
}: {
  skill: RegisteredSkill;
}) {
  if (status === 'published') {
    return (
      <span className="flex flex-col items-start gap-1">
        <Lozenge appearance="success">Published {contract.version_id}</Lozenge>
        {nextVersion && <Lozenge>{nextVersion.contract.version_id} in progress</Lozenge>}
      </span>
    );
  }
  if (test.status === 'passed') return <Lozenge appearance="information">Test passed</Lozenge>;
  if (test.status === 'failed') return <Lozenge appearance="danger">Test failed</Lozenge>;
  return <Lozenge>Draft, untested</Lozenge>;
}

/** Marks a skill that changes something on its website, so it is never mistaken for a lookup. */
export function ChangesData() {
  return (
    <span title="Changes data on its website. Each run needs your approval in Jira.">
      <Lozenge appearance="change">Changes data</Lozenge>
    </span>
  );
}

export function SkillTable({
  skills,
  accountId,
  rovoEnabled,
  onTry,
  onRun,
  onSchedule,
  onOpen,
  onDelete,
}: {
  skills: RegisteredSkill[];
  accountId: string;
  rovoEnabled: boolean;
  onTry: (skill: RegisteredSkill) => void;
  /** Opens the test for a draft, or the run form for a published skill. */
  onRun: (skill: RegisteredSkill) => void;
  /** Sets a published skill to run on a schedule (ADR 0013). */
  onSchedule: (skill: RegisteredSkill) => void;
  /** Shows the skill's versions, where its owner can edit it or roll it back. */
  onOpen: (skill: RegisteredSkill) => void;
  onDelete: (skill: RegisteredSkill) => void;
}) {
  return (
    <Table label="Skills" columns={['Skill', 'Inputs', 'Status', 'Updated', 'Actions']}>
      {skills.map((skill) => {
        const { skill_id, title: name, intent, input_schema, allowed_origins } = skill.contract;
        const inputs = Object.entries(input_schema.properties).map(
          ([key, field]) => field.title ?? key,
        );
        return (
          <tr key={skill_id}>
            <td className={`${cell} min-w-64`}>
              <p className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  className="break-words text-left font-medium hover:underline"
                  onClick={() => onOpen(skill)}
                >
                  {name}
                </button>
                {skill.contract.effect === 'write' && <ChangesData />}
              </p>
              <p className="mt-0.5 max-w-prose break-words text-subtle">{intent}</p>
              <p className="mt-0.5 break-all text-subtlest text-xs">
                {allowed_origins.map((origin) => new URL(origin).host).join(', ')}
              </p>
            </td>
            <td className={`${cell} min-w-32 text-subtle`}>{inputs.join(', ') || 'None'}</td>
            <td className={cell}>
              <SkillStatus skill={skill} />
            </td>
            <td className={`${cell} whitespace-nowrap text-subtle`}>
              {dateTime.format(new Date(skill.updatedAt))}
            </td>
            <td className={cell}>
              <div className="flex justify-end gap-1">
                <Button
                  aria-label={`${skill.status === 'published' ? 'Run' : 'Test'} ${name}`}
                  onClick={() => onRun(skill)}
                >
                  {skill.status === 'published' ? (
                    <Icon icon={PlayIcon} size={16} />
                  ) : (
                    <Icon icon={TestTube01Icon} size={16} />
                  )}
                  {skill.status === 'published' ? 'Run' : 'Test'}
                </Button>
                {/* A skill that changes data never runs on a schedule (ADR 0016). */}
                {skill.status === 'published' && skill.contract.effect === 'read_only' && (
                  <Button aria-label={`Schedule ${name}`} onClick={() => onSchedule(skill)}>
                    <Icon icon={Calendar03Icon} size={16} />
                    Schedule
                  </Button>
                )}
                {rovoEnabled && skill.status === 'published' && (
                  <Button aria-label={`Ask Rovo about ${name}`} onClick={() => onTry(skill)}>
                    <Icon icon={Message01Icon} size={16} />
                    Ask Rovo
                  </Button>
                )}
                {skill.ownerAccountId === accountId && (
                  <IconButton label={`Edit ${name}`} onClick={() => onOpen(skill)}>
                    <Icon icon={PencilEdit02Icon} size={16} />
                  </IconButton>
                )}
                {skill.ownerAccountId === accountId && (
                  <IconButton label={`Delete ${name}`} onClick={() => onDelete(skill)}>
                    <Icon icon={Delete02Icon} size={16} />
                  </IconButton>
                )}
              </div>
            </td>
          </tr>
        );
      })}
    </Table>
  );
}

export function AgentCallTable({ calls }: { calls: AgentCall[] }) {
  return (
    <Table label="Recent agent calls" columns={['Call', 'Skills', 'Outcome', 'Time']}>
      {calls.map(({ requestId, tool, skillNames, outcome, at }) => (
        <tr key={requestId}>
          <td className={`${cell} whitespace-nowrap font-medium`}>{toolLabels[tool]}</td>
          <td className={`${cell} text-subtle`}>{skillNames.join(', ') || 'None'}</td>
          <td className={cell}>
            <Lozenge appearance={outcome === 'ok' ? 'information' : 'neutral'}>
              {outcomeLabels[outcome]}
            </Lozenge>
          </td>
          <td className={`${cell} whitespace-nowrap text-subtle`}>
            {dateTime.format(new Date(at))}
          </td>
        </tr>
      ))}
    </Table>
  );
}

/** A stack of taught steps with one being added. */
function EmptyIllustration() {
  return (
    <svg viewBox="0 0 200 120" className="h-30 w-50" aria-hidden="true">
      <rect x="28" y="84" width="144" height="24" rx="6" className="fill-neutral" />
      <rect x="28" y="52" width="144" height="24" rx="6" className="fill-info-soft" />
      <circle cx="44" cy="96" r="5" className="fill-subtlest" />
      <rect x="58" y="93" width="72" height="6" rx="3" className="fill-subtlest" />
      <circle cx="44" cy="64" r="5" className="fill-info-icon" />
      <rect x="58" y="61" width="92" height="6" rx="3" className="fill-info-icon" />
      <g transform="rotate(-5 100 26)">
        <rect x="40" y="12" width="132" height="28" rx="6" className="fill-brand" />
        <path
          d="M57 20v12M51 26h12"
          className="stroke-inverse"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <rect x="74" y="23" width="78" height="6" rx="3" className="fill-inverse" />
      </g>
    </svg>
  );
}

export function EmptyLibrary({ onCreate }: { onCreate: () => void }) {
  return (
    <div className="flex flex-col items-center px-4 py-12 text-center">
      <EmptyIllustration />
      <h2 className="mt-6 text-xl leading-6">Teach your first skill</h2>
      <p className="mt-2 max-w-md text-subtle">
        Describe a task you repeat on a website and the details that change each time. Rovo can then
        find it when you ask.
      </p>
      <Button appearance="primary" className="mt-6" onClick={onCreate}>
        <Icon icon={Add01Icon} size={16} />
        Create skill
      </Button>
    </div>
  );
}

export function LibrarySkeleton() {
  return (
    <div role="status" className="overflow-hidden rounded-xl border border-line">
      <span className="sr-only">Loading skills</span>
      <div className="h-9 bg-sunken" />
      {[0, 1, 2].map((row) => (
        <div
          key={row}
          className="space-y-2 border-line border-t px-4 py-3 motion-safe:animate-pulse"
        >
          <div className="h-4 w-48 rounded bg-neutral" />
          <div className="h-4 w-80 max-w-full rounded bg-neutral" />
        </div>
      ))}
    </div>
  );
}
