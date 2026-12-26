/**
 * IST (Asia/Kolkata, UTC+05:30) date utilities.
 * Dellivery TMS enforces re-attempt dates from today to +3 days (IST), excluding Sundays.
 */

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/** Convert a Date into its YYYY-MM-DD calendar date in IST. */
export function toIstDateString(date: Date = new Date()): string {
  const ist = new Date(date.getTime() + IST_OFFSET_MS);
  return ist.toISOString().slice(0, 10);
}

/** Add calendar days to an IST YYYY-MM-DD string. */
export function addIstDays(baseDate: Date, offsetDays: number): string {
  const ist = new Date(baseDate.getTime() + IST_OFFSET_MS);
  ist.setUTCDate(ist.getUTCDate() + offsetDays);
  return ist.toISOString().slice(0, 10);
}

/** Return day of week (0 = Sunday .. 6 = Saturday) for a YYYY-MM-DD string. */
export function getDayOfWeek(dateStr: string): number {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function isSunday(dateStr: string): boolean {
  return getDayOfWeek(dateStr) === 0;
}

/** Compute difference in days between target YYYY-MM-DD and today in IST. */
export function diffIstDays(dateStr: string, now: Date = new Date()): number {
  const todayStr = toIstDateString(now);
  const [ty, tm, td] = todayStr.split("-").map(Number);
  const [y, m, d] = dateStr.split("-").map(Number);
  const tMs = Date.UTC(ty, tm - 1, td);
  const dMs = Date.UTC(y, m - 1, d);
  return Math.round((dMs - tMs) / (24 * 60 * 60 * 1000));
}

export interface DateValidationResult {
  valid: boolean;
  reason?: "out_of_range" | "sunday" | "invalid_format";
  dateStr: string;
  suggestedDates: string[];
}

/** Get the valid selectable delivery dates (today .. today+3 IST, excluding Sunday). */
export function getValidDeliveryDates(now: Date = new Date()): string[] {
  const dates: string[] = [];
  for (let offset = 0; offset <= 3; offset++) {
    const d = addIstDays(now, offset);
    if (!isSunday(d)) dates.push(d);
  }
  return dates;
}

export function validateReattemptDate(
  dateStr: string,
  now: Date = new Date()
): DateValidationResult {
  const suggestedDates = getValidDeliveryDates(now);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return { valid: false, reason: "invalid_format", dateStr, suggestedDates };
  }
  const diff = diffIstDays(dateStr, now);
  if (diff < 0 || diff > 3) {
    return { valid: false, reason: "out_of_range", dateStr, suggestedDates };
  }
  if (isSunday(dateStr)) {
    return { valid: false, reason: "sunday", dateStr, suggestedDates };
  }
  return { valid: true, dateStr, suggestedDates };
}

/** Format YYYY-MM-DD nicely (e.g., "Mon, 28 Dec 2026"). */
export function formatDateReadable(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** Return the next valid delivery date strictly matching weekday if possible. */
export function resolveWeekdayDate(targetWeekday: number, now: Date = new Date()): string | null {
  for (let offset = 0; offset <= 3; offset++) {
    const d = addIstDays(now, offset);
    if (getDayOfWeek(d) === targetWeekday) return d;
  }
  return null;
}
