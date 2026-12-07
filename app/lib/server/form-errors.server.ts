/**
 * Turns the errors entry and evidence writes throw into the `{ message,
 * errors }` an admin form shows, returned with status 400 (React Router's
 * form-validation pattern). Anything unexpected is rethrown.
 */
import { data } from "react-router";

import { EntryValidationError } from "@/lib/server/entries.server";
import { EvidenceRuleError } from "@/lib/server/evidence-rules.server";

export interface FormFailure {
  message?: string;
  errors?: Record<string, string>;
}

export function formFailure(failure: FormFailure) {
  return data({ ok: false as const, ...failure }, { status: 400 });
}

/** The field an evidence-rule error belongs beside, on the form that sent it. */
export function handleWriteError(error: unknown, evidenceField = "evidence_url") {
  if (error instanceof EvidenceRuleError) {
    return formFailure({ message: "Not saved: this needs a stronger source.", errors: { [evidenceField]: error.message } });
  }
  if (error instanceof EntryValidationError) {
    return formFailure({ message: error.message, errors: error.errors });
  }
  throw error;
}
