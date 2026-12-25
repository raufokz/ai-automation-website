import "server-only";

import type { RowDataPacket } from "mysql2";
import { requirePool } from "./db/pool";
import type { TableColumn } from "./tables";

export async function findTable(id: string, workspaceId: string) {
  const [rows] = await requirePool().query<RowDataPacket[]>("SELECT * FROM data_tables WHERE id = ? AND workspace_id = ?", [
    id,
    workspaceId,
  ]);
  return rows[0]
    ? { id: String(rows[0].id), name: String(rows[0].name), columns: JSON.parse(String(rows[0].columns_json)) as TableColumn[] }
    : null;
}
