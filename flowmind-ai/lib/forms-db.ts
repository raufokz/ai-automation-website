import "server-only";

import type { RowDataPacket } from "mysql2";
import type { FormField } from "./forms";

export function mapForm(row: RowDataPacket) {
  return {
    id: String(row.id),
    slug: String(row.slug),
    title: String(row.title),
    description: String(row.description),
    fields: JSON.parse(String(row.fields)) as FormField[],
    thanks: String(row.thanks),
    addToCrm: Boolean(row.add_to_crm),
    notify: Boolean(row.notify),
    workflowId: row.workflow_id ? String(row.workflow_id) : null,
    active: Boolean(row.active),
  };
}
