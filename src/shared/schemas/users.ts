// Users: request schemas shared by the dashboard form and the API.
import { z } from "zod";
import { ROLES } from "../constants";

const email = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .pipe(z.email({ error: "Enter a valid email address" }));

const name = z.string().trim().max(80, { error: "Keep the name under 80 characters" });

export const userCreateSchema = z.object({
  email,
  name: name.default(""),
  role: z.enum(ROLES, { error: "Choose Owner or Staff" }),
});
export type UserCreate = z.infer<typeof userCreateSchema>;

export const userUpdateSchema = z
  .object({
    name: name.optional(),
    role: z.enum(ROLES, { error: "Choose Owner or Staff" }).optional(),
    is_active: z.boolean().optional(),
  })
  .refine((v) => v.name !== undefined || v.role !== undefined || v.is_active !== undefined, { error: "Nothing to change" });
export type UserUpdate = z.infer<typeof userUpdateSchema>;

/** A dashboard user as the Users screen sees it. */
export type UserListItem = {
  id: number;
  email: string;
  name: string;
  role: (typeof ROLES)[number];
  is_active: number;
  created_at: number;
  last_login_at: number | null;
};
