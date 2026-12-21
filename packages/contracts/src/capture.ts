import { z } from 'zod';

/** Limits shared by the recorder and the API, so the recorder never builds a payload the API refuses. */
export const CAPTURE_LIMITS = {
  events: 500,
  origins: 10,
  text: 500,
  note: 500,
  title: 120,
  goal: 1000,
  bytes: 512 * 1024,
  retentionDays: 7,
} as const;

/** Scheme, host and port only, such as `https://shop.example`. */
const captureOriginSchema = z
  .url({ protocol: /^https?$/ })
  .regex(/^https?:\/\/[^/?#@\s]+$/, 'Must be an exact origin, without a path')
  .max(300);

/** An address with query values and the fragment removed. Parameter names stay, as in `/orders?status`. */
export const capturePageSchema = z.strictObject({
  origin: captureOriginSchema,
  path: z.string().max(600),
});

/** What the person acted on, described by meaning rather than position in the page. */
export const captureTargetSchema = z.strictObject({
  tag: z.string().max(40),
  role: z.string().max(40).optional(),
  /** Accessible name. */
  name: z.string().max(200).optional(),
  /** Nearest heading, legend or region name, to tell similar controls apart. */
  within: z.string().max(200).optional(),
  testId: z.string().max(120).optional(),
  id: z.string().max(120).optional(),
  fieldName: z.string().max(120).optional(),
  inputType: z.string().max(40).optional(),
});

export const hiddenReasonSchema = z.enum([
  'password',
  'one-time-code',
  'payment',
  'credential-field',
  'personal-id',
  'user',
]);

/** Text may contain placeholders such as `[email]` or `[secret]` where the recorder masked a part. */
export const capturedValueSchema = z.discriminatedUnion('state', [
  z.strictObject({ state: z.literal('text'), text: z.string().max(CAPTURE_LIMITS.text) }),
  z.strictObject({ state: z.literal('hidden'), reason: hiddenReasonSchema }),
]);

/** Something happened that the recorder does not capture. Told to the compiler instead of guessed. */
export const gapReasonSchema = z.enum([
  'sign-in',
  'other-site',
  'embedded-frame',
  'file',
  'new-tab',
  'paused',
]);

const base = {
  id: z.uuid(),
  /** Milliseconds since the recording started. */
  atMs: z.int().min(0),
  page: capturePageSchema,
  note: z.string().max(CAPTURE_LIMITS.note).optional(),
};

export const captureEventSchema = z.discriminatedUnion('type', [
  z.strictObject({ ...base, type: z.literal('navigate') }),
  z.strictObject({
    ...base,
    type: z.literal('click'),
    target: captureTargetSchema,
    opens: z.enum(['new-tab', 'download']).optional(),
  }),
  z.strictObject({
    ...base,
    type: z.literal('input'),
    target: captureTargetSchema,
    value: capturedValueSchema,
  }),
  z.strictObject({
    ...base,
    type: z.literal('select'),
    target: captureTargetSchema,
    value: capturedValueSchema,
  }),
  z.strictObject({
    ...base,
    type: z.literal('toggle'),
    target: captureTargetSchema,
    checked: z.boolean(),
  }),
  z.strictObject({ ...base, type: z.literal('submit'), target: captureTargetSchema }),
  /** A value the person marked as the outcome of the procedure. */
  z.strictObject({
    ...base,
    type: z.literal('result'),
    target: captureTargetSchema,
    value: capturedValueSchema,
    label: z.string().max(CAPTURE_LIMITS.title).optional(),
  }),
  z.strictObject({ ...base, type: z.literal('gap'), reason: gapReasonSchema }),
]);

/** One reviewed demonstration. It is evidence for the compiler, never permission to run anything. */
export const captureRecordingSchema = z
  .strictObject({
    schemaVersion: z.literal(1),
    /** Chosen by the recorder; makes sending the same recording twice safe. */
    recordingId: z.uuid(),
    title: z.string().trim().min(1).max(CAPTURE_LIMITS.title),
    goal: z.string().trim().max(CAPTURE_LIMITS.goal).optional(),
    startedAt: z.iso.datetime(),
    endedAt: z.iso.datetime(),
    /** The sites the person approved for this recording. */
    origins: z.array(captureOriginSchema).min(1).max(CAPTURE_LIMITS.origins),
    events: z.array(captureEventSchema).min(1).max(CAPTURE_LIMITS.events),
    recorder: z.strictObject({ version: z.string().max(20) }),
  })
  .superRefine((recording, context) => {
    const approved = new Set(recording.origins);
    recording.events.forEach((event, index) => {
      if (!approved.has(event.page.origin)) {
        context.addIssue({
          code: 'custom',
          path: ['events', index, 'page', 'origin'],
          message: 'Event comes from a site that was not approved for this recording',
        });
      }
    });
  });

export const captureSummarySchema = z.object({
  captureId: z.uuid(),
  recordingId: z.uuid(),
  title: z.string(),
  origins: z.array(z.string()),
  eventCount: z.int(),
  createdAt: z.iso.datetime(),
  /** When the raw recording is deleted. */
  expiresAt: z.iso.datetime(),
});

export type CapturePage = z.infer<typeof capturePageSchema>;
export type CaptureTarget = z.infer<typeof captureTargetSchema>;
export type CapturedValue = z.infer<typeof capturedValueSchema>;
export type HiddenReason = z.infer<typeof hiddenReasonSchema>;
export type GapReason = z.infer<typeof gapReasonSchema>;
export type CaptureEvent = z.infer<typeof captureEventSchema>;
export type CaptureRecording = z.infer<typeof captureRecordingSchema>;
export type CaptureSummary = z.infer<typeof captureSummarySchema>;
