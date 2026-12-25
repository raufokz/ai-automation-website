import { z } from "zod";

/** Shapes and value rules for the spreadsheet-style Tables feature. */

export const COLUMN_TYPES = ["text", "number", "date", "checkbox", "select", "email", "url"] as const;
export type ColumnType = (typeof COLUMN_TYPES)[number];

export interface TableColumn {
  id: string;
  name: string;
  type: ColumnType;
  options: string[];
}

export const MAX_ROWS = 5_000;

export const columnsSchema = z
  .array(
    z.object({
      id: z.string().regex(/^[a-z0-9]{1,16}$/),
      name: z.string().trim().min(1, "Every column needs a name.").max(80),
      type: z.enum(COLUMN_TYPES),
      options: z.array(z.string().trim().min(1).max(80)).max(30),
    }),
  )
  .min(1, "Keep at least one column.")
  .max(30)
  .refine((columns) => new Set(columns.map((column) => column.id)).size === columns.length, "Column ids must be unique.");

/** Keeps only known columns and stores every value in its column's format. */
export function cleanCells(columns: TableColumn[], input: Record<string, unknown>) {
  const cells: Record<string, string> = {};
  const errors: string[] = [];
  for (const column of columns) {
    if (!(column.id in input)) continue;
    const value = String(input[column.id] ?? "").trim().slice(0, 4_000);
    if (!value) cells[column.id] = "";
    else if (column.type === "number" && !Number.isFinite(Number(value))) errors.push(`"${column.name}" must be a number.`);
    else if (column.type === "date" && !/^\d{4}-\d{2}-\d{2}$/.test(value)) errors.push(`"${column.name}" must be a date (YYYY-MM-DD).`);
    else if (column.type === "checkbox") cells[column.id] = /^(true|yes|1)$/i.test(value) ? "true" : "";
    else cells[column.id] = value;
  }
  return { cells, errors };
}
