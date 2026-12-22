/** Same value, same text: object keys sorted, no whitespace, undefined dropped. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`);
    return `{${entries.join(',')}}`;
  }
  return JSON.stringify(value);
}

/** Lowercase hex SHA-256 of the canonical JSON. Uses Web Crypto, so it runs in Forge and Workers. */
export async function contractHash(value: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(canonicalJson(value));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** The hash an approval binds (ADR 0015): contract version, inputs, planned change and approver. */
export function approvalHash(subject: {
  contractHash: string;
  versionId: string;
  inputs: unknown;
  plan: unknown;
  approverAccountId: string;
}): Promise<string> {
  return contractHash({
    purpose: 'taughtly-change-approval/v1',
    contract_hash: subject.contractHash,
    version_id: subject.versionId,
    inputs: subject.inputs,
    effect: subject.plan,
    approver: subject.approverAccountId,
  });
}
