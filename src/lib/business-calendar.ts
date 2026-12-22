const BUSINESS_TIME_ZONE = "Asia/Hebron";

const calendarParts = new Intl.DateTimeFormat("en-CA", {
  timeZone: BUSINESS_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function dateParts(value: Date) {
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) throw new RangeError("INVALID_DATE");
  const parts = Object.fromEntries(calendarParts.formatToParts(value).map(part => [part.type, part.value]));
  return { year: Number(parts.year), month: Number(parts.month), day: Number(parts.day) };
}

export function businessDateKey(value: Date): string {
  const { year, month, day } = dateParts(value);
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function utcDateFromKey(key: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) throw new RangeError("INVALID_BUSINESS_DATE");
  const [year, month, day] = key.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.toISOString().slice(0, 10) !== key) throw new RangeError("INVALID_BUSINESS_DATE");
  return date;
}

export function nextBusinessDateKey(key: string): string {
  const date = utcDateFromKey(key);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

export function previousBusinessDateKey(key: string): string {
  const date = utcDateFromKey(key);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

// Find the first instant whose Palestine calendar date is the requested date.
// A binary search avoids fixed 24-hour arithmetic and remains correct across
// daylight-saving changes, including a local midnight offset transition.
export function startOfBusinessDateKey(key: string): Date {
  const calendarDate = utcDateFromKey(key);
  const approximate = calendarDate.getTime();
  let low = approximate - 48 * 60 * 60 * 1000;
  let high = approximate + 48 * 60 * 60 * 1000;

  if (businessDateKey(new Date(low)) >= key || businessDateKey(new Date(high)) < key) {
    throw new RangeError("UNRESOLVABLE_BUSINESS_DATE");
  }

  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    if (businessDateKey(new Date(middle)) >= key) high = middle;
    else low = middle;
  }

  const result = new Date(high);
  if (businessDateKey(result) !== key) throw new RangeError("BUSINESS_DATE_NOT_FOUND");
  return result;
}

export function endOfBusinessDateKey(key: string): Date {
  return new Date(startOfBusinessDateKey(nextBusinessDateKey(key)).getTime() - 1);
}

export function startOfBusinessDay(value: Date = new Date()): Date {
  return startOfBusinessDateKey(businessDateKey(value));
}

export function businessDayBounds(value: Date): { start: Date; end: Date } {
  const key = businessDateKey(value);
  return {
    start: startOfBusinessDateKey(key),
    end: startOfBusinessDateKey(nextBusinessDateKey(key)),
  };
}
