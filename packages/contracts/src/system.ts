import { oc } from '@orpc/contract';
import { z } from 'zod';

export const healthSchema = z.object({
  service: z.string(),
  status: z.literal('ok'),
});

export type Health = z.infer<typeof healthSchema>;

export const systemContract = {
  health: oc.output(healthSchema),
};
