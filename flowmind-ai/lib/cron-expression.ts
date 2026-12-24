/**
 * Minimal 5-field cron matcher (minute, hour, day, month, weekday) supporting
 * `*`, lists, ranges and steps, evaluated in an IANA timezone.
 */

const BOUNDS: [number, number][] = [
  [0, 59],
  [0, 23],
  [1, 31],
  [1, 12],
  [0, 7],
];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function parseField(field: string, [min, max]: [number, number]): Set<number> | null {
  const values = new Set<number>();
  for (const part of field.split(",")) {
    const match = /^(\*|(\d+)(?:-(\d+))?)(?:\/(\d+))?$/.exec(part);
    if (!match) return null;
    const [, range, from, to, stepText] = match;
    const step = stepText ? Number(stepText) : 1;
    const start = range === "*" ? min : Number(from);
    // "5/10" means "from 5 to the end, every 10".
    const end = range === "*" ? max : to !== undefined ? Number(to) : stepText ? max : start;
    if (step < 1 || start < min || end > max || start > end) return null;
    for (let value = start; value <= end; value += step) values.add(value);
  }
  return values;
}

/**
 * The most recent minute in `(after, until]` that matches, or null. Returns null
 * for an invalid expression or timezone.
 */
export function lastCronMatch(expression: string, timeZone: string, after: Date, until: Date): Date | null {
  const fields = expression.trim().split(/\s+/);
  if (fields.length !== 5) return null;
  const sets = fields.map((field, index) => parseField(field, BOUNDS[index]));
  if (sets.some((set) => !set)) return null;
  const [minutes, hours, days, months, weekdays] = sets as Set<number>[];
  if (weekdays.has(7)) weekdays.add(0);

  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone: timeZone.trim() || "UTC",
      hourCycle: "h23",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      weekday: "short",
    });
  } catch {
    return null;
  }

  for (let time = Math.floor(until.getTime() / 60_000) * 60_000; time > after.getTime(); time -= 60_000) {
    const parts = Object.fromEntries(formatter.formatToParts(time).map((part) => [part.type, part.value]));
    if (!minutes.has(Number(parts.minute)) || !hours.has(Number(parts.hour)) || !months.has(Number(parts.month))) {
      continue;
    }
    const dayOk = days.has(Number(parts.day));
    const weekdayOk = weekdays.has(WEEKDAYS.indexOf(parts.weekday));
    // Standard cron: when both day fields are restricted, either one matches.
    const either = !fields[2].startsWith("*") && !fields[4].startsWith("*");
    if (either ? dayOk || weekdayOk : dayOk && weekdayOk) return new Date(time);
  }
  return null;
}
