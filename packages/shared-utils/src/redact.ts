/**
 * Redaction rules for captured browser events. The extension applies them before anything leaves
 * the browser, and the worker applies them again to refuse a payload that still holds a secret.
 */

export type SensitiveReason =
  'password' | 'one-time-code' | 'payment' | 'credential-field' | 'personal-id';

export interface FieldDescriptor {
  type?: string | undefined;
  autocomplete?: string | undefined;
  /** Everything that names the field: name, id, label, placeholder, aria-label. */
  names?: readonly (string | null | undefined)[] | undefined;
}

const FIELD_RULES: readonly [SensitiveReason, RegExp][] = [
  ['password', /pass(word|wd|phrase|code)|\bpwd\b/],
  [
    'one-time-code',
    /\b(otp|totp|mfa|2fa|one[ -]?time|verification code|security code|auth(entication)? code|pin)\b/,
  ],
  [
    'payment',
    /\b(cvv|cvc|csc|card ?(number|no)|cc ?(number|num|csc|exp)|iban|routing number|sort code|account number)\b/,
  ],
  [
    'credential-field',
    /\b(secret|token|api ?key|access ?key|private ?key|credentials?|bearer|client ?secret|recovery (code|key)|seed phrase)\b/,
  ],
  [
    'personal-id',
    /\b(ssn|social security|national insurance|passport|tax ?id|driver'?s? licen[cs]e|date of birth|dob)\b/,
  ],
];

/** Splits `cardNumber`, `card_number` and `card-number` into the same words. */
function words(name: string): string {
  return name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_\-.[\]:]+/g, ' ')
    .toLowerCase();
}

export function sensitiveField(field: FieldDescriptor): SensitiveReason | null {
  if (field.type?.toLowerCase() === 'password') return 'password';

  const autocomplete = field.autocomplete?.toLowerCase() ?? '';
  if (/\b(current|new)-password\b/.test(autocomplete)) return 'password';
  if (/\bone-time-code\b/.test(autocomplete)) return 'one-time-code';
  if (/\b(cc-|transaction-)/.test(autocomplete)) return 'payment';
  if (/\bbday/.test(autocomplete)) return 'personal-id';

  for (const name of field.names ?? []) {
    if (!name) continue;
    const text = words(name);
    for (const [reason, pattern] of FIELD_RULES) if (pattern.test(text)) return reason;
  }
  return null;
}

const SECRET_PATTERNS: readonly RegExp[] = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  // JSON Web Tokens
  /\beyJ[\w-]{8,}\.[\w-]{8,}(\.[\w-]*)?/g,
  // Vendor-prefixed keys: AWS, GitHub, GitLab, Slack, Stripe, Google, OpenAI, Anthropic, Atlassian, npm
  /\b(AKIA|ASIA)[0-9A-Z]{16}\b/g,
  /\b(gh[pousr]_|github_pat_|glpat-|xox[abeoprs]-|xapp-|[rsp]k_(live|test)_|whsec_|AIza|ya29\.|sk-|ATATT|ATCTT|npm_)[\w\-.=]{10,}/g,
  /\b(bearer|basic)\s+[\w\-.~+/]{12,}=*/gi,
  /\b(password|passwd|pwd|secret|token|api[_-]?key|access[_-]?key)\s*[:=]\s*\S+/gi,
  // Credentials inside a URL
  /\b[a-z][a-z\d+.-]*:\/\/[^\s/@:]+:[^\s/@]+@/gi,
];

const EMAIL = /[\w.!#$%&'*+/=?^`{|}~-]+@[a-z\d-]+(\.[a-z\d-]+)+/gi;
const CARD = /\b\d(?:[ -]?\d){12,18}\b/g;
const PHONE = /(?<![\w.])\+\d{1,3}[ .-]?(?:\(?\d{1,4}\)?[ .-]?){2,4}\d{2,4}(?![\w])/g;
const SSN = /\b\d{3}-\d{2}-\d{4}\b/g;
// No slash, so an ordinary path is not read as one long token.
const LONG_TOKEN = /[\w\-+=]{20,}/g;

function passesLuhn(digits: string): boolean {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let digit = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  return sum % 10 === 0;
}

/** Long strings that mix character classes the way keys do and words, slugs and UUIDs do not. */
function looksRandom(token: string): boolean {
  if (/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(token)) return false;
  if (/^[\da-f]{32,}$/i.test(token)) return true;
  const classes = [/[a-z]/, /[A-Z]/, /\d/].filter((pattern) => pattern.test(token)).length;
  if (classes < 3) return false;
  const counts = new Map<string, number>();
  for (const char of token) counts.set(char, (counts.get(char) ?? 0) + 1);
  let entropy = 0;
  for (const count of counts.values()) {
    const share = count / token.length;
    entropy -= share * Math.log2(share);
  }
  return entropy > 3.6;
}

function maskSecrets(text: string): string {
  let result = text;
  for (const pattern of SECRET_PATTERNS) result = result.replace(pattern, '[secret]');
  result = result.replace(CARD, (match) =>
    passesLuhn(match.replace(/\D/g, '')) ? '[card number]' : match,
  );
  result = result.replace(SSN, '[personal id]');
  return result.replace(LONG_TOKEN, (match) => (looksRandom(match) ? '[secret]' : match));
}

/** Replaces secrets, card numbers and contact details with a placeholder that names what was there. */
export function redactText(text: string, maxLength = 500): string {
  // Mask before truncating, so a secret cut in half cannot slip past the patterns.
  const masked = maskSecrets(text.slice(0, 20_000))
    .replace(EMAIL, '[email]')
    .replace(PHONE, '[phone]')
    .replace(/\s+/g, ' ')
    .trim();
  return masked.length > maxLength ? `${masked.slice(0, maxLength - 1)}…` : masked;
}

/** True when text still holds something {@link redactText} would have removed as a secret. */
export function containsSecret(text: string): boolean {
  return maskSecrets(text) !== text;
}

/** Keeps the origin and path. Query values and the fragment are dropped; parameter names stay. */
export function sanitizeUrl(input: string): { origin: string; path: string } | null {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;

  const path = url.pathname
    .split('/')
    .map((segment) => {
      let decoded = segment;
      try {
        decoded = decodeURIComponent(segment);
      } catch {
        // Leave malformed escapes as they are.
      }
      const clean = redactText(decoded, 120);
      return clean === decoded ? segment : clean;
    })
    .join('/');
  const names = [...new Set(url.searchParams.keys())].map((name) => redactText(name, 40));
  const query = names.length > 0 ? `?${names.slice(0, 12).join('&')}` : '';
  return { origin: url.origin, path: `${path}${query}`.slice(0, 600) };
}

const AUTH_HOSTS =
  /^(accounts\.google\.com|appleid\.apple\.com|idmsa\.apple\.com|id\.atlassian\.com|login\.microsoftonline\.com|login\.live\.com|(.+\.)?(okta|oktapreview|auth0|onelogin|duosecurity)\.com|(login|signin|sso|auth|idp)\..+)$/i;
const AUTH_PATH =
  /(^|\/)(log[-_]?(in|on)|sign[-_]?(in|up|on)|register|auth(enticate|orize|entication)?|oauth2?|openid|sso|saml2?|mfa|2fa|otp|(change|reset|forgot|update)?[-_]?password([-_]reset)?|passwd|session\/new|account\/recovery)(\/|\.|$)/i;

/** Sign-in, sign-up and password pages, recognised from the address alone. */
export function isAuthUrl(input: string): boolean {
  try {
    const url = new URL(input);
    return AUTH_HOSTS.test(url.hostname) || AUTH_PATH.test(url.pathname);
  } catch {
    return false;
  }
}
