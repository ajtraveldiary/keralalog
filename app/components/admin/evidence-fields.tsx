/**
 * Fields for one source. Choosing "YouTube video" or "Outlet poster" on an
 * entry with no article or document adds a required "Supporting news
 * article" field: videos and posters can't stand on their own (the Worker
 * refuses them too). Posters are uploaded from the Sources panel of a saved
 * entry (`allowPoster`), since the image is converted in the browser first.
 */
import { useState } from "react";

import { DateInput, RadioChoice, TextArea, TextInput, type Errors } from "@/components/admin/form-fields";
import { PosterField } from "@/components/admin/poster-field";
import { EVIDENCE_TYPES, type EvidenceType } from "@/lib/entry-vocabulary";

export function EvidenceFields({
  errors,
  hasPrimary,
  allowPoster = false,
}: {
  errors: Errors;
  hasPrimary: boolean;
  allowPoster?: boolean;
}) {
  const [type, setType] = useState<EvidenceType>("article");
  const error = (name: string) => errors?.[name];
  const isVideo = type === "youtube";
  const isPoster = type === "poster";
  const types = allowPoster ? EVIDENCE_TYPES : EVIDENCE_TYPES.filter((option) => option.value !== "poster");

  return (
    <div className="flex flex-col gap-4">
      <RadioChoice
        name="evidence_type"
        label="Kind of source"
        orientation="horizontal"
        error={error("evidence_type")}
        value={type}
        onChange={(value) => setType(value as EvidenceType)}
        options={types.map((option) => ({
          value: option.value,
          label: option.value === "youtube" || option.value === "poster" ? `${option.label} (supporting only)` : option.label,
        }))}
      />

      {isPoster ? <PosterField error={error("poster_file")} /> : null}

      <TextInput
        name="evidence_url"
        type="url"
        label={isVideo ? "YouTube link" : isPoster ? "Where the outlet published it" : "Link"}
        hint={isPoster ? "The outlet's own post or page with this poster, shown with it as the original." : undefined}
        isRequired={isPoster}
        placeholder="https://"
        error={error("evidence_url")}
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <TextInput
          name="evidence_outlet"
          label={isVideo ? "Channel" : "Outlet"}
          isRequired={isPoster}
          hint={isVideo ? "Filled from YouTube if left blank." : undefined}
          maxLength={200}
          error={error("evidence_outlet")}
        />
        <TextInput
          name="evidence_title"
          label={isPoster ? "Poster headline" : "Title"}
          hint={isVideo ? "Filled from YouTube if left blank." : undefined}
          maxLength={500}
          error={error("evidence_title")}
          className="sm:col-span-2"
        />
      </div>
      <DateInput name="evidence_published_date" label="Published" error={error("evidence_published_date")} />

      {isVideo ? (
        <TextArea
          name="evidence_description"
          label="Video description"
          hint="Paste it if it helps; it is stored with the link."
          error={error("evidence_description")}
        />
      ) : null}

      {isVideo || isPoster ? (
        <div className="flex flex-col gap-4 rounded-2xl bg-background-secondary-default p-4">
          <p className="text-body-2-regular text-text-secondary">
            {isVideo ? "A video" : "A poster"} is supporting evidence only and can be deleted or edited later. Add the
            written news article or official document it backs up.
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
      ) : null}
    </div>
  );
}
