import { expect, test } from 'vitest';
import { captureRecordingSchema, pairingCodeSchema } from './index.js';

const page = { origin: 'https://shop.example', path: '/orders' };
const recording = {
  schemaVersion: 1,
  recordingId: '3f0c1a52-8f5e-4b43-9a53-0f0b6f0c2d11',
  title: 'Look up an order',
  startedAt: '2026-12-21T10:00:00.000Z',
  endedAt: '2026-12-21T10:01:00.000Z',
  origins: ['https://shop.example'],
  events: [
    { id: '7d0f3a0e-1c1b-4a53-8a8e-6c0b6b9b2f10', atMs: 0, type: 'navigate', page },
    {
      id: '0b54e0d5-9e0d-4f0b-8c56-9a9f7f1f6c21',
      atMs: 900,
      type: 'input',
      page,
      target: { tag: 'input', role: 'textbox', name: 'Order number' },
      value: { state: 'text', text: 'A-1042' },
    },
  ],
  recorder: { version: '0.1.0' },
};

test('accepts a structured recording', () => {
  expect(captureRecordingSchema.safeParse(recording).success).toBe(true);
});

test('rejects events from a site that was not approved', () => {
  const [first] = recording.events;
  const events = [{ ...first, page: { origin: 'https://mail.example', path: '/' } }];
  expect(captureRecordingSchema.safeParse({ ...recording, events }).success).toBe(false);
});

test('rejects fields the contract does not name, such as cookies or page HTML', () => {
  for (const extra of [{ cookies: 'sid=1' }, { html: '<p>' }]) {
    expect(captureRecordingSchema.safeParse({ ...recording, ...extra }).success).toBe(false);
    const events = [{ ...recording.events[0], ...extra }];
    expect(captureRecordingSchema.safeParse({ ...recording, events }).success).toBe(false);
  }
});

test('pairing codes accept what people type and nothing else', () => {
  expect(pairingCodeSchema.parse(' k7qm-4xrp ')).toBe('K7QM4XRP');
  for (const wrong of ['0000-0000', 'K7QM', 'K7QM-4XRP-2']) {
    expect(pairingCodeSchema.safeParse(wrong).success).toBe(false);
  }
});

test('accepts only exact origins', () => {
  for (const origin of [
    'https://shop.example/',
    'https://shop.example/a',
    'https://u@shop.example',
  ]) {
    expect(captureRecordingSchema.safeParse({ ...recording, origins: [origin] }).success).toBe(
      false,
    );
  }
});
