import { useEffect, useRef, useState, type KeyboardEvent } from "react"
import { format } from "date-fns"
import { ru } from "date-fns/locale"
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react"
import { addDays, parseISODate } from "@/lib/nexora/dates"
import {
  getCalendarKeyboardDayOffset,
  getCalendarKeyboardMonthTarget,
  type CalendarDayActivity,
} from "@/lib/nexora/calendar"
import type { CalendarDailyActivity } from "@/lib/nexora/calendar-daily-activity"
import { cn } from "@/lib/cn"

export type CalendarCursor = { year: number; month: number }

export type MiniCalendarProps = {
  cursor: CalendarCursor
  days: readonly string[]
  activityByDate: ReadonlyMap<string, CalendarDayActivity>
  dailyActivityByDate: ReadonlyMap<string, CalendarDailyActivity>
  selected: string
  today: string
  weekStartsOn: 0 | 1
  onSelectDate: (day: string) => void
  onShiftMonth: (direction: -1 | 1) => void
  onCursorChange: (cursor: CalendarCursor) => void
}

export const CALENDAR_WEEKDAY_LABELS = {
  1: ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"],
  0: ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"],
} as const

/** Compact month picker shared by every calendar view. */
export function MiniCalendar({
  cursor,
  days,
  activityByDate,
  dailyActivityByDate,
  selected,
  today,
  weekStartsOn,
  onSelectDate,
  onShiftMonth,
  onCursorChange,
}: MiniCalendarProps) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    if (!open) return
    const handleOutsidePointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false)
    }
    window.addEventListener("pointerdown", handleOutsidePointerDown)
    return () => window.removeEventListener("pointerdown", handleOutsidePointerDown)
  }, [open])

  useEffect(() => {
    if (!open) return
    const frame = window.requestAnimationFrame(() => {
      const target = containerRef.current?.querySelector<HTMLButtonElement>(
        '[data-mini-day="' + selected + '"]',
      ) ?? containerRef.current?.querySelector<HTMLButtonElement>("[data-mini-day]")
      target?.focus()
    })
    return () => window.cancelAnimationFrame(frame)
  }, [open, selected])

  const focusDay = (day: string) => {
    containerRef.current
      ?.querySelector<HTMLButtonElement>('[data-mini-day="' + day + '"]')
      ?.focus()
  }

  const handleDayKeyDown = (event: KeyboardEvent<HTMLButtonElement>, day: string) => {
    const monthTarget = getCalendarKeyboardMonthTarget(event.key, day, event.shiftKey)
    if (monthTarget) {
      event.preventDefault()
      const nextDate = parseISODate(monthTarget)
      onCursorChange({ year: nextDate.getFullYear(), month: nextDate.getMonth() })
      window.requestAnimationFrame(() => focusDay(monthTarget))
      return
    }

    const offset = getCalendarKeyboardDayOffset(event.key, day, weekStartsOn)
    if (offset === null) return

    event.preventDefault()
    const targetDay = addDays(day, offset)
    const currentTarget = containerRef.current?.querySelector<HTMLButtonElement>(
      '[data-mini-day="' + targetDay + '"]',
    )
    if (currentTarget) {
      currentTarget.focus()
      return
    }

    const nextDate = parseISODate(targetDay)
    onCursorChange({ year: nextDate.getFullYear(), month: nextDate.getMonth() })
    window.requestAnimationFrame(() => focusDay(targetDay))
  }

  const selectDate = (day: string) => {
    setOpen(false)
    onSelectDate(day)
  }

  const focusDayForTab = days.includes(selected)
    ? selected
    : days.includes(today) ? today : days[0]

  return (
    <div className="nexora-calendar-mini" ref={containerRef}>
      <button
        ref={triggerRef}
        type="button"
        className="nexora-calendar-mini-toggle"
        aria-expanded={open}
        aria-controls="nexora-mini-calendar-popover"
        aria-label={open ? "Закрыть мини-календарь" : "Открыть мини-календарь"}
        onClick={() => setOpen((current) => !current)}
      >
        <CalendarDays size={14} />
        Месяц
      </button>
      {open ? (
        <div
          id="nexora-mini-calendar-popover"
          className="nexora-calendar-mini-popover"
          role="dialog"
          aria-label="Мини-календарь"
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault()
              setOpen(false)
              triggerRef.current?.focus()
            }
          }}
        >
          <div className="nexora-calendar-mini-header">
            <button type="button" aria-label="Предыдущий месяц" onClick={() => onShiftMonth(-1)}>
              <ChevronLeft size={15} />
            </button>
            <span>{format(new Date(cursor.year, cursor.month, 1), "LLLL yyyy", { locale: ru })}</span>
            <button type="button" aria-label="Следующий месяц" onClick={() => onShiftMonth(1)}>
              <ChevronRight size={15} />
            </button>
            <button type="button" className="nexora-calendar-mini-today" onClick={() => selectDate(today)}>
              Сегодня
            </button>
          </div>
          <div className="nexora-calendar-mini-weekdays" aria-hidden="true">
            {CALENDAR_WEEKDAY_LABELS[weekStartsOn].map((label) => <span key={label}>{label}</span>)}
          </div>
          <div className="nexora-calendar-mini-days">
            {days.map((day) => {
              const activity = activityByDate.get(day)
              const dayLabel = format(parseISODate(day), "EEEE, d MMMM", { locale: ru })
              const scheduled = activity?.scheduled ?? 0
              const deadlines = activity?.deadlines ?? 0
              const completed = activity?.completed ?? 0
              const timeBlocks = activity?.timeBlocks ?? 0
              const sessionsCount = activity?.sessions ?? 0
              const daily = dailyActivityByDate.get(day)
              const habitsDue = daily?.habitsDue ?? 0
              const hasJournal = daily?.hasJournalEntry ?? false

              return (
                <button
                  key={day}
                  type="button"
                  data-mini-day={day}
                  aria-current={day === today ? "date" : undefined}
                  aria-pressed={day === selected}
                  aria-label={dayLabel + ". Запланировано: " + scheduled + "; дедлайны: " + deadlines + "; завершено: " + completed + "; временные блоки: " + timeBlocks + "; сессии: " + sessionsCount + "; привычек по плану: " + (daily?.habitsDue ?? 0) + "; выполнено привычек: " + (daily?.habitsDone ?? 0) + "; записей дневника: " + (daily?.hasJournalEntry ? 1 : 0) + ". PageUp и PageDown — по месяцам; Shift+PageUp и Shift+PageDown — по годам."}
                  title={dayLabel}
                  tabIndex={day === focusDayForTab ? 0 : -1}
                  aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown Home End PageUp PageDown Shift+PageUp Shift+PageDown"
                  className={cn(
                    "nexora-calendar-mini-day",
                    day === today && "nexora-calendar-mini-day-today",
                    day === selected && "nexora-calendar-mini-day-selected",
                    parseISODate(day).getMonth() !== cursor.month && "nexora-calendar-mini-day-outside",
                  )}
                  onClick={() => selectDate(day)}
                  onKeyDown={(event) => handleDayKeyDown(event, day)}
                >
                  <span className="nexora-calendar-mini-day-number">{parseISODate(day).getDate()}</span>
                  <span className="nexora-calendar-mini-day-dots" aria-hidden="true">
                    {scheduled ? <i className="nexora-calendar-mini-dot nexora-calendar-mini-dot-scheduled" /> : null}
                    {deadlines ? <i className="nexora-calendar-mini-dot nexora-calendar-mini-dot-deadline" /> : null}
                    {completed ? <i className="nexora-calendar-mini-dot nexora-calendar-mini-dot-completed" /> : null}
                    {timeBlocks || sessionsCount ? <i className="nexora-calendar-mini-dot nexora-calendar-mini-dot-time" /> : null}
                    {habitsDue ? <i className="nexora-calendar-mini-dot nexora-calendar-mini-dot-habit" /> : null}
                    {hasJournal ? <i className="nexora-calendar-mini-dot nexora-calendar-mini-dot-journal" /> : null}
                  </span>
                </button>
              )
            })}
          </div>
          <div className="nexora-calendar-mini-legend" aria-label="Обозначения">
            <span><i className="nexora-calendar-mini-dot nexora-calendar-mini-dot-scheduled" />План</span>
            <span><i className="nexora-calendar-mini-dot nexora-calendar-mini-dot-deadline" />Срок</span>
            <span><i className="nexora-calendar-mini-dot nexora-calendar-mini-dot-completed" />Готово</span>
            <span><i className="nexora-calendar-mini-dot nexora-calendar-mini-dot-time" />Время</span>
            <span><i className="nexora-calendar-mini-dot nexora-calendar-mini-dot-habit" />Привычки</span>
            <span><i className="nexora-calendar-mini-dot nexora-calendar-mini-dot-journal" />Дневник</span>
          </div>
        </div>
      ) : null}
    </div>
  )
}
