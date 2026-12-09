import { formatCalendarDuration, formatRange } from "@/lib/nexora/calendar-display"

export function CalendarTimeRange({ start, end }: { start: number; end: number }) {
  return (
    <span className="nexora-calendar-time-details">
      <span className="nexora-calendar-event-time">{formatRange(start, end)}</span>
      <span className="nexora-calendar-event-duration">{formatCalendarDuration(start, end)}</span>
    </span>
  )
}
