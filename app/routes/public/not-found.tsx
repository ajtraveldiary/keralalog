import { Link, data } from "react-router";
import { pageMeta } from "@/lib/site";

/** Sends a real 404 status while still rendering inside the public layout. */
export function loader() {
  return data(null, { status: 404 });
}

export function meta() {
  return pageMeta("Page not found");
}

export default function NotFound() {
  return (
    <div className="flex max-w-2xl flex-col gap-3">
      <h1 className="text-display-4-semibold text-text-primary">Page not found</h1>
      <p className="text-title-3-regular text-text-secondary">
        Nothing is published at this address. Check the link, or{" "}
        <Link
          to="/"
          className="rounded-sm text-text-primary underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring"
        >
          go to the home page
        </Link>
        .
      </p>
    </div>
  );
}
