import Resolver from '@forge/resolver';
import type { Health } from '@skillforge/contracts';

const resolver = new Resolver();

resolver.define('health', (): Health => ({ service: 'forge', status: 'ok' }));

export const handler = resolver.getDefinitions();
