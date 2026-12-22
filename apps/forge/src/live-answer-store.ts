import { kvs } from '@forge/kvs';
import type { LiveAnswerRecord, LiveAnswerStore, MacroPlace } from './live-answers.js';

/** A page that nobody refreshes for 90 days shows "no answer yet" again. */
const KEEP_90_DAYS = { ttl: { unit: 'DAYS', value: 90 } } as const;

const keyOf = ({ pageId, localId }: MacroPlace) => `live-answer:${pageId}:${localId}`;

/** Saved answers in this installation's own Forge storage, so one site never sees another's. */
export const forgeLiveAnswerStore: LiveAnswerStore = {
  get: async (place) => (await kvs.get<LiveAnswerRecord>(keyOf(place))) ?? undefined,
  put: (place, record) => kvs.set(keyOf(place), record, KEEP_90_DAYS),
};
