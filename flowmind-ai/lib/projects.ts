import { z } from "zod";

export const TASK_STATUSES = ["todo", "doing", "review", "done"] as const;
export const TASK_PRIORITIES = ["low", "medium", "high", "urgent"] as const;

export interface Task {
  id: string;
  projectId: string;
  title: string;
  description: string;
  status: (typeof TASK_STATUSES)[number];
  priority: (typeof TASK_PRIORITIES)[number];
  assigneeId: string | null;
  startDate: string | null;
  dueDate: string | null;
  estimateHours: number;
  spentHours: number;
}

export const projectSchema = z.object({
  name: z.string().trim().min(2, "Name the project.").max(160),
  description: z.string().trim().max(2_000).default(""),
  color: z.string().regex(/^#[0-9a-f]{6}$/i).default("#6366f1"),
});

const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .nullable()
  .optional()
  .or(z.literal("").transform(() => null));

export const taskSchema = z.object({
  projectId: z.string().min(1).max(36),
  title: z.string().trim().min(1, "Give the task a title.").max(255),
  description: z.string().max(8_000).default(""),
  status: z.enum(TASK_STATUSES).default("todo"),
  priority: z.enum(TASK_PRIORITIES).default("medium"),
  assigneeId: z.string().max(36).nullable().optional(),
  startDate: date,
  dueDate: date,
  estimateHours: z.coerce.number().min(0).max(10_000).default(0),
  spentHours: z.coerce.number().min(0).max(10_000).default(0),
});

export function mapTask(row: Record<string, any>): Task {
  return {
    id: row.id,
    projectId: row.project_id,
    title: row.title,
    description: row.description ?? "",
    status: row.status,
    priority: row.priority,
    assigneeId: row.assignee_id,
    startDate: row.start_date ? String(row.start_date).slice(0, 10) : null,
    dueDate: row.due_date ? String(row.due_date).slice(0, 10) : null,
    estimateHours: Number(row.estimate_hours),
    spentHours: Number(row.spent_hours),
  };
}
