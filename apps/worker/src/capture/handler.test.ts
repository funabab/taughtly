import { randomUUID } from 'node:crypto';
import { createORPCClient } from '@orpc/client';
import { RPCLink } from '@orpc/client/fetch';
import type { ContractRouterClient } from '@orpc/contract';
import type { CaptureRecording, forgeCaptureContract, recorderContract } from '@taughtly/contracts';
import { generateKeyPair } from 'jose';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { purgeCaptures } from './handler.js';
import { type CaptureHarness, startCaptureHarness } from './testing.js';

const BASE = 'https://api.example';
const EXTENSION = `chrome-extension://${'a'.repeat(32)}`;
const OTHER_EXTENSION = `chrome-extension://${'b'.repeat(32)}`;
const DAY = 24 * 60 * 60 * 1000;

let harness: CaptureHarness;
let address = 0;

beforeAll(async () => {
  harness = await startCaptureHarness();
});
afterAll(() => harness.dispose());
beforeEach(() => {
  harness.setClock(null);
  address++;
});

function forgeWith(token: string): ContractRouterClient<typeof forgeCaptureContract> {
  return createORPCClient(
    new RPCLink({
      url: `${BASE}/capture/forge`,
      headers: { authorization: `Bearer ${token}` },
      fetch: (request) => harness.fetch(request),
    }),
  );
}

async function forgeAs(claims: Parameters<CaptureHarness['signForgeToken']>[0] = {}) {
  return forgeWith(await harness.signForgeToken(claims));
}

function recorderAs(
  token: string | null,
  origin: string | null = EXTENSION,
): ContractRouterClient<typeof recorderContract> {
  return createORPCClient(
    new RPCLink({
      url: `${BASE}/capture/recorder`,
      fetch: (request) => {
        const headers = new Headers(request.headers);
        if (origin) headers.set('origin', origin);
        if (token) headers.set('authorization', `Bearer ${token}`);
        headers.set('cf-connecting-ip', `10.0.0.${address}`);
        return harness.fetch(new Request(request, { headers }));
      },
    }),
  );
}

async function pairAs(claims: Parameters<CaptureHarness['signForgeToken']>[0] = {}) {
  const { code } = await (await forgeAs(claims)).pairing.create();
  return recorderAs(null).pair({ code, device: 'Chrome on macOS' });
}

function recording(overrides: Partial<CaptureRecording> = {}): CaptureRecording {
  const page = { origin: 'https://shop.example', path: '/orders' };
  return {
    schemaVersion: 1,
    recordingId: randomUUID(),
    title: 'Look up an order',
    startedAt: '2026-12-21T10:00:00.000Z',
    endedAt: '2026-12-21T10:01:00.000Z',
    origins: ['https://shop.example'],
    events: [
      { id: randomUUID(), atMs: 0, type: 'navigate', page },
      {
        id: randomUUID(),
        atMs: 900,
        type: 'input',
        page,
        target: { tag: 'input', role: 'textbox', name: 'Order number' },
        value: { state: 'text', text: 'A-1042' },
      },
    ],
    recorder: { version: '0.1.0' },
    ...overrides,
  };
}

const code = (value: string) => expect.objectContaining({ code: value });

describe('Forge identity', () => {
  test('refuses missing, forged, expired and misaddressed tokens', async () => {
    const stranger = await generateKeyPair('RS256');
    const tokens = await Promise.all([
      'not-a-token',
      harness.signForgeToken({ key: stranger.privateKey }),
      harness.signForgeToken({ expiresAt: '-1m' }),
      harness.signForgeToken({ audience: 'ari:cloud:ecosystem::app/other' }),
      harness.signForgeToken({ appId: 'ari:cloud:ecosystem::app/other' }),
      harness.signForgeToken({ issuer: 'someone-else' }),
      harness.signForgeToken({ user: '' }),
    ]);
    for (const token of tokens) {
      await expect(forgeWith(token).pairing.create()).rejects.toEqual(code('UNAUTHORIZED'));
      await expect(forgeWith(token).capture.list()).rejects.toEqual(code('UNAUTHORIZED'));
    }
  });
});

describe('pairing', () => {
  test('a code pairs once and only once', async () => {
    const { code: pairingCode } = await (await forgeAs()).pairing.create();
    const attempts = await Promise.allSettled(
      [1, 2, 3].map(() => recorderAs(null).pair({ code: pairingCode, device: 'Chrome' })),
    );
    expect(attempts.filter((attempt) => attempt.status === 'fulfilled')).toHaveLength(1);
  });

  test('a code expires after five minutes, and a newer code replaces it', async () => {
    const forge = await forgeAs();
    const old = await forge.pairing.create();
    const fresh = await forge.pairing.create();
    const pair = (value: string) => recorderAs(null).pair({ code: value, device: 'Chrome' });
    await expect(pair(old.code)).rejects.toEqual(code('INVALID_CODE'));
    harness.setClock(Date.now() + 5 * 60_000 + 1000);
    await expect(pair(fresh.code)).rejects.toEqual(code('INVALID_CODE'));
  });

  test('guessing is rate limited', async () => {
    const guesses = [];
    for (let i = 0; i < 11; i++) {
      guesses.push(
        await recorderAs(null)
          .pair({ code: 'ZZZZZZZZ', device: 'Chrome' })
          .catch((error) => error.code),
      );
    }
    expect(guesses.at(0)).toBe('INVALID_CODE');
    expect(guesses.at(-1)).toBe('TOO_MANY_REQUESTS');
  });

  test('only an extension can pair, and its token works only from that extension', async () => {
    const { code: pairingCode } = await (await forgeAs()).pairing.create();
    for (const origin of [null, 'https://evil.example']) {
      await expect(
        recorderAs(null, origin).pair({ code: pairingCode, device: 'Chrome' }),
      ).rejects.toEqual(code('FORBIDDEN'));
    }
    const { token } = await recorderAs(null).pair({ code: pairingCode, device: 'Chrome' });
    expect(await recorderAs(token).connection()).toMatchObject({ site: 'demo.example' });
    for (const origin of [null, OTHER_EXTENSION, 'https://evil.example']) {
      await expect(recorderAs(token, origin).connection()).rejects.toEqual(code('UNAUTHORIZED'));
    }
  });

  test('stops working when revoked from Jira, disconnected or 24 hours old', async () => {
    const forge = await forgeAs({ user: 'user-revoke' });
    const first = await pairAs({ user: 'user-revoke' });
    expect(await forge.pairing.list()).toMatchObject([{ device: 'Chrome on macOS' }]);
    await forge.pairing.revoke({ pairingId: first.pairingId });
    expect(await forge.pairing.list()).toEqual([]);

    const second = await pairAs({ user: 'user-revoke' });
    await recorderAs(second.token).disconnect();

    const third = await pairAs({ user: 'user-revoke' });
    harness.setClock(Date.now() + DAY + 1000);

    for (const { token } of [first, second, third]) {
      await expect(recorderAs(token).submit(recording())).rejects.toEqual(code('UNAUTHORIZED'));
    }
  });

  test('stores hashes, never the code or token', async () => {
    const { code: pairingCode } = await (await forgeAs()).pairing.create();
    const { token } = await recorderAs(null).pair({ code: pairingCode, device: 'Chrome' });
    const { results } = await harness.env.CAPTURE_DB.prepare('SELECT * FROM pairings').all();
    const dump = JSON.stringify(results);
    expect(dump).not.toContain(pairingCode);
    expect(dump).not.toContain(token);
  });
});

describe('captures', () => {
  test('stores a reviewed recording for its owner, and sending it twice is safe', async () => {
    const { token } = await pairAs({ user: 'user-owner' });
    const sent = recording();
    const first = await recorderAs(token).submit(sent);
    expect(await recorderAs(token).submit(sent)).toEqual(first);
    await expect(recorderAs(token).submit({ ...sent, title: 'Something else' })).rejects.toEqual(
      code('CONFLICT'),
    );

    const forge = await forgeAs({ user: 'user-owner' });
    expect(await forge.capture.list()).toEqual([first]);
    const { recording: stored } = await forge.capture.get({ captureId: first.captureId });
    expect(stored).toEqual(sent);
  });

  test('another person or installation cannot see or delete a capture', async () => {
    const { token, pairingId } = await pairAs({ user: 'user-private' });
    const { captureId } = await recorderAs(token).submit(recording());
    for (const claims of [
      { user: 'someone-else' },
      { user: 'user-private', installation: 'installation-b' },
    ]) {
      const other = await forgeAs(claims);
      expect(await other.capture.list()).toEqual([]);
      await expect(other.capture.get({ captureId })).rejects.toEqual(code('NOT_FOUND'));
      await expect(other.capture.delete({ captureId })).rejects.toEqual(code('NOT_FOUND'));
      await expect(other.pairing.revoke({ pairingId })).rejects.toEqual(code('NOT_FOUND'));
      const { token: otherToken } = await pairAs(claims);
      await expect(recorderAs(otherToken).delete({ captureId })).rejects.toEqual(code('NOT_FOUND'));
    }
    await recorderAs(token).delete({ captureId });
    expect(await (await forgeAs({ user: 'user-private' })).capture.list()).toEqual([]);
  });

  test('refuses a recording that still holds a secret or an unapproved site', async () => {
    const { token } = await pairAs({ user: 'user-secret' });
    const leaky = recording();
    leaky.goal = `Use ${['ghp', 'a1B2c3D4e5F6g7H8i9J0k1L2'].join('_')} to sign in`;
    await expect(recorderAs(token).submit(leaky)).rejects.toEqual(code('SECRET_FOUND'));
    await expect(
      recorderAs(token).submit(recording({ origins: ['https://other.example'] })),
    ).rejects.toEqual(code('BAD_REQUEST'));
    expect(await (await forgeAs({ user: 'user-secret' })).capture.list()).toEqual([]);
  });

  test('refuses an oversized body', async () => {
    const { token } = await pairAs();
    await expect(
      recorderAs(token).submit(recording({ goal: 'x'.repeat(600 * 1024) })),
    ).rejects.toEqual(code('PAYLOAD_TOO_LARGE'));
  });

  test('expires after seven days and is then deleted', async () => {
    const { token } = await pairAs({ user: 'user-expiry' });
    const eightDaysAgo = Date.now() - 8 * DAY;
    const { captureId } = await recorderAs(token).submit(recording());
    await harness.env.CAPTURE_DB.prepare('UPDATE captures SET expires_at = ? WHERE id = ?')
      .bind(eightDaysAgo + 7 * DAY, captureId)
      .run();
    const forge = await forgeAs({ user: 'user-expiry' });
    await expect(forge.capture.get({ captureId })).rejects.toEqual(code('NOT_FOUND'));
    await purgeCaptures(harness.env);
    const row = await harness.env.CAPTURE_DB.prepare('SELECT id FROM captures WHERE id = ?')
      .bind(captureId)
      .first();
    expect(row).toBeNull();
  });
});

test('answers cross-origin preflight only for the extension and the Forge UI', async () => {
  const preflight = async (path: string, origin: string) =>
    (
      await harness.fetch(
        new Request(`${BASE}/capture/${path}`, {
          method: 'OPTIONS',
          headers: { origin, 'access-control-request-method': 'POST' },
        }),
      )
    ).headers.get('access-control-allow-origin');
  const forgeUi = 'https://abc123.cdn.prod.atlassian-dev.net';
  expect(await preflight('recorder/submit', EXTENSION)).toBe(EXTENSION);
  expect(await preflight('recorder/submit', 'https://evil.example')).toBeNull();
  const jira = 'https://acme.atlassian.net';
  expect(await preflight('forge/capture/list', forgeUi)).toBe(forgeUi);
  expect(await preflight('forge/capture/list', jira)).toBe(jira);
  for (const origin of ['https://evil.example', 'https://acme.atlassian.net.evil.example']) {
    expect(await preflight('forge/capture/list', origin)).toBeNull();
  }
});
