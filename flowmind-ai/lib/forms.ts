import { z } from "zod";

/** Shapes shared by the form builder, the public form page and the API. */

export const FIELD_TYPES = ["text", "email", "textarea", "number", "select", "checkbox", "rating"] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

export interface FormField {
  id: string;
  label: string;
  type: FieldType;
  required: boolean;
  options: string[];
}

export const fieldSchema = z.object({
  id: z.string().regex(/^[a-z0-9]{1,16}$/),
  label: z.string().trim().min(1, "Every question needs a label.").max(200),
  type: z.enum(FIELD_TYPES),
  required: z.boolean(),
  options: z.array(z.string().trim().min(1).max(120)).max(30),
});

export const formSchema = z.object({
  title: z.string().trim().min(1, "Give the form a title.").max(160),
  description: z.string().trim().max(2_000).default(""),
  fields: z
    .array(fieldSchema)
    .min(1, "Add at least one question.")
    .max(30)
    .refine((fields) => new Set(fields.map((field) => field.id)).size === fields.length, "Question ids must be unique.")
    .refine((fields) => fields.every((field) => field.type !== "select" || field.options.length), "A choice question needs options."),
  thanks: z.string().trim().max(500).default("Thank you. Your response was received."),
  addToCrm: z.boolean().default(true),
  notify: z.boolean().default(true),
  workflowId: z.string().max(36).nullable().default(null),
  active: z.boolean().default(true),
});

/** Checks a submission against the form's own questions and drops anything else. */
export function readAnswers(
  fields: FormField[],
  input: Record<string, unknown>,
): { ok: true; values: Record<string, string> } | { ok: false; message: string } {
  const values: Record<string, string> = {};
  for (const field of fields) {
    const raw = input[field.id];
    const value = field.type === "checkbox" ? (raw === true || raw === "true" ? "Yes" : "") : String(raw ?? "").trim();
    if (!value) {
      if (field.required) return { ok: false, message: `"${field.label}" is required.` };
      values[field.id] = field.type === "checkbox" ? "No" : "";
      continue;
    }
    if (value.length > (field.type === "textarea" ? 5_000 : 500)) return { ok: false, message: `"${field.label}" is too long.` };
    if (field.type === "email" && !z.string().email().safeParse(value).success) return { ok: false, message: "Enter a valid email address." };
    if (field.type === "number" && !Number.isFinite(Number(value))) return { ok: false, message: `"${field.label}" must be a number.` };
    if (field.type === "select" && !field.options.includes(value)) return { ok: false, message: `Choose one of the options for "${field.label}".` };
    if (field.type === "rating" && !/^[1-5]$/.test(value)) return { ok: false, message: `Rate "${field.label}" from 1 to 5.` };
    values[field.id] = value;
  }
  return { ok: true, values };
}
