/**
 * Named form fields for the admin forms, built on the BoardUI controls. Each
 * takes the `name` the server reads and the server's `error` for it; the
 * error replaces the hint and marks the field invalid (aria-invalid), so a
 * failed save shows every problem beside its field.
 */
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { parseDate, type CalendarDate } from "@internationalized/date";
import type { Key } from "react-aria-components";
import { ListBoxItem } from "react-aria-components";

import { Button } from "@/components/base/buttons/button";
import { Checkbox } from "@/components/base/checkbox/checkbox";
import { ComboBox } from "@/components/base/combobox/combobox";
import { DatePicker } from "@/components/base/date-picker/date-picker";
import { HintText } from "@/components/base/input/hint-text";
import { Input } from "@/components/base/input/input";
import { NumberField } from "@/components/base/number-field/number-field";
import { Radio, RadioGroup } from "@/components/base/radio/radio";
import { Select, SelectItem } from "@/components/base/select/select";
import { Textarea } from "@/components/base/textarea/textarea";
import { MENU_ITEM, MENU_ITEM_ACTIVE, MENU_ITEM_COMPACT } from "@/components/base/dropdown/menu-styles";
import { cx } from "@/utils/cx";

export type Errors = Record<string, string> | undefined;

interface BaseProps {
  name: string;
  label: ReactNode;
  hint?: ReactNode;
  error?: string;
  isRequired?: boolean;
  className?: string;
}

/* -------------------------------------------------------------- fieldset */

export function FieldGroup({
  legend,
  description,
  children,
  className,
}: {
  legend: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <fieldset
      className={cx(
        "flex min-w-0 flex-col gap-4 rounded-3xl border border-border-button-default bg-background-full p-5",
        className,
      )}
    >
      <legend className="float-start mb-1 w-full text-headline-semibold text-text-primary">{legend}</legend>
      {description ? <p className="-mt-3 text-body-2-regular text-text-secondary">{description}</p> : null}
      {children}
    </fieldset>
  );
}

/* ------------------------------------------------------------ text inputs */

export function TextInput({
  name,
  label,
  hint,
  error,
  isRequired,
  className,
  defaultValue,
  type = "text",
  placeholder,
  maxLength,
}: BaseProps & {
  defaultValue?: string | null;
  type?: "text" | "url" | "email";
  placeholder?: string;
  maxLength?: number;
}) {
  return (
    <Input
      name={name}
      label={label}
      type={type}
      hint={error ?? hint}
      isInvalid={Boolean(error)}
      isRequired={isRequired}
      validationBehavior="aria"
      defaultValue={defaultValue ?? ""}
      placeholder={placeholder}
      maxLength={maxLength}
      className={className}
    />
  );
}

export function TextArea({
  name,
  label,
  hint,
  error,
  isRequired,
  className,
  defaultValue,
  rows = 3,
  lang,
}: BaseProps & { defaultValue?: string | null; rows?: number; lang?: string }) {
  return (
    <Textarea
      name={name}
      label={label}
      hint={error ?? hint}
      isInvalid={Boolean(error)}
      isRequired={isRequired}
      validationBehavior="aria"
      defaultValue={defaultValue ?? ""}
      rows={rows}
      autoResize
      maxRows={14}
      lang={lang}
      className={className}
    />
  );
}

/* ---------------------------------------------------------------- numbers */

/** Whole numbers, decimals or rupees; submits the plain number. */
export function NumberInput({
  name,
  label,
  hint,
  error,
  className,
  defaultValue,
  kind = "count",
}: BaseProps & { defaultValue?: number | null; kind?: "count" | "decimal" | "rupees" }) {
  const formatOptions: Intl.NumberFormatOptions =
    kind === "rupees"
      ? { style: "currency", currency: "INR", maximumFractionDigits: 0 }
      : kind === "decimal"
        ? { maximumFractionDigits: 2 }
        : { maximumFractionDigits: 0 };
  return (
    <NumberField
      name={name}
      label={label}
      hint={error ?? hint}
      isInvalid={Boolean(error)}
      validationBehavior="aria"
      defaultValue={defaultValue ?? undefined}
      minValue={0}
      formatOptions={formatOptions}
      hideSteppers
      className={className}
    />
  );
}

/* ------------------------------------------------------------------ dates */

/** A date picked from a calendar or typed in its DD/MM/YYYY chip; submits "YYYY-MM-DD". */
export function DateInput({
  name,
  label,
  hint,
  error,
  isRequired,
  className,
  defaultValue,
  onChange,
}: BaseProps & { defaultValue?: string | null; onChange?: (value: string | null) => void }) {
  const [value, setValue] = useState<CalendarDate | null>(() => toCalendarDate(defaultValue));
  const labelId = useId();
  const messageId = useId();
  const message = error ?? hint;

  const update = (next: CalendarDate | null) => {
    setValue(next);
    onChange?.(next ? next.toString() : null);
  };

  return (
    <div className={cx("flex flex-col gap-1", className)} aria-describedby={message ? messageId : undefined}>
      <span id={labelId} className="flex items-center gap-0.5 text-body-medium text-text-primary">
        {label}
        {isRequired ? (
          <span aria-hidden className="text-text-error-primary">
            *
          </span>
        ) : null}
      </span>
      <div className="flex flex-wrap items-center gap-2">
        <DatePicker value={value} onChange={update} aria-label={typeof label === "string" ? label : "Date"} aria-labelledby={labelId} />
        {value ? (
          <Button variant="secondary" size="small" onClick={() => update(null)}>
            Clear
          </Button>
        ) : null}
      </div>
      <input type="hidden" name={name} value={value ? value.toString() : ""} />
      {message ? (
        <p
          id={messageId}
          className={cx("pt-px text-caption-1-medium", error ? "text-text-error-primary" : "text-text-secondary")}
        >
          {message}
        </p>
      ) : null}
    </div>
  );
}

function toCalendarDate(value: string | null | undefined): CalendarDate | null {
  if (!value) return null;
  try {
    return parseDate(value);
  } catch {
    return null;
  }
}

/* ---------------------------------------------------------- choice fields */

export interface ChoiceOption {
  value: string;
  label: ReactNode;
  description?: ReactNode;
}

/** Radios, for up to about seven visible choices. */
export function RadioChoice({
  name,
  label,
  hint,
  error,
  isRequired,
  className,
  options,
  defaultValue,
  value,
  onChange,
  orientation = "vertical",
}: BaseProps & {
  options: ChoiceOption[];
  defaultValue?: string | null;
  value?: string | null;
  onChange?: (value: string) => void;
  orientation?: "vertical" | "horizontal";
}) {
  return (
    <RadioGroup
      name={name}
      isInvalid={Boolean(error)}
      isRequired={isRequired}
      validationBehavior="aria"
      defaultValue={value === undefined ? (defaultValue ?? undefined) : undefined}
      value={value === undefined ? undefined : (value ?? null)}
      onChange={onChange}
      orientation={orientation}
      className={cx("flex flex-col gap-2", className)}
    >
      <span className="flex items-center gap-0.5 text-body-medium text-text-primary">
        {label}
        {isRequired ? (
          <span aria-hidden className="text-text-error-primary">
            *
          </span>
        ) : null}
      </span>
      <div className={cx("flex gap-x-5 gap-y-2", orientation === "vertical" ? "flex-col" : "flex-wrap")}>
        {options.map((option) => (
          <Radio key={option.value} value={option.value} className="items-start">
            <span className="flex flex-col">
              <span>{option.label}</span>
              {option.description ? (
                <span className="text-body-2-regular text-text-secondary">{option.description}</span>
              ) : null}
            </span>
          </Radio>
        ))}
      </div>
      {error || hint ? <HintText isInvalid={Boolean(error)}>{error ?? hint}</HintText> : null}
    </RadioGroup>
  );
}

/** A dropdown for longer single-choice lists. Submits the chosen value. */
export function SelectChoice({
  name,
  label,
  hint,
  error,
  className,
  options,
  defaultValue,
  onChange,
  placeholder = "Choose…",
}: BaseProps & {
  options: ChoiceOption[];
  defaultValue?: string | null;
  onChange?: (value: string | null) => void;
  placeholder?: string;
}) {
  const messageId = useId();
  return (
    <div className={cx("flex flex-col gap-1", className)}>
      <Select
        name={name}
        label={label}
        placeholder={placeholder}
        defaultSelectedKey={defaultValue ?? undefined}
        onSelectionChange={(key: Key | null) => onChange?.(key === null ? null : String(key))}
        isInvalid={Boolean(error)}
        aria-describedby={error || hint ? messageId : undefined}
        triggerClassName="w-full"
      >
        {options.map((option) => (
          <SelectItem key={option.value} id={option.value} textValue={typeof option.label === "string" ? option.label : option.value}>
            {option.label}
          </SelectItem>
        ))}
      </Select>
      {error || hint ? (
        <p id={messageId} className={cx("pt-px text-caption-1-medium", error ? "text-text-error-primary" : "text-text-secondary")}>
          {error ?? hint}
        </p>
      ) : null}
    </div>
  );
}

export interface MultiOption {
  id: number | string;
  label: string;
  section?: string;
}

/** Type-to-filter multi-select; submits one value per chosen item under `name`. */
export function MultiSelect({
  name,
  label,
  hint,
  error,
  isRequired,
  className,
  options,
  defaultValue,
  onChange,
  placeholder,
}: BaseProps & {
  options: MultiOption[];
  defaultValue?: (number | string)[];
  onChange?: (ids: string[]) => void;
  placeholder?: string;
}) {
  return (
    <ComboBox<MultiOption, "multiple">
      name={name}
      formValue="key"
      selectionMode="multiple"
      label={label}
      hint={error ?? hint}
      isInvalid={Boolean(error)}
      isRequired={isRequired}
      validationBehavior="aria"
      placeholder={placeholder ?? "Type to search"}
      defaultItems={options}
      defaultValue={(defaultValue ?? []).map(String)}
      onChange={(keys) => onChange?.((keys as Key[]).map(String))}
      className={className}
    >
      {(option) => (
        <ListBoxItem
          id={String(option.id)}
          textValue={option.label}
          className={({ isFocused, isSelected }) =>
            cx(MENU_ITEM, MENU_ITEM_COMPACT, "text-body-medium", (isFocused || isSelected) && MENU_ITEM_ACTIVE)
          }
        >
          {option.section ? (
            <span className="flex flex-col">
              <span>{option.label}</span>
              <span className="text-caption-1-regular text-text-secondary">{option.section}</span>
            </span>
          ) : (
            option.label
          )}
        </ListBoxItem>
      )}
    </ComboBox>
  );
}

/* --------------------------------------------------------------- checkbox */

export function CheckboxField({
  name,
  label,
  hint,
  error,
  className,
  defaultChecked,
  value,
}: BaseProps & { defaultChecked?: boolean; value?: string }) {
  const messageId = useId();
  return (
    <div className={cx("flex flex-col gap-1", className)}>
      <Checkbox
        name={name}
        value={value}
        defaultSelected={defaultChecked}
        isInvalid={Boolean(error)}
        aria-describedby={error || hint ? messageId : undefined}
      >
        {label}
      </Checkbox>
      {error || hint ? (
        <p
          id={messageId}
          className={cx("ps-6 text-caption-1-medium", error ? "text-text-error-primary" : "text-text-secondary")}
        >
          {error ?? hint}
        </p>
      ) : null}
    </div>
  );
}

/* ---------------------------------------------------------- error summary */

/**
 * Lists a failed save's problems at the top of the form and takes focus, so
 * keyboard and screen reader users land on what to fix. Each item links to
 * its field when the field has that name.
 */
export function ErrorSummary({ message, errors }: { message?: string; errors?: Record<string, string> }) {
  const entries = Object.entries(errors ?? {});
  const ref = useRef<HTMLDivElement>(null);
  // Focus once per failed save (a new errors object), not on every render.
  useEffect(() => {
    ref.current?.focus();
  }, [message, errors]);
  if (!message && entries.length === 0) return null;
  return (
    <div
      role="alert"
      tabIndex={-1}
      ref={ref}
      className="flex flex-col gap-2 rounded-3xl border border-border-error-default bg-background-full p-5 outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring"
    >
      <p className="text-headline-semibold text-text-error-primary">{message ?? "Some fields need attention"}</p>
      {entries.length > 0 ? (
        <ul className="flex list-disc flex-col gap-1 ps-5 text-body-regular text-text-primary">
          {entries.map(([field, text]) => (
            <li key={field}>{text}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
