import { requestRemote } from '@forge/bridge';
import { createORPCClient } from '@orpc/client';
import { RPCLink } from '@orpc/client/fetch';
import type { ContractRouterClient } from '@orpc/contract';
import type { forgeCaptureContract } from '@taughtly/contracts';

/** Key of the remote in manifest.yml. Forge adds the token that proves who is calling. */
const REMOTE = 'taughtly-api';

export const capture: ContractRouterClient<typeof forgeCaptureContract> = createORPCClient(
  new RPCLink({
    // The host is only a placeholder: Forge sends the path to the remote's own address.
    url: 'https://remote.invalid/capture/forge',
    fetch: async (request) =>
      requestRemote(REMOTE, {
        path: new URL(request.url).pathname,
        method: request.method,
        headers: { 'content-type': 'application/json' },
        body: await request.text(),
      }) as Promise<Response>,
  }),
);
