/**
 * Read a link: paste a news article or document link (plus an optional
 * supporting video or poster). The Worker reads the page, Gemini fills in the
 * entry, the Worker checks the answer and looks for duplicates, and the
 * result opens on the review screen. Nothing is saved as an entry here.
 */
import { Form, Link, redirect, useNavigation } from "react-router";
import { env } from "cloudflare:workers";

import type { Route } from "./+types/read-link";
import { ErrorSummary, FieldGroup, RadioChoice, TextArea, TextInput } from "@/components/admin/form-fields";
import { PosterField } from "@/components/admin/poster-field";
import { Button } from "@/components/base/buttons/button";
import { getAdminUser } from "@/lib/server/admin-context.server";
import { workersAiEmbedder } from "@/lib/server/embeddings.server";
import { preparePoster } from "@/lib/server/evidence-files.server";
import { readLink, ReadLinkError, todayInKerala, type SourceType } from "@/lib/server/extractions.server";
import { formFailure, handleWriteError } from "@/lib/server/form-errors.server";
import { geminiFromEnv } from "@/lib/server/gemini.server";
import { nameCipherFromEnv } from "@/lib/server/name-cipher.server";
import { POSTER_MAX_BYTES } from "@/lib/server/poster-image.server";
import { loadReferenceData } from "@/lib/server/reference.server";
import { isHttpUrl } from "@/lib/fields";
import { pageMeta } from "@/lib/site";

/** One poster plus the article text and the other fields. */
const MAX_REQUEST_BYTES = POSTER_MAX_BYTES + 512 * 1024;

export function meta() {
  return pageMeta("Read a link");
}

export function loader() {
  const gemini = geminiFromEnv(env, import.meta.env.DEV);
  return { ready: gemini !== null, standIn: gemini?.standIn ?? false };
}

function field(form: FormData, name: string, max = 2000): string | null {
  const value = form.get(name);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

export async function action({ request, context }: Route.ActionArgs) {
  const user = getAdminUser(context);
  const declaredLength = Number(request.headers.get("Content-Length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_REQUEST_BYTES) {
    return formFailure({ message: "Nothing was read.", errors: { poster_file: "The image is larger than 5 MB." } });
  }
  const form = await request.formData();

  const url = field(form, "source_url");
  const sourceType: SourceType = field(form, "source_type") === "document" ? "document" : "article";
  const youtubeUrl = field(form, "youtube_url");
  const posterUrl = field(form, "poster_url");
  const posterFile = form.get("poster_file");
  const hasPoster = posterFile instanceof File && posterFile.size > 0;

  const errors: Record<string, string> = {};
  if (!url) errors.source_url = "Paste the link to the news article or official document.";
  else if (!isHttpUrl(url)) errors.source_url = "Paste a full web address starting with https://.";
  if (youtubeUrl && !isHttpUrl(youtubeUrl)) errors.youtube_url = "Paste a full YouTube link.";
  if (hasPoster && !posterUrl) errors.poster_url = "Paste the link where the outlet published the poster.";
  if (posterUrl && !isHttpUrl(posterUrl)) errors.poster_url = "Paste a full web address starting with https://.";
  if (posterUrl && !hasPoster) errors.poster_file = "Add the poster image, or clear the poster link.";
  if (Object.keys(errors).length > 0) return formFailure({ message: "Nothing was read. Fix the fields marked below.", errors });

  const gemini = geminiFromEnv(env, import.meta.env.DEV);
  try {
    const poster = hasPoster
      ? { prepared: await preparePoster(posterFile, field(form, "poster_sha256", 64)), url: posterUrl!, outlet: field(form, "poster_outlet", 200) }
      : null;
    const id = await readLink(
      {
        db: env.DB,
        files: env.FILES,
        gemini,
        embedder: workersAiEmbedder(env.AI),
        names: await nameCipherFromEnv(env, import.meta.env.DEV),
        reference: await loadReferenceData(env.DB),
        today: todayInKerala(),
      },
      { url: url!, sourceType, pastedText: field(form, "article_text", 60_000), youtubeUrl, poster },
      user.email,
    );
    return redirect(`/admin/reviews/${id}`);
  } catch (error) {
    if (error instanceof ReadLinkError) {
      return formFailure({
        // With a field, the summary's list and the field itself carry the details.
        message: error.field ? "This link wasn't read." : error.message,
        errors: error.field ? { [error.field]: error.message } : undefined,
        ...error.existing,
      });
    }
    return handleWriteError(error, "poster_file");
  }
}

export default function ReadLink({ loaderData, actionData }: Route.ComponentProps) {
  const navigation = useNavigation();
  const isReading = navigation.state === "submitting";
  const errors = actionData && !actionData.ok ? actionData.errors : undefined;
  const failure = actionData && !actionData.ok ? actionData : null;
  const existing = failure && "incidentId" in failure ? (failure as { incidentId?: number }).incidentId : undefined;
  const waiting = failure && "extractionId" in failure ? (failure as { extractionId?: number }).extractionId : undefined;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h1 id="read-link-heading" className="text-display-4-semibold text-text-primary">
          Read a link
        </h1>
        <Link
          to="/admin/entries/new"
          className="rounded-sm text-body-2-regular text-text-secondary underline underline-offset-2 outline-none hover:text-text-primary focus-visible:ring-2 focus-visible:ring-border-focus-ring"
        >
          Add an entry by hand instead
        </Link>
      </div>

      {!loaderData.ready ? (
        <p role="alert" className="rounded-2xl bg-background-secondary-default p-4 text-body-regular text-text-primary">
          Gemini isn&apos;t set up yet: the <code>GEMINI_API_KEY</code> secret is missing. Add entries by hand until it is.
        </p>
      ) : loaderData.standIn ? (
        <p className="rounded-2xl bg-background-secondary-default p-4 text-body-2-regular text-text-secondary">
          Local stand-in: no Gemini key in this dev server, so answers are placeholders that copy the page title and opening words.
        </p>
      ) : null}

      <ReadForm errors={errors} message={failure?.message} existing={existing} waiting={waiting} isReading={isReading} disabled={!loaderData.ready} />
    </div>
  );
}

function ReadForm({
  errors,
  message,
  existing,
  waiting,
  isReading,
  disabled,
}: {
  errors?: Record<string, string>;
  message?: string;
  existing?: number;
  waiting?: number;
  isReading: boolean;
  disabled: boolean;
}) {
  return (
    <Form method="post" encType="multipart/form-data" className="flex flex-col gap-6" aria-labelledby="read-link-heading">
      <ErrorSummary message={message} errors={errors} />
      {existing ? (
        <p className="text-body-regular text-text-primary">
          <Link to={`/admin/entries/${existing}`} className="underline underline-offset-2">
            Open entry #{existing}
          </Link>
        </p>
      ) : null}
      {waiting ? (
        <p className="text-body-regular text-text-primary">
          <Link to={`/admin/reviews/${waiting}`} className="underline underline-offset-2">
            Open the review waiting for this link
          </Link>
        </p>
      ) : null}

      <FieldGroup legend="Source">
        <TextInput name="source_url" type="url" label="Link" isRequired placeholder="https://" error={errors?.source_url} />
        <RadioChoice
          name="source_type"
          label="Kind of source"
          orientation="horizontal"
          defaultValue="article"
          options={[
            { value: "article", label: "News article" },
            { value: "document", label: "Official document" },
          ]}
        />
        <TextArea
          name="article_text"
          label="Article text"
          hint="Only when the site blocks reading or the link is a PDF: paste the whole article."
          error={errors?.article_text}
        />
      </FieldGroup>

      <FieldGroup legend="Supporting video or poster" description="Optional. Gemini checks that it matches the article.">
        <TextInput name="youtube_url" type="url" label="YouTube link" placeholder="https://" error={errors?.youtube_url} />
        <PosterField error={errors?.poster_file} isRequired={false} />
        <div className="grid gap-4 sm:grid-cols-3">
          <TextInput
            name="poster_url"
            type="url"
            label="Where the outlet published the poster"
            placeholder="https://"
            error={errors?.poster_url}
            className="sm:col-span-2"
          />
          <TextInput name="poster_outlet" label="Poster outlet" maxLength={200} error={errors?.poster_outlet} />
        </div>
      </FieldGroup>

      <div className="flex flex-wrap items-center gap-4">
        <Button type="submit" disabled={isReading || disabled}>
          {isReading ? "Reading…" : "Read the link"}
        </Button>
        {isReading ? <progress aria-label="Reading the link" className="w-32 accent-accent-600" /> : null}
        <p role="status" className="text-body-2-regular text-text-secondary">
          {isReading ? "Reading the page and asking Gemini. This takes about 10 seconds." : null}
        </p>
      </div>
    </Form>
  );
}
