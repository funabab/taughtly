import { requestRemote } from '@forge/bridge';
import { approvalResponseSchema } from '@taughtly/contracts';
import type { FieldValues, RegisteredSkill } from '@taughtly/skill-schema';

/**
 * Asks the runtime for an approval of one exact change (ADR 0015). This page calls it itself, so
 * Forge's token names the signed-in person. No agent, schedule or Automation call carries that.
 */
export async function approveChange(
  skill: Pick<RegisteredSkill, 'contract' | 'contractHash'>,
  inputs: FieldValues,
): Promise<string> {
  let body: unknown;
  try {
    const response = (await requestRemote('taughtly-api', {
      path: '/v1/approvals',
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ skill: skill.contract, contract_hash: skill.contractHash, inputs }),
    })) as Response;
    body = await response.json();
  } catch {
    throw new Error('Taughtly could not record your approval. Nothing was sent.');
  }
  const parsed = approvalResponseSchema.safeParse(body);
  if (!parsed.success)
    throw new Error('Taughtly could not record your approval. Nothing was sent.');
  if (!parsed.data.ok) throw new Error(`${parsed.data.error.message} Nothing was sent.`);
  return parsed.data.approval.approval_id;
}
