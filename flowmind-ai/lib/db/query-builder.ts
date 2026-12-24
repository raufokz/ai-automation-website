import "server-only";

import { randomUUID } from "node:crypto";
import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { getPool, type Row } from "./pool";

/**
 * A small, intentional subset of the Supabase query-builder API implemented on
 * top of MySQL. The application's loaders and route handlers were written
 * against that API, so this adapter keeps the data access code unchanged while
 * the storage engine becomes XAMPP's MariaDB instead of Postgres.
 *
 * Supported:
 *   from(table).select(cols, { count, head }).eq().gte().lte().in().ilike()
 *     .order().limit().maybeSingle() / .single()
 *   from(table).insert(row | rows).select(cols).single()
 *   from(table).update(values).eq(...)
 *   from(table).delete().eq(...)
 *
 * Rows are always scoped explicitly by `workspace_id` in the callers, which is
 * the MySQL equivalent of the old row-level security policies.
 */

export interface DbError {
  message: string;
  code?: string;
  details?: string;
}

export interface DbResult<T = unknown> {
  data: T | null;
  error: DbError | null;
  count: number | null;
}

type Action = "select" | "insert" | "update" | "delete";
type SingleMode = "none" | "single" | "maybe";

interface Filter {
  op: "eq" | "neq" | "gt" | "gte" | "lt" | "lte" | "like" | "ilike" | "in" | "is";
  column: string;
  value: unknown;
}

/** Columns stored as JSON text in MariaDB but exposed as objects/arrays. */
const JSON_COLUMNS: Record<string, Set<string>> = {
  workflows: new Set(["definition"]),
  chatbots: new Set(["channels"]),
  campaigns: new Set(["sequence"]),
  agent_tasks: new Set(["steps"]),
  activities: new Set(["metadata"]),
  credits_ledger: new Set(["metadata"]),
  plans: new Set(["features"]),
  contacts: new Set(["tags"]),
  agents: new Set(["tools"]),
  document_chunks: new Set(["embedding", "metadata"]),
  chatbot_documents: new Set(["metadata"]),
  tool_runs: new Set(["input", "result"]),
};

const DATETIME_COLUMNS = new Set([
  "created_at",
  "updated_at",
  "started_at",
  "finished_at",
  "last_run_at",
  "last_message_at",
  "connected_at",
  "sent_at",
  "send_at",
  "current_period_end",
  "last_contacted_at",
  "follow_up_at",
  "expires_at",
  "used_at",
  "email_verified_at",
  "last_tested_at",
]);

const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/;
const MYSQL_DATETIME_RE = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;

const IDENT_RE = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

function assertIdentifier(value: string) {
  if (!IDENT_RE.test(value)) throw new Error(`Unsafe SQL identifier: ${value}`);
  return value;
}

function pad(value: number) {
  return value < 10 ? `0${value}` : String(value);
}

function toSqlDateTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return (
    `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ` +
    `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}`
  );
}

function writeValue(value: unknown) {
  if (value === undefined) return undefined;
  if (value instanceof Date) return toSqlDateTime(value.toISOString());
  if (typeof value === "string" && ISO_RE.test(value)) return toSqlDateTime(value);
  if (typeof value === "boolean") return value ? 1 : 0;
  if (value !== null && typeof value === "object") return JSON.stringify(value);
  return value;
}

function readRow(table: string, row: Row): Row {
  const jsonColumns = JSON_COLUMNS[table];
  const output: Row = {};
  for (const [key, value] of Object.entries(row)) {
    if (typeof value === "string") {
      if (jsonColumns?.has(key) && (value.startsWith("{") || value.startsWith("["))) {
        try {
          output[key] = JSON.parse(value);
          continue;
        } catch {
          // fall through and expose the raw text
        }
      }
      if (DATETIME_COLUMNS.has(key) && MYSQL_DATETIME_RE.test(value)) {
        output[key] = `${value.replace(" ", "T")}Z`;
        continue;
      }
    }
    output[key] = value;
  }
  return output;
}

function friendlyError(error: unknown): DbError {
  const err = error as { code?: string; errno?: number; message?: string; sqlMessage?: string };
  const code = err?.code ?? "";
  const message = err?.sqlMessage || err?.message || "Database query failed.";

  if (code === "ER_DUP_ENTRY" || err?.errno === 1062) {
    return { message: "That value is already in use.", code: "23505", details: message };
  }
  if (code === "ER_NO_REFERENCED_ROW_2" || err?.errno === 1452) {
    return { message: "A referenced record does not exist.", code: "23503", details: message };
  }
  return { message, code };
}

function parseColumns(columns: string): string[] {
  if (columns.trim() === "*" || columns.trim() === "") return ["*"];
  return columns
    .split(",")
    .map((column) => column.trim())
    .filter(Boolean)
    .map((column) => {
      if (column.includes("(") || column.includes(")")) {
        throw new Error(`Embedded selects are not supported by the MySQL adapter: ${column}`);
      }
      return assertIdentifier(column);
    });
}

export class QueryBuilder<T = Row> {
  private action: Action = "select";
  private columns = "*";
  private countOption: "exact" | "planned" | "estimated" | null = null;
  private head = false;
  private returning = false;
  private filters: Filter[] = [];
  private orders: { column: string; ascending: boolean }[] = [];
  private limitCount: number | null = null;
  private payload: Row | Row[] | null = null;
  private singleMode: SingleMode = "none";

  constructor(private readonly table: string) {
    assertIdentifier(table);
  }

  select(columns = "*", options?: { count?: "exact" | "planned" | "estimated"; head?: boolean }) {
    if (this.action === "insert" || this.action === "update") {
      this.returning = true;
    } else {
      this.action = "select";
    }
    this.columns = columns;
    this.countOption = options?.count ?? null;
    this.head = options?.head ?? false;
    return this;
  }

  insert(values: Row | Row[]) {
    this.action = "insert";
    this.payload = values;
    return this;
  }

  update(values: Row) {
    this.action = "update";
    this.payload = values;
    return this;
  }

  delete() {
    this.action = "delete";
    return this;
  }

  eq(column: string, value: unknown) {
    this.filters.push({ op: "eq", column, value });
    return this;
  }

  neq(column: string, value: unknown) {
    this.filters.push({ op: "neq", column, value });
    return this;
  }

  gt(column: string, value: unknown) {
    this.filters.push({ op: "gt", column, value });
    return this;
  }

  gte(column: string, value: unknown) {
    this.filters.push({ op: "gte", column, value });
    return this;
  }

  lt(column: string, value: unknown) {
    this.filters.push({ op: "lt", column, value });
    return this;
  }

  lte(column: string, value: unknown) {
    this.filters.push({ op: "lte", column, value });
    return this;
  }

  like(column: string, value: unknown) {
    this.filters.push({ op: "like", column, value });
    return this;
  }

  ilike(column: string, value: unknown) {
    this.filters.push({ op: "ilike", column, value });
    return this;
  }

  in(column: string, values: unknown[]) {
    this.filters.push({ op: "in", column, value: values });
    return this;
  }

  is(column: string, value: null | boolean) {
    this.filters.push({ op: "is", column, value });
    return this;
  }

  order(column: string, options?: { ascending?: boolean }) {
    this.orders.push({ column, ascending: options?.ascending ?? true });
    return this;
  }

  limit(count: number) {
    this.limitCount = Math.max(0, Math.floor(count));
    return this;
  }

  single(): Promise<DbResult<T>> {
    this.singleMode = "single";
    return this.execute();
  }

  maybeSingle(): Promise<DbResult<T>> {
    this.singleMode = "maybe";
    return this.execute();
  }

  then<TResult1 = DbResult<T>, TResult2 = never>(
    onfulfilled?: ((value: DbResult<T>) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    return this.execute().then(onfulfilled, onrejected);
  }

  catch<TResult = never>(onrejected?: ((reason: unknown) => TResult | PromiseLike<TResult>) | null) {
    return this.execute().catch(onrejected);
  }

  finally(onfinally?: (() => void) | null) {
    return this.execute().finally(onfinally);
  }

  private whereClause() {
    const parts: string[] = [];
    const params: unknown[] = [];

    for (const filter of this.filters) {
      const column = assertIdentifier(filter.column);
      switch (filter.op) {
        case "eq":
          parts.push(`\`${column}\` = ?`);
          params.push(writeValue(filter.value));
          break;
        case "neq":
          parts.push(`\`${column}\` <> ?`);
          params.push(writeValue(filter.value));
          break;
        case "gt":
          parts.push(`\`${column}\` > ?`);
          params.push(writeValue(filter.value));
          break;
        case "gte":
          parts.push(`\`${column}\` >= ?`);
          params.push(writeValue(filter.value));
          break;
        case "lt":
          parts.push(`\`${column}\` < ?`);
          params.push(writeValue(filter.value));
          break;
        case "lte":
          parts.push(`\`${column}\` <= ?`);
          params.push(writeValue(filter.value));
          break;
        case "like":
          parts.push(`\`${column}\` LIKE ?`);
          params.push(filter.value);
          break;
        case "ilike":
          parts.push(`LOWER(\`${column}\`) LIKE LOWER(?)`);
          params.push(filter.value);
          break;
        case "in": {
          const values = Array.isArray(filter.value) ? filter.value : [];
          if (values.length === 0) {
            parts.push("1 = 0");
          } else {
            parts.push(`\`${column}\` IN (${values.map(() => "?").join(", ")})`);
            params.push(...values.map(writeValue));
          }
          break;
        }
        case "is":
          if (filter.value === null) {
            parts.push(`\`${column}\` IS NULL`);
          } else {
            parts.push(`\`${column}\` IS ${filter.value ? "TRUE" : "FALSE"}`);
          }
          break;
      }
    }

    return { sql: parts.length ? ` WHERE ${parts.join(" AND ")}` : "", params };
  }

  private orderLimit() {
    let sql = "";
    if (this.orders.length) {
      sql += ` ORDER BY ${this.orders
        .map((order) => `\`${assertIdentifier(order.column)}\` ${order.ascending ? "ASC" : "DESC"}`)
        .join(", ")}`;
    }
    if (this.limitCount !== null) sql += ` LIMIT ${this.limitCount}`;
    return sql;
  }

  private finish(rows: Row[]): DbResult<T> {
    if (this.singleMode === "single") {
      if (rows.length !== 1) {
        return {
          data: null,
          error: {
            message: rows.length === 0 ? "No rows found." : "More than one row returned.",
            code: "PGRST116",
          },
          count: rows.length,
        };
      }
      return { data: rows[0] as T, error: null, count: null };
    }
    if (this.singleMode === "maybe") {
      return { data: (rows[0] ?? null) as T | null, error: null, count: null };
    }
    return { data: rows as T, error: null, count: null };
  }

  private async selectByIds(ids: string[]): Promise<DbResult<T>> {
    if (ids.length === 0) return this.finish([]);
    const columns = parseColumns(this.columns);
    const projection = columns.includes("*") ? "*" : columns.map((c) => `\`${c}\``).join(", ");
    const placeholders = ids.map(() => "?").join(", ");
    const pool = getPool();
    if (!pool) return { data: null, error: { message: "MySQL is not configured." }, count: null };

    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT ${projection} FROM \`${this.table}\` WHERE \`id\` IN (${placeholders})`,
      ids,
    );
    return this.finish(rows.map((row) => readRow(this.table, row as Row)));
  }

  private async executeSelect(): Promise<DbResult<T>> {
    const pool = getPool();
    if (!pool) return { data: null, error: { message: "MySQL is not configured." }, count: null };

    const { sql: where, params } = this.whereClause();

    if (this.head || this.countOption) {
      const [rows] = await pool.query<RowDataPacket[]>(
        `SELECT COUNT(*) AS __count FROM \`${this.table}\`${where}`,
        params,
      );
      const raw = (rows[0] as { __count?: unknown } | undefined)?.__count;
      return { data: null, error: null, count: Number(raw ?? 0) };
    }

    const columns = parseColumns(this.columns);
    const projection = columns.includes("*") ? "*" : columns.map((c) => `\`${c}\``).join(", ");
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT ${projection} FROM \`${this.table}\`${where}${this.orderLimit()}`,
      params,
    );
    return this.finish(rows.map((row) => readRow(this.table, row as Row)));
  }

  private async executeInsert(): Promise<DbResult<T>> {
    const pool = getPool();
    if (!pool) return { data: null, error: { message: "MySQL is not configured." }, count: null };

    const input = Array.isArray(this.payload) ? this.payload : this.payload ? [this.payload] : [];
    if (input.length === 0) return { data: null, error: null, count: 0 };

    const hasId = this.table !== "contact_list_members";
    const prepared = input.map((item) => {
      const row: Row = {};
      for (const [key, value] of Object.entries(item)) {
        row[assertIdentifier(key)] = writeValue(value);
      }
      if (hasId && !row.id) row.id = randomUUID();
      return row;
    });

    const columnSet = new Set<string>();
    prepared.forEach((row) => Object.keys(row).forEach((key) => columnSet.add(key)));
    const columns = Array.from(columnSet);
    const placeholders = prepared
      .map(() => `(${columns.map(() => "?").join(", ")})`)
      .join(", ");
    const params = prepared.flatMap((row) => columns.map((column) => (row[column] === undefined ? null : row[column])));

    await pool.query(
      `INSERT INTO \`${this.table}\` (${columns.map((c) => `\`${c}\``).join(", ")}) VALUES ${placeholders}`,
      params,
    );

    if (!this.returning) {
      return { data: null, error: null, count: prepared.length };
    }
    const ids = prepared.map((row) => String(row.id ?? "")).filter(Boolean);
    return this.selectByIds(ids);
  }

  private async executeUpdate(): Promise<DbResult<T>> {
    const pool = getPool();
    if (!pool) return { data: null, error: { message: "MySQL is not configured." }, count: null };

    const values = this.payload as Row | null;
    if (!values) return { data: null, error: { message: "No values supplied." }, count: null };

    const entries = Object.entries(values).filter(([, value]) => value !== undefined);
    if (entries.length === 0) return { data: null, error: { message: "No values supplied." }, count: null };

    const sets = entries.map(([key]) => `\`${assertIdentifier(key)}\` = ?`);
    const setParams = entries.map(([, value]) => writeValue(value));
    const { sql: where, params } = this.whereClause();

    const [result] = await pool.query<ResultSetHeader>(
      `UPDATE \`${this.table}\` SET ${sets.join(", ")}${where}`,
      [...setParams, ...params],
    );

    if (!this.returning) {
      return { data: null, error: null, count: result.affectedRows };
    }

    // Read the updated rows back using the same filters. `id` is used when the
    // filter does not constrain it (e.g. .eq("workspace_id", ...)).
    const idFilter = this.filters.find((filter) => filter.op === "eq" && filter.column === "id");
    if (idFilter) {
      return this.selectByIds([String(idFilter.value)]);
    }
    return this.executeSelect();
  }

  private async executeDelete(): Promise<DbResult<T>> {
    const pool = getPool();
    if (!pool) return { data: null, error: { message: "MySQL is not configured." }, count: null };

    const { sql: where, params } = this.whereClause();
    const [result] = await pool.query<ResultSetHeader>(`DELETE FROM \`${this.table}\`${where}`, params);
    return { data: null, error: null, count: result.affectedRows };
  }

  private async execute(): Promise<DbResult<T>> {
    try {
      switch (this.action) {
        case "insert":
          return await this.executeInsert();
        case "update":
          return await this.executeUpdate();
        case "delete":
          return await this.executeDelete();
        default:
          return await this.executeSelect();
      }
    } catch (error) {
      return { data: null, error: friendlyError(error), count: null };
    }
  }
}
