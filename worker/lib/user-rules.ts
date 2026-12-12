// Rules for changing dashboard users, kept pure so they can be tested without D1.
import type { Role } from "../../src/shared/constants";

type Target = { id: number; role: Role; is_active: number; last_login_at: number | null };
type Change = { role?: Role; is_active?: boolean };

export type RuleError = { code: string; message: string };

/**
 * Checks an edit to a user. activeOwners counts active owners before the change.
 * The site must always keep at least one active owner, and an owner can't lock
 * themselves out (another owner has to do it).
 */
export function checkUserUpdate(actorId: number, target: Target, change: Change, activeOwners: number): RuleError | null {
  const losesOwner =
    target.role === "owner" && target.is_active === 1 && ((change.role !== undefined && change.role !== "owner") || change.is_active === false);
  if (target.id === actorId && (losesOwner || change.is_active === false)) {
    return { code: "self_lockout", message: "You can't remove your own owner access. Ask another owner to do it." };
  }
  if (losesOwner && activeOwners <= 1) {
    return { code: "last_owner", message: "There must always be at least one active owner." };
  }
  return null;
}

/**
 * Only people who have never signed in can be deleted outright (a typo in an
 * email, say). Anyone who has used the dashboard is deactivated instead, so the
 * audit log and "created by" on adverts still name them.
 */
export function checkUserDelete(actorId: number, target: Target, activeOwners: number): RuleError | null {
  if (target.id === actorId) return { code: "self_delete", message: "You can't delete yourself." };
  if (target.last_login_at != null) {
    return { code: "has_signed_in", message: "This person has used the dashboard. Deactivate them instead, so their history stays." };
  }
  if (target.role === "owner" && target.is_active === 1 && activeOwners <= 1) {
    return { code: "last_owner", message: "There must always be at least one active owner." };
  }
  return null;
}
