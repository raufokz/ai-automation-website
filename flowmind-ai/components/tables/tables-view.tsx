"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Download, Plus, Settings2, Trash2, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/dashboard/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/client-api";
import { parseCsv, toCsv } from "@/lib/csv";
import { COLUMN_TYPES, type ColumnType, type TableColumn } from "@/lib/tables";
import { cn } from "@/lib/utils";

interface Row {
  id: string;
  cells: Record<string, string>;
}

const newId = () => Math.random().toString(36).slice(2, 10);

export function TablesView() {
  const [tables, setTables] = useState<{ id: string; name: string }[] | null>(null);
  const [table, setTable] = useState<{ id: string; name: string; columns: TableColumn[] } | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<{ column: string; up: boolean } | null>(null);
  const [editColumns, setEditColumns] = useState<TableColumn[] | null>(null);
  const [name, setName] = useState("");
  const file = useRef<HTMLInputElement>(null);

  const run = async (work: () => Promise<void>) => {
    try {
      await work();
    } catch (error) {
      toast.error((error as Error).message);
    }
  };

  const loadList = useCallback(async () => {
    try {
      setTables((await api("/api/tables")).tables);
    } catch (error) {
      toast.error((error as Error).message);
    }
  }, []);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const open = (id: string) =>
    run(async () => {
      const data = await api(`/api/tables/${id}`);
      setTable(data.table);
      setRows(data.rows);
      setSort(null);
      setSearch("");
      setEditColumns(null);
    });

  const create = (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    void run(async () => {
      const data = await api("/api/tables", "POST", { name });
      setName("");
      await loadList();
      await open(data.id);
    });
  };

  const shown = useMemo(() => {
    const needle = search.trim().toLowerCase();
    const list = needle ? rows.filter((row) => Object.values(row.cells).some((v) => v.toLowerCase().includes(needle))) : [...rows];
    if (sort) {
      list.sort((a, b) => {
        const order = (a.cells[sort.column] ?? "").localeCompare(b.cells[sort.column] ?? "", undefined, { numeric: true });
        return sort.up ? order : -order;
      });
    }
    return list;
  }, [rows, search, sort]);

  const save = (row: Row, column: TableColumn, value: string) => {
    if (!table || value === (row.cells[column.id] ?? "")) return;
    void run(async () => {
      const data = await api(`/api/tables/${table.id}/rows/${row.id}`, "PATCH", { cells: { [column.id]: value } });
      setRows((current) => current.map((item) => (item.id === row.id ? { ...item, cells: data.cells } : item)));
    });
  };

  const addRow = () =>
    run(async () => {
      const data = await api(`/api/tables/${table!.id}/rows`, "POST", { rows: [{}] });
      setRows((current) => [...current, ...data.rows]);
    });

  const removeRow = (id: string) =>
    run(async () => {
      await api(`/api/tables/${table!.id}/rows/${id}`, "DELETE");
      setRows((current) => current.filter((row) => row.id !== id));
    });

  const removeTable = () => {
    if (!table || !window.confirm(`Delete the table "${table.name}" and all its rows?`)) return;
    void run(async () => {
      await api(`/api/tables/${table.id}`, "DELETE");
      setTable(null);
      await loadList();
    });
  };

  const saveColumns = () =>
    run(async () => {
      const columns = editColumns!.map((c) => ({ ...c, options: c.options.map((o) => o.trim()).filter(Boolean) }));
      await api(`/api/tables/${table!.id}`, "PATCH", { columns });
      setTable({ ...table!, columns });
      setEditColumns(null);
    });

  const exportCsv = () => {
    if (!table) return;
    const csv = toCsv([table.columns.map((c) => c.name), ...shown.map((row) => table.columns.map((c) => row.cells[c.id] ?? ""))]);
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: "text/csv" }));
    link.download = `${table.name.replace(/[^\w-]+/g, "-")}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  const importCsv = (chosen: File | undefined) => {
    if (!table || !chosen) return;
    void run(async () => {
      const [header, ...lines] = parseCsv(await chosen.text());
      if (!header || !lines.length) throw new Error("The file needs a header row and at least one data row.");
      const ids = header.map((title) => table.columns.find((c) => c.name.toLowerCase() === title.trim().toLowerCase())?.id);
      if (!ids.some(Boolean)) throw new Error("No column in the file matches this table's column names.");
      const records = lines.map((cells) => Object.fromEntries(ids.map((id, i) => [id ?? "", cells[i] ?? ""]).filter(([id]) => id)));
      let added = 0;
      for (let start = 0; start < records.length; start += 1000) {
        const data = await api(`/api/tables/${table.id}/rows`, "POST", { rows: records.slice(start, start + 1000) });
        added += data.rows.length;
        setRows((current) => [...current, ...data.rows]);
      }
      toast.success(`${added} rows imported`);
    });
  };

  return (
    <div>
      <PageHeader title="Tables" description="Your own databases: typed columns, inline editing, search, sorting and CSV import and export." />
      <div className="grid gap-4 lg:grid-cols-[220px_1fr]">
        <Card className="h-fit space-y-1 p-2">
          <form onSubmit={create} className="flex gap-1 pb-1">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="New table" aria-label="New table name" className="h-8 text-xs" />
            <Button size="sm" type="submit" aria-label="Create table">
              <Plus className="h-3.5 w-3.5" />
            </Button>
          </form>
          {tables?.length === 0 ? <p className="p-2 text-xs text-muted-foreground">No tables yet.</p> : null}
          {tables?.map((item) => (
            <button
              key={item.id}
              onClick={() => open(item.id)}
              className={cn("block w-full truncate rounded-lg px-2 py-2 text-left text-xs", table?.id === item.id && "bg-[#3f7bf7]/[0.08]")}
            >
              {item.name}
            </button>
          ))}
        </Card>

        {!table ? (
          <Card className="p-6 text-sm text-muted-foreground">Choose a table, or create a new one.</Card>
        ) : (
          <Card className="min-w-0 space-y-3 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <p className="mr-auto text-sm font-semibold">
                {table.name} <span className="font-normal text-muted-foreground">({rows.length} rows)</span>
              </p>
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search rows" className="h-8 w-40 text-xs" />
              <Button size="sm" variant="outline" onClick={() => setEditColumns(editColumns ? null : table.columns)}>
                <Settings2 className="h-3.5 w-3.5" /> Columns
              </Button>
              <Button size="sm" variant="outline" onClick={() => file.current?.click()}>
                <Upload className="h-3.5 w-3.5" /> Import CSV
              </Button>
              <input ref={file} type="file" accept=".csv,text/csv" hidden onChange={(e) => (importCsv(e.target.files?.[0]), (e.target.value = ""))} />
              <Button size="sm" variant="outline" onClick={exportCsv} disabled={!rows.length}>
                <Download className="h-3.5 w-3.5" /> Export CSV
              </Button>
              <Button size="sm" variant="ghost" onClick={removeTable} aria-label="Delete table" className="text-red-500">
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>

            {editColumns ? (
              <div className="space-y-2 rounded-xl border border-black/[0.07] p-3">
                {editColumns.map((column) => {
                  const change = (patch: Partial<TableColumn>) =>
                    setEditColumns(editColumns.map((c) => (c.id === column.id ? { ...c, ...patch } : c)));
                  return (
                    <div key={column.id} className="flex flex-wrap items-center gap-2">
                      <Input value={column.name} onChange={(e) => change({ name: e.target.value })} className="h-8 w-44 text-xs" aria-label="Column name" />
                      <select
                        value={column.type}
                        onChange={(e) => change({ type: e.target.value as ColumnType })}
                        className="h-8 rounded-lg border border-black/[0.1] bg-white px-2 text-xs"
                        aria-label="Column type"
                      >
                        {COLUMN_TYPES.map((type) => (
                          <option key={type}>{type}</option>
                        ))}
                      </select>
                      {column.type === "select" ? (
                        <Input
                          value={column.options.join(", ")}
                          onChange={(e) => change({ options: e.target.value.split(",") })}
                          placeholder="Choices, separated by commas"
                          className="h-8 min-w-[200px] flex-1 text-xs"
                        />
                      ) : null}
                      <Button size="sm" variant="ghost" onClick={() => setEditColumns(editColumns.filter((c) => c.id !== column.id))} aria-label="Remove column">
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  );
                })}
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" onClick={() => setEditColumns([...editColumns, { id: newId(), name: "New column", type: "text", options: [] }])}>
                    <Plus className="h-3.5 w-3.5" /> Add column
                  </Button>
                  <Button size="sm" onClick={saveColumns}>
                    Save columns
                  </Button>
                </div>
              </div>
            ) : null}

            <div className="max-h-[60vh] overflow-auto">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr>
                    {table.columns.map((column) => (
                      <th key={column.id} className="sticky top-0 border border-black/[0.07] bg-[#f9fafb] p-0 text-left">
                        <button
                          className="w-full px-2 py-2 text-left"
                          onClick={() => setSort((s) => ({ column: column.id, up: s?.column === column.id ? !s.up : true }))}
                        >
                          {column.name} {sort?.column === column.id ? (sort.up ? "↑" : "↓") : ""}
                        </button>
                      </th>
                    ))}
                    <th className="sticky top-0 w-8 border border-black/[0.07] bg-[#f9fafb]" />
                  </tr>
                </thead>
                <tbody>
                  {shown.map((row) => (
                    <tr key={row.id}>
                      {table.columns.map((column) => {
                        const value = row.cells[column.id] ?? "";
                        const label = `${column.name} cell`;
                        return (
                          <td key={column.id} className="min-w-[140px] border border-black/[0.07] p-0">
                            {column.type === "checkbox" ? (
                              <input
                                type="checkbox"
                                aria-label={label}
                                checked={value === "true"}
                                onChange={(e) => save(row, column, e.target.checked ? "true" : "")}
                                className="mx-2"
                              />
                            ) : column.type === "select" ? (
                              <select value={value} aria-label={label} onChange={(e) => save(row, column, e.target.value)} className="h-8 w-full bg-transparent px-1">
                                <option value="" />
                                {column.options.map((option) => (
                                  <option key={option}>{option}</option>
                                ))}
                                {value && !column.options.includes(value) ? <option>{value}</option> : null}
                              </select>
                            ) : (
                              <input
                                key={value}
                                aria-label={label}
                                type={column.type === "date" ? "date" : "text"}
                                inputMode={column.type === "number" ? "decimal" : undefined}
                                defaultValue={value}
                                onBlur={(e) => save(row, column, e.target.value)}
                                onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                                className="h-8 w-full bg-transparent px-2 outline-none focus:bg-[#3f7bf7]/[0.05]"
                              />
                            )}
                          </td>
                        );
                      })}
                      <td className="border border-black/[0.07] text-center">
                        <button onClick={() => removeRow(row.id)} aria-label="Delete row" className="text-slate-400 hover:text-red-500">
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Button size="sm" variant="outline" onClick={addRow}>
              <Plus className="h-3.5 w-3.5" /> Add row
            </Button>
          </Card>
        )}
      </div>
    </div>
  );
}
