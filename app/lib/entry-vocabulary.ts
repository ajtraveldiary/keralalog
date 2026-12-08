/**
 * The fixed vocabularies an entry uses, with their labels. Values match the
 * CHECK lists in migrations/0002_entries.sql and Gemini's enums in the project
 * plan; change both together.
 */
import type { FieldDefinition } from "@/lib/fields";

export interface Option<T extends string = string> {
  value: T;
  label: string;
}

export const ENTRY_TYPE_VALUES = [
  "incident",
  "ongoing_issue",
  "policy_decision",
  "broken_promise",
  "delayed_project",
  "official_finding",
] as const;
export type EntryType = (typeof ENTRY_TYPE_VALUES)[number];

export interface EntryTypeDefinition extends Option<EntryType> {
  example: string;
  /** Stored in `incidents.type_fields`. Incident date, place and harm figures are core columns. */
  fields: FieldDefinition[];
}

export const ENTRY_TYPES: EntryTypeDefinition[] = [
  {
    value: "incident",
    label: "Incident",
    example: "Patient dies after treatment delay",
    fields: [],
  },
  {
    value: "ongoing_issue",
    label: "Ongoing issue",
    example: "Ration shops without rice for months",
    fields: [
      { key: "start_date", label: "Start date", type: "date" },
      {
        key: "state",
        label: "Open or resolved",
        type: "select",
        options: [
          { value: "open", label: "Open" },
          { value: "resolved", label: "Resolved" },
        ],
      },
      { key: "people_affected_estimate", label: "People affected (estimate)", type: "number" },
    ],
  },
  {
    value: "policy_decision",
    label: "Policy decision",
    example: "Scheme cut, fee hike, harmful order",
    fields: [
      { key: "order_date", label: "Order or announcement date", type: "date" },
      { key: "order_number", label: "Order number", type: "text" },
      { key: "who_is_affected", label: "Who is affected", type: "text" },
    ],
  },
  {
    value: "broken_promise",
    label: "Broken promise",
    example: "Manifesto guarantee not delivered",
    fields: [
      { key: "promise_text", label: "Promise text", type: "textarea" },
      { key: "promise_source", label: "Where it was promised", type: "text", hint: "Manifesto, budget speech, official announcement" },
      { key: "deadline", label: "Deadline", type: "date" },
      {
        key: "current_status",
        label: "Current status",
        type: "select",
        options: [
          { value: "pending", label: "Pending" },
          { value: "missed", label: "Deadline missed" },
          { value: "dropped", label: "Dropped" },
          { value: "partly_delivered", label: "Partly delivered" },
        ],
      },
    ],
  },
  {
    value: "delayed_project",
    label: "Delayed project",
    example: "Bridge or hospital block years late",
    fields: [
      { key: "sanctioned_date", label: "Sanctioned date", type: "date" },
      { key: "original_deadline", label: "Original deadline", type: "date" },
      { key: "cost_overrun", label: "Cost overrun", type: "rupees" },
      { key: "current_status", label: "Current status", type: "text" },
    ],
  },
  {
    value: "official_finding",
    label: "Official finding",
    example: "CAG report, High Court remarks, Lokayukta order",
    fields: [
      { key: "issuing_body", label: "Issuing body", type: "text", hint: "CAG, High Court, Human Rights Commission, Lokayukta" },
      { key: "document_number", label: "Document number", type: "text" },
      { key: "finding_date", label: "Date of the finding", type: "date" },
      { key: "finding", label: "Finding", type: "textarea" },
    ],
  },
];

export function entryTypeDefinition(type: string): EntryTypeDefinition | undefined {
  return ENTRY_TYPES.find((definition) => definition.value === type);
}

export const WORKFLOW_STATUS_VALUES = ["draft", "needs_article", "pending_review", "verified"] as const;
export type WorkflowStatus = (typeof WORKFLOW_STATUS_VALUES)[number];

export const WORKFLOW_STATUSES: Option<WorkflowStatus>[] = [
  { value: "draft", label: "Draft" },
  { value: "needs_article", label: "Needs article" },
  { value: "pending_review", label: "Pending review" },
  { value: "verified", label: "Approved" },
];

export const OUTCOMES: Option<"open" | "action_taken" | "resolved">[] = [
  { value: "open", label: "Open" },
  { value: "action_taken", label: "Action taken" },
  { value: "resolved", label: "Resolved" },
];

export const ACCURACY: Option<"reported" | "disputed" | "corrected" | "retracted">[] = [
  { value: "reported", label: "Reported" },
  { value: "disputed", label: "Disputed by government" },
  { value: "corrected", label: "Corrected" },
  { value: "retracted", label: "Retracted" },
];

export const SEASONS: Option<"monsoon" | "summer" | "school_reopening" | "festival" | "none">[] = [
  { value: "none", label: "None" },
  { value: "monsoon", label: "Monsoon" },
  { value: "summer", label: "Summer" },
  { value: "school_reopening", label: "School reopening" },
  { value: "festival", label: "Festival season" },
];

export const AFFECTED_GROUPS: Option[] = [
  { value: "patients", label: "Patients" },
  { value: "students", label: "Students" },
  { value: "pensioners", label: "Pensioners" },
  { value: "tribal", label: "Tribal communities" },
  { value: "sc_st", label: "SC/ST" },
  { value: "elderly", label: "Elderly" },
  { value: "children", label: "Children" },
  { value: "women", label: "Women" },
  { value: "farmers", label: "Farmers" },
  { value: "fishers", label: "Fishers" },
  { value: "workers", label: "Workers" },
];

export const EVIDENCE_TYPE_VALUES = ["article", "document", "youtube", "poster"] as const;
export type EvidenceType = (typeof EVIDENCE_TYPE_VALUES)[number];

/** News articles and official documents prove an entry; videos and posters only support it. */
export const PRIMARY_EVIDENCE_TYPES: readonly EvidenceType[] = ["article", "document"];

export const EVIDENCE_TYPES: Option<EvidenceType>[] = [
  { value: "article", label: "News article" },
  { value: "document", label: "Official document" },
  { value: "youtube", label: "YouTube video" },
  { value: "poster", label: "Outlet poster" },
];

/**
 * People named or described in a source (migrations/0006_people_private.sql).
 * The kind sets the public wording: accused people and beneficiaries of a
 * favour are "alleged" until an official finding or court order.
 */
export const PERSON_KIND_VALUES = ["affected", "accused", "beneficiary", "official"] as const;
export type PersonKind = (typeof PERSON_KIND_VALUES)[number];

export const PERSON_KINDS: (Option<PersonKind> & { description: string })[] = [
  { value: "affected", label: "Affected", description: "Victim, patient, student or anyone harmed" },
  { value: "accused", label: "Accused", description: "Shown as alleged until a court or official finding" },
  { value: "beneficiary", label: "Beneficiary", description: "Of a favour or backdoor appointment; shown as alleged" },
  { value: "official", label: "Official", description: "Acting in their role" },
];

export const GENDER_VALUES = ["M", "F", "other", "unknown"] as const;
export type Gender = (typeof GENDER_VALUES)[number];

export const GENDERS: Option<Gender>[] = [
  { value: "F", label: "Woman" },
  { value: "M", label: "Man" },
  { value: "other", label: "Other" },
  { value: "unknown", label: "Not stated" },
];

/** Numeric harm columns on `incidents`, in form order. */
export const HARM_NUMBER_FIELDS = [
  { key: "deaths", label: "Deaths", kind: "count" },
  { key: "injuries", label: "Injuries", kind: "count" },
  { key: "people_affected", label: "People affected", kind: "count" },
  { key: "rupees_lost", label: "Lost or misused", kind: "rupees" },
  { key: "rupees_pending", label: "Pending or owed", kind: "rupees" },
  { key: "months_delayed", label: "Months delayed", kind: "decimal" },
  { key: "area_hectares", label: "Area or crops lost (hectares)", kind: "decimal" },
  { key: "animals_lost", label: "Animals lost", kind: "count" },
  { key: "posts_sanctioned", label: "Posts sanctioned", kind: "count" },
  { key: "posts_filled", label: "Posts filled", kind: "count" },
  { key: "outage_hours", label: "Outage duration (hours)", kind: "decimal" },
  { key: "beneficiaries_affected", label: "Beneficiaries affected", kind: "count" },
  { key: "compensation_pending", label: "Compensation pending", kind: "rupees" },
] as const;

export type HarmNumberKey = (typeof HARM_NUMBER_FIELDS)[number]["key"];

/**
 * The UDF government took office in May 2026. A cause earlier than this needs
 * a Background note (tenure rule). Month precision until the exact
 * swearing-in date is recorded here from the official notification.
 */
export const GOVERNMENT_TOOK_OFFICE = "2026-05-01";

/* ------------------------------------------------- step 6: special categories */

/** Slugs of the categories with their own fields, stages and section views (migration 0003). */
export const CORRUPTION_SLUG = "corruption";
export const FAVOURITISM_SLUG = "favouritism-nepotism";
export const WASTEFUL_SPENDING_SLUG = "wasteful-spending";
export const STATE_FINANCES_SLUG = "debt-state-finances";

/**
 * Corruption case stages (project plan, "Corruption"), in order. The last
 * step has three outcomes, so a court's decision can be told apart from a
 * case closed without one. Values match migrations/0008 (updates.case_stage
 * and the corruption category's `case_stage` field).
 */
export const CASE_STAGE_VALUES = ["allegation", "inquiry", "fir", "chargesheet", "convicted", "acquitted", "closed"] as const;
export type CaseStage = (typeof CASE_STAGE_VALUES)[number];

export const CASE_STAGES: (Option<CaseStage> & { step: 1 | 2 | 3 | 4 | 5 })[] = [
  { value: "allegation", label: "Allegation reported", step: 1 },
  { value: "inquiry", label: "Complaint or Vigilance inquiry", step: 2 },
  { value: "fir", label: "FIR registered", step: 3 },
  { value: "chargesheet", label: "Chargesheet filed", step: 4 },
  { value: "convicted", label: "Convicted", step: 5 },
  { value: "acquitted", label: "Acquitted", step: 5 },
  { value: "closed", label: "Closed without a verdict", step: 5 },
];

/** The five steps a case passes through, for the "cases by stage" view. */
export const CASE_STEPS = [
  { step: 1, label: "Allegation reported" },
  { step: 2, label: "Complaint or inquiry" },
  { step: 3, label: "FIR registered" },
  { step: 4, label: "Chargesheet filed" },
  { step: 5, label: "Verdict or closure" },
] as const;

export function isCaseStage(value: unknown): value is CaseStage {
  return typeof value === "string" && (CASE_STAGE_VALUES as readonly string[]).includes(value);
}

export function caseStageLabel(stage: CaseStage): string {
  return CASE_STAGES.find((option) => option.value === stage)?.label ?? stage;
}

/**
 * Kinds of follow-up on an entry's timeline. `follow_up` is what "Read a
 * link" saves; the favouritism kinds are the plan's backdoor-appointment
 * follow-ups. Checked in the Worker (updates.kind has no CHECK list, so new
 * kinds need no migration).
 */
export const UPDATE_KIND_VALUES = [
  "follow_up",
  "case_stage",
  "inquiry_report",
  "government_action",
  "court_order",
  "official_finding",
  "appointment_cancelled",
  "court_challenge",
  "regularised",
  "rank_list_complaint",
] as const;
export type UpdateKind = (typeof UPDATE_KIND_VALUES)[number];

export const UPDATE_KINDS: Option<UpdateKind>[] = [
  { value: "follow_up", label: "Follow-up report" },
  { value: "case_stage", label: "Case stage change" },
  { value: "inquiry_report", label: "Inquiry report" },
  { value: "government_action", label: "Government action" },
  { value: "court_order", label: "Court order" },
  { value: "official_finding", label: "Official finding" },
  { value: "appointment_cancelled", label: "Appointment cancelled" },
  { value: "court_challenge", label: "Court challenge" },
  { value: "regularised", label: "Appointment regularised" },
  { value: "rank_list_complaint", label: "PSC rank-list holders' complaint" },
];

export function updateKindLabel(kind: string): string {
  return UPDATE_KINDS.find((option) => option.value === kind)?.label ?? "Update";
}

/** Units of official figures (indicators.unit). */
export const INDICATOR_UNIT_VALUES = ["rupees_crore", "percent", "count", "megawatts"] as const;
export type IndicatorUnit = (typeof INDICATOR_UNIT_VALUES)[number];

export const INDICATOR_UNITS: Option<IndicatorUnit>[] = [
  { value: "rupees_crore", label: "₹ crore" },
  { value: "percent", label: "Per cent" },
  { value: "count", label: "Count" },
  { value: "megawatts", label: "Megawatts" },
];

export const INDICATOR_TOPIC_VALUES = ["state_finances", "public_services"] as const;
export type IndicatorTopic = (typeof INDICATOR_TOPIC_VALUES)[number];
