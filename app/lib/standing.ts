/**
 * How far an allegation has been tested (build plan step 6). A corruption
 * case is "alleged" until a court decides it; a favour or backdoor
 * appointment is "alleged" until an official finding or a court order
 * confirms it. Shared by the entry page, entry cards and the section views.
 */
import { caseStageLabel, isCaseStage, type CaseStage } from "@/lib/entry-vocabulary";

/**
 * A case's stage now: its latest update that set a stage, else the stage the
 * entry recorded when it was first reported, else "allegation".
 */
export function currentCaseStage(initial: unknown, latestUpdate: unknown): CaseStage {
  if (isCaseStage(latestUpdate)) return latestUpdate;
  if (isCaseStage(initial)) return initial;
  return "allegation";
}

export interface Standing {
  /** Set when the entry carries the Corruption category. */
  caseStage: CaseStage | null;
  /** Set when the entry carries the Favouritism & Nepotism category. */
  favour: { confirmedBy: string | null; favourType: string | null } | null;
}

export interface StandingFlag {
  label: string;
  /** "alleged" until a court or an official finding has decided it. */
  tone: "alleged" | "decided";
}

/** Undecided stages, in "alleged" wording. */
const ALLEGED_AT: Record<Exclude<CaseStage, "convicted" | "acquitted" | "closed">, string> = {
  allegation: "Alleged",
  inquiry: "Alleged · under inquiry",
  fir: "Alleged · FIR registered",
  chargesheet: "Alleged · chargesheet filed",
};

const CONFIRMED_BY: Record<string, string> = {
  official_finding: "Confirmed by an official finding",
  court_order: "Confirmed by a court order",
};

export function standingFlags(standing: Standing): StandingFlag[] {
  const flags: StandingFlag[] = [];
  const stage = standing.caseStage;
  if (stage === "convicted" || stage === "acquitted") {
    flags.push({ label: caseStageLabel(stage), tone: "decided" });
  } else if (stage === "closed") {
    flags.push({ label: "Case closed without a verdict", tone: "decided" });
  } else if (stage) {
    flags.push({ label: ALLEGED_AT[stage], tone: "alleged" });
  }
  if (standing.favour) {
    const confirmed = standing.favour.confirmedBy ? CONFIRMED_BY[standing.favour.confirmedBy] : undefined;
    if (confirmed) flags.push({ label: confirmed, tone: "decided" });
    else {
      const kind = standing.favour.favourType === "job_appointment" ? "backdoor appointment" : "favour";
      flags.push({ label: `Alleged ${kind}`, tone: "alleged" });
    }
  }
  return flags;
}
