import { Fragment, useEffect, useRef, useState } from "react"
import { Plus } from "lucide-react"
import type { DragEvent, MouseEvent, PointerEvent, ReactNode } from "react"
import {
  getCalendarKeyboardResizeRange,
  getCalendarSessionRanges,
  isCalendarTaskDueOnlyOnDay,
  layoutCalendarEvents,
} from "@/lib/nexora/calendar"
import { isDoneStatus } from "@/lib/nexora/copy"
import { cn } from "@/lib/cn"
import {
  canDragCalendarTask,
  getCalendarKeyboardSlotTarget,
  getCalendarKeyboardMoveTarget,
  formatCalendarDuration,
  formatRange,
  localTimeLabel,
  getCalendarEventColor,
  normalizeCalendarEventColorMode,
  taskMinutes,
} from "@/lib/nexora/calendar-display"
import type { CalendarTask, TaskMinutes } from "@/lib/nexora/calendar-display"
import type { Settings, Task, TimeSession } from "@/lib/nexora/types"

import { CalendarTimeRange } from "./time-range"

export type ResizeDraft = {
  taskId: string
  day: string
  pointerId: number
  startY: number
  startScrollTop: number
  start: number
  end: number
  edge: "start" | "end"
  previewStart: number
  previewEnd: number
}

export type SlotSelectionDraft = {
  day: string
  pointerId: number
  startY: number
  anchorMinutes: number
  start: number
  end: number
  slotStart: number
  slotEnd: number
}

export type CalendarDropTarget = {
  day: string
  minutes: number | null
  allDay: boolean
}

export type TouchTaskDrag = {
  task: CalendarTask
  pointerId: number
  startX: number
  startY: number
  active: boolean
  target: CalendarDropTarget | null
}

type CalendarTimeGridProps = {
  days: string[]
  slotStartHour: number
  slotEndHour: number
  snapMinutes: number
  gridSlotHeight: number
  nowMinutes: number
  today: string
  settings: Settings
  tasks: readonly Task[]
  sessions: readonly TimeSession[]
  showTimeEntries: boolean
  touchTaskDrag: TouchTaskDrag | null
  slotSelection: SlotSelectionDraft | null
  resizeDraft: ResizeDraft | null
  tasksForDay: (day: string) => CalendarTask[]
  onAllDayDrop: (day: string) => (event: DragEvent<HTMLDivElement>) => void
  onSelectSlot: (day: string, minutes: number | null, anchor?: { x: number; y: number }, trigger?: HTMLElement | null) => void
  onShowDay: (day: string) => void
  renderEventChip: (task: CalendarTask, day: string) => ReactNode
  renderDailyMarkers: (day: string) => ReactNode
  onBeginTimeSelection: (event: PointerEvent<HTMLElement>, day: string, minutes: number, slotStart: number, slotEnd: number) => void
  onUpdateTimeSelection: (event: PointerEvent<HTMLElement>) => void
  onFinishTimeSelection: (event: PointerEvent<HTMLElement>) => void
  onCancelTimeSelection: (event?: PointerEvent<HTMLElement>) => void
  onSlotDrop: (day: string, minutes: number) => (event: DragEvent<HTMLDivElement>) => void
  onTaskPointerDownCapture: () => void
  onTaskDragStart: (event: DragEvent<HTMLButtonElement>, task: CalendarTask, rawStart: number, rawEnd: number) => void
  onTaskDragEnd: () => void
  onOpenContextMenu: (event: MouseEvent<HTMLButtonElement>, task: CalendarTask) => void
  onSlotContextMenu: (event: MouseEvent<HTMLElement>, day: string, minutes: number | null) => void
  onTaskClick: (event: MouseEvent<HTMLButtonElement>, task: CalendarTask) => void
  onTaskKeyboardResize: (task: CalendarTask, day: string, start: number, end: number) => boolean
  onTaskKeyboardMove: (task: CalendarTask, day: string, start: number) => string | null
  renderTouchDragHandle: (task: CalendarTask) => ReactNode
  onResizeStart: (event: PointerEvent<HTMLSpanElement>, task: CalendarTask, day: string, range: TaskMinutes, edge: "start" | "end") => void
  onResizeMove: (event: PointerEvent<HTMLSpanElement>, taskId: string) => void
  onResizeEnd: (event: PointerEvent<HTMLSpanElement>, task: CalendarTask) => void
  onResizeCancel: (event: PointerEvent<HTMLSpanElement>) => void
  onSessionClick: (taskId: string) => void
}

export function CalendarTimeGrid(props: CalendarTimeGridProps) {
  const {
    days,
    slotStartHour,
    slotEndHour,
    snapMinutes,
    gridSlotHeight,
    nowMinutes,
    today,
    settings,
    tasks,
    sessions,
    showTimeEntries,
    touchTaskDrag,
    slotSelection,
    resizeDraft,
    tasksForDay,
    onAllDayDrop,
    onSelectSlot,
    onShowDay,
    renderEventChip,
    renderDailyMarkers,
    onBeginTimeSelection,
    onUpdateTimeSelection,
    onFinishTimeSelection,
    onCancelTimeSelection,
    onSlotDrop,
    onTaskPointerDownCapture,
    onTaskDragStart,
    onTaskDragEnd,
    onOpenContextMenu,
    onSlotContextMenu,
    onTaskClick,
    onTaskKeyboardResize,
    onTaskKeyboardMove,
    renderTouchDragHandle,
    onResizeStart,
    onResizeMove,
    onResizeEnd,
    onResizeCancel,
    onSessionClick,
  } = props
  const slotStart = slotStartHour * 60
  const slotEnd = slotEndHour * 60
  const [focusedSlot, setFocusedSlot] = useState<{ day: string; minutes: number } | null>(null)
  const [keyboardActionAnnouncement, setKeyboardActionAnnouncement] = useState("")
  const pendingTaskFocus = useRef<{ taskId: string; day: string } | null>(null)
  const focusPendingTask = () => {
    const pending = pendingTaskFocus.current
    if (!pending) return
    const movedTask = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-calendar-task-id]"))
      .find((element) =>
        element.dataset.calendarTaskId === pending.taskId &&
        element.closest<HTMLElement>("[data-calendar-drop-grid]")?.dataset.calendarDropDay === pending.day,
      )
    if (!movedTask) return
    movedTask.focus()
    if (document.activeElement === movedTask) pendingTaskFocus.current = null
  }

  useEffect(() => {
    if (!pendingTaskFocus.current) return
    const frame = window.requestAnimationFrame(focusPendingTask)
    return () => window.cancelAnimationFrame(frame)
  }, [tasks])
  const isFocusedSlotValid = focusedSlot !== null &&
    days.includes(focusedSlot.day) &&
    focusedSlot.minutes >= slotStart &&
    focusedSlot.minutes < slotEnd &&
    (focusedSlot.minutes - slotStart) % snapMinutes === 0
  const tabStop = isFocusedSlotValid
    ? focusedSlot
    : days.length > 0
      ? { day: days[0], minutes: slotStart }
      : null

    const timeSlots = Array.from({ length: (slotEnd - slotStart) / snapMinutes }, (_, i) => slotStart + i * snapMinutes)
    const currentHour = Math.floor(nowMinutes / 60) * 60
    const showCurrentHour = days.includes(today) && nowMinutes >= slotStart && nowMinutes <= slotEnd
    const gridHeight = timeSlots.length * gridSlotHeight

    return (
      <>
        <span className="sr-only" aria-live="polite" aria-atomic="true">{keyboardActionAnnouncement}</span>
        <div
          className="nexora-calendar-all-day-row grid min-w-full"
          style={{ gridTemplateColumns: `3.5rem repeat(${days.length}, minmax(9.5rem, 1fr))` }}
        >
          <div className="nexora-calendar-all-day-label nexora-calendar-time-gutter border-r border-white/10 px-2 py-3 text-[10px] font-medium uppercase tracking-wide text-white/45">
            весь день
          </div>
          {days.map((day) => {
            const allDay = tasksForDay(day).filter((task) => task.allDay || !taskMinutes(task, day))
            const visible = allDay.slice(0, 4)
            return (
              <div
                key={`allday-${day}`}
                data-calendar-drop-day={day}
                data-calendar-drop-all-day="true"
                className={cn(
                  "nexora-calendar-all-day min-h-[2.75rem] space-y-1 border-r border-white/10 p-1.5",
                  day === today && "nexora-calendar-today-column",
                  touchTaskDrag?.active && touchTaskDrag.target?.day === day && touchTaskDrag.target.allDay && "nexora-calendar-drop-target",
                )}
                onDragOver={(event) => event.preventDefault()}
                onDrop={onAllDayDrop(day)}
                onContextMenu={(event) => onSlotContextMenu(event, day, null)}
                onClick={(event) => onSelectSlot(
                  day,
                  null,
                  { x: event.clientX, y: event.clientY },
                  event.currentTarget.querySelector<HTMLButtonElement>(".nexora-calendar-all-day-create"),
                )}
              >
                {visible.map((task) => renderEventChip(task, day))}
                {allDay.length > visible.length && (
                  <button
                    type="button"
                    className="block rounded px-1 text-left text-[10px] text-white/55 underline-offset-2 hover:text-white/85 hover:underline focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent"
                    aria-label={`Показать все задачи за ${day}`}
                    onClick={(event) => {
                      event.stopPropagation()
                      onShowDay(day)
                    }}
                  >
                    +{allDay.length - visible.length} ещё
                  </button>
                )}
                {renderDailyMarkers(day)}
                <div className="flex justify-end">
                  <button
                    type="button"
                    className="nexora-calendar-all-day-create"
                    aria-label={`Создать задачу на весь день: ${day}`}
                    title="Создать задачу на весь день"
                    onClick={(event) => {
                      event.stopPropagation()
                      const rect = event.currentTarget.getBoundingClientRect()
                      onSelectSlot(day, null, { x: rect.right - 300, y: rect.bottom + 8 }, event.currentTarget)
                    }}
                  >
                    <Plus size={13} aria-hidden="true" />
                  </button>
                </div>
              </div>
            )
          })}
        </div>

        <div
          className="nexora-calendar-time-grid grid"
          role="group"
          aria-label={`Временные слоты по ${snapMinutes} минут. Стрелки перемещают фокус между временем и днями.`}
          style={{ gridTemplateColumns: `3.5rem repeat(${days.length}, minmax(9.5rem, 1fr))` }}
        >
          <div className="nexora-calendar-time-gutter relative border-r border-white/10" style={{ height: gridHeight }}>
            {timeSlots.map((minutes) => minutes % 60 === 0 ? (
              <div
                key={minutes}
                className={cn(
                  "nexora-calendar-time-label absolute right-2 -translate-y-1/2 text-[10px] tabular-nums text-white/45",
                  showCurrentHour && minutes === currentHour && "nexora-calendar-time-label-current",
                )}
                data-calendar-current-hour={showCurrentHour && minutes === currentHour ? "true" : undefined}
                style={{ top: ((minutes - slotStart) / snapMinutes) * gridSlotHeight }}
              >
                {localTimeLabel(minutes)}
              </div>
            ) : null)}
            <div
              className="nexora-calendar-time-label absolute bottom-0 right-2 -translate-y-1/2 text-[10px] font-semibold tabular-nums text-white/55"
              data-calendar-end-time="true"
            >
              {localTimeLabel(slotEnd)}
            </div>
          </div>

          {days.map((day) => {
            const tasksForColumn = tasksForDay(day).filter((task) => taskMinutes(task, day))
            const timed = tasksForColumn.flatMap((task) => {
              const range = taskMinutes(task, day)
              if (!range) return []
              const start = Math.max(slotStart, range.start)
              const end = Math.min(slotEnd, range.end)
              return end > start ? [{ task, start, end, rawStart: range.start, rawEnd: range.end }] : []
            })
            const timeEntries = showTimeEntries ? sessions.flatMap((session) =>
              getCalendarSessionRanges(session, day).flatMap((range, segmentIndex) => {
                const start = Math.max(slotStart, range.start)
                const end = Math.min(slotEnd, range.end)
                return end > start
                  ? [{ session, segmentIndex, start, end, rawStart: range.start, rawEnd: range.end }]
                  : []
              }),
            ) : []
            const layout = layoutCalendarEvents([
              ...timed.map(({ task, start, end }) => ({ id: `task:${task.id}`, start, end })),
              ...timeEntries.map(({ session, segmentIndex, start, end }) => ({ id: `session:${session.id}:${segmentIndex}`, start, end })),
            ])
            const layoutById = new Map(layout.map((item) => [item.id, item] as const))
            const showNow = day === today && nowMinutes >= slotStart && nowMinutes <= slotEnd
            return (
              <div
                key={`grid-${day}`}
                data-calendar-drop-day={day}
                data-calendar-drop-grid="true"
                data-calendar-drop-start={slotStart}
                data-calendar-drop-end={slotEnd}
                className={cn(
                  "nexora-calendar-grid-column relative border-r border-white/10",
                  day === today && "nexora-calendar-today-column",
                )}
                style={{ height: gridHeight }}
              >
                {timeSlots.map((minutes) => (
                  <div
                    key={minutes}
                    data-calendar-drop-day={day}
                    data-calendar-drop-minutes={minutes}
                    className={cn(
                      "absolute inset-x-0 border-t transition-colors nexora-calendar-slot",
                      snapMinutes === 30 && "nexora-calendar-slot-quarter-guides",
                      minutes % 60 === 0
                        ? "nexora-calendar-slot-hour"
                        : minutes % 30 === 0
                          ? "nexora-calendar-slot-half"
                          : "nexora-calendar-slot-quarter",
                      "hover:bg-white/[0.025]",
                      touchTaskDrag?.active && touchTaskDrag.target?.day === day && touchTaskDrag.target.minutes === minutes && "nexora-calendar-drop-target",
                    )}
                    style={{
                      top: ((minutes - slotStart) / snapMinutes) * gridSlotHeight,
                      height: gridSlotHeight,
                    }}
                    role="button"
                    tabIndex={tabStop?.day === day && tabStop.minutes === minutes ? 0 : -1}
                    aria-label={`Создать задачу ${localTimeLabel(minutes)} ${day}`}
                    aria-keyshortcuts="ArrowUp ArrowDown ArrowLeft ArrowRight Enter Space"
                    onFocus={() => setFocusedSlot({ day, minutes })}
                    onContextMenu={(event) => onSlotContextMenu(event, day, minutes)}
                    onPointerDown={(event) => onBeginTimeSelection(event, day, minutes, slotStart, slotEnd)}
                    onPointerMove={onUpdateTimeSelection}
                    onPointerUp={onFinishTimeSelection}
                    onPointerCancel={onCancelTimeSelection}
                    onLostPointerCapture={onCancelTimeSelection}
                    onKeyDown={(event) => {
                      if (event.key === "ArrowUp" || event.key === "ArrowDown" || event.key === "ArrowLeft" || event.key === "ArrowRight") {
                        event.preventDefault()
                        event.stopPropagation()
                        const target = getCalendarKeyboardSlotTarget(days, day, minutes, event.key, slotStart, slotEnd, snapMinutes)
                        if (!target) return
                        setFocusedSlot(target)
                        const nextSlot = event.currentTarget.closest(".nexora-calendar-time-grid")?.querySelector<HTMLElement>(
                          '[data-calendar-drop-day="' + target.day + '"][data-calendar-drop-minutes="' + target.minutes + '"]',
                        )
                        nextSlot?.focus()
                        return
                      }
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault()
                        const rect = event.currentTarget.getBoundingClientRect()
                        onSelectSlot(day, minutes, { x: rect.left + 24, y: rect.top + 8 }, event.currentTarget)
                      }
                    }}
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={onSlotDrop(day, minutes)}
                  >
                    <span
                      aria-hidden="true"
                      className="nexora-calendar-slot-selection-handle"
                      onPointerDown={(event) => {
                        event.stopPropagation()
                        onBeginTimeSelection(event, day, minutes, slotStart, slotEnd)
                      }}
                      onPointerMove={onUpdateTimeSelection}
                      onPointerUp={onFinishTimeSelection}
                      onPointerCancel={onCancelTimeSelection}
                      onLostPointerCapture={onCancelTimeSelection}
                    />
                  </div>
                ))}

                {slotSelection?.day === day ? (
                  <div
                    className="nexora-calendar-selection absolute inset-x-1 z-[1] rounded-md"
                    style={{
                      top: ((slotSelection.start - slotStart) / snapMinutes) * gridSlotHeight,
                      height: Math.max(gridSlotHeight / 2, ((slotSelection.end - slotSelection.start) / snapMinutes) * gridSlotHeight),
                    }}
                  >
                    <span>{formatRange(slotSelection.start, slotSelection.end)}</span>
                  </div>
                ) : null}

                {timed.map(({ task, rawStart, rawEnd }) => {
                  const layoutItem = layoutById.get(`task:${task.id}`)
                  if (!layoutItem) return null
                  const resizing = resizeDraft?.taskId === task.id && resizeDraft.day === day ? resizeDraft : null
                  const previewStart = resizing?.previewStart ?? rawStart
                  const previewEnd = resizing?.previewEnd ?? rawEnd
                  const visibleStart = Math.max(slotStart, previewStart)
                  const visibleEnd = Math.min(slotEnd, previewEnd)
                  const top = ((visibleStart - slotStart) / snapMinutes) * gridSlotHeight
                  const height = Math.max(Math.min(25, gridSlotHeight), ((visibleEnd - visibleStart) / snapMinutes) * gridSlotHeight)
                  const isDueOnly = isCalendarTaskDueOnlyOnDay(task, day)
                  const eventColor = getCalendarEventColor(task, normalizeCalendarEventColorMode(settings.calendarEventColorMode))
                  return (
                    <Fragment key={task.id}>
                    <button
                      type="button"
                      data-calendar-task-id={task.id}
                      draggable={canDragCalendarTask(task)}
                      onPointerDownCapture={onTaskPointerDownCapture}
                      onDragStart={(event) => onTaskDragStart(event, task, rawStart, rawEnd)}
                      onDragEnd={onTaskDragEnd}
                      onContextMenu={(event) => onOpenContextMenu(event, task)}
                      onClick={(event) => onTaskClick(event, task)}
                      className={cn(
                        "nexora-calendar-event absolute z-[2] overflow-hidden rounded-md border px-2 py-1.5 text-left transition-[filter,opacity] hover:brightness-110 focus-visible:z-20",
                        height < 56 && "nexora-calendar-event-compact",
                        height < 30 && "nexora-calendar-event-tiny",
                        task.dueDate === day && "nexora-calendar-event-has-deadline",
                        isDoneStatus(task.status, settings) && "opacity-55 nexora-calendar-event-completed",
                        (task.virtualOccurrence || isDueOnly) && "border-dashed",
                        resizing && "ring-1 ring-white/70",
                      )}
                      style={{
                        borderLeftColor: eventColor,
                        top,
                        height,
                        left: `calc(${layoutItem.leftPercent}% + 2px)`,
                        width: `calc(${layoutItem.widthPercent}% - 4px)`,
                        zIndex: 2 + layoutItem.column,
                      }}
                      title={`${task.title} · ${formatRange(previewStart, previewEnd)} · ${formatCalendarDuration(previewStart, previewEnd)}${task.virtualOccurrence ? " · повторение" : ""} · Ctrl/Cmd+стрелки: переместить, Shift+↑/↓: конец, Alt+Shift+↑/↓: начало`}
                      aria-keyshortcuts="Control+ArrowLeft Control+ArrowRight Control+ArrowUp Control+ArrowDown Meta+ArrowLeft Meta+ArrowRight Meta+ArrowUp Meta+ArrowDown Shift+ArrowUp Shift+ArrowDown Alt+Shift+ArrowUp Alt+Shift+ArrowDown"
                      onKeyDown={(event) => {
                        if ((event.ctrlKey || event.metaKey) && event.ctrlKey !== event.metaKey && !event.shiftKey && !event.altKey) {
                          const target = getCalendarKeyboardMoveTarget(day, rawStart, rawEnd - rawStart, event.key, event.ctrlKey, event.shiftKey, event.altKey, snapMinutes, event.metaKey)
                          if (target) {
                            event.preventDefault()
                            event.stopPropagation()
                            if (target.day !== day || target.minutes !== rawStart) {
                              const movedTaskId = onTaskKeyboardMove(task, target.day, target.minutes)
                              pendingTaskFocus.current = movedTaskId ? { taskId: movedTaskId, day: target.day } : null
                              if (movedTaskId) {
                                window.requestAnimationFrame(focusPendingTask)
                                const [year, month, date] = target.day.split("-")
                                setKeyboardActionAnnouncement(`${task.title}: перемещена на ${date}.${month}.${year} в ${localTimeLabel(target.minutes)}.`)
                              }
                            }
                            return
                          }
                        }
                        const range = getCalendarKeyboardResizeRange(
                          rawStart,
                          rawEnd,
                          event.key,
                          event.shiftKey,
                          event.altKey,
                          snapMinutes,
                          event.ctrlKey,
                          event.metaKey,
                        )
                        if (!range) return
                        event.preventDefault()
                        event.stopPropagation()
                        if (range.start === rawStart && range.end === rawEnd) return
                        if (onTaskKeyboardResize(task, day, range.start, range.end)) {
                          setKeyboardActionAnnouncement(`${task.title}: время изменено на ${formatRange(range.start, range.end)}.`)
                        }
                      }}
                    >
                      {renderTouchDragHandle(task)}
                      <CalendarTimeRange start={previewStart} end={previewEnd} />
                      <span className="nexora-calendar-event-title">
                        {task.title}
                      </span>
                      {task.dueDate === day ? (
                        <span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-rose-300" title="Дедлайн" />
                      ) : null}
                      {task.description ? (
                        <span className="nexora-calendar-event-description mt-1 block line-clamp-2 text-[10px] leading-tight opacity-70">
                          {task.description}
                        </span>
                      ) : null}
                      {!task.virtualOccurrence || Boolean(task.recurrenceParentId && task.occurrenceDate) ? (
                        <>
                          <span
                            role="presentation"
                            className="nexora-calendar-resize-handle nexora-calendar-resize-handle-start absolute inset-x-1 top-0 flex h-2 cursor-ns-resize items-center justify-center"
                            title="Изменить начало"
                            onPointerDown={(event) => onResizeStart(event, task, day, { start: rawStart, end: rawEnd }, "start")}
                            onPointerMove={(event) => onResizeMove(event, task.id)}
                            onPointerUp={(event) => onResizeEnd(event, task)}
                            onPointerCancel={onResizeCancel}
                            onLostPointerCapture={onResizeCancel}
                            onClick={(event) => event.stopPropagation()}
                          >
                            <span className="h-0.5 w-7 rounded-full bg-current/65" />
                          </span>
                          <span
                            role="presentation"
                            className="nexora-calendar-resize-handle nexora-calendar-resize-handle-end absolute inset-x-1 bottom-0 flex h-2 cursor-ns-resize items-center justify-center"
                            title="Изменить конец"
                            onPointerDown={(event) => onResizeStart(event, task, day, { start: rawStart, end: rawEnd }, "end")}
                            onPointerMove={(event) => onResizeMove(event, task.id)}
                            onPointerUp={(event) => onResizeEnd(event, task)}
                            onPointerCancel={onResizeCancel}
                            onLostPointerCapture={onResizeCancel}
                            onClick={(event) => event.stopPropagation()}
                          >
                            <span className="h-0.5 w-7 rounded-full bg-current/65" />
                          </span>
                        </>
                      ) : null}
                    </button>
                    {resizing && (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute left-1/2 z-20 -translate-x-1/2 whitespace-nowrap rounded-md border border-white/20 bg-[#11171d] px-2 py-1 text-[11px] font-semibold tabular-nums text-white shadow-lg"
                        style={{
                          top: Math.max(0, Math.min(
                            ((slotEnd - slotStart) / snapMinutes) * gridSlotHeight - 26,
                            resizing.edge === "start" ? top - 26 : top + height + 3,
                          )),
                        }}
                      >
                        <CalendarTimeRange start={previewStart} end={previewEnd} />
                      </span>
                    )}
                    </Fragment>
                  )
                })}

                {timeEntries.map(({ session, segmentIndex, rawStart, rawEnd }) => {
                  const layoutItem = layoutById.get(`session:${session.id}:${segmentIndex}`)
                  if (!layoutItem) return null
                  const visibleStart = Math.max(slotStart, rawStart)
                  const visibleEnd = Math.min(slotEnd, rawEnd)
                  const top = ((visibleStart - slotStart) / snapMinutes) * gridSlotHeight
                  const height = Math.max(Math.min(25, gridSlotHeight), ((visibleEnd - visibleStart) / snapMinutes) * gridSlotHeight)
                  const linkedTask = session.taskId ? tasks.find((task) => task.id === session.taskId) : undefined
                  return (
                    <button
                      key={`time-${session.id}-${segmentIndex}`}
                      type="button"
                      disabled={!session.taskId}
                      onClick={() => session.taskId && onSessionClick(session.taskId)}
                      className="nexora-calendar-time-entry absolute z-[2] overflow-hidden rounded-md border px-2 py-1.5 text-left"
                      style={{
                        top,
                        height,
                        left: `calc(${layoutItem.leftPercent}% + 2px)`,
                        width: `calc(${layoutItem.widthPercent}% - 4px)`,
                        zIndex: 2 + layoutItem.column,
                      }}
                      title={`${session.title ?? linkedTask?.title ?? "Фактическое время"} · ${formatRange(visibleStart, visibleEnd)}`}
                    >
                      <span className="block text-[10px] font-semibold tabular-nums leading-tight">
                        {formatRange(visibleStart, visibleEnd)}
                      </span>
                      <span className="mt-0.5 block overflow-hidden text-ellipsis text-[11px] font-semibold leading-tight">
                        {session.title ?? linkedTask?.title ?? "Фактическое время"}
                      </span>
                      <span className="absolute right-2 top-1.5 text-[9px] uppercase tracking-wide opacity-60">факт</span>
                    </button>
                  )
                })}

                {showNow ? (
                  <div
                    className="nexora-calendar-now-marker pointer-events-none absolute inset-x-0 z-[4] flex items-center"
                    data-calendar-now-marker="true"
                    style={{ top: ((nowMinutes - slotStart) / snapMinutes) * gridSlotHeight }}
                    aria-label="Текущее время"
                  >
                    <span className="-ml-1.5 h-2.5 w-2.5 rounded-full bg-accent shadow-[0_0_10px_var(--color-accent-glow)]" />
                    <span className="h-px flex-1 bg-accent shadow-[0_0_8px_var(--color-accent-glow)]" />
                  </div>
                ) : null}
              </div>
            )
          })}
        </div>
      </>
    )
}
