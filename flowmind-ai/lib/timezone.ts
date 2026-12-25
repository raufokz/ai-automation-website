/** Wall-clock time in a named zone, without a date library. */

/** Weekday ("0" = Sunday) to [from, to] as HH:MM. A missing day is closed. */
export type Availability = Record<string, [string, string]>;

function parts(date: Date, timeZone: string) {
  const values: Record<string, number> = {};
  for (const part of new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(date)) {
    if (part.type !== "literal") values[part.type] = Number(part.value);
  }
  return values;
}

export function isTimeZone(value: string) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export function dateInZone(date: Date, timeZone: string) {
  const { year, month, day } = parts(date, timeZone);
  return { year, month, day };
}

function offsetAt(time: number, timeZone: string) {
  const local = parts(new Date(time), timeZone);
  return Date.UTC(local.year, local.month - 1, local.day, local.hour, local.minute) - Math.floor(time / 60_000) * 60_000;
}

/** The UTC instant at which clocks in `timeZone` show the given time. */
export function zonedToUtc(year: number, month: number, day: number, hour: number, minute: number, timeZone: string) {
  const wall = Date.UTC(year, month - 1, day, hour, minute);
  const first = wall - offsetAt(wall, timeZone);
  // A second pass settles times near a daylight-saving change.
  return new Date(wall - offsetAt(first, timeZone));
}
