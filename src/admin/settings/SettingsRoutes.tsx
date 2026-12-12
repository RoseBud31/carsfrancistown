// The Owner's settings area (brief 7). Loaded only when the Owner opens it.
import { Link, Route, Routes } from "react-router";
import { ChevronRight } from "lucide-react";
import { NotFound } from "../screens/Placeholders";
import { SettingsProvider } from "./shared";
import { ThemeScreen } from "./ThemeScreen";
import { TextScreen } from "./TextScreen";
import { AnnouncementScreen, ChatScreen, ContactScreen, SeoScreen, SocialScreen, SystemScreen } from "./FormScreens";
import { PageEditor, PagesScreen } from "./PagesScreen";
import { ListsScreen } from "./ListsScreen";

const GROUPS = [
  {
    title: "Look and words",
    items: [
      { to: "theme", label: "Theme and branding", hint: "Colours, font, logo, icon" },
      { to: "text", label: "Site text", hint: "Menu, home page, footer, every label" },
      { to: "pages", label: "Pages", hint: "About, Advertise, Terms, Privacy" },
      { to: "announcement", label: "Announcement bar", hint: "A notice across the top of the site" },
    ],
  },
  {
    title: "Details",
    items: [
      { to: "contact", label: "Contact details", hint: "Phones, WhatsApp, email, address, hours" },
      { to: "social", label: "Social links", hint: "Facebook, Instagram and others" },
      { to: "seo", label: "SEO", hint: "Google, share image, analytics" },
    ],
  },
  {
    title: "How it works",
    items: [
      { to: "lists", label: "Lists", hint: "Brands, models, body types, features" },
      { to: "chat", label: "AI chat", hint: "Assistant, questions and answers, daily limit" },
      { to: "system", label: "System", hint: "Advert duration, expired bin, photos" },
    ],
  },
];

function SettingsIndex() {
  return (
    <div className="flex flex-col gap-12">
      <header>
        <h1 className="text-display-s leading-none">Site settings</h1>
        <p className="mt-4 max-w-[60ch] text-muted">Changes show on the public site from the next page load. Every change is recorded in the audit log.</p>
      </header>
      {GROUPS.map((g) => (
        <section key={g.title}>
          <h2 className="text-2xl leading-none">{g.title}</h2>
          <ul className="mt-4 border-t border-rule">
            {g.items.map((i) => (
              <li key={i.to} className="border-b border-rule">
                <Link to={`/admin/settings/${i.to}`} className="flex min-h-16 items-center justify-between gap-4 py-3 hover:bg-paper-2">
                  <span>
                    <span className="block font-medium">{i.label}</span>
                    <span className="block text-sm text-muted">{i.hint}</span>
                  </span>
                  <ChevronRight className="size-5 shrink-0 text-muted" strokeWidth={1.75} aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

export default function SettingsRoutes() {
  return (
    <SettingsProvider>
      <Routes>
        <Route index element={<SettingsIndex />} />
        <Route path="theme" element={<ThemeScreen />} />
        <Route path="text" element={<TextScreen />} />
        <Route path="contact" element={<ContactScreen />} />
        <Route path="social" element={<SocialScreen />} />
        <Route path="announcement" element={<AnnouncementScreen />} />
        <Route path="seo" element={<SeoScreen />} />
        <Route path="chat" element={<ChatScreen />} />
        <Route path="system" element={<SystemScreen />} />
        <Route path="pages" element={<PagesScreen />} />
        <Route path="pages/new" element={<PageEditor />} />
        <Route path="pages/:slug" element={<PageEditor key="edit" />} />
        <Route path="lists" element={<ListsScreen />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </SettingsProvider>
  );
}
