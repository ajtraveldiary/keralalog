import { describe, expect, it } from "vitest";

import { assertCanSetVisibility, describePerson, initialVisibility, kindFromRole, VisibilityError, type PersonFacts } from "./name-visibility.server";

const adult: PersonFacts = { hasName: true, namedInSource: true, isMinor: false, sexualOffence: false, age: 40, protectedKey: false };

describe("initialVisibility (the plan's table)", () => {
  it("shows an adult the outlet named", () => {
    expect(initialVisibility(adult)).toBe("public");
  });

  it("hides everyone else", () => {
    expect(initialVisibility({ ...adult, hasName: false })).toBe("private");
    expect(initialVisibility({ ...adult, namedInSource: false })).toBe("private");
    expect(initialVisibility({ ...adult, isMinor: true })).toBe("private");
    expect(initialVisibility({ ...adult, age: 17 })).toBe("private");
    expect(initialVisibility({ ...adult, sexualOffence: true })).toBe("private");
    expect(initialVisibility({ ...adult, protectedKey: true })).toBe("private");
  });
});

describe("assertCanSetVisibility", () => {
  const facts = { ...adult, hiddenReason: null };

  it("always allows hiding a name", () => {
    expect(() => assertCanSetVisibility({ ...facts, isMinor: true }, "private")).not.toThrow();
  });

  it("never shows a protected name", () => {
    for (const change of [{ isMinor: true }, { age: 12 }, { sexualOffence: true }, { protectedKey: true }]) {
      expect(() => assertCanSetVisibility({ ...facts, ...change }, "public")).toThrow(VisibilityError);
    }
  });

  it("shows again a name an admin hid, but not one hidden on request or never printed", () => {
    expect(() => assertCanSetVisibility({ ...facts, hiddenReason: "admin" }, "public")).not.toThrow();
    expect(() => assertCanSetVisibility({ ...facts, hiddenReason: "removal_request" }, "public")).toThrow(/request/);
    expect(() => assertCanSetVisibility({ ...facts, namedInSource: false }, "public")).toThrow(/printed/);
    expect(() => assertCanSetVisibility({ ...facts, hasName: false }, "public")).toThrow(/no stored name/);
  });
});

describe("kindFromRole", () => {
  it("reads the role Gemini gives", () => {
    expect(kindFromRole("patient")).toBe("affected");
    expect(kindFromRole("accused contractor")).toBe("accused");
    expect(kindFromRole("arrested clerk")).toBe("accused");
    expect(kindFromRole("beneficiary of the appointment")).toBe("beneficiary");
    expect(kindFromRole("village officer")).toBe("official");
  });
});

describe("describePerson", () => {
  it("credits a shown name to its outlet", () => {
    expect(describePerson({ name: "Rajan K.", role: "patient", kind: "affected", age: 62, outlet: "Example News" }, "Karunagappally").text).toBe(
      "Rajan K., patient, 62, Karunagappally, as reported by Example News",
    );
  });

  it("says alleged for accused people and beneficiaries", () => {
    const person = describePerson({ name: "Suresh P.", role: "accused", kind: "accused", age: null, outlet: "Example News" }, null);
    expect(person.alleged).toBe(true);
    expect(person.text).toBe("Suresh P., accused (alleged), as reported by Example News");
  });

  it("describes an unnamed person by role, age and place only", () => {
    expect(describePerson({ name: null, role: "student", kind: "affected", age: 15, outlet: "Example News" }, "Kollam")).toMatchObject({
      name: null,
      credit: null,
      text: "Student, 15, Kollam",
    });
  });
});
