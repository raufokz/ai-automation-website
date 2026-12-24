/**
 * Browser-local persistence for demo entities.
 *
 * Demo mode is backed by seeded arrays and has no database. Anything the
 * visitor creates, edits or deletes is stored in localStorage so the product
 * stays coherent while navigating. Each collection uses its own key and the
 * same merge-over-seeds semantics as the workflow store.
 */

export const DEMO_STORAGE_KEYS = {
  chatbots: "ai-automation.demo.chatbots.v1",
  chatbotDocuments: "ai-automation.demo.chatbot-documents.v1",
  campaigns: "ai-automation.demo.campaigns.v1",
  contacts: "ai-automation.demo.contacts.v1",
  agents: "ai-automation.demo.agents.v1",
  agentTasks: "ai-automation.demo.agent-tasks.v1",
  integrations: "ai-automation.demo.integrations.v1",
  members: "ai-automation.demo.members.v1",
} as const;

interface StoreShape<T> {
  items: Record<string, T>;
  deleted: string[];
}

function read<T>(key: string): StoreShape<T> {
  if (typeof window === "undefined") return { items: {}, deleted: [] };
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return { items: {}, deleted: [] };
    const parsed = JSON.parse(raw) as Partial<StoreShape<T>>;
    return {
      items: parsed.items && typeof parsed.items === "object" ? parsed.items : {},
      deleted: Array.isArray(parsed.deleted) ? parsed.deleted : [],
    };
  } catch {
    return { items: {}, deleted: [] };
  }
}

function write<T>(key: string, store: StoreShape<T>) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(store));
  } catch {
    // Private browsing can block storage; the current page still works.
  }
}

/** Merge seeded records with locally created, edited and deleted ones. */
export function loadDemoCollection<T extends { id: string }>(key: string, seeded: T[]): T[] {
  const store = read<T>(key);
  const seededIds = new Set(seeded.map((item) => item.id));

  const mergedSeeds = seeded
    .filter((item) => !store.deleted.includes(item.id))
    .map((item) => store.items[item.id] ?? item);

  const created = Object.values(store.items)
    .filter((item) => !seededIds.has(item.id) && !store.deleted.includes(item.id))
    .sort((a, b) => {
      const aTime = new Date((a as { updatedAt?: string; createdAt?: string }).updatedAt ?? (a as { createdAt?: string }).createdAt ?? 0).getTime();
      const bTime = new Date((b as { updatedAt?: string; createdAt?: string }).updatedAt ?? (b as { createdAt?: string }).createdAt ?? 0).getTime();
      return bTime - aTime;
    });

  return [...created, ...mergedSeeds];
}

export function getDemoItem<T>(key: string, id: string): T | null {
  return read<T>(key).items[id] ?? null;
}

export function saveDemoItem<T extends { id: string }>(key: string, item: T) {
  const store = read<T>(key);
  store.items[item.id] = item;
  store.deleted = store.deleted.filter((deletedId) => deletedId !== item.id);
  write(key, store);
}

export function saveDemoItems<T extends { id: string }>(key: string, items: T[]) {
  const store = read<T>(key);
  for (const item of items) {
    store.items[item.id] = item;
    store.deleted = store.deleted.filter((deletedId) => deletedId !== item.id);
  }
  write(key, store);
}

export function deleteDemoItem(key: string, id: string) {
  const store = read<{ id: string }>(key);
  delete store.items[id];
  if (!store.deleted.includes(id)) store.deleted.push(id);
  write(key, store);
}
