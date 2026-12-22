import { DurableObject } from 'cloudflare:workers';
import { verifyForgeInvocation } from '@taughtly/adapters/forge';
import { type DraftAnswer, describedSkillSchema } from '@taughtly/contracts';
import { draftFromDescription, type PageRead } from '@taughtly/skill-compiler';
import { originSchema } from '@taughtly/skill-schema';

const MAX_BODY_BYTES = 16 * 1024;
const MAX_PAGE_BYTES = 1024 * 1024;
const PAGE_TIMEOUT_MS = 8_000;
const MAX_REDIRECTS = 3;

/**
 * POST /v1/drafts: reads the page a person described and answers with a draft or with what is
 * missing (ADR 0012). Stores nothing and opens no browser.
 */
export async function handleDrafts(request: Request, env: Env): Promise<Response> {
  const respond = (status: number, body: DraftAnswer) =>
    Response.json(
      { request_id: crypto.randomUUID(), ...body },
      { status, headers: { 'cache-control': 'no-store' } },
    );
  const identity = await verifyForgeInvocation(request.headers.get('authorization'), {
    appId: env.FORGE_APP_ID,
    developmentJwks: env.DEVELOPMENT_JWKS,
  });
  if (!identity) {
    return respond(401, {
      ok: false,
      error: { code: 'UNAUTHENTICATED', message: 'A valid Forge token is required.' },
    });
  }
  if (request.method !== 'POST') {
    return respond(405, { ok: false, error: { code: 'INPUT_INVALID', message: 'Use POST.' } });
  }
  const text = await readBody(request);
  // Reading three pages takes more than the 10 ms of CPU a Free plan Worker call gets.
  return respond(200, await env.DRAFT_MAKER.getByName(identity.tenantId).draft(text));
}

async function readBody(request: Request): Promise<string> {
  if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) return '';
  const text = await request.text();
  return text.length > MAX_BODY_BYTES ? '' : text;
}

export async function makeDraft(text: string, fetcher: typeof fetch = fetch): Promise<DraftAnswer> {
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    // Reported as not valid below.
  }
  const parsed = describedSkillSchema.safeParse(body);
  if (!parsed.success) {
    const problems = parsed.error.issues
      .slice(0, 5)
      .map((issue) => `${issue.path.join('.') || 'body'}: ${issue.message}`);
    return { ok: false, error: { code: 'INPUT_INVALID', message: problems.join('; ') } };
  }
  let origin = '';
  try {
    origin = new URL(parsed.data.page_url).origin;
  } catch {
    // Not a web address. Refused below.
  }
  if (!originSchema.safeParse(origin).success) {
    return {
      ok: true,
      outcome: {
        status: 'needs_answers',
        missing: ['The page must be a public https address, not a local or internal one.'],
        page_shows: { fields: [], results: [] },
      },
    };
  }
  const outcome = await draftFromDescription(parsed.data, (url) => readPage(url, origin, fetcher));
  return { ok: true, outcome };
}

/** GETs one page on `origin` only, without cookies, and follows redirects that stay there. */
export async function readPage(
  url: string,
  origin: string,
  fetcher: typeof fetch = fetch,
): Promise<PageRead> {
  let current = new URL(url);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    if (current.origin !== origin) {
      return { ok: false, reason: 'it sends visitors to another site.' };
    }
    let response: Response;
    try {
      response = await fetcher(current.href, {
        method: 'GET',
        redirect: 'manual',
        headers: { accept: 'text/html', 'user-agent': 'Taughtly page reader' },
        signal: AbortSignal.timeout(PAGE_TIMEOUT_MS),
      });
    } catch {
      return { ok: false, reason: 'the site did not answer in time.' };
    }
    const location = response.headers.get('location');
    if (response.status >= 300 && response.status < 400 && location) {
      await response.body?.cancel();
      current = new URL(location, current);
      continue;
    }
    if (!response.ok) {
      await response.body?.cancel();
      return { ok: false, reason: `the site answered with HTTP ${response.status}.` };
    }
    if (!(response.headers.get('content-type') ?? '').includes('text/html')) {
      await response.body?.cancel();
      return { ok: false, reason: 'the address is not a web page.' };
    }
    return { ok: true, html: await readLimited(response) };
  }
  return { ok: false, reason: 'the site redirects too many times.' };
}

/** Reads at most 1 MB. A longer page is cut off, which only loses what comes after. */
async function readLimited(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return '';
  const decoder = new TextDecoder();
  let html = '';
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    html += decoder.decode(value, { stream: true });
    if (size >= MAX_PAGE_BYTES) {
      await reader.cancel();
      break;
    }
  }
  return html + decoder.decode();
}

/** Runs `makeDraft` with a Durable Object's CPU limit. Keeps no state of its own. */
export class DraftMaker extends DurableObject<Env> {
  draft(text: string): Promise<DraftAnswer> {
    return makeDraft(text);
  }
}
