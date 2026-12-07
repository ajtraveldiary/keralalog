import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";

import { createEntry } from "../entries.server";
import type { NameCipher } from "../name-cipher.server";
import { VisibilityError } from "../name-visibility.server";
import { publicPeople } from "../public-queries.server";
import { article, databaseDump, entryInput, testCipher } from "../test-helpers";
import { addPerson, listPeople, markProtected, removePerson, setVisibility, updatePerson, type PersonInput } from "./people.server";

let names: NameCipher;
beforeAll(async () => {
  names = await testCipher();
});

function person(overrides: Partial<PersonInput> = {}): PersonInput {
  return {
    role: "patient",
    kind: "affected",
    age: 40,
    gender: "M",
    name: "Rajan K.",
    nameEnglish: "Rajan K",
    namedInSource: true,
    isMinor: false,
    sexualOffence: false,
    sourceOutlet: "Example News",
    ...overrides,
  };
}

async function entry(): Promise<number> {
  return createEntry(env.DB, entryInput(), [article()], "admin@example.com");
}

/** Approves an entry and archives its article, so it is public (Verified). */
async function makePublic(id: number) {
  await env.DB.batch([
    env.DB.prepare(`UPDATE incidents SET workflow_status = 'verified', approved_by = 'a', approved_at = 'now' WHERE id = ?`).bind(id),
    env.DB.prepare(`UPDATE evidence SET archive_status = 'archived', archive_url = 'https://web.archive.org/web/2026/https://news.example.com/x' WHERE incident_id = ?`).bind(id),
  ]);
}

async function only(id: number) {
  const [first] = await listPeople(env.DB, names, { incidentId: id });
  return first;
}

describe("adding people", () => {
  it("shows an adult the outlet named, and logs the change without the name", async () => {
    const id = await entry();
    await addPerson(env.DB, names, id, person({ name: "Leela Menon", nameEnglish: "Leela Menon" }), "admin@example.com");
    expect(await only(id)).toMatchObject({ name: "Leela Menon", visibility: "public", isProtected: false });

    const audit = await env.DB.prepare(`SELECT after FROM audit_log WHERE entity = 'person' AND incident_id = ?`).bind(id).first<{ after: string }>();
    expect(audit?.after).toContain("stored, encrypted");
    expect(audit?.after).not.toContain("Leela");
  });

  it("refuses a name when the keys aren't set", async () => {
    const id = await entry();
    await expect(addPerson(env.DB, null, id, person(), "a")).rejects.toThrow(/NAME_ENC_KEY/);
    await addPerson(env.DB, null, id, person({ name: null }), "a");
    expect(await only(id)).toMatchObject({ hasName: false, visibility: "private" });
  });
});

describe("protected names never become public", () => {
  it("through the rules: a minor or a sexual-offence victim stays private", async () => {
    const id = await entry();
    await addPerson(env.DB, names, id, person({ name: "Anu S.", nameEnglish: "Anu S", age: 14 }), "a");
    await addPerson(env.DB, names, id, person({ name: "Bindu R.", nameEnglish: "Bindu R", sexualOffence: true }), "a");
    const [minor, victim] = await listPeople(env.DB, names, { incidentId: id });
    expect(minor).toMatchObject({ isMinor: true, visibility: "private" });
    expect(victim).toMatchObject({ sexualOffence: true, visibility: "private" });

    await expect(setVisibility(env.DB, id, minor.id, "public", "a")).rejects.toBeInstanceOf(VisibilityError);
    await expect(setVisibility(env.DB, id, victim.id, "public", "a")).rejects.toBeInstanceOf(VisibilityError);
  });

  it("through the database: no direct update or insert can show one, or lift the protection", async () => {
    const id = await entry();
    await addPerson(env.DB, names, id, person({ name: "Anil V.", nameEnglish: "Anil V", isMinor: true, age: null }), "a");
    const minor = await only(id);

    await expect(env.DB.prepare(`UPDATE people_private SET name_visibility = 'public' WHERE id = ?`).bind(minor.id).run()).rejects.toThrow();
    await expect(env.DB.prepare(`UPDATE people_private SET is_minor = 0 WHERE id = ?`).bind(minor.id).run()).rejects.toThrow();
    await expect(
      env.DB.prepare(
        `INSERT INTO people_private (incident_id, role, kind, age, name_encrypted, name_key, named_in_source, is_minor, name_visibility, created_by, updated_by)
         VALUES (?, 'student', 'affected', 12, 'v1.a.b', ?, 1, 0, 'public', 'a', 'a')`,
      )
        .bind(id, "0".repeat(64))
        .run(),
    ).rejects.toThrow();
    expect(await only(id)).toMatchObject({ isMinor: true, visibility: "private" });
  });

  it("through removing and adding again: the name key stays protected, in any spelling", async () => {
    const id = await entry();
    await addPerson(env.DB, names, id, person({ name: "Rajeev T.", nameEnglish: "Rajeev T", sexualOffence: true }), "a");
    await removePerson(env.DB, id, (await only(id)).id, "a");

    await addPerson(env.DB, names, id, person({ name: "Rajiv T.", nameEnglish: "T. Rajiv" }), "a");
    const again = await only(id);
    expect(again).toMatchObject({ protectedKey: true, isProtected: true, visibility: "private" });
    await expect(setVisibility(env.DB, id, again.id, "public", "a")).rejects.toThrow(/protected person/);
    await expect(env.DB.prepare(`UPDATE people_private SET name_visibility = 'public' WHERE id = ?`).bind(again.id).run()).rejects.toThrow();
  });

  it("through another entry: protecting a name hides it wherever it was shown", async () => {
    const shown = await entry();
    await addPerson(env.DB, names, shown, person({ name: "Biju M.", nameEnglish: "Biju M" }), "a");
    expect((await only(shown)).visibility).toBe("public");

    const other = await entry();
    await addPerson(env.DB, names, other, person({ name: "Biju M.", nameEnglish: "Biju M", role: "student", age: null }), "a");
    await markProtected(env.DB, other, (await only(other)).id, "minor", "a");
    expect(await only(shown)).toMatchObject({ visibility: "private", protectedKey: true });
  });

  it("through an edit: a new age under 18 makes the person a minor", async () => {
    const id = await entry();
    await addPerson(env.DB, names, id, person({ name: "Sona P.", nameEnglish: "Sona P" }), "a");
    const before = await only(id);
    await updatePerson(env.DB, id, before.id, { role: "student", kind: "affected", age: 16, gender: "F", sourceOutlet: null }, "a");
    expect(await only(id)).toMatchObject({ isMinor: true, visibility: "private", role: "student" });
  });

  it("through the public query: only shown names of Verified entries are decrypted", async () => {
    const id = await entry();
    await addPerson(env.DB, names, id, person({ name: "Leela Menon", nameEnglish: "Leela Menon", age: 52 }), "a");
    await addPerson(env.DB, names, id, person({ name: "Anu Mol", nameEnglish: "Anu Mol", role: "student", age: 13 }), "a");
    await addPerson(env.DB, names, id, person({ name: null, role: "accused", kind: "accused", age: 30 }), "a");

    expect(await publicPeople(env.DB, [id], names)).toEqual([]); // not yet Verified
    await makePublic(id);

    const shown = await publicPeople(env.DB, [id], names);
    expect(shown.map((row) => row.text)).toEqual([
      "Leela Menon, patient, 52, Karunagappally, as reported by Example News",
      "Student, 13, Karunagappally",
      "Accused (alleged), 30, Karunagappally",
    ]);
    expect(JSON.stringify(shown)).not.toContain("Anu");
    expect((await publicPeople(env.DB, [id], null)).every((row) => row.name === null)).toBe(true);
  });
});

describe("requests to hide a name", () => {
  it("hides the name for good and logs the request without it", async () => {
    const id = await entry();
    await addPerson(env.DB, names, id, person({ name: "Mini Joseph", nameEnglish: "Mini Joseph" }), "a");
    const shown = await only(id);
    await setVisibility(env.DB, id, shown.id, "private", "admin@example.com", { reason: "removal_request", details: "Email from the family, 7 Dec" });

    expect(await only(id)).toMatchObject({ visibility: "private", hiddenReason: "removal_request" });
    await expect(setVisibility(env.DB, id, shown.id, "public", "a")).rejects.toThrow(/request/);
    const request = await env.DB.prepare(`SELECT kind, status, details FROM removal_requests WHERE person_id = ?`).bind(shown.id).first();
    expect(request).toMatchObject({ kind: "name", status: "done", details: "Email from the family, 7 Dec" });
  });

  it("lets an admin show again a name they hid themselves", async () => {
    const id = await entry();
    await addPerson(env.DB, names, id, person({ name: "Joy Thomas", nameEnglish: "Joy Thomas" }), "a");
    const shown = await only(id);
    await setVisibility(env.DB, id, shown.id, "private", "a");
    await setVisibility(env.DB, id, shown.id, "public", "a");
    expect((await only(id)).visibility).toBe("public");
  });
});

describe("the database", () => {
  it("holds no name in plain text, in any table", async () => {
    const dump = await databaseDump(env.DB);
    for (const name of ["Rajan", "Leela", "Anu", "Bindu", "Anil", "Rajeev", "Rajiv", "Biju", "Sona", "Mini Joseph", "Joy Thomas"]) {
      expect(dump).not.toContain(name);
    }
  });
});
