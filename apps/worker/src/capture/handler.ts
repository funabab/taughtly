import { implement, ORPCError } from '@orpc/server';
import { BodyLimitPlugin, RPCHandler } from '@orpc/server/fetch';
import { CORSPlugin } from '@orpc/server/plugins';
import { type ForgeCaller, verifyForgeCaller } from '@taughtly/adapters/forge';
import { CAPTURE_LIMITS, forgeCaptureContract, recorderContract } from '@taughtly/contracts';
import { containsSecret } from '@taughtly/shared-utils';
import type { JWTVerifyGetKey } from 'jose';
import { CaptureStore, type Session } from './store.js';

export interface CaptureEnv {
  CAPTURE_DB: D1Database;
  PAIRING_LIMITER: RateLimit;
  FORGE_APP_ID: string;
}

const PREFIX = '/capture/';
const EXTENSION_ORIGIN = /^chrome-extension:\/\/[a-p]{32}$/;
/**
 * `requestRemote` is sent by the Jira page around the app, or by Forge's own CDN frame. The token,
 * not the origin, is what proves the caller.
 */
export const FORGE_UI_ORIGIN =
  /^https:\/\/([a-z0-9-]+\.atlassian\.net|[a-z0-9.-]+\.cdn\.prod\.atlassian-dev\.net)$/;

const forge = implement(forgeCaptureContract).$context<{
  store: CaptureStore;
  caller: ForgeCaller | null;
}>();

const asCaller = forge.middleware(({ context, next }) => {
  if (!context.caller) throw new ORPCError('UNAUTHORIZED');
  return next({ context: { caller: context.caller } });
});

const forgeRouter = forge.router({
  pairing: {
    create: forge.pairing.create
      .use(asCaller)
      .handler(({ context }) => context.store.createCode(context.caller)),
    list: forge.pairing.list
      .use(asCaller)
      .handler(({ context }) => context.store.listPairings(context.caller)),
    revoke: forge.pairing.revoke.use(asCaller).handler(async ({ context, input, errors }) => {
      if (!(await context.store.revokePairing(context.caller, input.pairingId))) {
        throw errors.NOT_FOUND();
      }
      return { revoked: true };
    }),
  },
  capture: {
    list: forge.capture.list
      .use(asCaller)
      .handler(({ context }) => context.store.listCaptures(context.caller)),
    get: forge.capture.get.use(asCaller).handler(async ({ context, input, errors }) => {
      const capture = await context.store.getCapture(context.caller, input.captureId);
      if (!capture) throw errors.NOT_FOUND();
      return capture;
    }),
    delete: forge.capture.delete.use(asCaller).handler(async ({ context, input, errors }) => {
      if (!(await context.store.deleteCapture(context.caller, input.captureId))) {
        throw errors.NOT_FOUND();
      }
      return { deleted: true };
    }),
  },
});

const recorder = implement(recorderContract).$context<{
  store: CaptureStore;
  limiter: RateLimit;
  clientAddress: string;
  extensionOrigin: string | null;
  token: string | null;
}>();

const asSession = recorder.middleware(async ({ context, next }) => {
  const session: Session | null =
    context.token && context.extensionOrigin
      ? await context.store.authenticate(context.token, context.extensionOrigin)
      : null;
  if (!session) throw new ORPCError('UNAUTHORIZED');
  return next({ context: { session } });
});

const recorderRouter = recorder.router({
  pair: recorder.pair.handler(async ({ context, input, errors }) => {
    if (!context.extensionOrigin) throw errors.FORBIDDEN();
    const { success } = await context.limiter.limit({ key: `pair:${context.clientAddress}` });
    if (!success) throw errors.TOO_MANY_REQUESTS();
    const connection = await context.store.pair(input.code, input.device, context.extensionOrigin);
    if (!connection) throw errors.INVALID_CODE();
    return connection;
  }),
  connection: recorder.connection.use(asSession).handler(({ context: { session } }) => ({
    pairingId: session.pairingId,
    site: session.site,
    expiresAt: session.expiresAt,
  })),
  disconnect: recorder.disconnect.use(asSession).handler(async ({ context }) => {
    await context.store.revokePairing(context.session, context.session.pairingId);
    return { revoked: true };
  }),
  submit: recorder.submit.use(asSession).handler(async ({ context, input, errors }) => {
    // The recorder already redacted this. A hit here means it failed, so refuse to store it.
    if (hasSecret(input)) throw errors.SECRET_FOUND();
    const summary = await context.store.saveCapture(context.session, input);
    if (!summary) throw errors.CONFLICT();
    return summary;
  }),
  delete: recorder.delete.use(asSession).handler(async ({ context, input, errors }) => {
    if (!(await context.store.deleteCapture(context.session, input.captureId))) {
      throw errors.NOT_FOUND();
    }
    return { deleted: true };
  }),
});

function hasSecret(value: unknown): boolean {
  if (typeof value === 'string') return containsSecret(value);
  if (value && typeof value === 'object') return Object.values(value).some(hasSecret);
  return false;
}

const limits = () => new BodyLimitPlugin({ maxBodySize: CAPTURE_LIMITS.bytes });

const forgeHandler = new RPCHandler(forgeRouter, {
  plugins: [
    new CORSPlugin({
      origin: (origin) => (FORGE_UI_ORIGIN.test(origin) ? origin : null),
      allowMethods: ['POST'],
    }),
    limits(),
  ],
});

const recorderHandler = new RPCHandler(recorderRouter, {
  plugins: [
    new CORSPlugin({
      origin: (origin) => (EXTENSION_ORIGIN.test(origin) ? origin : null),
      allowMethods: ['POST'],
    }),
    limits(),
  ],
});

export interface CaptureOptions {
  /** Replaces Atlassian's published keys. Tests only. */
  forgeKeys?: JWTVerifyGetKey;
  now?: () => number;
}

/** Serves `/capture/forge/*` to the Forge UI and `/capture/recorder/*` to the extension. */
export async function handleCapture(
  request: Request,
  env: CaptureEnv,
  options: CaptureOptions = {},
): Promise<Response | null> {
  const { pathname } = new URL(request.url);
  if (!pathname.startsWith(PREFIX)) return null;

  const store = new CaptureStore(env.CAPTURE_DB, options.now);
  const authorization = request.headers.get('authorization');

  if (pathname.startsWith(`${PREFIX}forge/`)) {
    const caller = await verifyForgeCaller(authorization, env.FORGE_APP_ID, options.forgeKeys);
    const { response } = await forgeHandler.handle(request, {
      prefix: `${PREFIX}forge`,
      context: { store, caller },
    });
    return finish(response);
  }

  const origin = request.headers.get('origin');
  const { response } = await recorderHandler.handle(request, {
    prefix: `${PREFIX}recorder`,
    context: {
      store,
      limiter: env.PAIRING_LIMITER,
      clientAddress: request.headers.get('cf-connecting-ip') ?? 'unknown',
      extensionOrigin: origin && EXTENSION_ORIGIN.test(origin) ? origin : null,
      token: authorization?.match(/^Bearer (.+)$/i)?.[1] ?? null,
    },
  });
  return finish(response);
}

function finish(response: Response | undefined): Response {
  const result = response ?? new Response('Not found', { status: 404 });
  result.headers.set('cache-control', 'no-store');
  return result;
}

export function purgeCaptures(env: CaptureEnv): Promise<void> {
  return new CaptureStore(env.CAPTURE_DB).purge();
}
