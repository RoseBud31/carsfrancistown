// Small Zod building blocks shared by the dashboard forms and the API.
import { z } from "zod";
import { normalizePhone } from "../phone";

/** Optional text: trimmed, empty becomes null. */
export const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, { error: `Keep this under ${max} characters` })
    .transform((v) => v || null)
    .nullable()
    .optional()
    .transform((v) => v ?? null);

/** Optional whole number in a range. null or missing means "not given". */
export const optInt = (min: number, max: number, label = "a number") =>
  z
    .number({ error: `Enter ${label}` })
    .int({ error: "Use a whole number" })
    .min(min, { error: `Must be at least ${min.toLocaleString("en-US")}` })
    .max(max, { error: `Must be at most ${max.toLocaleString("en-US")}` })
    .nullable()
    .optional()
    .transform((v) => v ?? null);

/** Optional choice from a list. */
export const optEnum = <const T extends readonly [string, ...string[]]>(values: T) =>
  z
    .enum(values)
    .nullable()
    .optional()
    .transform((v) => v ?? null);

export const id = z.number().int().positive();

const PHONE_HINT = "Enter a number like 71 234 567, or one with a country code";

/** A phone number in any common format, stored as E.164. */
export const phone = z.string().transform((v, ctx) => {
  const e164 = normalizePhone(v);
  if (!e164) {
    ctx.addIssue({ code: "custom", message: PHONE_HINT });
    return z.NEVER;
  }
  return e164;
});

/** An optional phone number: empty becomes null. */
export const optPhone = z
  .string()
  .nullable()
  .optional()
  .transform((v, ctx) => {
    if (!v || !v.trim()) return null;
    const e164 = normalizePhone(v);
    if (!e164) {
      ctx.addIssue({ code: "custom", message: PHONE_HINT });
      return z.NEVER;
    }
    return e164;
  });

/** One contact number with its Call / WhatsApp switches (the shape the public site reads). */
export const contactNumber = z
  .object({ phone, call: z.boolean(), whatsapp: z.boolean() })
  .refine((c) => c.call || c.whatsapp, { error: "Tick Call, WhatsApp or both", path: ["call"] });
