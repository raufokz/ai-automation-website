import { z } from "zod";
import { isTimeZone } from "./timezone";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use times like 09:00.");

export const bookingPageSchema = z.object({
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9][a-z0-9-]{2,60}$/, "Link name: at least 3 letters, numbers or dashes.")
    .refine((value) => value !== "cancel", "That link name is reserved."),
  title: z.string().trim().min(2, "Add a title.").max(160),
  description: z.string().trim().max(2_000).default(""),
  durationMinutes: z.coerce.number().int().min(5).max(480),
  bufferMinutes: z.coerce.number().int().min(0).max(240).default(0),
  noticeHours: z.coerce.number().int().min(0).max(720).default(4),
  daysAhead: z.coerce.number().int().min(1).max(90).default(30),
  location: z.string().trim().max(255).default(""),
  timezone: z.string().refine(isTimeZone, "Unknown time zone."),
  availability: z
    .record(z.string().regex(/^[0-6]$/), z.tuple([time, time]).refine(([from, to]) => from < to, "End time must be after start time."))
    .refine((days) => Object.keys(days).length > 0, "Pick at least one day."),
  active: z.boolean().default(true),
});
