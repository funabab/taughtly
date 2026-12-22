import { describe, expect, it } from 'vitest';
import { parseRange, withRanges } from './ranges';

const file = () =>
  new Response(new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]), {
    headers: { 'content-type': 'video/mp4' },
  });
const get = (range?: string) =>
  new Request('https://example.test/clips/a.mp4', { headers: range ? { range } : {} });

describe('parseRange', () => {
  it('reads a start and an end', () => expect(parseRange('bytes=0-1', 10)).toEqual([0, 1]));
  it('reads an open end', () => expect(parseRange('bytes=4-', 10)).toEqual([4, 9]));
  it('reads a suffix', () => expect(parseRange('bytes=-3', 10)).toEqual([7, 9]));
  it('stops at the end of the file', () => expect(parseRange('bytes=8-99', 10)).toEqual([8, 9]));
  it('refuses a start past the end', () => expect(parseRange('bytes=10-', 10)).toBeUndefined());
  it('refuses nonsense', () => expect(parseRange('items=1-2', 10)).toBeUndefined());
});

describe('withRanges', () => {
  it('sends the whole file when no range is asked for', async () => {
    const response = await withRanges(get(), file());
    expect(response.status).toBe(200);
    expect(response.headers.get('accept-ranges')).toBe('bytes');
    expect((await response.arrayBuffer()).byteLength).toBe(10);
  });

  it('sends the asked-for bytes with 206', async () => {
    const response = await withRanges(get('bytes=0-1'), file());
    expect(response.status).toBe(206);
    expect(response.headers.get('content-range')).toBe('bytes 0-1/10');
    expect(response.headers.get('content-type')).toBe('video/mp4');
    expect([...new Uint8Array(await response.arrayBuffer())]).toEqual([0, 1]);
  });

  it('says 416 for a range past the end', async () => {
    const response = await withRanges(get('bytes=20-'), file());
    expect(response.status).toBe(416);
    expect(response.headers.get('content-range')).toBe('bytes */10');
  });

  it('passes a missing file through', async () => {
    const response = await withRanges(get('bytes=0-1'), new Response('no', { status: 404 }));
    expect(response.status).toBe(404);
  });
});
