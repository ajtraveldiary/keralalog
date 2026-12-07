/**
 * Fields for one source link. Choosing "YouTube video" on an entry with no
 * article or document adds a required "Supporting news article" field: a
 * video can't stand on its own (the Worker refuses it too).
 */
import { useState } from "react";

import { DateInput, RadioChoice, TextArea, TextInput, type Errors } from "@/components/admin/form-fields";
import { EVIDENCE_TYPES, type EvidenceType } from "@/lib/entry-vocabulary";

/** Posters are uploaded files and arrive with build plan step 2. */
const LINK_TYPES = EVIDENCE_TYPES.filter((type) => type.value !== "poster");

export function EvidenceFields({ errors, hasPrimary }: { errors: Errors; hasPrimary: boolean }) {
  const [type, setType] = useState<EvidenceType>("article");
  const error = (name: string) => errors?.[name];
  const isVideo = type === "youtube";

  return (
    <div className="flex flex-col gap-4">
      <RadioChoice
        name="evidence_type"
        label="Kind of source"
        orientation="horizontal"
        error={error("evidence_type")}
        value={type}
        onChange={(value) => setType(value as EvidenceType)}
        options={LINK_TYPES.map((option) => ({
          value: option.value,
          label: option.value === "youtube" ? `${option.label} (supporting only)` : option.label,
        }))}
      />
      <TextInput
        name="evidence_url"
        type="url"
        label={isVideo ? "YouTube link" : "Link"}
        placeholder="https://"
        error={error("evidence_url")}
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <TextInput name="evidence_outlet" label={isVideo ? "Channel" : "Outlet"} maxLength={200} error={error("evidence_outlet")} />
        <TextInput name="evidence_title" label="Title" maxLength={500} error={error("evidence_title")} className="sm:col-span-2" />
      </div>
      <DateInput name="evidence_published_date" label="Published" error={error("evidence_published_date")} />

      {isVideo ? (
        <>
          <TextArea
            name="evidence_description"
            label="Video description"
            hint="Paste it if it helps; it is stored with the link."
            error={error("evidence_description")}
          />
          <div className="flex flex-col gap-4 rounded-2xl bg-background-secondary-default p-4">
            <p className="text-body-2-regular text-text-secondary">
              A video is supporting evidence only and can be deleted or edited later. Add the written news article or
              official document it backs up.
            </p>
            <div className="grid gap-4 sm:grid-cols-3">
              <TextInput
                name="supporting_article_url"
                type="url"
                label="Supporting news article"
                isRequired={!hasPrimary}
                hint={hasPrimary ? "Optional: this entry already has an article or document." : undefined}
                placeholder="https://"
                error={error("supporting_article_url")}
                className="sm:col-span-2"
              />
              <TextInput name="supporting_article_outlet" label="Outlet" maxLength={200} error={error("supporting_article_outlet")} />
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
