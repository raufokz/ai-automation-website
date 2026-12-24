import type { Workflow } from "./types";

/**
 * Browser-local persistence for demo workflows.
 *
 * Demo mode has no database, so workflows created or edited in the demo are
 * kept in localStorage. This keeps the experience coherent while navigating:
 * the list page merges these records over the seeded examples and the builder
 * loads a demo workflow by id when the server does not know about it.
 */

const STORAGE_KEY = "ai-automation.demo.workflows.v1";

interface DemoStore {
  /** Full workflow snapshots keyed by id (new records and edits to seeds). */
  workflows: Record<string, Workflow>;
  /** Seeded workflow ids deleted by the user during this browser session. */
  deleted: string[];
}

const EMPTY: DemoStore = { workflows: {}, deleted: [] };

function read(): DemoStore {
  if (typeof window === "undefined") return { ...EMPTY };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...EMPTY };
    const parsed = JSON.parse(raw) as Partial<DemoStore>;
    return {
      workflows: parsed.workflows && typeof parsed.workflows === "object" ? parsed.workflows : {},
      deleted: Array.isArray(parsed.deleted) ? parsed.deleted : [],
    };
  } catch {
    return { ...EMPTY };
  }
}

function write(store: DemoStore) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Storage can be unavailable in private mode; the demo still works for this page.
  }
}

/** Merge seeded workflows with locally created/edited/deleted ones. */
export function loadDemoWorkflows(seeded: Workflow[]): Workflow[] {
  const store = read();
  const seededIds = new Set(seeded.map((workflow) => workflow.id));

  const seededMerged = seeded
    .filter((workflow) => !store.deleted.includes(workflow.id))
    .map((workflow) => store.workflows[workflow.id] ?? workflow);

  const created = Object.values(store.workflows)
    .filter((workflow) => !seededIds.has(workflow.id) && !store.deleted.includes(workflow.id))
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());

  return [...created, ...seededMerged];
}

export function getDemoWorkflow(id: string): Workflow | null {
  return read().workflows[id] ?? null;
}

export function saveDemoWorkflow(workflow: Workflow) {
  const store = read();
  store.workflows[workflow.id] = workflow;
  store.deleted = store.deleted.filter((id) => id !== workflow.id);
  write(store);
}

export function deleteDemoWorkflow(id: string) {
  const store = read();
  delete store.workflows[id];
  if (!store.deleted.includes(id)) store.deleted.push(id);
  write(store);
}
