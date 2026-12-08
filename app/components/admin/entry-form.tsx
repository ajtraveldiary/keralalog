/**
 * The add and edit form for an entry. Entry-type fields and each selected
 * category's extra fields render from their definitions. The server checks
 * everything again (entry-form.server.ts, evidence rules).
 */
import { useState, type ReactNode } from "react";
import { Form, useNavigation } from "react-router";

import { EvidenceFields } from "@/components/admin/evidence-fields";
import { ExtraFields } from "@/components/admin/extra-fields";
import {
  CheckboxField,
  DateInput,
  ErrorSummary,
  FieldGroup,
  MultiSelect,
  NumberInput,
  RadioChoice,
  TextArea,
  TextInput,
  type Errors,
} from "@/components/admin/form-fields";
import { Button } from "@/components/base/buttons/button";
import { Checkbox } from "@/components/base/checkbox/checkbox";
import { agencyRoleName, categoryFieldName, typeFieldName } from "@/lib/entry-form-names";
import {
  ACCURACY,
  AFFECTED_GROUPS,
  ENTRY_TYPES,
  GOVERNMENT_TOOK_OFFICE,
  HARM_NUMBER_FIELDS,
  OUTCOMES,
  SEASONS,
  entryTypeDefinition,
  type EntryType,
} from "@/lib/entry-vocabulary";
import type { EntryInput } from "@/lib/server/entry-form.server";
import type { ReferenceData } from "@/lib/server/reference.server";

export interface EntryFormProps {
  reference: ReferenceData;
  /** Saved values when editing; absent for a new entry. */
  values?: EntryInput;
  /** Minister in charge per department, shown read-only when editing. */
  ministers?: { departmentId: number; ministerName: string | null }[];
  /** Guards against saving over someone else's newer save. */
  updatedAt?: string;
  errors?: Errors;
  message?: string;
  submitLabel: string;
  /** Show the first-source fields (new entries only; later sources use the evidence panel). */
  withEvidence?: boolean;
}

export function EntryForm({
  reference,
  values,
  ministers,
  updatedAt,
  errors,
  message,
  submitLabel,
  withEvidence = false,
}: EntryFormProps) {
  const navigation = useNavigation();
  const isSaving = navigation.state === "submitting" && navigation.formData?.get("intent") === "save";

  const [entryType, setEntryType] = useState<EntryType>(values?.entryType ?? "incident");
  const [categoryIds, setCategoryIds] = useState<string[]>((values?.categoryIds ?? []).map(String));
  const [primaryCategory, setPrimaryCategory] = useState<string | null>(
    values?.primaryCategoryId != null ? String(values.primaryCategoryId) : null,
  );
  const [agencyIds, setAgencyIds] = useState<string[]>((values?.agencies ?? []).map((agency) => String(agency.agencyId)));
  const [dates, setDates] = useState({ cause: values?.causeDate ?? null, incident: values?.incidentDate ?? null });

  const selectedCategories = reference.categories.filter((category) => categoryIds.includes(String(category.id)));
  const typeDefinition = entryTypeDefinition(entryType);
  const needsBackground = [dates.cause, dates.incident].some((date) => date !== null && date < GOVERNMENT_TOOK_OFFICE);
  const error = (name: string) => errors?.[name];

  return (
    <Form method="post" className="flex flex-col gap-6" aria-labelledby="entry-form-heading">
      <input type="hidden" name="intent" value="save" />
      {updatedAt ? <input type="hidden" name="updated_at" value={updatedAt} /> : null}

      <ErrorSummary message={message} errors={errors} />

      {withEvidence ? (
        <FieldGroup
          legend="Source"
          description="A news article or official document proves the entry. Without one it is saved as a draft that needs an article."
        >
          <EvidenceFields errors={errors} hasPrimary={false} />
        </FieldGroup>
      ) : null}

      <FieldGroup legend="What happened">
        <RadioChoice
          name="entry_type"
          label="Entry type"
          isRequired
          error={error("entry_type")}
          value={entryType}
          onChange={(value) => setEntryType(value as EntryType)}
          options={ENTRY_TYPES.map((type) => ({ value: type.value, label: type.label, description: type.example }))}
        />
        <TextInput name="headline_en" label="Headline" isRequired maxLength={300} error={error("headline_en")} defaultValue={values?.headlineEn} />
        <TextArea
          name="summary_en"
          label="Summary (English)"
          hint="2–3 sentences, about 60 words: the person affected and what happened, then the failure, then the outcome. Facts from the source only."
          error={error("summary_en")}
          defaultValue={values?.summaryEn}
        />
        <TextArea
          name="summary_ml"
          label={<span>Summary (Malayalam, <span lang="ml">മലയാളം</span>)</span>}
          lang="ml"
          error={error("summary_ml")}
          defaultValue={values?.summaryMl}
        />
        <RadioChoice
          name="inclusion_rule"
          label="Inclusion rule met"
          hint="Leave out gaffes, political rows and isolated crimes with no public-service failure."
          error={error("inclusion_rule")}
          defaultValue={values?.inclusionRule}
          options={reference.inclusionRules.map((rule) => ({
            value: rule.key,
            label: rule.titleEn,
            description: rule.descriptionEn,
          }))}
        />
        {typeDefinition && typeDefinition.fields.length > 0 ? (
          <div className="flex flex-col gap-3 border-t border-separator-border pt-4">
            <h3 className="text-body-semibold text-text-primary">{typeDefinition.label} details</h3>
            <ExtraFields
              key={entryType}
              fields={typeDefinition.fields}
              nameFor={typeFieldName}
              defaultValues={values?.entryType === entryType ? values.typeFields : undefined}
              errors={errors}
            />
          </div>
        ) : null}
      </FieldGroup>

      <FieldGroup legend="When">
        <div className="grid gap-4 sm:grid-cols-3">
          <DateInput
            name="cause_date"
            label="Cause date"
            hint="When the decision or neglect began"
            error={error("cause_date")}
            defaultValue={values?.causeDate}
            onChange={(cause) => setDates((current) => ({ ...current, cause }))}
          />
          <DateInput
            name="incident_date"
            label="Incident date"
            hint="When the harm happened or was reported"
            error={error("incident_date")}
            defaultValue={values?.incidentDate}
            onChange={(incident) => setDates((current) => ({ ...current, incident }))}
          />
          <DateInput name="reported_date" label="Reported date" error={error("reported_date")} defaultValue={values?.reportedDate} />
        </div>
        <TextArea
          name="background_note"
          label="Background note"
          isRequired={needsBackground}
          hint={
            needsBackground
              ? "This began before the current government took office in May 2026. Say so, and who held the department then."
              : "Only needed when the cause began under an earlier government."
          }
          error={error("background_note")}
          defaultValue={values?.backgroundNote}
        />
      </FieldGroup>

      <FieldGroup legend="Where and who is responsible">
        <MultiSelect
          name="districts"
          label="Districts"
          error={error("districts")}
          defaultValue={values?.districtIds}
          options={reference.districts.map((district) => ({ id: district.id, label: district.nameEn }))}
        />
        <CheckboxField name="statewide" label="Statewide" defaultChecked={values?.statewide} />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextInput name="place" label="Place" maxLength={300} error={error("place")} defaultValue={values?.place} />
          <TextInput name="institution" label="Institution" hint="Hospital, school or office, as named in the source" maxLength={300} error={error("institution")} defaultValue={values?.institution} />
        </div>
        <MultiSelect
          name="departments"
          label="Departments"
          hint="Every entry names at least one of the 50 departments. The minister in charge is filled in from the ministers table."
          error={error("departments")}
          defaultValue={values?.departmentIds}
          options={reference.departments.map((department) => ({
            id: department.id,
            label: department.nameEn,
            section: department.groupName,
          }))}
        />
        {ministers && ministers.length > 0 ? (
          <MinisterList ministers={ministers} reference={reference} />
        ) : null}
        <MultiSelect
          name="agencies"
          label="Agencies involved"
          error={error("agencies")}
          defaultValue={values?.agencies.map((agency) => agency.agencyId)}
          onChange={setAgencyIds}
          options={reference.agencies.map((agency) => ({
            id: agency.id,
            label: agency.shortName ? `${agency.shortName} (${agency.nameEn})` : agency.nameEn,
          }))}
        />
        {agencyIds.length > 0 ? (
          <div className="grid gap-4 sm:grid-cols-2">
            {agencyIds.map((id) => {
              const agency = reference.agencies.find((item) => String(item.id) === id);
              if (!agency) return null;
              return (
                <TextInput
                  key={id}
                  name={agencyRoleName(agency.id)}
                  label={`Role of ${agency.shortName ?? agency.nameEn} in the failure`}
                  maxLength={500}
                  defaultValue={values?.agencies.find((item) => item.agencyId === agency.id)?.role}
                />
              );
            })}
          </div>
        ) : null}
        <CheckboxField
          name="state_responsible"
          label="The Kerala state government is responsible"
          hint="Panchayat, municipality and central government failures are left out, unless a state department also failed."
          error={error("state_responsible")}
          defaultChecked={values?.stateResponsible ?? true}
        />
      </FieldGroup>

      <FieldGroup legend="Categories" description="Dashboard totals count each entry once, by its primary category.">
        <MultiSelect
          name="categories"
          label="Categories"
          error={error("categories")}
          defaultValue={values?.categoryIds}
          onChange={(ids) => {
            setCategoryIds(ids);
            if (ids.length === 1) setPrimaryCategory(ids[0]);
            else if (primaryCategory && !ids.includes(primaryCategory)) setPrimaryCategory(null);
          }}
          options={reference.categories.map((category) => ({ id: category.id, label: category.nameEn }))}
        />
        {selectedCategories.length > 1 ? (
          <RadioChoice
            name="primary_category"
            label="Primary category"
            isRequired
            orientation="horizontal"
            error={error("primary_category")}
            value={primaryCategory}
            onChange={setPrimaryCategory}
            options={selectedCategories.map((category) => ({ value: String(category.id), label: category.nameEn }))}
          />
        ) : selectedCategories.length === 1 ? (
          <input type="hidden" name="primary_category" value={selectedCategories[0].id} />
        ) : null}
        {error("primary_category") && selectedCategories.length <= 1 ? (
          <p className="text-caption-1-medium text-text-error-primary">{error("primary_category")}</p>
        ) : null}
        {selectedCategories
          .filter((category) => category.extraFields.length > 0)
          .map((category) => (
            <div key={category.id} className="flex flex-col gap-3 border-t border-separator-border pt-4">
              <h3 className="text-body-semibold text-text-primary">
                {category.nameEn}
                {category.nameMl ? (
                  <span lang="ml" className="ms-2 text-body-regular text-text-secondary">
                    {category.nameMl}
                  </span>
                ) : null}
              </h3>
              <ExtraFields
                fields={category.extraFields}
                nameFor={(key) => categoryFieldName(category.slug, key)}
                defaultValues={values?.categoryFields[category.slug]}
                errors={errors}
              />
            </div>
          ))}
      </FieldGroup>

      <FieldGroup legend="Harm" description="Only what the source states. Leave the rest blank.">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {HARM_NUMBER_FIELDS.map((field) => (
            <NumberInput
              key={field.key}
              name={field.key}
              label={field.label}
              kind={field.kind}
              error={error(field.key)}
              defaultValue={values?.harm[field.key]}
            />
          ))}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextInput name="service_suspended" label="Service suspended or reduced" maxLength={500} error={error("service_suspended")} defaultValue={values?.serviceSuspended} />
          <DateInput name="service_suspended_since" label="Suspended since" error={error("service_suspended_since")} defaultValue={values?.serviceSuspendedSince} />
        </div>
        <TextInput name="areas_affected" label="Wards or panchayats affected" maxLength={1000} error={error("areas_affected")} defaultValue={values?.areasAffected} />
        <TextArea name="harm_other" label="Other harm" error={error("harm_other")} defaultValue={values?.harmOther} />
        <CheckboxGroup legend="Affected groups">
          {AFFECTED_GROUPS.map((group) => (
            <Checkbox
              key={group.value}
              name="affected_groups"
              value={group.value}
              defaultSelected={values?.affectedGroups.includes(group.value)}
            >
              {group.label}
            </Checkbox>
          ))}
        </CheckboxGroup>
        <RadioChoice
          name="season"
          label="Season"
          orientation="horizontal"
          error={error("season")}
          defaultValue={values?.season ?? "none"}
          options={SEASONS}
        />
      </FieldGroup>

      <FieldGroup legend="Response and status">
        <TextArea
          name="govt_response"
          label="Government response or action taken"
          hint="Only from news reports and official documents."
          error={error("govt_response")}
          defaultValue={values?.govtResponse}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <RadioChoice name="outcome" label="Outcome" error={error("outcome")} defaultValue={values?.outcome ?? "open"} options={OUTCOMES} />
          <RadioChoice name="accuracy" label="Accuracy" error={error("accuracy")} defaultValue={values?.accuracy ?? "reported"} options={ACCURACY} />
        </div>
        <TextArea
          name="accuracy_note"
          label="Accuracy note"
          hint="Needed when disputed, corrected or retracted: what changed and the source. A retracted entry stays on the site but is never counted."
          error={error("accuracy_note")}
          defaultValue={values?.accuracyNote}
        />
        <CheckboxField
          name="political_allegation"
          label="Political allegation only"
          hint="The entry rests only on a politician's allegation, from any party, with no report or document behind it yet."
          defaultChecked={values?.politicalAllegation}
        />
        <CheckboxField
          name="fiscal_stress"
          label="Fiscal stress"
          hint="An effect of the state's finances on people: late salaries or pensions, welfare arrears, unpaid contractors, stalled projects. Listed beside the debt figures."
          defaultChecked={values?.fiscalStress}
        />
      </FieldGroup>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={isSaving}>
          {isSaving ? "Saving…" : submitLabel}
        </Button>
        <p className="text-body-2-regular text-text-secondary" role="status">
          {isSaving ? "Saving the entry" : null}
        </p>
      </div>
    </Form>
  );
}

function CheckboxGroup({ legend, children }: { legend: string; children: ReactNode }) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="mb-2 text-body-medium text-text-primary">{legend}</legend>
      <div className="flex flex-wrap gap-x-5 gap-y-2">{children}</div>
    </fieldset>
  );
}

function MinisterList({
  ministers,
  reference,
}: {
  ministers: { departmentId: number; ministerName: string | null }[];
  reference: ReferenceData;
}) {
  return (
    <div className="flex flex-col gap-1 rounded-2xl bg-background-secondary-default p-4">
      <p className="text-body-medium text-text-primary">Minister in charge of the department</p>
      <ul className="flex flex-col gap-0.5 text-body-2-regular text-text-secondary">
        {ministers.map((minister) => (
          <li key={minister.departmentId}>
            {reference.departments.find((department) => department.id === minister.departmentId)?.nameEn}:{" "}
            <span className="text-text-primary">{minister.ministerName ?? "not recorded for this date"}</span>
          </li>
        ))}
      </ul>
      <p className="text-caption-1-regular text-text-secondary">Filled from the ministers table by department and incident date when the entry is saved.</p>
    </div>
  );
}
