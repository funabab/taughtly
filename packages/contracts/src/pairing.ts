import { oc } from '@orpc/contract';
import { z } from 'zod';
import { captureRecordingSchema, captureSummarySchema } from './capture.js';

export const PAIRING_LIMITS = {
  /** How long a pairing code can be used. It works once. */
  codeMinutes: 5,
  /** How long a paired recorder stays connected before the person pairs again. */
  sessionHours: 24,
} as const;

/** No 0, O, 1, I, L or U, so a code can be read aloud and typed. */
export const PAIRING_CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
export const PAIRING_CODE_LENGTH = 8;

/** Accepts what people paste: lower case, spaces and dashes. */
export const pairingCodeSchema = z
  .string()
  .max(40)
  .transform((value) => value.toUpperCase().replace(/[\s-]/g, ''))
  .refine((value) => value.length === PAIRING_CODE_LENGTH && [...value].every(isCodeChar), {
    message: 'Enter the 8-character code from Jira',
  });

function isCodeChar(char: string): boolean {
  return PAIRING_CODE_ALPHABET.includes(char);
}

export const pairingSchema = z.object({
  pairingId: z.uuid(),
  /** Such as "Chrome on macOS". */
  device: z.string(),
  pairedAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
  lastUsedAt: z.iso.datetime().nullable(),
});

export const connectionSchema = z.object({
  pairingId: z.uuid(),
  /** Host of the Jira site, such as `example.atlassian.net`. */
  site: z.string(),
  expiresAt: z.iso.datetime(),
});

const unauthorized = { UNAUTHORIZED: { message: 'Sign-in could not be verified' } };
const notFound = { NOT_FOUND: { message: 'Not found' } };

/** Called from the Forge UI. The caller is identified only by a verified Forge invocation token. */
export const forgeCaptureContract = {
  pairing: {
    create: oc
      .errors(unauthorized)
      .output(z.object({ code: z.string(), expiresAt: z.iso.datetime() })),
    list: oc.errors(unauthorized).output(z.array(pairingSchema)),
    revoke: oc
      .errors({ ...unauthorized, ...notFound })
      .input(z.object({ pairingId: z.uuid() }))
      .output(z.object({ revoked: z.literal(true) })),
  },
  capture: {
    list: oc.errors(unauthorized).output(z.array(captureSummarySchema)),
    get: oc
      .errors({ ...unauthorized, ...notFound })
      .input(z.object({ captureId: z.uuid() }))
      .output(captureSummarySchema.extend({ recording: captureRecordingSchema })),
    delete: oc
      .errors({ ...unauthorized, ...notFound })
      .input(z.object({ captureId: z.uuid() }))
      .output(z.object({ deleted: z.literal(true) })),
  },
};

/** Called from the extension. Everything except `pair` needs the token that `pair` returned. */
export const recorderContract = {
  pair: oc
    .errors({
      INVALID_CODE: { status: 400, message: 'This code is wrong, used or expired' },
      TOO_MANY_REQUESTS: { message: 'Too many attempts. Wait a minute and try again' },
      FORBIDDEN: { message: 'Only the Taughtly extension can pair' },
    })
    .input(z.object({ code: pairingCodeSchema, device: z.string().trim().min(1).max(60) }))
    .output(connectionSchema.extend({ token: z.string() })),
  connection: oc.errors(unauthorized).output(connectionSchema),
  disconnect: oc.errors(unauthorized).output(z.object({ revoked: z.literal(true) })),
  submit: oc
    .errors({
      ...unauthorized,
      SECRET_FOUND: { status: 422, message: 'The recording still contains a secret' },
      CONFLICT: { message: 'A different recording was already sent with this id' },
    })
    .input(captureRecordingSchema)
    .output(captureSummarySchema),
  delete: oc
    .errors({ ...unauthorized, ...notFound })
    .input(z.object({ captureId: z.uuid() }))
    .output(z.object({ deleted: z.literal(true) })),
};

export type Pairing = z.infer<typeof pairingSchema>;
export type Connection = z.infer<typeof connectionSchema>;
