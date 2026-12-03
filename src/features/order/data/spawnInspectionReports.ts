import { z } from 'zod';
import type { CustomerSpawnInspection } from '../domain/entities/Order';

const id = z.union([
  z.number(),
  z.string().regex(/^\d+$/).transform(Number),
]).pipe(z.number().int().positive().safe());

const timestamp = z.string().refine((value) => Number.isFinite(Date.parse(value)));

const spawnInspectionSchema = z.object({
  inspection_id: id,
  session_id: id,
  stage: z.string(),
  total_checked: z.number().int().nonnegative(),
  normal_quantity: z.number().int().nonnegative(),
  warning_quantity: z.number().int().nonnegative(),
  abnormal_quantity: z.number().int().nonnegative(),
  replacement_quantity: z.number().int().nonnegative(),
  condition: z.string(),
  notes: z.string().nullable(),
  next_check_at: timestamp.nullable(),
  inspected_at: timestamp,
  inspected_by_name: z.string().nullable(),
  images: z.array(z.object({
    image_id: id,
    image_url: z.string().min(1),
    caption: z.string().nullable(),
  })),
});

export function parseSpawnInspections(response: unknown, sessionId: number): CustomerSpawnInspection[] | null {
  const parsed = z.object({ data: z.array(spawnInspectionSchema) }).safeParse(response);
  if (!parsed.success) return null;
  return parsed.data.data.filter((inspection) => inspection.session_id === sessionId);
}
