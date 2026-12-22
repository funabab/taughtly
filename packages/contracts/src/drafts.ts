import { z } from 'zod';

/**
 * Draft API: POST /v1/drafts reads a page a person described and answers with a draft contract, or
 * with what is missing. It stores nothing. Same Forge token as the run API. See ADR 0012.
 */

export const describedSkillSchema = z.strictObject({
  /** The page with the search form. Its origin becomes the skill's only allowed site. */
  page_url: z.string().min(1).max(2000),
  title: z.string().min(1).max(120),
  intent: z.string().min(1).max(500),
  /** Each input as the page labels it, with one real value the person knows the site has. */
  inputs: z
    .array(
      z.strictObject({
        name: z.string().min(1).max(120),
        example: z.string().min(1).max(200),
      }),
    )
    .min(1)
    .max(3),
  /** The values to read, as the page labels them. */
  results: z.array(z.string().min(1).max(120)).min(1).max(10),
});
export type DescribedSkill = z.infer<typeof describedSkillSchema>;

/** What the page shows, so a person can name it the page's way after a miss. */
export interface PageShows {
  fields: string[];
  results: string[];
}

export type DescribeOutcome =
  | {
      status: 'draft';
      /** A contract without IDs. The registry adds them when it saves the draft. */
      contract: Record<string, unknown>;
      /** Choices the compiler made, in plain words, for the person to check. */
      notes: string[];
    }
  | { status: 'needs_answers'; missing: string[]; page_shows: PageShows };

export const describeOutcomeSchema: z.ZodType<DescribeOutcome> = z.discriminatedUnion('status', [
  z.strictObject({
    status: z.literal('draft'),
    contract: z.record(z.string(), z.unknown()),
    notes: z.array(z.string()),
  }),
  z.strictObject({
    status: z.literal('needs_answers'),
    missing: z.array(z.string()).min(1),
    page_shows: z.strictObject({ fields: z.array(z.string()), results: z.array(z.string()) }),
  }),
]);

export const draftResponseSchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), request_id: z.string(), outcome: describeOutcomeSchema }),
  z.object({
    ok: z.literal(false),
    request_id: z.string(),
    error: z.object({ code: z.string(), message: z.string() }),
  }),
]);
export type DraftResponse = z.infer<typeof draftResponseSchema>;
/** A draft response before the server adds its request ID. */
export type DraftAnswer =
  { ok: true; outcome: DescribeOutcome } | { ok: false; error: { code: string; message: string } };

/** Reads the Forge side of the draft API. The implementation proves which site is calling. */
export interface SkillDrafterPort {
  draft(request: DescribedSkill): Promise<DraftResponse>;
}
