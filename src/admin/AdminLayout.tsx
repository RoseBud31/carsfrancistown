import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router";
import {
  ArchiveRestore, BarChart3, CarFront, ExternalLink, LayoutGrid, Menu, ScrollText, Settings, Store, Users, X, type LucideIcon,
} from "lucide-react";
import { can, type Permission } from "../shared/permissions";
import { useMe } from "./AdminApp";

type Item = { to: string; label: string; icon: LucideIcon; need?: Permission };

// Menus come from the permission map, so Owner and Staff see different ones.
const WORK: Item[] = [
  { to: "/admin", label: "Home", icon: LayoutGrid },
  { to: "/admin/adverts", label: "Adverts", icon: CarFront, need: "adverts.manage" },
  { to: "/admin/dealers", label: "Dealers", icon: Store, need: "dealers.manage" },
  { to: "/admin/bin", label: "Expired bin", icon: ArchiveRestore, need: "adverts.manage" },
  { to: "/admin/reports", label: "Reports", icon: BarChart3, need: "reports.basic" },
];
const OWNER: Item[] = [
  { to: "/admin/users", label: "Users", icon: Users, need: "users.manage" },
  { to: "/admin/settings", label: "Site settings", icon: Settings, need: "settings.manage" },
  { to: "/admin/audit", label: "Audit log", icon: ScrollText, need: "audit.view" },
];

const ROLE_LABEL = { owner: "Owner", staff: "Staff" } as const;

export function AdminLayout() {
  const me = useMe();
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => setOpen(false), [pathname]);

  const allowed = (items: Item[]) => items.filter((i) => !i.need || can(me.role, i.need));
  const work = allowed(WORK);
  const owner = allowed(OWNER);

  const account = (
      <div className="mt-8 flex flex-col gap-1 text-sm">
        <p className="font-medium break-all">{me.name || me.email}</p>
        {me.name && <p className="break-all text-muted">{me.email}</p>}
        <p className="text-muted">{ROLE_LABEL[me.role]}</p>
        <a href="/" className="link mt-2 flex h-11 w-fit items-center gap-2">
          View website
          <ExternalLink className="size-4" strokeWidth={1.75} aria-hidden />
        </a>
        <DevSwitcher />
      </div>
  );

  const nav = (
    <nav aria-label="Dashboard" className="flex flex-col gap-8">
      <NavGroup items={work} />
      {owner.length > 0 && <NavGroup title="Owner" items={owner} />}
    </nav>
  );

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[16rem_minmax(0,1fr)]">
      {/* Phone: a top bar with a menu. */}
      <header className="flex h-14 items-center justify-between bg-paper-2 px-4 lg:hidden">
        <Mark />
        <button
          type="button"
          className="-mr-2 grid size-11 place-items-center"
          aria-expanded={open}
          aria-controls="admin-nav"
          aria-label={open ? "Close menu" : "Open menu"}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? <X className="size-6" strokeWidth={1.75} aria-hidden /> : <Menu className="size-6" strokeWidth={1.75} aria-hidden />}
        </button>
      </header>
      {open && (
        <div id="admin-nav" className="bg-paper-2 px-4 pt-2 pb-6 lg:hidden">
          {nav}
          {account}
        </div>
      )}

      {/* Desktop: a sidebar. */}
      <aside className="sticky top-0 hidden h-dvh flex-col overflow-y-auto bg-paper-2 px-4 py-6 lg:flex">
        <Mark />
        <div className="mt-10 flex-1">{nav}</div>
        {account}
      </aside>

      <main id="main" className="min-w-0 px-4 pt-6 pb-16 sm:px-6 lg:px-10 lg:pt-10">
        <div className="mx-auto max-w-[68rem]">
          <Outlet />
        </div>
      </main>
    </div>
  );

}

function Mark() {
  return (
    <Link to="/admin" className="wordmark self-start py-2" aria-label="Dashboard home">
      <b>Cars Francistown</b>
      <span>Dashboard</span>
    </Link>
  );
}

function NavGroup({ title, items }: { title?: string; items: Item[] }) {
  return (
    <div>
      {title && <p className="mb-2 px-3 text-sm font-medium text-muted">{title}</p>}
      <ul className="flex flex-col gap-0.5">
        {items.map((i) => (
          <li key={i.to}>
            <NavLink
              to={i.to}
              end={i.to === "/admin"}
              className={({ isActive }) =>
                `relative flex h-11 items-center gap-3 px-3 transition-colors duration-(--dur-short) ${
                  isActive ? "bg-paper font-medium before:absolute before:inset-y-0 before:left-0 before:w-1 before:bg-accent" : "hover:bg-paper-3"
                }`
              }
            >
              <i.icon className="size-[18px] shrink-0 text-muted" strokeWidth={1.75} aria-hidden />
              {i.label}
            </NavLink>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Local development only: switch the fake Access user. The server ignores this outside localhost. */
function DevSwitcher() {
  if (!["localhost", "127.0.0.1"].includes(location.hostname)) return null;
  return (
    <div className="mt-4 text-muted">
      <p>Development: sign in as</p>
      <ul className="mt-1">
        {["owner@example.com", "staff@example.com", "stranger@example.com"].map((e) => (
          <li key={e}>
            <a className="link flex h-9 items-center" href={`/api/dev/login-as?email=${encodeURIComponent(e)}`}>
              {e}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
