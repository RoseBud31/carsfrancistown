// The dashboard (a separate lazy chunk; public visitors never download it).
// The server already refused anyone who isn't an active user before sending
// this page; /me tells the app who is signed in and therefore which menus to show.
import { Suspense, createContext, lazy, useContext, useEffect, useState, type ReactNode } from "react";
import { Route, Routes } from "react-router";
import type { Role } from "../shared/constants";
import type { LifecycleSettings } from "../shared/lifecycle";
import { can, type Permission } from "../shared/permissions";
import { api, ApiError } from "./api";
import { AdminLayout } from "./AdminLayout";
import { HomeScreen } from "./screens/HomeScreen";
import { UsersScreen } from "./screens/UsersScreen";
import { AuditScreen } from "./screens/AuditScreen";
import { ReportsScreen } from "./screens/ReportsScreen";
import { AdvertsScreen } from "./adverts/AdvertsScreen";
import { AdvertFormScreen } from "./adverts/AdvertForm";
import { BinScreen } from "./adverts/BinScreen";
import { DealerScreen, DealersScreen, NewDealerScreen } from "./dealers/DealersScreen";
import { Forbidden, NotFound } from "./screens/Placeholders";

const SettingsRoutes = lazy(() => import("./settings/SettingsRoutes"));

export type Me = { id: number; email: string; name: string; role: Role; lifecycle: LifecycleSettings };

const MeContext = createContext<Me | null>(null);

export function useMe(): Me {
  const me = useContext(MeContext);
  if (!me) throw new Error("useMe outside the dashboard");
  return me;
}

export function AdminApp() {
  const [state, setState] = useState<{ me?: Me; error?: ApiError }>({});

  useEffect(() => {
    document.title = "Dashboard | Cars Francistown";
    api<{ user: Omit<Me, "lifecycle">; lifecycle: LifecycleSettings }>("/me")
      .then((r) => setState({ me: { ...r.user, lifecycle: r.lifecycle } }))
      .catch((e: ApiError) => setState({ error: e }));
  }, []);

  if (state.error) return <Blocked error={state.error} />;
  if (!state.me) return null;

  return (
    <MeContext.Provider value={state.me}>
      <Routes>
        <Route element={<AdminLayout />}>
          <Route index element={<HomeScreen />} />
          <Route path="adverts" element={<Guard need="adverts.manage"><AdvertsScreen /></Guard>} />
          <Route path="adverts/new" element={<Guard need="adverts.manage"><AdvertFormScreen /></Guard>} />
          <Route path="adverts/:id" element={<Guard need="adverts.manage"><AdvertFormScreen /></Guard>} />
          <Route path="dealers" element={<Guard need="dealers.manage"><DealersScreen /></Guard>} />
          <Route path="dealers/new" element={<Guard need="dealers.manage"><NewDealerScreen /></Guard>} />
          <Route path="dealers/:id" element={<Guard need="dealers.manage"><DealerScreen /></Guard>} />
          <Route path="bin" element={<Guard need="adverts.manage"><BinScreen /></Guard>} />
          <Route path="reports" element={<Guard need="reports.basic"><ReportsScreen /></Guard>} />
          <Route path="users" element={<Guard need="users.manage"><UsersScreen /></Guard>} />
          <Route path="settings/*" element={<Guard need="settings.manage"><Suspense fallback={<p className="text-muted">Loading</p>}><SettingsRoutes /></Suspense></Guard>} />
          <Route path="audit" element={<Guard need="audit.view"><AuditScreen /></Guard>} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </MeContext.Provider>
  );
}

/** Shows a screen only to roles that have the permission. The API checks again on every call. */
function Guard({ need, children }: { need: Permission; children: ReactNode }) {
  const me = useMe();
  return can(me.role, need) ? children : <Forbidden />;
}

/** Signed out or removed while the dashboard was open. */
function Blocked({ error }: { error: ApiError }) {
  const heading = error.status === 403 ? "You don't have access" : "You're signed out";
  return (
    <main className="wrap py-16">
      <h1 className="text-display-s leading-none">{heading}</h1>
      <p className="lead mt-4">{error.message}</p>
      <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
        <button type="button" className="btn btn-ink" onClick={() => location.reload()}>
          Reload
        </button>
        <a href="/" className="link flex h-11 items-center">
          Go to the website
        </a>
      </div>
    </main>
  );
}
