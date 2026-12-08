import { type RouteConfig, index, layout, prefix, route } from "@react-router/dev/routes";

export default [
  // Stored evidence files (resource routes): public only while their entry is Verified.
  route("posters/:file", "routes/files/public-file.ts", { id: "public-poster" }),
  route("documents/:file", "routes/files/public-file.ts", { id: "public-document" }),

  // Public site: header, footer and every reader-facing page.
  layout("routes/public/layout.tsx", [
    index("routes/public/home.tsx"),
    route("entries/:slug", "routes/public/entry.tsx"),
    route("categories/:slug", "routes/public/place.tsx", { id: "public-category" }),
    route("departments/:slug", "routes/public/place.tsx", { id: "public-department" }),
    route("districts/:slug", "routes/public/place.tsx", { id: "public-district" }),
    route("search", "routes/public/search.tsx"),
    route("about", "routes/public/about.tsx"),
    route("legal", "routes/public/legal.tsx"),
    // Any unknown address renders a 404 inside the public layout.
    route("*", "routes/public/not-found.tsx"),
  ]),

  // Admin and volunteer area: Cloudflare Access, checked again by the layout's middleware.
  ...prefix("admin", [
    layout("routes/admin/layout.tsx", [
      index("routes/admin/home.tsx"),
      route("read", "routes/admin/read-link.tsx"),
      route("reviews/:id", "routes/admin/review.tsx"),
      route("entries/new", "routes/admin/entry-new.tsx"),
      route("entries/:id", "routes/admin/entry-edit.tsx"),
      route("entries/:id/evidence", "routes/admin/entry-evidence.tsx"),
      route("entries/:id/people", "routes/admin/entry-people.tsx"),
      route("entries/:id/updates", "routes/admin/entry-updates.tsx"),
      route("files/:kind/:file", "routes/admin/stored-file.ts"),
      route("ministers", "routes/admin/ministers.tsx"),
      route("indicators", "routes/admin/indicators.tsx"),
      route("*", "routes/admin/not-found.tsx"),
    ]),
  ]),
] satisfies RouteConfig;
