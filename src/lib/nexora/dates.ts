export function isoDate(d = new Date()): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return `${y}-${m}-${day}`
}

/** Format a stored timestamp for a browser-local datetime-local input. */
export function dateTimeLocalInputValue(value: string | null | undefined): string {
  if (!value) return ""
  if (value.length === 10 && value[4] === "-" && value[7] === "-") return `${value}T00:00`
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ""
  const pad = (part: number) => String(part).padStart(2, "0")
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** Return the next browser-local midnight for a datetime-local maximum. */
export function dateTimeLocalNextDayStartValue(value: string | null | undefined): string {
  if (!value) return ""
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ""
  date.setHours(24, 0, 0, 0)
  return dateTimeLocalInputValue(date.toISOString())
}

/** Convert a browser-local datetime-local value to an absolute ISO timestamp. */
export function localDateTimeInputToISO(value: string | null | undefined): string | undefined {
  if (!value) return undefined
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString()
}

/**
 * Resolve a date-time string to a calendar day. Offset timestamps are converted
 * to the requested IANA timezone (or the browser timezone when none is supplied).
 * Date-only and local wall-clock values retain their written calendar day.
 */
export function dateTimeLocalDateKey(
  value: string | null | undefined,
  timeZone?: string,
): string | undefined {
  if (!value) return undefined
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value

  const hasExplicitOffset = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(value)
  if (!hasExplicitOffset && /^\d{4}-\d{2}-\d{2}T/.test(value)) {
    return value.slice(0, 10)
  }

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return undefined
  if (!timeZone) return isoDate(date)

  try {
    return dateKeyFromZonedParts(getZonedDateTimeParts(date, resolveTimeZone(timeZone)))
  } catch {
    return isoDate(date)
  }
}

type ZonedDateTimeParts = {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
}

const timeZoneFormatters = new Map<string, Intl.DateTimeFormat>()

function resolveTimeZone(timeZone?: string): string {
  const fallback = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"
  if (!timeZone) return fallback
  try {
    new Intl.DateTimeFormat("en-US", { timeZone }).format(new Date())
    return timeZone
  } catch {
    return fallback
  }
}

function getTimeZoneFormatter(timeZone: string): Intl.DateTimeFormat {
  const cached = timeZoneFormatters.get(timeZone)
  if (cached) return cached
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    calendar: "gregory",
    numberingSystem: "latn",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  })
  timeZoneFormatters.set(timeZone, formatter)
  return formatter
}

function getZonedDateTimeParts(date: Date, timeZone: string): ZonedDateTimeParts {
  const values = Object.fromEntries(
    getTimeZoneFormatter(timeZone)
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  )
  return {
    year: Number(values.year),
    month: Number(values.month),
    day: Number(values.day),
    hour: Number(values.hour),
    minute: Number(values.minute),
    second: Number(values.second),
  }
}

function dateKeyFromZonedParts(parts: Pick<ZonedDateTimeParts, "year" | "month" | "day">): string {
  return [
    String(parts.year).padStart(4, "0"),
    String(parts.month).padStart(2, "0"),
    String(parts.day).padStart(2, "0"),
  ].join("-")
}

function shiftDateKey(value: string, days: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return value
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const source = new Date(Date.UTC(year, month - 1, day, 12))
  if (
    source.getUTCFullYear() !== year ||
    source.getUTCMonth() + 1 !== month ||
    source.getUTCDate() !== day
  ) return value

  const shifted = new Date(Date.UTC(year, month - 1, day + days, 12))
  return dateKeyFromZonedParts({
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
  })
}

function getTimeZoneOffset(timestamp: number, timeZone: string): number {
  const parts = getZonedDateTimeParts(new Date(timestamp), timeZone)
  const wallClockAsUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  )
  return wallClockAsUtc - Math.floor(timestamp / 1000) * 1000
}

/**
 * Move an ISO date-time by calendar days while retaining its wall-clock time.
 * Offset timestamps are re-encoded for the destination date, so a recurring
 * 09:00 event stays at 09:00 when an IANA timezone crosses a DST boundary.
 * Naive local date-times remain naive and preserve their existing representation.
 */
export function shiftDateTimeByCalendarDays(
  value: string | undefined,
  days: number,
  timeZone?: string,
): string | undefined {
  // A zero-day shift must preserve the exact instant, including the later side of a repeated DST hour.
  if (!value || !Number.isInteger(days) || days === 0 || !/^\d{4}-\d{2}-\d{2}T/.test(value)) return value

  const explicitOffset = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(value)
  if (!explicitOffset) {
    return shiftDateKey(value.slice(0, 10), days) + value.slice(10)
  }

  const original = new Date(value)
  if (Number.isNaN(original.getTime())) return value

  const zone = resolveTimeZone(timeZone)
  const originalParts = getZonedDateTimeParts(original, zone)
  const targetDay = shiftDateKey(dateKeyFromZonedParts(originalParts), days)
  const [year, month, day] = targetDay.split("-").map(Number)
  const milliseconds = original.getUTCMilliseconds()
  const targetWallClock = Date.UTC(
    year,
    month - 1,
    day,
    originalParts.hour,
    originalParts.minute,
    originalParts.second,
    milliseconds,
  )

  // Collect nearby offsets to cover both sides of a DST transition.
  const offsets = new Set<number>()
  for (let hour = -48; hour <= 48; hour += 3) {
    offsets.add(getTimeZoneOffset(targetWallClock + hour * 60 * 60 * 1000, zone))
  }

  const exactMatches: number[] = []
  for (const offset of offsets) {
    const candidate = targetWallClock - offset
    const candidateParts = getZonedDateTimeParts(new Date(candidate), zone)
    if (
      candidateParts.year === year &&
      candidateParts.month === month &&
      candidateParts.day === day &&
      candidateParts.hour === originalParts.hour &&
      candidateParts.minute === originalParts.minute &&
      candidateParts.second === originalParts.second &&
      new Date(candidate).getUTCMilliseconds() === milliseconds
    ) {
      exactMatches.push(candidate)
    }
  }

  if (exactMatches.length > 0) {
    // When the clock repeats in autumn, prefer the earlier matching instant.
    return new Date(Math.min(...exactMatches)).toISOString()
  }

  // A spring-forward gap has no exact wall-clock match. Using the pre-transition
  // (smaller) UTC offset follows the compatible policy and moves through the gap.
  const fallbackOffset = Math.min(...offsets)
  return new Date(targetWallClock - fallbackOffset).toISOString()
}

export function parseISODate(value: string): Date {
  const [y, m, d] = value.split("-").map(Number)
  return new Date(y || 1970, (m || 1) - 1, d || 1)
}

export function addDays(value: string, amount: number): string {
  const date = parseISODate(value)
  date.setDate(date.getDate() + amount)
  return isoDate(date)
}

export function weekday(value: string): number {
  return parseISODate(value).getDay()
}

export function startOfWeek(value: string, weekStartsOn: 0 | 1): string {
  const date = parseISODate(value)
  const diff = (date.getDay() - weekStartsOn + 7) % 7
  date.setDate(date.getDate() - diff)
  return isoDate(date)
}

export function monthGrid(year: number, month: number, weekStartsOn: 0 | 1): (string | null)[] {
  const first = new Date(year, month, 1)
  const pad = (first.getDay() - weekStartsOn + 7) % 7
  const count = new Date(year, month + 1, 0).getDate()
  const cells: (string | null)[] = []
  for (let i = 0; i < pad; i++) cells.push(null)
  for (let day = 1; day <= count; day++) cells.push(isoDate(new Date(year, month, day)))
  while (cells.length % 7 !== 0) cells.push(null)
  return cells
}

export function noonISO(value: string): string {
  return new Date(`${value}T12:00:00`).toISOString()
}

export function formatClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const mm = String(m).padStart(2, "0")
  const ss = String(s).padStart(2, "0")
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}

export function greeting(date = new Date()): string {
  const hour = date.getHours()
  if (hour < 5) return "Доброй ночи"
  if (hour < 12) return "Доброе утро"
  if (hour < 18) return "Добрый день"
  return "Добрый вечер"
}
