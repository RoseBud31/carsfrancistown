import { describe, expect, it } from "vitest";
import { checkUserDelete, checkUserUpdate } from "./user-rules";
import { can, PERMISSIONS } from "../../src/shared/permissions";
import { userCreateSchema, userUpdateSchema } from "../../src/shared/schemas/users";

const owner = { id: 1, role: "owner" as const, is_active: 1, last_login_at: 1 };
const owner2 = { id: 2, role: "owner" as const, is_active: 1, last_login_at: 1 };
const staff = { id: 3, role: "staff" as const, is_active: 1, last_login_at: 1 };
const newStaff = { id: 4, role: "staff" as const, is_active: 1, last_login_at: null };

describe("checkUserUpdate", () => {
  it("lets an owner promote, demote and deactivate staff", () => {
    expect(checkUserUpdate(1, staff, { role: "owner" }, 1)).toBeNull();
    expect(checkUserUpdate(1, staff, { is_active: false }, 1)).toBeNull();
  });
  it("lets an owner demote another owner when one stays", () => {
    expect(checkUserUpdate(1, owner2, { role: "staff" }, 2)).toBeNull();
    expect(checkUserUpdate(1, owner2, { is_active: false }, 2)).toBeNull();
  });
  it("never lets an owner lock themselves out", () => {
    expect(checkUserUpdate(1, owner, { role: "staff" }, 2)?.code).toBe("self_lockout");
    expect(checkUserUpdate(1, owner, { is_active: false }, 2)?.code).toBe("self_lockout");
  });
  it("lets an owner rename themselves", () => {
    expect(checkUserUpdate(1, owner, { role: "owner", is_active: true }, 1)).toBeNull();
  });
  it("always keeps one active owner", () => {
    expect(checkUserUpdate(2, owner, { role: "staff" }, 1)?.code).toBe("last_owner");
  });
});

describe("checkUserDelete", () => {
  it("deletes someone who never signed in", () => {
    expect(checkUserDelete(1, newStaff, 1)).toBeNull();
  });
  it("refuses people with history, and yourself", () => {
    expect(checkUserDelete(1, staff, 1)?.code).toBe("has_signed_in");
    expect(checkUserDelete(1, owner, 2)?.code).toBe("self_delete");
  });
});

describe("permissions (brief 4.2)", () => {
  it("gives staff the day-to-day work and the owner everything", () => {
    for (const p of Object.keys(PERMISSIONS) as (keyof typeof PERMISSIONS)[]) expect(can("owner", p)).toBe(true);
    expect(can("staff", "adverts.manage")).toBe(true);
    expect(can("staff", "dealers.manage")).toBe(true);
    expect(can("staff", "reports.basic")).toBe(true);
  });
  it("keeps users, audit, settings and full reports owner-only", () => {
    for (const p of ["users.manage", "audit.view", "settings.manage", "reports.full"] as const) expect(can("staff", p)).toBe(false);
  });
});

describe("user schemas", () => {
  it("trims and lower-cases the email", () => {
    expect(userCreateSchema.parse({ email: "  New@Example.COM ", role: "staff" })).toEqual({ email: "new@example.com", name: "", role: "staff" });
  });
  it("rejects bad input", () => {
    expect(userCreateSchema.safeParse({ email: "nope", role: "staff" }).success).toBe(false);
    expect(userCreateSchema.safeParse({ email: "a@b.co", role: "admin" }).success).toBe(false);
    expect(userUpdateSchema.safeParse({}).success).toBe(false);
    expect(userUpdateSchema.safeParse({ is_active: "no" }).success).toBe(false);
  });
});
