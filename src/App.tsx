// Routes. React Router is used in declarative mode (not the data router) to
// keep the public bundle small: the data router adds ~17 KB gzipped.
//
// The public pages are all in the main bundle (about 14 KB gzipped together),
// so the first render happens in one step as soon as the script has run:
// nothing to wait for, so no blank frame and nothing jumping on a refresh
// (see src/main.tsx). The dashboard is a separate chunk that public visitors
// never download.
import { lazy, Suspense, type ReactNode } from "react";
import { Route, Routes } from "react-router";
import { PublicLayout } from "./public-site/PublicLayout";
import { HomePage } from "./public-site/pages/HomePage";
import { NotFoundPage } from "./public-site/pages/NotFoundPage";
import { ListingDetailPage } from "./public-site/pages/ListingDetailPage";
import { PartsPage, RentalsPage, ServicesPage, VehiclesPage } from "./public-site/pages/ListingsPage";
import { DealerPage, DealersPage } from "./public-site/pages/DealersPage";
import { ContactPage, ContentPage } from "./public-site/pages/InfoPages";
import { SavedPage } from "./public-site/pages/SavedPage";

const AdminApp = lazy(() => import("./admin/AdminApp").then((m) => ({ default: m.AdminApp })));

const page = (el: ReactNode) => <Suspense fallback={null}>{el}</Suspense>;

export function App() {
  return (
    <Routes>
      <Route element={<PublicLayout />}>
        <Route index element={<HomePage />} />
        <Route path="vehicles" element={<VehiclesPage />} />
        <Route path="rentals" element={<RentalsPage />} />
        <Route path="services" element={<ServicesPage />} />
        <Route path="parts" element={<PartsPage />} />
        <Route path="vehicles/:stock" element={<ListingDetailPage />} />
        <Route path="rentals/:stock" element={<ListingDetailPage />} />
        <Route path="services/:stock" element={<ListingDetailPage />} />
        <Route path="parts/:stock" element={<ListingDetailPage />} />
        <Route path="dealers" element={<DealersPage />} />
        <Route path="dealers/:slug" element={<DealerPage />} />
        <Route path="p/:slug" element={<ContentPage />} />
        <Route path="contact" element={<ContactPage />} />
        <Route path="saved" element={<SavedPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
      <Route path="/admin/*" element={page(<AdminApp />)} />
    </Routes>
  );
}
