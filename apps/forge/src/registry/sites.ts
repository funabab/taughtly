const INTERNAL_SUFFIXES = [
  'localhost',
  'local',
  'internal',
  'lan',
  'home',
  'corp',
  'test',
  'invalid',
];

/**
 * Keeps local and internal addresses out of the library. The runtime must still check the address it
 * really connects to, because a public name can point to a private one.
 */
export function isPublicSite(origin: string): boolean {
  if (!URL.canParse(origin)) return false;
  const { protocol, hostname, port } = new URL(origin);
  const labels = hostname.split('.');
  const lastLabel = labels.at(-1) ?? '';
  return (
    protocol === 'https:' &&
    port === '' &&
    labels.length > 1 &&
    // IPv4 and IPv6 literals never end in a letters-first label.
    /^[a-z][a-z0-9-]*$/.test(lastLabel) &&
    !INTERNAL_SUFFIXES.includes(lastLabel)
  );
}
