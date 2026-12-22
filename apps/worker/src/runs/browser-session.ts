import { DurableObject } from 'cloudflare:workers';
import { acquire, connect, limits as providerLimits } from '@cloudflare/playwright';
import { D1SqlDatabase, enforceReadOnly, PlaywrightSkillPage } from '@taughtly/adapters/cloudflare';
import { BrowserBudget, SqlLoginStore } from '@taughtly/adapters/sql';
import type { RunErrorCode, RunRef, RunResult } from '@taughtly/contracts';
import { runSkill, SkillRunError, type SubmitMode } from '@taughtly/execution-engine';
import type { FieldValues, SkillContract } from '@taughtly/skill-schema';

/** Hard cap on one run's browser time. A typical lookup needs a few seconds. */
export const MAX_SESSION_MS = 45_000;
/** The provider closes an abandoned browser after this long without a command. */
const IDLE_MS = 15_000;

/**
 * `proof`: a JPEG of the page as the skill left it, when it could be taken (ADR 0011). `proofBefore`:
 * the page just before a change was submitted (ADR 0016).
 */
export type SkillSessionResult =
  | { kind: 'verified'; result: RunResult; proof?: Uint8Array; proofBefore?: Uint8Array }
  | {
      kind: 'failed';
      code: RunErrorCode;
      message: string;
      proof?: Uint8Array;
      proofBefore?: Uint8Array;
    }
  /** No browser was opened. */
  | { kind: 'later'; afterMs: number };

const ALLOWANCE_USED: SkillSessionResult = {
  kind: 'failed',
  code: 'BROWSER_ALLOWANCE_USED',
  message: "Today's cloud browser allowance is used up. Try again after 00:00 UTC.",
};

interface OpenSession {
  usageId: string;
  providerId?: string;
}

/**
 * Owns the one browser a run may have. It is a Durable Object because a Free plan Worker call gets
 * 10 ms of CPU, and because the alarm still closes the browser if this code crashes.
 */
export class BrowserSession extends DurableObject<Env> {
  readonly #budget = new BrowserBudget(
    new D1SqlDatabase(this.env.DB),
    this.env.BROWSER_DAILY_CAP_SECONDS * 1000,
  );

  async runSkill(
    ref: RunRef,
    skill: SkillContract,
    inputs: FieldValues,
    submit: SubmitMode = 'read',
  ): Promise<SkillSessionResult> {
    // A crashed earlier attempt may have left its browser open.
    await this.#close('replaced');

    const session: OpenSession = { usageId: crypto.randomUUID() };
    if (!(await this.#budget.reserve(session.usageId, ref, MAX_SESSION_MS))) return ALLOWANCE_USED;
    await this.ctx.storage.put('session', session);
    await this.ctx.storage.setAlarm(Date.now() + MAX_SESSION_MS + 5_000);

    let reason = 'finished';
    try {
      const unavailable = await this.#checkProvider();
      if (unavailable) return unavailable;
      const { sessionId } = await acquire(this.env.BROWSER, {
        keep_alive: IDLE_MS,
        recording: false,
        guardrails: { allowedDomains: skill.allowed_origins.map((o) => new URL(o).hostname) },
      });
      session.providerId = sessionId;
      await this.ctx.storage.put('session', session);
      await this.#budget.opened(session.usageId, sessionId);

      const { result, proof, before } = await withTimeout(
        this.#execute(sessionId, ref, skill, inputs, submit),
        MAX_SESSION_MS - 5_000,
      );
      return {
        kind: 'verified',
        result,
        ...(proof ? { proof } : {}),
        ...(before ? { proofBefore: before } : {}),
      };
    } catch (error) {
      const failure = classify(error);
      reason = failure.kind === 'failed' ? failure.code : failure.kind;
      if (failure.kind !== 'failed' || !(error instanceof ProofOfFailure)) return failure;
      return {
        ...failure,
        ...(error.proof ? { proof: error.proof } : {}),
        ...(error.before ? { proofBefore: error.before } : {}),
      };
    } finally {
      // The result stands even if closing fails: the alarm stays set and closes the browser.
      await this.#close(reason, session.usageId).catch((error) =>
        console.error(JSON.stringify({ event: 'close_failed', text: String(error).slice(0, 300) })),
      );
    }
  }

  /** Runs only if the session outlived its cap, for example after a crash. */
  override async alarm(): Promise<void> {
    await this.#close('alarm');
  }

  /** Deletes what an old run may have left here. Its browser closed long ago. */
  async forget(): Promise<void> {
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  async #execute(
    sessionId: string,
    ref: RunRef,
    skill: SkillContract,
    inputs: FieldValues,
    submit: SubmitMode,
  ) {
    const browser = await connect(this.env.BROWSER, sessionId);
    try {
      const context = await browser.newContext({ acceptDownloads: false, serviceWorkers: 'block' });
      const gate = await enforceReadOnly(context, skill);
      const page = new PlaywrightSkillPage(await context.newPage(), gate);
      const key = this.env.LOGIN_KEY;
      // Decrypted only here, inside the run, when the skill reaches its sign-in step (ADR 0018).
      const openLogin = key
        ? (loginRef: string, origin: string) =>
            new SqlLoginStore(new D1SqlDatabase(this.env.DB), key).open(
              ref.tenantId,
              loginRef,
              origin,
            )
        : undefined;
      let before: Uint8Array | null = null;
      let result: RunResult;
      try {
        result = await runSkill(skill, inputs, page, {
          submit,
          ...(openLogin ? { openLogin } : {}),
          beforeSubmit: async () => {
            before = await page.proof(skill.allowed_origins);
          },
        });
      } catch (error) {
        // A failed test is easier to understand with the page it failed on.
        if (!(error instanceof SkillRunError)) {
          // Browser errors can quote the page or a field, so any login text is removed first.
          const text = error instanceof Error ? `${error.name} ${error.message}` : String(error);
          throw new Error(page.scrub(text));
        }
        throw new ProofOfFailure(error, await page.proof(skill.allowed_origins), before);
      }
      return { result, proof: await page.proof(skill.allowed_origins), before };
    } finally {
      // Only disconnects. #close ends the provider session.
      await browser.close().catch(() => {});
    }
  }

  async #checkProvider(): Promise<SkillSessionResult | null> {
    const limits = await providerLimits(this.env.BROWSER);
    const usedMs = (limits.usedBrowserTimeSeconds ?? 0) * 1000;
    if (usedMs + MAX_SESSION_MS > this.env.BROWSER_DAILY_CAP_SECONDS * 1000) return ALLOWANCE_USED;
    // The local simulator leaves activeSessions out.
    if ((limits.activeSessions?.length ?? 0) >= limits.maxConcurrentSessions) {
      return { kind: 'later', afterMs: 20_000 };
    }
    if (limits.allowedBrowserAcquisitions < 1) {
      return {
        kind: 'later',
        afterMs: Math.max(limits.timeUntilNextAllowedBrowserAcquisition, 1000),
      };
    }
    return null;
  }

  /** With `usageId`, does nothing once a newer attempt has replaced that session. */
  async #close(reason: string, usageId?: string): Promise<void> {
    const session = await this.ctx.storage.get<OpenSession>('session');
    if (!session || (usageId && session.usageId !== usageId)) return;
    if (session.providerId) {
      await closeProviderSession(this.env.BROWSER, session.providerId);
      const durationMs = await this.#budget.closed(session.usageId, reason);
      console.log(JSON.stringify({ event: 'browser_closed', reason, durationMs }));
    } else {
      await this.#budget.cancel(session.usageId);
    }
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }
}

async function closeProviderSession(browser: BrowserRun, sessionId: string): Promise<void> {
  try {
    await browser.closeSession(sessionId);
  } catch (error) {
    // The local simulator has only the HTTP form of this call.
    if (!String(error).includes('does not implement')) throw error;
    await browser.fetch(`http://browser/v1/devtools/browser/${sessionId}`, { method: 'DELETE' });
  }
}

/** Carries the picture of a failed run out of the browser code. */
class ProofOfFailure extends Error {
  readonly failure: SkillRunError;
  readonly proof: Uint8Array | null;
  readonly before: Uint8Array | null;

  constructor(failure: SkillRunError, proof: Uint8Array | null, before: Uint8Array | null) {
    super(failure.message);
    this.failure = failure;
    this.proof = proof;
    this.before = before;
  }
}

function classify(error: unknown): SkillSessionResult {
  if (error instanceof ProofOfFailure) return classify(error.failure);
  if (error instanceof SkillRunError) {
    return { kind: 'failed', code: error.code, message: error.message };
  }
  const text = error instanceof Error ? `${error.name} ${error.message}` : String(error);
  if (/time limit exceeded/i.test(text)) return ALLOWANCE_USED;
  if (/429|rate limit|too many/i.test(text)) return { kind: 'later', afterMs: 20_000 };
  console.error(JSON.stringify({ event: 'browser_error', text: text.slice(0, 300) }));
  return /timeout/i.test(text)
    ? { kind: 'failed', code: 'TIMEOUT', message: 'The site took too long to respond.' }
    : { kind: 'failed', code: 'PROVIDER_UNAVAILABLE', message: 'The cloud browser stopped.' };
}

async function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new SkillRunError('TIMEOUT', 'The run reached its browser time cap.')),
      ms,
    );
  });
  try {
    return await Promise.race([work, limit]);
  } finally {
    clearTimeout(timer);
    work.catch(() => {});
  }
}
