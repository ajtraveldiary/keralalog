/**
 * Renders a group of extra fields (an entry type's or a category's) from
 * their JSON definitions, so a new category's fields appear without code.
 * Fields with `showWhen` appear only while the field they depend on has the
 * given value.
 */
import { useState } from "react";

import { DateInput, NumberInput, SelectChoice, TextArea, TextInput, type Errors } from "@/components/admin/form-fields";
import { isFieldVisible, type FieldDefinition, type FieldValues } from "@/lib/fields";

export function ExtraFields({
  fields,
  nameFor,
  defaultValues,
  errors,
}: {
  fields: FieldDefinition[];
  nameFor: (key: string) => string;
  defaultValues?: FieldValues;
  errors: Errors;
}) {
  // Only select values drive visibility, so only they are tracked.
  const [selected, setSelected] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      fields
        .filter((field) => field.type === "select" && typeof defaultValues?.[field.key] === "string")
        .map((field) => [field.key, defaultValues![field.key] as string]),
    ),
  );

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {fields.map((field) => {
        if (!isFieldVisible(field, selected)) return null;
        const name = nameFor(field.key);
        const value = defaultValues?.[field.key];
        const common = { name, label: field.label, hint: field.hint, error: errors?.[name] };

        switch (field.type) {
          case "textarea":
            return <TextArea key={field.key} {...common} defaultValue={value as string | undefined} className="sm:col-span-2" />;
          case "number":
          case "rupees":
            return (
              <NumberInput
                key={field.key}
                {...common}
                kind={field.type === "rupees" ? "rupees" : "decimal"}
                defaultValue={typeof value === "number" ? value : null}
              />
            );
          case "date":
            return <DateInput key={field.key} {...common} defaultValue={value as string | undefined} />;
          case "select":
            return (
              <SelectChoice
                key={field.key}
                {...common}
                options={field.options ?? []}
                defaultValue={value as string | undefined}
                onChange={(next) => setSelected((current) => ({ ...current, [field.key]: next ?? "" }))}
              />
            );
          case "url":
            return <TextInput key={field.key} {...common} type="url" defaultValue={value as string | undefined} />;
          default:
            return <TextInput key={field.key} {...common} defaultValue={value as string | undefined} />;
        }
      })}
    </div>
  );
}
