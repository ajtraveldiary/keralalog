import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";

import { createEntry, getEntry, updateEntry } from "./entries.server";
import { findMinisterInCharge } from "./minister.server";
import { addMinister, addPortfolio } from "./ministers.server";
import { HEALTH_DEPARTMENT, POWER_DEPARTMENT, entryInput } from "./test-helpers";

const db = env.DB;
const SOURCE = "https://example.gov.in/cabinet-notification.pdf";

let earlier: number;
let current: number;
let successor: number;

beforeEach(async () => {
  earlier = await addMinister(db, { nameEn: "Earlier Minister", nameMl: null, government: "LDF 2021" }, "admin@example.com");
  current = await addMinister(db, { nameEn: "Current Minister", nameMl: null, government: "UDF 2026" }, "admin@example.com");
  successor = await addMinister(db, { nameEn: "Successor", nameMl: null, government: "UDF 2026" }, "admin@example.com");

  await addPortfolio(db, { ministerId: earlier, departmentId: HEALTH_DEPARTMENT, startDate: "2021-05-20", endDate: "2026-05-17", sourceUrl: SOURCE }, "admin@example.com");
  await addPortfolio(db, { ministerId: current, departmentId: HEALTH_DEPARTMENT, startDate: "2026-05-18", endDate: "2026-10-31", sourceUrl: SOURCE }, "admin@example.com");
  await addPortfolio(db, { ministerId: successor, departmentId: HEALTH_DEPARTMENT, startDate: "2026-11-01", endDate: null, sourceUrl: SOURCE }, "admin@example.com");
});

describe("findMinisterInCharge", () => {
  it("finds the minister holding the department on the date", async () => {
    expect((await findMinisterInCharge(db, HEALTH_DEPARTMENT, "2026-06-10"))?.ministerId).toBe(current);
    expect((await findMinisterInCharge(db, HEALTH_DEPARTMENT, "2024-01-01"))?.ministerId).toBe(earlier);
    expect((await findMinisterInCharge(db, HEALTH_DEPARTMENT, "2026-12-01"))?.ministerId).toBe(successor);
  });

  it("includes the first and last day of a portfolio", async () => {
    expect((await findMinisterInCharge(db, HEALTH_DEPARTMENT, "2026-05-18"))?.ministerId).toBe(current);
    expect((await findMinisterInCharge(db, HEALTH_DEPARTMENT, "2026-10-31"))?.ministerId).toBe(current);
    expect((await findMinisterInCharge(db, HEALTH_DEPARTMENT, "2026-11-01"))?.ministerId).toBe(successor);
  });

  it("returns null when nobody is recorded for the department", async () => {
    expect(await findMinisterInCharge(db, POWER_DEPARTMENT, "2026-06-10")).toBeNull();
  });
});

describe("minister in charge on entries", () => {
  it("is filled from the department and incident date when an entry is saved", async () => {
    const id = await createEntry(db, entryInput({ incidentDate: "2026-06-10" }), [], "admin@example.com");
    expect((await getEntry(db, id)).ministers).toEqual([{ departmentId: HEALTH_DEPARTMENT, ministerName: "Current Minister" }]);
  });

  it("follows a change of incident date", async () => {
    const id = await createEntry(db, entryInput({ incidentDate: "2026-06-10" }), [], "admin@example.com");
    await updateEntry(db, id, entryInput({ incidentDate: "2026-11-20" }), "admin@example.com");
    expect((await getEntry(db, id)).ministers[0].ministerName).toBe("Successor");
  });

  it("is empty without an incident date", async () => {
    const id = await createEntry(db, entryInput({ incidentDate: null }), [], "admin@example.com");
    expect((await getEntry(db, id)).ministers[0].ministerName).toBeNull();
  });

  it("is filled for existing entries when a portfolio is added later", async () => {
    const id = await createEntry(
      db,
      entryInput({ incidentDate: "2026-06-10", departmentIds: [POWER_DEPARTMENT] }),
      [],
      "admin@example.com",
    );
    expect((await getEntry(db, id)).ministers[0].ministerName).toBeNull();

    await addPortfolio(db, { ministerId: current, departmentId: POWER_DEPARTMENT, startDate: "2026-05-18", endDate: null, sourceUrl: SOURCE }, "admin@example.com");
    expect((await getEntry(db, id)).ministers[0].ministerName).toBe("Current Minister");
  });
});
