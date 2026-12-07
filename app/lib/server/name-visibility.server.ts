/**
 * Who may be named (project plan, "Visibility rule per person"), as plain
 * functions with no database or key access:
 *
 * | Situation                                              | Public site shows                         |
 * | ------------------------------------------------------ | ----------------------------------------- |
 * | Adult affected person, named in the source             | Name as printed, "as reported by [outlet]" |
 * | Adult accused or beneficiary, named in the source      | The same, with "alleged" wording           |
 * | Not named in the source                                | Role, age and place only                   |
 * | Minor, even if the outlet printed the name             | Role, age and place only (JJ Act, POCSO)   |
 * | Sexual-offence victim, even if the outlet printed it   | Role, age and place only (BNS s. 72)       |
 *
 * Admins may hide any name, and show again a name they hid; a protected name
 * can never be shown. The database enforces the same rules
 * (migrations/0006_people_private.sql), so a bug here can't publish one.
 */
import type { PersonKind } from "@/lib/entry-vocabulary";

export type NameVisibility = "public" | "private";

export interface PersonFacts {
  hasName: boolean;
  namedInSource: boolean;
  isMinor: boolean;
  sexualOffence: boolean;
  age: number | null;
  /** The name's key belongs to a protected person somewhere in the log. */
  protectedKey: boolean;
}

/** Minors and sexual-offence victims, and any name matching one of theirs. */
export function isProtected(facts: Omit<PersonFacts, "hasName" | "namedInSource">): boolean {
  return facts.isMinor || facts.sexualOffence || (facts.age !== null && facts.age < 18) || facts.protectedKey;
}

/** What the Worker sets when a person is stored. */
export function initialVisibility(facts: PersonFacts): NameVisibility {
  if (!facts.hasName || !facts.namedInSource || isProtected(facts)) return "private";
  return "public";
}

export class VisibilityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "VisibilityError";
  }
}

/** Refuses a change the rules don't allow. Hiding a name is always allowed. */
export function assertCanSetVisibility(
  facts: PersonFacts & { hiddenReason: "admin" | "removal_request" | null },
  to: NameVisibility,
): void {
  if (to === "private") return;
  if (facts.isMinor || (facts.age !== null && facts.age < 18)) throw new VisibilityError("A minor's name can never be made public.");
  if (facts.sexualOffence) throw new VisibilityError("A sexual-offence victim's name can never be made public.");
  if (facts.protectedKey) {
    throw new VisibilityError("This name matches a protected person's (a minor or a sexual-offence victim), so it can never be made public.");
  }
  if (!facts.hasName) throw new VisibilityError("There's no stored name to show.");
  if (!facts.namedInSource) throw new VisibilityError("Only a name the outlet printed can be shown.");
  if (facts.hiddenReason === "removal_request") {
    throw new VisibilityError("This name was hidden at the person's or family's request, so it stays hidden.");
  }
}

/** The kind a role from Gemini suggests; a reviewer can change it. */
export function kindFromRole(role: string): PersonKind {
  const text = role.toLowerCase();
  if (/accus|suspect|arrest|booked|charge[ds]|remand/.test(text)) return "accused";
  if (/beneficiar|appointee|appointed|favoured|recipient of/.test(text)) return "beneficiary";
  if (/official|officer|secretary|director|collector|superintendent|engineer|commissioner|tahsildar|\bdmo\b|\bdeo\b/.test(text)) return "official";
  return "affected";
}

/** Accused people and beneficiaries of a favour are described as alleged. */
export function isAlleged(kind: PersonKind): boolean {
  return kind === "accused" || kind === "beneficiary";
}

export interface PublicPerson {
  /** The name as printed, only when it may be shown. */
  name: string | null;
  /** "as reported by [outlet]", with the name. */
  credit: string | null;
  alleged: boolean;
  /** Role (with "alleged" where it applies), age and place. */
  description: string;
  /** One line for the entry page. */
  text: string;
}

/**
 * The public wording for one person. Pass `name` only for a name that may be
 * shown (public-queries.server.ts decrypts nothing else).
 */
export function describePerson(
  person: { name: string | null; role: string; kind: PersonKind; age: number | null; outlet: string | null },
  place: string | null,
): PublicPerson {
  const alleged = isAlleged(person.kind);
  const role = person.role.trim();
  const roleText = alleged && !/alleged/i.test(role) ? `${role} (alleged)` : role;
  const parts = [roleText, person.age !== null ? `${person.age}` : null, place?.trim() || null].filter(Boolean) as string[];
  const description = parts.length > 0 ? parts.join(", ") : "Person";
  const capitalised = description.charAt(0).toUpperCase() + description.slice(1);

  const name = person.name?.trim() || null;
  if (!name) return { name: null, credit: null, alleged, description: capitalised, text: capitalised };
  const credit = `as reported by ${person.outlet?.trim() || "the source"}`;
  return { name, credit, alleged, description, text: `${name}, ${description}, ${credit}` };
}
