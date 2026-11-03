import { z } from "zod";

/** The fields a 422 names, e.g. a duplicate username or an unknown field. */
export const fieldErrorsSchema = z
  .array(z.object({ field: z.string(), message: z.string().nullish() }))
  .nullish();

export function createEnvelopeSchema<T extends z.ZodType>(dataSchema: T) {
  return z.object({
    resultCode: z.number(),
    success: z.boolean(),
    message: z.string(),
    data: dataSchema,
    /** Why a request failed, when the API says, e.g. `DUPLICATE`. */
    errorCode: z.string().nullish(),
    errors: fieldErrorsSchema,
  });
}

export function createPaginatedSchema<T extends z.ZodType>(itemSchema: T) {
  return z.object({
    items: z.array(itemSchema),
    page: z.number().int(),
    pageSize: z.number().int(),
    totalItems: z.number().int(),
    totalPages: z.number().int(),
    facets: z.record(z.string(), z.record(z.string(), z.number())).optional(),
  });
}
