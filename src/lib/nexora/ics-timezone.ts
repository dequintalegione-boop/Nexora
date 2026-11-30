const formatterCache = new Map<string, Intl.DateTimeFormat>()

const DAY_MS = 86_400_000
const THREE_DAYS_MS = 3 * DAY_MS
const RANGE_START = Date.UTC(1970, 0, 1)
const RANGE_END = Date.UTC(2101, 0, 1)
const vTimezoneCache = new Map<string, string | null>()

type DateTimeParts = {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
}

type OffsetTransition = {
  from: number
  to: number
  localDateTime: string
}

function pad(value: number): string {
  return String(value).padStart(2, "0")
}

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  const cached = formatterCache.get(timeZone)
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
  formatterCache.set(timeZone, formatter)
  return formatter
}

function partsAt(timestamp: number, timeZone: string): DateTimeParts {
  const values = Object.fromEntries(
    formatterFor(timeZone).formatToParts(new Date(timestamp)).map((part) => [part.type, part.value]),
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

function localDateTimeValue(parts: DateTimeParts): string {
  return `${String(parts.year).padStart(4, "0")}${pad(parts.month)}${pad(parts.day)}T${pad(parts.hour)}${pad(parts.minute)}${pad(parts.second)}`
}

function offsetAt(timestamp: number, timeZone: string): number {
  const parts = partsAt(timestamp, timeZone)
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

function offsetValue(offset: number): string {
  const seconds = Math.round(offset / 1000)
  const sign = seconds >= 0 ? "+" : "-"
  const absolute = Math.abs(seconds)
  const hours = Math.floor(absolute / 3600)
  const minutes = Math.floor((absolute % 3600) / 60)
  const remainingSeconds = absolute % 60
  return sign + pad(hours) + pad(minutes) + (remainingSeconds ? pad(remainingSeconds) : "")
}

function findTransition(
  beforeTimestamp: number,
  afterTimestamp: number,
  beforeOffset: number,
  timeZone: string,
): number {
  let low = beforeTimestamp
  let high = afterTimestamp
  while (high - low > 1000) {
    const middle = Math.floor((low + high) / 2000) * 1000
    if (middle <= low) {
      high = low + 1000
      break
    }
    if (offsetAt(middle, timeZone) === beforeOffset) low = middle
    else high = middle
  }
  return high
}

function collectTransitions(timeZone: string): OffsetTransition[] {
  const transitions: OffsetTransition[] = []
  let previousTimestamp = RANGE_START
  let previousOffset = offsetAt(previousTimestamp, timeZone)

  for (let timestamp = RANGE_START + THREE_DAYS_MS; timestamp <= RANGE_END; timestamp += THREE_DAYS_MS) {
    const currentOffset = offsetAt(timestamp, timeZone)
    if (currentOffset !== previousOffset) {
      const transition = findTransition(previousTimestamp, timestamp, previousOffset, timeZone)
      const offsetFrom = offsetAt(transition - 1000, timeZone)
      const offsetTo = offsetAt(transition, timeZone)
      const localBefore = new Date(transition + offsetFrom)
      transitions.push({
        from: offsetFrom,
        to: offsetTo,
        localDateTime: localDateTimeValue({
          year: localBefore.getUTCFullYear(),
          month: localBefore.getUTCMonth() + 1,
          day: localBefore.getUTCDate(),
          hour: localBefore.getUTCHours(),
          minute: localBefore.getUTCMinutes(),
          second: localBefore.getUTCSeconds(),
        }),
      })
    }
    previousTimestamp = timestamp
    previousOffset = currentOffset
  }

  return transitions
}

/** Return a valid IANA timezone, or undefined when the input is not recognized. */
export function normalizeIanaTimeZone(value: string | null | undefined): string | undefined {
  if (!value) return undefined
  try {
    formatterFor(value).format(new Date(0))
    return value
  } catch {
    return undefined
  }
}

/** Format an absolute timestamp as the wall-clock iCalendar DATE-TIME in an IANA zone. */
export function formatIcsDateTimeInZone(value: string | Date, timeZone: string): string {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) throw new Error("Некорректная дата для часового пояса ICS.")
  return localDateTimeValue(partsAt(date.getTime(), timeZone))
}

/**
 * Build a VTIMEZONE definition from IANA transitions between 1970 and 2100.
 * Transitions are grouped by their before/after offsets and represented as RDATEs.
 */
export function buildIcsVTimezone(timeZone: string): string | null {
  const normalized = normalizeIanaTimeZone(timeZone)
  if (!normalized) return null
  const cached = vTimezoneCache.get(normalized)
  if (cached !== undefined) return cached

  const transitions = collectTransitions(normalized)
  const groups = new Map<string, { from: number; to: number; dates: string[] }>()
  for (const transition of transitions) {
    const key = `${transition.from}:${transition.to}`
    const group = groups.get(key) ?? {
      from: transition.from,
      to: transition.to,
      dates: [],
    }
    group.dates.push(transition.localDateTime)
    groups.set(key, group)
  }

  const lines = [
    "BEGIN:VTIMEZONE",
    "TZID:" + normalized,
    "X-LIC-LOCATION:" + normalized,
  ]

  // Seed the zone with its offset at the start of the generated range.
  // This keeps events before the first recorded transition interpretable.
  const initialOffset = offsetAt(RANGE_START, normalized)
  const initialLocalDateTime = localDateTimeValue(partsAt(RANGE_START, normalized))
  const firstTransition = transitions[0]
  const initialKind = firstTransition?.from === initialOffset && firstTransition.to < firstTransition.from
    ? "DAYLIGHT"
    : "STANDARD"
  lines.push(
    "BEGIN:" + initialKind,
    "DTSTART:" + initialLocalDateTime,
    "TZOFFSETFROM:" + offsetValue(initialOffset),
    "TZOFFSETTO:" + offsetValue(initialOffset),
    "END:" + initialKind,
  )

  for (const group of groups.values()) {
    const kind = group.to > group.from ? "DAYLIGHT" : "STANDARD"
    lines.push("BEGIN:" + kind)
    lines.push("DTSTART:" + group.dates[0])
    lines.push("TZOFFSETFROM:" + offsetValue(group.from))
    lines.push("TZOFFSETTO:" + offsetValue(group.to))
    if (group.dates.length > 1) {
      lines.push("RDATE:" + group.dates.slice(1).join(","))
    }
    lines.push("END:" + kind)
  }

  lines.push("END:VTIMEZONE")
  const result = lines.join("\r\n")
  vTimezoneCache.set(normalized, result)
  return result
}
