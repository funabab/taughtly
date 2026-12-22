import { env } from 'cloudflare:workers';
import { createFileRoute } from '@tanstack/react-router';
import { withRanges } from '../server/ranges';

/**
 * The demo clips in public/clips. The Worker runs first for these paths (cloudflare.config.ts) so
 * it can answer byte-range requests, which Safari needs to play video and static assets don't do.
 */
async function serve({ request }: { request: Request }) {
  const file = await env.ASSETS.fetch(new Request(request.url));
  return withRanges(request, file);
}

export const Route = createFileRoute('/clips/$file')({
  server: { handlers: { GET: serve, HEAD: serve } },
});
