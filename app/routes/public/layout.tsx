import { Outlet } from "react-router";
import { SiteFooter } from "@/components/site/site-footer";
import { SiteHeader, type SiteNavItem } from "@/components/site/site-header";

const NAV: SiteNavItem[] = [
  { to: "/", label: "Dashboard", end: true },
  { to: "/search", label: "Search" },
];

export default function PublicLayout() {
  return (
    <>
      <SiteHeader nav={NAV} />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6 sm:py-10">
        <Outlet />
      </main>
      <SiteFooter />
    </>
  );
}
