import { createORPCClient, ORPCError } from '@orpc/client';
import { RPCLink } from '@orpc/client/fetch';
import type { ContractRouterClient } from '@orpc/contract';
import type { Connection, recorderContract } from '@taughtly/contracts';

export const API_URL: string = import.meta.env.WXT_API_URL || 'http://localhost:8788';

export type StoredConnection = Connection & { token: string };

export function recorderApi(token?: string): ContractRouterClient<typeof recorderContract> {
  return createORPCClient(
    new RPCLink({
      url: `${API_URL}/capture/recorder`,
      headers: token ? { authorization: `Bearer ${token}` } : {},
      fetch: (request, init) =>
        fetch(request, { ...init, credentials: 'omit', signal: AbortSignal.timeout(20_000) }),
    }),
  );
}

export function apiErrorCode(error: unknown): string {
  return error instanceof ORPCError ? String(error.code) : 'UNREACHABLE';
}

/** "Chrome on macOS". Enough to recognise a device in Jira, and nothing more. */
export function deviceName(): string {
  const agent = navigator.userAgent;
  const browser = agent.includes('Edg/') ? 'Edge' : 'Chrome';
  const system = agent.includes('Mac OS X')
    ? 'macOS'
    : agent.includes('Windows')
      ? 'Windows'
      : agent.includes('CrOS')
        ? 'ChromeOS'
        : 'Linux';
  return `${browser} on ${system}`;
}
