import { describe, expect, test } from 'vitest';
import { containsSecret, isAuthUrl, redactText, sanitizeUrl, sensitiveField } from './redact.js';

// Every value here is invented. Prefixes are split so secret scanners do not flag this file.
const SECRETS = {
  jwt: ['eyJhbGciOiJIUzI1NiJ9', 'eyJzdWIiOiIxMjM0NTY3ODkwIn0', 'c2lnbmF0dXJlLXZhbHVl'].join('.'),
  aws: `AKIA${'ABCDEFGHIJKLMNOP'}`,
  github: `ghp_${'a1B2c3D4e5F6g7H8i9J0k1L2'}`,
  stripe: `sk_live_${'4eC39HqLyjWDarjtT1zdp7dc'}`,
  atlassian: `ATATT${'3xFfGF0abcdefGHIJKLMnop'}`,
  bearer: `Bearer ${'abcDEF123456ghiJKL'}`,
  inline: 'password=hunter2hunter2',
  hex: 'd41d8cd98f00b204e9800998ecf8427e',
  random: 'q7Rk2ZpX9vLm4TnB8wYc3HsD',
  url: 'https://sam:hunter2@db.example.com/x',
  key: '-----BEGIN PRIVATE KEY-----\nMIIabc\n-----END PRIVATE KEY-----',
};

describe('redactText', () => {
  test.each(Object.entries(SECRETS))('masks a %s secret', (_, secret) => {
    const result = redactText(`before ${secret} after`);
    expect(result).toContain('[secret]');
    expect(result).not.toContain(secret);
    expect(containsSecret(secret)).toBe(true);
    expect(containsSecret(result)).toBe(false);
  });

  test('masks cards, contact details and national ids', () => {
    expect(redactText('4242 4242 4242 4242')).toBe('[card number]');
    expect(redactText('mail kim@example.com now')).toBe('mail [email] now');
    expect(redactText('call +44 20 7946 0958')).toBe('call [phone]');
    expect(redactText('078-05-1120')).toBe('[personal id]');
  });

  test('masks a secret that crosses the length limit', () => {
    const result = redactText(`${'x '.repeat(45)}${SECRETS.github}`, 100);
    expect(result).not.toContain('ghp_');
  });

  test.each([
    'A-1042',
    'Order 2026-12-21 shipped',
    '1234567890123',
    'internationalization-of-everything',
    '123e4567-e89b-12d3-a456-426614174000',
    'Zażółć gęślą jaźń 注文番号',
    '/Orders/A-1042/Details/Shipping2026',
    'Compare 14:30 to 15:45 for $1,284.00',
  ])('keeps ordinary text: %s', (text) => {
    expect(redactText(text)).toBe(text);
  });
});

describe('sensitiveField', () => {
  test.each([
    [{ type: 'password' }, 'password'],
    [{ type: 'text', names: ['userPassword'] }, 'password'],
    [{ autocomplete: 'section-a one-time-code' }, 'one-time-code'],
    [{ autocomplete: 'cc-number' }, 'payment'],
    [{ names: ['cardNumber'] }, 'payment'],
    [{ names: [null, 'api_key'] }, 'credential-field'],
    [{ names: ['Client secret'] }, 'credential-field'],
    [{ names: ['Date of birth'] }, 'personal-id'],
  ])('flags %j', (field, reason) => {
    expect(sensitiveField(field)).toBe(reason);
  });

  test.each(['Order number', 'Shipping address', 'compass', 'Pinned items', 'Tokenized search'])(
    'allows %s',
    (name) => {
      expect(sensitiveField({ type: 'text', names: [name] })).toBeNull();
    },
  );
});

test('sanitizeUrl drops query values, fragments and secrets in the path', () => {
  expect(sanitizeUrl('https://shop.example/orders/A-1042?status=open&sid=abc#frag')).toEqual({
    origin: 'https://shop.example',
    path: '/orders/A-1042?status&sid',
  });
  expect(sanitizeUrl(`https://shop.example/reset/${SECRETS.random}`)?.path).toBe('/reset/[secret]');
  expect(sanitizeUrl('https://shop.example/u/kim%40example.com')?.path).toBe('/u/[email]');
  expect(sanitizeUrl('chrome://settings')).toBeNull();
});

test('isAuthUrl recognises sign-in pages', () => {
  for (const url of [
    'https://shop.example/login',
    'https://shop.example/account/sign-in/',
    'https://shop.example/users/sign_in.php',
    'https://shop.example/oauth2/authorize?x=1',
    'https://shop.example/reset-password',
    'https://accounts.google.com/v3',
    'https://acme.okta.com/app',
    'https://login.acme.example/',
  ]) {
    expect(isAuthUrl(url), url).toBe(true);
  }
  for (const url of [
    'https://shop.example/orders',
    'https://shop.example/authors/kim',
    'https://shop.example/blog/how-login-works',
    'https://shop.example/registers-of-interest',
  ]) {
    expect(isAuthUrl(url), url).toBe(false);
  }
});
