import { implement } from '@orpc/server';
import { systemContract } from '@skillforge/contracts';

const os = implement(systemContract);

export const router = os.router({
  health: os.health.handler(() => ({ service: 'web', status: 'ok' })),
});
