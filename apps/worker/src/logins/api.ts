import { D1SqlDatabase } from '@taughtly/adapters/cloudflare';
import { verifyForgeInvocation } from '@taughtly/adapters/forge';
import { SqlLoginStore } from '@taughtly/adapters/sql';
import { saveLoginRequestSchema } from '@taughtly/contracts';
import { loginRefSchema } from '@taughtly/skill-schema';

/**
 * Stored logins for sites behind a sign-in (ADR 0018). Only the Forge app calls this, and only after
 * it checked on its server that the person is a Jira site admin. Answers never carry a username or
 * password, and nothing here logs a request body.
 */
const MAX_BODY_BYTES = 8 * 1024;

export async function handleLogins(request: Request, env: Env): Promise<Response> {
  const identity = await verifyForgeInvocation(request.headers.get('authorization'), {
    appId: env.FORGE_APP_ID,
    developmentJwks: env.DEVELOPMENT_JWKS,
  });
  if (!identity) return answer(401, { ok: false, error: 'A valid Forge token is required.' });
  if (!env.LOGIN_KEY) {
    return answer(503, { ok: false, error: 'Stored logins are not set up on this runtime.' });
  }
  const store = new SqlLoginStore(new D1SqlDatabase(env.DB), env.LOGIN_KEY);
  const tenant = identity.tenantId;
  const { pathname } = new URL(request.url);

  if (pathname === '/v1/logins' && request.method === 'GET') {
    return answer(200, { ok: true, logins: await store.list(tenant) });
  }
  if (pathname === '/v1/logins' && request.method === 'POST') {
    const text = await request.text();
    let body: unknown;
    try {
      body = text.length <= MAX_BODY_BYTES ? JSON.parse(text) : undefined;
    } catch {
      // Left undefined, so validation refuses it.
    }
    const parsed = saveLoginRequestSchema.safeParse(body);
    if (!parsed.success) {
      // Only the names of the wrong fields, never their values.
      const fields = [...new Set(parsed.error.issues.map((issue) => issue.path.join('.')))];
      return answer(400, {
        ok: false,
        error: `Check these fields: ${fields.join(', ') || 'body'}.`,
      });
    }
    const { origin, username, password, actor_account_id } = parsed.data;
    const login = await store.save(tenant, origin, { username, password }, actor_account_id);
    console.log(JSON.stringify({ event: 'login_saved', login_ref: login.login_ref }));
    return answer(200, { ok: true, login });
  }
  const ref = /^\/v1\/logins\/([^/]+)$/.exec(pathname)?.[1] ?? '';
  if (request.method === 'DELETE' && loginRefSchema.safeParse(ref).success) {
    const removed = await store.remove(tenant, ref);
    console.log(JSON.stringify({ event: 'login_deleted', login_ref: ref, removed }));
    return answer(
      removed ? 200 : 404,
      removed ? { ok: true } : { ok: false, error: 'No such login.' },
    );
  }
  return answer(404, { ok: false, error: 'No such endpoint.' });
}

function answer(status: number, body: unknown): Response {
  return Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
}
