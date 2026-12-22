import { rovo } from '@forge/bridge';
import { Add01Icon } from '@hugeicons/core-free-icons';
import type { AgentCall, CheckSchedule } from '@taughtly/contracts';
import { Icon } from '@taughtly/shared-ui';
import type { RegisteredSkill } from '@taughtly/skill-schema';
import { useCallback, useEffect, useState } from 'react';
import type { ChangeView } from '../src/registry/runs.js';
import { messageOf, registry, schedules } from './api.js';
import { Button, ConfirmDialog, Message } from './components.js';
import { AgentCallTable, EmptyLibrary, LibrarySkeleton, SkillTable } from './library.js';
import { fromRecording } from './recorded-draft.js';
import { type OpenedRecording, Recorder } from './recorder.js';
import { RecordingProblems } from './recording-checks.js';
import { ChangeApproval, RunPanel } from './run-panel.js';
import { ScheduleForm, ScheduleTable } from './schedules.js';
import { SiteLogins } from './site-logins.js';
import { SkillForm } from './skill-form.js';
import { SkillVersions } from './skill-versions.js';

interface Library {
  accountId: string;
  skills: RegisteredSkill[];
}

export function App() {
  const [open, setOpen] = useState<RegisteredSkill>();
  /** Set when the run panel tests a published skill's next version. */
  const [testNext, setTestNext] = useState(false);
  /** The skill whose versions are shown, if any. Run and test panels return there. */
  const [detail, setDetail] = useState<RegisteredSkill>();
  const [editing, setEditing] = useState<RegisteredSkill>();
  const [examples, setExamples] = useState<Record<string, string>>({});
  const [view, setView] = useState<'library' | 'create' | 'recorder' | 'logins'>('library');
  const [opened, setOpened] = useState<OpenedRecording>();
  const [library, setLibrary] = useState<Library>();
  const [calls, setCalls] = useState<AgentCall[]>([]);
  const [changes, setChanges] = useState<ChangeView[]>([]);
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [checks, setChecks] = useState<CheckSchedule[]>([]);
  const [scheduling, setScheduling] = useState<RegisteredSkill>();
  const [error, setError] = useState<{ title: string; message: string }>();
  const [notice, setNotice] = useState('');
  const [rovoEnabled, setRovoEnabled] = useState(false);
  const [toDelete, setToDelete] = useState<RegisteredSkill>();
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setError(undefined);
    const [skills, agentCalls, ownChecks, waiting] = await Promise.allSettled([
      registry.list(),
      registry.agentCalls(),
      schedules.list(),
      registry.changes(),
    ]);
    if (waiting.status === 'fulfilled') setChanges(waiting.value);
    if (skills.status === 'fulfilled') setLibrary(skills.value);
    else setError({ title: 'Your skills didn’t load', message: messageOf(skills.reason) });
    // The activity list is secondary, so the library stays usable without it.
    if (agentCalls.status === 'fulfilled') setCalls(agentCalls.value);
    if (ownChecks.status === 'fulfilled') setChecks(ownChecks.value);
  }, []);

  useEffect(() => {
    void load();
    rovo.isEnabled().then(setRovoEnabled, () => setRovoEnabled(false));
  }, [load]);

  function askRovo(prompt: string) {
    rovo
      .open({ type: 'forge', agentName: 'Taughtly', agentKey: 'taughtly-agent', prompt })
      .catch(() =>
        setError({ title: 'Rovo didn’t open', message: 'Open Rovo chat and choose Taughtly.' }),
      );
  }

  async function confirmDelete(skill: RegisteredSkill) {
    setDeleting(true);
    try {
      await registry.remove(skill);
      setNotice(`Deleted “${skill.contract.title}”.`);
      await load();
    } catch (failure) {
      setError({ title: 'The skill wasn’t deleted', message: messageOf(failure) });
    } finally {
      setDeleting(false);
      setToDelete(undefined);
    }
  }

  function openForm() {
    setNotice('');
    setOpened(undefined);
    setView('create');
  }

  /** The latest stored record, since a test or a publish changes its revision. */
  async function fresh(skill: RegisteredSkill): Promise<RegisteredSkill> {
    const { skills } = await registry.list();
    return skills.find(({ contract }) => contract.skill_id === skill.contract.skill_id) ?? skill;
  }

  if (editing) {
    return (
      <main className="p-6">
        <SkillForm
          editing={editing}
          onCancel={() => setEditing(undefined)}
          onSaved={(skill) => {
            // A change only counts once it is tested, so go straight there.
            setEditing(undefined);
            setTestNext(skill.status === 'published');
            setOpen(skill);
          }}
        />
      </main>
    );
  }

  if (view === 'create') {
    // Someone who opened a recording goes back to their recordings.
    const leave = () => setView(opened ? 'recorder' : 'library');
    if (opened?.compiled.status === 'needs_answers') {
      return (
        <main className="p-6">
          <RecordingProblems
            recording={opened.recording}
            questions={opened.compiled.questions}
            onBack={leave}
          />
        </main>
      );
    }
    return (
      <main className="p-6">
        <SkillForm
          recorded={opened && fromRecording(opened.recording, opened.compiled)}
          onCancel={leave}
          onSaved={(skill, recordedExamples) => {
            // A draft is only useful once it is tested, so go straight there.
            setView('library');
            setExamples(recordedExamples);
            setOpen(skill);
          }}
        />
      </main>
    );
  }

  if (scheduling) {
    return (
      <main className="p-6">
        <ScheduleForm
          skill={scheduling}
          onClose={() => setScheduling(undefined)}
          onSaved={(schedule) => {
            setScheduling(undefined);
            setNotice(
              `Scheduled “${schedule.skillName}” for ${schedule.issueKey}. Results arrive as comments from you.`,
            );
            void load();
          }}
        />
      </main>
    );
  }

  if (open) {
    const close = async () => {
      setOpen(undefined);
      setTestNext(false);
      setExamples({});
      // Back to the versions page it came from, showing what the test or publish changed.
      if (detail) setDetail(await fresh(detail).catch(() => detail));
      void load();
    };
    return (
      <main className="p-6">
        <RunPanel
          key={`${open.contract.skill_id}-${testNext}`}
          skill={open}
          testNext={testNext}
          backLabel={detail ? open.contract.title : 'Skill library'}
          examples={examples}
          onClose={() => void close()}
          onPublish={async () => {
            // The test changed the record, so publish the revision that holds its result.
            const published = await registry.publish(await fresh(open));
            setNotice(
              testNext
                ? `Published ${published.contract.version_id} of “${published.contract.title}”. Rovo runs it from now on.`
                : `Published “${published.contract.title}”. Rovo can run it now.`,
            );
            await close();
          }}
        />
      </main>
    );
  }

  if (detail && library) {
    return (
      <main className="p-6">
        <SkillVersions
          key={`${detail.contract.skill_id}-${detail.revision}`}
          skill={detail}
          accountId={library.accountId}
          onBack={() => {
            setDetail(undefined);
            void load();
          }}
          onEdit={async (skill) => setEditing(await fresh(skill).catch(() => skill))}
          onTestNext={async (skill) => {
            setTestNext(true);
            setOpen(await fresh(skill).catch(() => skill));
          }}
          onRun={(skill) => {
            setTestNext(false);
            setOpen(skill);
          }}
        />
      </main>
    );
  }

  if (view === 'logins') return <SiteLogins onBack={() => setView('library')} />;

  if (view === 'recorder') {
    return (
      <Recorder
        onBack={() => setView('library')}
        onOpen={(recording) => {
          setNotice('');
          setOpened(recording);
          setView('create');
        }}
      />
    );
  }

  const isEmpty = library?.skills.length === 0;
  const published = library?.skills.find(({ status }) => status === 'published');
  return (
    <main className="mx-auto max-w-6xl p-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl leading-7">Skill library</h1>
          <p className="mt-2 text-subtle">Your drafts and the skills published on this site.</p>
        </div>
        <div className="flex gap-2">
          <Button onClick={() => setView('logins')}>Site logins</Button>
          <Button onClick={() => setView('recorder')}>Connect recorder</Button>
          {library && !isEmpty && (
            <Button appearance="primary" onClick={openForm}>
              <Icon icon={Add01Icon} size={16} />
              Create skill
            </Button>
          )}
        </div>
      </header>

      <p role="status" className="mt-4 min-h-5 text-success-ink">
        {notice}
      </p>
      {error && (
        <div className="mt-2 mb-4">
          <Message title={error.title} action={<Button onClick={() => void load()}>Reload</Button>}>
            {error.message}
          </Message>
        </div>
      )}

      {changes.some((change) => isWaiting(change, dismissed)) && (
        <section className="mt-2 mb-8" aria-labelledby="waiting-title">
          <h2 id="waiting-title" className="text-base leading-5">
            Waiting for your approval
          </h2>
          <p className="mt-1 mb-3 text-subtle">
            Changes that you or Rovo asked for. Only you can approve them, here.
          </p>
          <div className="space-y-4">
            {changes
              .filter((change) => isWaiting(change, dismissed))
              .map((change) =>
                change.skill ? (
                  <ChangeApproval
                    key={change.changeId}
                    change={change}
                    skill={change.skill}
                    schema={change.skill.contract.output_schema}
                    onDismiss={() => setDismissed((current) => [...current, change.changeId])}
                  />
                ) : null,
              )}
          </div>
        </section>
      )}

      <div className="mt-2">
        {!library && !error && <LibrarySkeleton />}
        {library && isEmpty && <EmptyLibrary onCreate={openForm} />}
        {rovoEnabled && published && (
          <p className="mb-3 break-words text-subtle">
            To use a published skill in Rovo, first choose the <strong>Taughtly</strong> agent at
            the top of the chat. Then ask, for example: Run the skill “{published.contract.title}”.
          </p>
        )}
        {library && !isEmpty && (
          <SkillTable
            {...library}
            rovoEnabled={rovoEnabled}
            onTry={({ contract }) => askRovo(`Run the skill “${contract.title}”.`)}
            onRun={(skill) => {
              setNotice('');
              setOpen(skill);
            }}
            onSchedule={(skill) => {
              setNotice('');
              setScheduling(skill);
            }}
            onOpen={(skill) => {
              setNotice('');
              setDetail(skill);
            }}
            onDelete={setToDelete}
          />
        )}
      </div>

      {checks.length > 0 && (
        <section className="mt-10">
          <h2 className="text-base leading-5">Your scheduled checks</h2>
          <p className="mt-1 mb-3 text-subtle">
            Each one runs as you and adds its verified result to the work item. Only you can see and
            change them.
          </p>
          <ScheduleTable
            items={checks}
            onChanged={(message) => {
              setNotice(message);
              void load();
            }}
            onError={(message) => setError({ title: 'The check didn’t change', message })}
          />
        </section>
      )}

      {calls.length > 0 && (
        <section className="mt-10">
          <h2 className="text-base leading-5">Recent agent calls</h2>
          <p className="mt-1 mb-3 text-subtle">
            What Rovo and other agents asked Taughtly on your behalf in the last 30 days. Only you
            can see this.
          </p>
          <AgentCallTable calls={calls} />
        </section>
      )}

      {toDelete && (
        <ConfirmDialog
          title={`Delete “${toDelete.contract.title}”?`}
          confirmLabel={deleting ? 'Deleting…' : 'Delete'}
          busy={deleting}
          onConfirm={() => void confirmDelete(toDelete)}
          onClose={() => setToDelete(undefined)}
        >
          Agents will stop finding this skill right away. You can’t undo this.
        </ConfirmDialog>
      )}
    </main>
  );
}

/** A change still waiting for its approval, and not put aside on this visit. */
const isWaiting = (change: ChangeView, dismissed: string[]) =>
  change.status === 'pending' &&
  !change.expired &&
  change.skill !== null &&
  !dismissed.includes(change.changeId);
