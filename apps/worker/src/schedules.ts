/**
 * Must match a schedule in wrangler.jsonc. Every other schedule recovers runs. It is not in index.ts
 * because the Workers runtime refuses to start when the entry file exports a plain value.
 */
export const PURGE_SCHEDULE = '17 * * * *';
