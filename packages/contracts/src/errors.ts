import { z } from 'zod';

/**
 * Every error the API returns. `fieldErrors` maps a request field to the first
 * thing wrong with it, and is empty when the error is not about one field.
 */
export const ApiError = z.object({
  message: z.string(),
  fieldErrors: z.record(z.string(), z.string()),
});
export type ApiError = z.infer<typeof ApiError>;
