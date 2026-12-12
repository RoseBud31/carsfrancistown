// Dealers: the form and API schema (brief 3.1).
import { z } from "zod";
import { DEALER_TYPES, type DealerType } from "../constants";
import { optPhone, optText, phone } from "./common";

export const dealerInputSchema = z
  .object({
    name: z.string().trim().min(2, { error: "Enter the business name" }).max(80, { error: "Keep the name under 80 characters" }),
    type: z.enum(DEALER_TYPES, { error: "Choose what the business does" }),
    phone_1: phone,
    phone_1_call: z.boolean().default(true),
    phone_1_whatsapp: z.boolean().default(true),
    phone_2: optPhone,
    phone_2_call: z.boolean().default(false),
    phone_2_whatsapp: z.boolean().default(false),
    location: optText(80),
    address: optText(200),
    about: optText(500),
    internal_notes: optText(2000),
  })
  .superRefine((d, ctx) => {
    if (!d.phone_1_call && !d.phone_1_whatsapp) {
      ctx.addIssue({ code: "custom", path: ["phone_1_call"], message: "Tick Call, WhatsApp or both for this number" });
    }
    if (d.phone_2 && !d.phone_2_call && !d.phone_2_whatsapp) {
      ctx.addIssue({ code: "custom", path: ["phone_2_call"], message: "Tick Call, WhatsApp or both for this number" });
    }
  });
export type DealerInput = z.input<typeof dealerInputSchema>;
export type DealerData = z.output<typeof dealerInputSchema>;

export const dealerActiveSchema = z.object({ is_active: z.boolean() });

/** A dealer as the dashboard sees it. */
export interface AdminDealer {
  id: number;
  slug: string;
  name: string;
  type: DealerType;
  phone_1: string;
  phone_1_call: number;
  phone_1_whatsapp: number;
  phone_2: string | null;
  phone_2_call: number;
  phone_2_whatsapp: number;
  location: string | null;
  address: string | null;
  about: string | null;
  internal_notes: string | null;
  is_active: number;
  created_at: number;
  updated_at: number;
}

export interface AdminDealerListItem extends Pick<AdminDealer, "id" | "slug" | "name" | "type" | "phone_1" | "location" | "is_active"> {
  active_count: number;
  expired_count: number;
}

/** A dealer in the advert form's picker. */
export type DealerOption = Pick<
  AdminDealer,
  "id" | "slug" | "name" | "type" | "location" | "is_active" | "phone_1" | "phone_1_call" | "phone_1_whatsapp" | "phone_2" | "phone_2_call" | "phone_2_whatsapp"
>;
