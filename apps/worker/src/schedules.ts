/**
 * Must match a schedule in wrangler.jsonc. Every other schedule recovers runs. It is not in index.ts
 * because `wrangler dev` does not start when the entry file exports a plain value.
 */
export const PURGE_SCHEDULE = '17 * * * *';
