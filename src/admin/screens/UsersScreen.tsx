// Users (Owner, brief 8.5): add staff by email and name, set the role,
// deactivate, see last sign-in. The API enforces every rule shown here.
import { useEffect, useId, useState, type FormEvent } from "react";
import { ROLES, type Role } from "../../shared/constants";
import { formatDateTime } from "../../shared/format";
import type { UserListItem } from "../../shared/schemas/users";
import { api, ApiError } from "../api";
import { useMe } from "../AdminApp";

const ROLE_LABEL: Record<Role, string> = { owner: "Owner", staff: "Staff" };

export function UsersScreen() {
  const [users, setUsers] = useState<UserListItem[] | null>(null);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    api<{ items: UserListItem[] }>("/users")
      .then((r) => setUsers(r.items))
      .catch((e: ApiError) => setLoadError(e.message));
  }, []);

  const replace = (item: UserListItem) => setUsers((list) => list?.map((u) => (u.id === item.id ? item : u)) ?? null);

  return (
    <div className="flex flex-col gap-14">
      <section>
        <h1 className="text-display-s leading-none">Users</h1>
        <p className="mt-4 max-w-[60ch] text-muted">
          People who can sign in to this dashboard. Staff post, renew and restore adverts. Owners can also manage users and the site's
          settings.
        </p>
      </section>

      <AddUser onAdded={(u) => setUsers((list) => [u, ...(list ?? [])])} />

      <section aria-labelledby="people-heading">
        <h2 id="people-heading" className="text-2xl leading-none">
          Everyone with access
        </h2>
        {loadError && (
          <p role="alert" className="mt-4 text-error">
            {loadError}
          </p>
        )}
        {users && (
          <ul className="mt-5 border-t border-rule">
            {users.map((u) => (
              <UserRow key={u.id} user={u} onChange={replace} onDelete={(id) => setUsers((l) => l?.filter((x) => x.id !== id) ?? null)} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

// ---------------------------------------------------------------------------

function AddUser({ onAdded }: { onAdded: (u: UserListItem) => void }) {
  const id = useId();
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<Role>("staff");
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [done, setDone] = useState("");

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    setDone("");
    try {
      const { item } = await api<{ item: UserListItem }>("/users", { method: "POST", body: { email, name, role } });
      onAdded(item);
      setDone(`Added ${item.email}. They can sign in at carsfrancistown.com/admin with a code sent to that email.`);
      setEmail("");
      setName("");
      setRole("staff");
    } catch (err) {
      const ae = err as ApiError;
      setErrors(ae.fields ?? { _: ae.message });
      const first = ae.fields && Object.keys(ae.fields)[0];
      if (first) (e.currentTarget.elements.namedItem(first) as HTMLElement | null)?.focus();
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby={`${id}-h`}>
      <h2 id={`${id}-h`} className="text-2xl leading-none">
        Add a person
      </h2>
      <form onSubmit={submit} noValidate className="mt-5 grid max-w-[44rem] gap-x-8 gap-y-2 sm:grid-cols-2">
        <div>
          <label htmlFor={`${id}-email`} className="label">
            Email
          </label>
          <input
            id={`${id}-email`}
            name="email"
            type="email"
            inputMode="email"
            autoComplete="off"
            spellCheck={false}
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-invalid={errors.email ? true : undefined}
            aria-describedby={`${id}-email-err`}
            className="input"
          />
          <p id={`${id}-email-err`} className="field-error">
            {errors.email}
          </p>
        </div>
        <div>
          <label htmlFor={`${id}-name`} className="label">
            Name
          </label>
          <input
            id={`${id}-name`}
            name="name"
            type="text"
            autoComplete="off"
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-invalid={errors.name ? true : undefined}
            aria-describedby={`${id}-name-err`}
            className="input"
          />
          <p id={`${id}-name-err`} className="field-error">
            {errors.name}
          </p>
        </div>
        <fieldset className="sm:col-span-2">
          <legend className="label mb-2">Role</legend>
          <div className="segments">
            {ROLES.map((r) => (
              <label key={r}>
                <input type="radio" name="role" value={r} checked={role === r} onChange={() => setRole(r)} />
                {ROLE_LABEL[r]}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-3 sm:col-span-2">
          <button type="submit" className="btn btn-ink btn-sm" disabled={busy} aria-busy={busy}>
            {busy ? "Adding…" : "Add person"}
          </button>
          {errors._ && (
            <p role="alert" className="text-error">
              {errors._}
            </p>
          )}
          {done && <p role="status">{done}</p>}
        </div>
      </form>
    </section>
  );
}

// ---------------------------------------------------------------------------

function UserRow({ user, onChange, onDelete }: { user: UserListItem; onChange: (u: UserListItem) => void; onDelete: (id: number) => void }) {
  const me = useMe();
  const self = user.id === me.id;
  const active = user.is_active === 1;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(user.name);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const patch = async (body: { name?: string; role?: Role; is_active?: boolean }) => {
    setBusy(true);
    setError("");
    try {
      const { item } = await api<{ item: UserListItem }>(`/users/${user.id}`, { method: "PATCH", body });
      onChange(item);
      setEditing(false);
    } catch (e) {
      setError((e as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    setError("");
    try {
      await api(`/users/${user.id}`, { method: "DELETE" });
      onDelete(user.id);
    } catch (e) {
      setError((e as ApiError).message);
      setBusy(false);
      setConfirmDelete(false);
    }
  };

  return (
    <li className={`grid gap-x-8 gap-y-3 border-b border-rule py-5 lg:grid-cols-[minmax(0,1fr)_auto] ${active ? "" : "text-muted"}`}>
      <div className="min-w-0">
        {editing ? (
          <form
            className="flex max-w-[28rem] items-end gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              patch({ name });
            }}
          >
            <label className="min-w-0 flex-1">
              <span className="visually-hidden">Name for {user.email}</span>
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" autoFocus />
            </label>
            <button type="submit" className="btn btn-ink btn-sm" disabled={busy}>
              Save
            </button>
            <button
              type="button"
              className="link flex h-11 items-center"
              onClick={() => {
                setEditing(false);
                setName(user.name);
              }}
            >
              Cancel
            </button>
          </form>
        ) : (
          <p className="font-display text-title font-bold tracking-[-0.02em]">{user.name || user.email}</p>
        )}
        <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
          {user.name && <span className="break-all">{user.email}</span>}
          <span className="font-medium text-ink">{ROLE_LABEL[user.role]}</span>
          {!active && <span>Deactivated</span>}
          {self && <span className="bg-accent px-2 text-accent-ink">You</span>}
          <span className={active ? "text-muted" : ""}>
            {user.last_login_at ? `Last signed in ${formatDateTime(user.last_login_at)}` : "Hasn't signed in yet"}
          </span>
        </p>
        {error && (
          <p role="alert" className="mt-2 text-error">
            {error}
          </p>
        )}
      </div>

      {!editing && (
        <div className="flex flex-wrap items-center gap-x-5 lg:justify-end">
          <RowAction onClick={() => setEditing(true)} disabled={busy}>
            {user.name ? "Edit name" : "Add name"}
          </RowAction>
          {!self && (
            <>
              <RowAction onClick={() => patch({ role: user.role === "owner" ? "staff" : "owner" })} disabled={busy || !active}>
                {user.role === "owner" ? "Make staff" : "Make owner"}
              </RowAction>
              <RowAction onClick={() => patch({ is_active: !active })} disabled={busy}>
                {active ? "Deactivate" : "Reactivate"}
              </RowAction>
              {user.last_login_at == null &&
                (confirmDelete ? (
                  <span className="flex items-center gap-x-4">
                    <span className="text-ink">Delete for good?</span>
                    <RowAction onClick={remove} disabled={busy}>
                      Yes, delete
                    </RowAction>
                    <RowAction onClick={() => setConfirmDelete(false)} disabled={busy}>
                      Keep
                    </RowAction>
                  </span>
                ) : (
                  <RowAction onClick={() => setConfirmDelete(true)} disabled={busy}>
                    Delete
                  </RowAction>
                ))}
            </>
          )}
        </div>
      )}
    </li>
  );
}

function RowAction({ onClick, disabled, children }: { onClick: () => void; disabled?: boolean; children: string }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className="link flex h-11 items-center text-ink disabled:cursor-not-allowed disabled:opacity-55">
      {children}
    </button>
  );
}
