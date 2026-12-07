/**
 * The private-data boundary (build plan conventions): nothing a public page
 * loads may reach app/lib/server/private/, directly or through other modules,
 * and the only read of people_private outside it is the guarded query in
 * public-queries.server.ts. Checked on the source, so it covers routes no
 * other test renders. Type-only imports are erased at build time and ignored.
 */
import { describe, expect, it } from "vitest";

const sources = import.meta.glob(["/app/**/*.ts", "/app/**/*.tsx", "!/app/**/*.test.ts"], {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

const PRIVATE_DIR = "/app/lib/server/private/";

function normalise(path: string): string {
  const parts: string[] = [];
  for (const part of path.split("/")) {
    if (part === "..") parts.pop();
    else if (part !== "." && part !== "") parts.push(part);
  }
  return `/${parts.join("/")}`;
}

function resolve(from: string, specifier: string): string | null {
  let base: string;
  if (specifier.startsWith("@/")) base = `/app/${specifier.slice(2)}`;
  else if (specifier.startsWith(".")) base = normalise(`${from.slice(0, from.lastIndexOf("/"))}/${specifier}`);
  else return null;
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`]) {
    if (candidate in sources) return candidate;
  }
  return null;
}

/** Value imports and re-exports of a module (not `import type`). */
function imports(file: string): string[] {
  const code = sources[file];
  const found: string[] = [];
  const statement = /(?:^|\n)\s*(?:import|export)\s+(type\s+)?(?:[\s\S]*?\s+from\s+)?["']([^"']+)["']/g;
  for (const match of code.matchAll(statement)) {
    if (match[1]) continue;
    const resolved = resolve(file, match[2]);
    if (resolved) found.push(resolved);
  }
  return found;
}

/** Every module a file loads, and the chain that reaches each. */
function reach(entry: string): Map<string, string[]> {
  const paths = new Map<string, string[]>([[entry, [entry]]]);
  const queue = [entry];
  while (queue.length > 0) {
    const file = queue.shift()!;
    for (const next of imports(file)) {
      if (paths.has(next)) continue;
      paths.set(next, [...paths.get(file)!, next]);
      queue.push(next);
    }
  }
  return paths;
}

const publicEntries = Object.keys(sources).filter(
  (file) => file === "/app/root.tsx" || file.startsWith("/app/routes/public/") || file.startsWith("/app/routes/files/"),
);

describe("private data boundary", () => {
  it("finds the app's modules", () => {
    expect(publicEntries).toContain("/app/routes/public/home.tsx");
    expect(publicEntries).toContain("/app/routes/files/public-file.ts");
    // The check works: an admin route that uses people does reach private/.
    expect([...reach("/app/routes/admin/entry-people.tsx").keys()]).toContain(`${PRIVATE_DIR}people.server.ts`);
  });

  it("no public page loads anything under private/", () => {
    const leaks = publicEntries.flatMap((entry) =>
      [...reach(entry)].filter(([file]) => file.startsWith(PRIVATE_DIR)).map(([, chain]) => chain.join(" → ")),
    );
    expect(leaks).toEqual([]);
  });

  it("only private/ and the guarded public query use people_private in SQL", () => {
    const readers = Object.entries(sources)
      .filter(([, code]) => /(?:FROM|JOIN|INTO|UPDATE)\s+people_private/i.test(code))
      .map(([file]) => file)
      .filter((file) => !file.startsWith(PRIVATE_DIR));
    expect(readers.sort()).toEqual(["/app/lib/server/public-queries.server.ts"]);
    expect(sources["/app/lib/server/public-queries.server.ts"]).toContain("CASE WHEN ${SHOWABLE_NAME_SQL} THEN p.name_encrypted END");
  });
});
