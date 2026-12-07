/**
 * The poster image of the add-source form: pick a file, drag and drop it, or
 * paste it (Ctrl+V anywhere on the page, or long-press the paste box on a
 * phone). The image is converted in the browser (lib/poster-convert.ts) and
 * the result is put into a hidden file input named `poster_file`, with its
 * hash in `poster_sha256`, so the form submits it like any other field.
 */
import { useEffect, useId, useRef, useState } from "react";
import { RiDeleteBinLine } from "@remixicon/react";

import { Button } from "@/components/base/buttons/button";
import { FileUpload, formatFileSize } from "@/components/base/file-upload/file-upload";
import { hintTextClassName } from "@/components/base/input/hint-text";
import { Input } from "@/components/base/input/input";
import {
  convertPoster,
  POSTER_SOURCE_EXTENSIONS,
  POSTER_SOURCE_MAX_BYTES,
  PosterConvertError,
  type ConvertedPoster,
} from "@/lib/poster-convert";

type State =
  | { kind: "empty" }
  | { kind: "converting" }
  | { kind: "ready"; poster: ConvertedPoster; previewUrl: string }
  | { kind: "failed"; message: string };

function firstImage(data: DataTransfer | null): File | null {
  for (const file of data?.files ?? []) {
    if (file.type.startsWith("image/")) return file;
  }
  return null;
}

export function PosterField({ error, isRequired = true }: { error?: string; isRequired?: boolean }) {
  const [state, setState] = useState<State>({ kind: "empty" });
  const fileInput = useRef<HTMLInputElement>(null);
  const labelId = useId();
  const messageId = useId();
  const run = useRef(0);

  const accept = async (source: File) => {
    const current = ++run.current;
    setState({ kind: "converting" });
    try {
      const poster = await convertPoster(source);
      if (current !== run.current) return;
      const transfer = new DataTransfer();
      transfer.items.add(poster.file);
      if (fileInput.current) fileInput.current.files = transfer.files;
      setState({ kind: "ready", poster, previewUrl: URL.createObjectURL(poster.file) });
    } catch (failure) {
      if (current !== run.current) return;
      if (fileInput.current) fileInput.current.value = "";
      setState({
        kind: "failed",
        message: failure instanceof PosterConvertError ? failure.message : "The image couldn't be converted. Try another copy.",
      });
    }
  };

  const clear = () => {
    run.current += 1;
    if (fileInput.current) fileInput.current.value = "";
    setState({ kind: "empty" });
  };

  // Ctrl+V anywhere on the page adds a copied image; pasted text is left alone.
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const image = firstImage(event.clipboardData);
      if (!image) return;
      event.preventDefault();
      void accept(image);
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
    // `accept` only touches refs and state setters, so the first one stays valid.
  }, []);

  // Free the preview when it is replaced or the field goes away.
  const previewUrl = state.kind === "ready" ? state.previewUrl : null;
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const message =
    state.kind === "failed"
      ? state.message
      : state.kind === "converting"
        ? "Converting the image…"
        : error;
  const isInvalid = state.kind === "failed" || (Boolean(error) && state.kind !== "ready");

  return (
    <div className="flex flex-col gap-2" role="group" aria-labelledby={labelId}>
      <span id={labelId} className="text-body-2-medium text-text-primary">
        Poster image {isRequired ? <span className="text-text-error-primary" aria-hidden>*</span> : null}
      </span>
      <input ref={fileInput} type="file" name="poster_file" accept="image/webp,image/jpeg" hidden tabIndex={-1} />
      <input type="hidden" name="poster_sha256" value={state.kind === "ready" ? state.poster.sha256 : ""} />

      {state.kind === "ready" ? (
        <div className="flex flex-wrap items-start gap-4 rounded-2xl border border-border-button-default p-3">
          <img
            src={state.previewUrl}
            width={state.poster.width}
            height={state.poster.height}
            alt="The poster as it will be stored"
            className="h-auto max-h-60 w-auto max-w-48 rounded-xl border border-separator-border object-contain"
          />
          <div className="flex min-w-0 flex-col gap-2">
            <p className="text-body-2-regular text-text-secondary">
              Converted to {state.poster.file.type === "image/webp" ? "WebP" : "JPEG"}, {state.poster.width} ×{" "}
              {state.poster.height}, {formatFileSize(state.poster.file.size)}. Its metadata has been removed.
            </p>
            <div>
              <Button type="button" variant="secondary" size="small" leadingIcon={RiDeleteBinLine} onClick={clear}>
                Use another image
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <>
          <FileUpload
            onSelect={(file) => void accept(file)}
            allowedExtensions={POSTER_SOURCE_EXTENSIONS}
            maxBytes={POSTER_SOURCE_MAX_BYTES}
            accept="image/*"
            aria-label="Poster image: choose, drop or paste an image"
            aria-describedby={message ? messageId : undefined}
            isInvalid={isInvalid}
            prompt={
              <>
                Drop the poster here, paste it, or <span className="text-accent-500">choose a file</span>
              </>
            }
            hint="Converted to WebP in your browser before upload; metadata is removed."
          />
          <Input
            label="Paste on a phone"
            hint="Long-press here and choose Paste."
            aria-label="Paste the poster image here"
            fieldClassName="max-w-80"
            onPaste={(event: React.ClipboardEvent) => {
              const image = firstImage(event.clipboardData);
              if (!image) return;
              event.preventDefault();
              event.stopPropagation();
              void accept(image);
            }}
          />
        </>
      )}

      {message ? (
        <p id={messageId} role={isInvalid ? "alert" : "status"} className={hintTextClassName(isInvalid)}>
          {message}
        </p>
      ) : null}
    </div>
  );
}
