import { implement } from '@orpc/server';
import { systemContract } from '@taughtly/contracts';

const os = implement(systemContract);

export const router = os.router({
  health: os.health.handler(() => ({ service: 'web', status: 'ok' })),
});
