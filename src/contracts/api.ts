import { z } from "zod";

export const requestIdSchema = z.string().uuid();
export const apiErrorSchema = z.object({
  ok: z.literal(false),
  error: z.object({
    code: z.string().min(1),
    message: z.string().min(1),
    details: z.unknown().optional(),
  }).strict(),
  requestId: requestIdSchema,
}).strict();

export const apiSuccessSchema = <T extends z.ZodType>(data: T) => z.object({
  ok: z.literal(true),
  data,
  requestId: requestIdSchema,
}).strict();

export const apiEnvelopeSchema = <T extends z.ZodType>(data: T) =>
  z.discriminatedUnion("ok", [apiSuccessSchema(data), apiErrorSchema]);

export type ApiError = z.infer<typeof apiErrorSchema>;
export type ApiSuccess<T> = { ok: true; data: T; requestId: string };
export type ApiEnvelope<T> = ApiSuccess<T> | ApiError;

export const orderItemInputSchema = z.object({
  productId: z.string().min(1).max(128),
  quantity: z.number().int().positive().max(999),
}).strict();

export const createOrderRequestSchema = z.object({
  items: z.array(orderItemInputSchema).min(1).max(100),
  redeemCashback: z.boolean().default(false),
  idempotencyKey: z.string().uuid(),
}).strict();

export type CreateOrderRequest = z.infer<typeof createOrderRequestSchema>;

export const productDtoSchema = z.object({
  id: z.string(),
  name: z.string(),
  category: z.string(),
  unitSize: z.string(),
  wholesalePrice: z.string(),
  discountPercentage: z.string(),
  cashbackPercentage: z.string(),
  netPrice: z.string(),
}).strict();

export type ProductDto = z.infer<typeof productDtoSchema>;
