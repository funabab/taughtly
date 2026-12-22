import {
  ArrowLeft02Icon,
  ArrowTurnBackwardIcon,
  PencilEdit02Icon,
  PlayIcon,
  TestTube01Icon,
} from '@hugeicons/core-free-icons';
import type { SkillVersionsData } from '@taughtly/contracts';
import { Icon } from '@taughtly/shared-ui';
import type { RegisteredSkill, SkillContract, SkillVersion } from '@taughtly/skill-schema';
import { Fragment, useCallback, useEffect, useState } from 'react';
import { messageOf, registry } from './api.js';
import { Button, ConfirmDialog, Lozenge, Message } from './components.js';
import { Table } from './library.js';
import { type Change, type ChangePart, diffContracts } from './version-diff.js';

const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const cell = 'px-4 py-3 align-middle';

const kindLabels: Record<Change['kind'], string> = {
  added: 'Added',
  removed: 'Removed',
  changed: 'Changed',
};
const kindAppearance = {
  added: 'success',
  removed: 'danger',
  changed: 'information',
} as const;

/** What changed between two versions, grouped the way the edit form is. */
export function ChangeList({ before, after }: { before: SkillContract; after: SkillContract }) {
  const changes = diffContracts(before, after);
  if (changes.length === 0) {
    return <p className="text-subtle">These versions do the same thing.</p>;
  }
  const parts = [...new Set(changes.map(({ part }) => part))] as ChangePart[];
  return (
    <dl className="space-y-4">
      {parts.map((part) => (
        <div key={part}>
          <dt className="font-semibold text-subtle text-xs">{part}</dt>
          <dd>
            <ul className="mt-1 divide-y divide-line rounded-lg border border-line">
              {changes
                .filter((change) => change.part === part)
                .map((change, index) => (
                  <li
                    // Changes have no identity of their own, and the list never reorders.
                    key={index}
                    className="grid gap-x-3 gap-y-1 px-3 py-2 sm:grid-cols-[5.5rem_1fr]"
                  >
                    <span>
                      <Lozenge appearance={kindAppearance[change.kind]}>
                        {kindLabels[change.kind]}
                      </Lozenge>
                    </span>
                    <div className="min-w-0 break-words">
                      {change.subject !== part && <p className="font-medium">{change.subject}</p>}
                      {change.before !== undefined && (
                        <p className={change.after === undefined ? '' : 'text-subtle'}>
                          {change.after !== undefined && (
                            <span className="text-subtlest">Was: </span>
                          )}
                          {change.before}
                        </p>
                      )}
                      {change.after !== undefined && (
                        <p>
                          {change.before !== undefined && (
                            <span className="text-subtlest">Now: </span>
                          )}
                          {change.after}
                        </p>
                      )}
                    </div>
                  </li>
                ))}
            </ul>
          </dd>
        </div>
      ))}
    </dl>
  );
}

function TestLozenge({ test }: { test: RegisteredSkill['test'] }) {
  if (test.status === 'passed') return <Lozenge appearance="information">Test passed</Lozenge>;
  if (test.status === 'failed') return <Lozenge appearance="danger">Test failed</Lozenge>;
  return <Lozenge>Untested</Lozenge>;
}

const eventText = {
  published: 'Published',
  rolled_back: 'Made current again',
};

/** One skill's current version, its pending edit, every published version and their history. */
export function SkillVersions({
  skill: opened,
  accountId,
  onBack,
  onEdit,
  onTestNext,
  onRun,
}: {
  skill: RegisteredSkill;
  accountId: string;
  onBack: () => void;
  onEdit: (skill: RegisteredSkill) => void;
  onTestNext: (skill: RegisteredSkill) => void;
  onRun: (skill: RegisteredSkill) => void;
}) {
  const [skill, setSkill] = useState(opened);
  const [data, setData] = useState<SkillVersionsData>();
  const [compared, setCompared] = useState<string>();
  const [toRestore, setToRestore] = useState<SkillVersion>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const isOwner = skill.ownerAccountId === accountId;
  const current = skill.contract;
  const pending = isOwner ? skill.nextVersion : undefined;
  const pendingPassed =
    pending?.test.status === 'passed' && pending.test.contractHash === pending.contractHash;
  const who = (id: string) => (id === accountId ? 'you' : 'the owner');

  const load = useCallback(async (of: RegisteredSkill) => {
    try {
      setData(await registry.versions(of));
    } catch (failure) {
      setError(messageOf(failure));
    }
  }, []);

  useEffect(() => {
    void load(opened);
  }, [load, opened]);

  async function act(
    action: () => Promise<RegisteredSkill>,
    done: (next: RegisteredSkill) => string,
  ) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const next = await action();
      setSkill(next);
      setNotice(done(next));
      setCompared(undefined);
      await load(next);
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setBusy(false);
      setToRestore(undefined);
    }
  }

  return (
    <div className="mx-auto max-w-4xl">
      <Button appearance="subtle" className="-ml-3" onClick={onBack}>
        <Icon icon={ArrowLeft02Icon} size={16} />
        Skill library
      </Button>
      <header className="mt-3 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="break-words text-2xl leading-7">{current.title}</h1>
          <p className="mt-2 max-w-prose break-words text-subtle">{current.intent}</p>
          <p className="mt-2 flex flex-wrap items-center gap-2 text-subtle">
            {skill.status === 'published' ? (
              <>
                <Lozenge appearance="success">Current {current.version_id}</Lozenge>
                <span className="text-xs">Rovo and other agents run this version.</span>
              </>
            ) : (
              <Lozenge>Draft, not published</Lozenge>
            )}
          </p>
        </div>
        <div className="flex gap-2">
          {skill.status === 'published' && (
            <Button onClick={() => onRun(skill)}>
              <Icon icon={PlayIcon} size={16} />
              Run {current.version_id}
            </Button>
          )}
          {isOwner && (
            <Button appearance={pending ? 'default' : 'primary'} onClick={() => onEdit(skill)}>
              <Icon icon={PencilEdit02Icon} size={16} />
              {pending ? `Edit ${pending.contract.version_id}` : 'Edit'}
            </Button>
          )}
        </div>
      </header>

      <p role="status" className="mt-4 min-h-5 text-success-ink">
        {notice}
      </p>
      {error && (
        <div className="mt-2">
          <Message title="That didn’t work">{error}</Message>
        </div>
      )}

      {pending && (
        <section aria-labelledby="next-version" className="mt-6 rounded-xl border border-line p-5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="next-version" className="text-base leading-5">
              Next version, {pending.contract.version_id}
            </h2>
            <TestLozenge test={pending.test} />
          </div>
          <p className="mt-1 max-w-prose text-subtle">
            Only you can see it. Agents keep running {current.version_id} until you publish{' '}
            {pending.contract.version_id}, and publishing needs a passed test of this exact version.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button
              appearance={pendingPassed ? 'default' : 'primary'}
              disabled={busy}
              onClick={() => onTestNext(skill)}
            >
              <Icon icon={TestTube01Icon} size={16} />
              Test {pending.contract.version_id}
            </Button>
            <Button
              appearance="primary"
              disabled={busy || !pendingPassed}
              aria-describedby={pendingPassed ? undefined : 'publish-hint'}
              onClick={() =>
                void act(
                  () => registry.publish(skill),
                  (next) =>
                    `Published ${next.contract.version_id}. Rovo and other agents run it from now on.`,
                )
              }
            >
              Publish {pending.contract.version_id}
            </Button>
            <Button
              appearance="subtle"
              disabled={busy}
              onClick={() =>
                void act(
                  () => registry.discardEdit(skill),
                  () => `Discarded ${pending.contract.version_id}. Nothing else changed.`,
                )
              }
            >
              Discard
            </Button>
          </div>
          {!pendingPassed && (
            <p id="publish-hint" className="mt-2 text-subtlest text-xs">
              Test {pending.contract.version_id} first. The test must pass before you can publish
              it.
            </p>
          )}
          <h3 className="mt-6 mb-2 font-semibold text-subtle text-xs">
            Changes from {current.version_id}
          </h3>
          <ChangeList before={current} after={pending.contract} />
        </section>
      )}

      {skill.status === 'published' && (
        <section className="mt-10">
          <h2 className="text-base leading-5">Versions</h2>
          <p className="mt-1 mb-3 text-subtle">
            Published versions never change. Making an earlier one current again needs no new test,
            because it already passed one.
          </p>
          {!data && !error && <p className="text-subtle">Loading versions…</p>}
          {data && (
            <Table label="Versions" columns={['Version', 'Published', 'Test', 'Actions']}>
              {data.versions.map((version) => {
                const isCurrent = version.contractHash === skill.contractHash;
                const open = compared === version.versionId;
                return (
                  <Fragment key={version.versionId}>
                    <tr>
                      <td className={`${cell} whitespace-nowrap`}>
                        <span className="font-medium">{version.versionId}</span>{' '}
                        {isCurrent && <Lozenge appearance="success">Current</Lozenge>}
                      </td>
                      <td className={`${cell} text-subtle`}>
                        {dateTime.format(new Date(version.publishedAt))} by{' '}
                        {who(version.publishedBy)}
                      </td>
                      <td className={`${cell} whitespace-nowrap text-subtle`}>
                        Passed {dateTime.format(new Date(version.test.testedAt))}
                      </td>
                      <td className={cell}>
                        <div className="flex justify-end gap-1">
                          {!isCurrent && (
                            <Button
                              appearance="subtle"
                              aria-expanded={open}
                              aria-controls={`changes-${version.versionId}`}
                              onClick={() => setCompared(open ? undefined : version.versionId)}
                            >
                              {open ? 'Hide changes' : `Compare with ${current.version_id}`}
                            </Button>
                          )}
                          {isOwner && !isCurrent && (
                            <Button disabled={busy} onClick={() => setToRestore(version)}>
                              <Icon icon={ArrowTurnBackwardIcon} size={16} />
                              Roll back to {version.versionId}
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                    {open && (
                      <tr id={`changes-${version.versionId}`}>
                        <td colSpan={4} className="bg-sunken px-4 py-4">
                          <p className="mb-3 text-subtle">
                            What changed from {version.versionId} to {current.version_id}
                          </p>
                          <ChangeList before={version.contract} after={current} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </Table>
          )}
        </section>
      )}

      {data && data.history.length > 0 && (
        <section className="mt-10">
          <h2 className="text-base leading-5">History</h2>
          <p className="mt-1 mb-3 text-subtle">Who changed the current version, and when.</p>
          <ol className="divide-y divide-line rounded-xl border border-line">
            {data.history.map((event) => (
              <li
                key={`${event.at}-${event.versionId}`}
                className="flex flex-wrap justify-between gap-2 px-4 py-3"
              >
                <span>
                  <span className="font-medium">
                    {eventText[event.action]} {event.versionId}
                  </span>
                  {event.fromVersionId && (
                    <span className="text-subtle"> in place of {event.fromVersionId}</span>
                  )}
                  <span className="text-subtle"> by {who(event.accountId)}</span>
                </span>
                <time dateTime={event.at} className="text-subtle">
                  {dateTime.format(new Date(event.at))}
                </time>
              </li>
            ))}
          </ol>
        </section>
      )}

      {toRestore && (
        <ConfirmDialog
          title={`Roll back to ${toRestore.versionId}?`}
          confirmLabel={busy ? 'Rolling back…' : `Make ${toRestore.versionId} current`}
          busy={busy}
          onConfirm={() =>
            void act(
              () => registry.rollback(skill, toRestore.versionId),
              (next) =>
                `${next.contract.version_id} is current again. Rovo and other agents run it from now on.`,
            )
          }
          onClose={() => setToRestore(undefined)}
        >
          Rovo and other agents run {toRestore.versionId} from now on. It passed its test on{' '}
          {dateTime.format(new Date(toRestore.test.testedAt))}, so it needs no new test. Runs that
          already started finish on {current.version_id}.
        </ConfirmDialog>
      )}
    </div>
  );
}
