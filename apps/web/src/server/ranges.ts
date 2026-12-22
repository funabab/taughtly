/**
 * Answers a byte-range request from a whole file. Static assets on Workers always send the whole
 * file, and Safari plays a video only when the server answers `Range: bytes=0-1` with 206.
 */
export async function withRanges(request: Request, file: Response): Promise<Response> {
  if (!file.ok) return file;
  const headers = new Headers(file.headers);
  headers.set('accept-ranges', 'bytes');
  const range = request.headers.get('range');
  if (!range) return new Response(file.body, { status: 200, headers });

  const body = await file.arrayBuffer();
  const size = body.byteLength;
  const span = parseRange(range, size);
  if (!span) {
    headers.set('content-range', `bytes */${size}`);
    headers.delete('content-length');
    return new Response(null, { status: 416, headers });
  }
  const [start, end] = span;
  headers.set('content-range', `bytes ${start}-${end}/${size}`);
  headers.set('content-length', String(end - start + 1));
  const part = request.method === 'HEAD' ? null : body.slice(start, end + 1);
  return new Response(part, { status: 206, headers });
}

/** The first span of a `bytes=` range as inclusive offsets, or undefined if it can't be served. */
export function parseRange(range: string, size: number): [number, number] | undefined {
  const match = /^bytes=(\d*)-(\d*)/.exec(range.trim());
  if (!match || size === 0) return undefined;
  const [, from, to] = match;
  if (from === '' && to === '') return undefined;
  if (from === '') {
    const suffix = Number(to);
    if (suffix === 0) return undefined;
    return [Math.max(0, size - suffix), size - 1];
  }
  const start = Number(from);
  const end = to === '' ? size - 1 : Math.min(Number(to), size - 1);
  if (start >= size || end < start) return undefined;
  return [start, end];
}
