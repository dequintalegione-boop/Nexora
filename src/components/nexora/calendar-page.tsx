import { useEffect, useMemo, useRef, useState, type DragEvent, type FormEvent, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent } from "react"
import { format } from "date-fns"
import { useNavigate } from "@tanstack/react-router"
import { ru } from "date-fns/locale"
import { CalendarDays, CheckCheck, CheckCircle2, ChevronLeft, ChevronRight, Clock3, Filter, GripVertical, Play, Plus, RefreshCw, Search, SlidersHorizontal } from "lucide-react"
import {
  addDays,
  dateTimeLocalDateKey,
  isoDate,
  monthGrid,
  parseISODate,
  startOfWeek,
} from "@/lib/nexora/dates"
import {
  getAgendaLoadIncrement,
  getCalendarCreatePatch,
  getCalendarAutoScrollDelta,
  getCalendarDayActivity,
  getCalendarDayDropPatch,
  getCalendarDropMinutes,
  getCalendarFitPixelsPerHour,
  getCalendarKeyboardDayOffset,
  getCalendarDropPatch,
  getCalendarResizePatch,
  getCalendarResizeDeltaSteps,
  getCalendarKeyboardResizeRange,
  getCalendarResizeRange,
  getCalendarTaskTime,
  getCalendarDayTaskCounts,
  isCalendarTaskDueOnlyOnDay,
  getCalendarSelectionRange,
  getCalendarSessionRanges,
  layoutCalendarEvents,
} from "@/lib/nexora/calendar"
import { getCalendarDailyActivity } from "@/lib/nexora/calendar-daily-activity"
import { normalizeCalendarDayCount, normalizeCalendarTimeRange, normalizeCalendarView } from "@/lib/nexora/calendar-preferences"
import { expandTaskOccurrences } from "@/lib/nexora/recurrence"
import { getTaskStatusDefinitions, isDoneStatus, getTaskPriorityLabels } from "@/lib/nexora/copy"
import { useNexora } from "@/lib/nexora/store"
import { useUI } from "@/lib/nexora/ui-store"
import type { CalendarViewMode, Task } from "@/lib/nexora/types"
import { cn } from "@/lib/cn"
import "./calendar-page.css"

/** Calendar views supported by the internal Nexora task calendar. */
type CalendarTask = Task & { virtualOccurrence?: boolean; recurrenceSeriesId?: string }

type TaskMinutes = { start: number; end: number }
type ResizeDraft = {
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

type SlotSelectionDraft = {
  day: string
  pointerId: number
  startY: number
  anchorMinutes: number
  start: number
  end: number
  slotStart: number
  slotEnd: number
}

type CalendarDropTarget = {
  day: string
  minutes: number | null
  allDay: boolean
}

type TouchTaskDrag = {
  task: CalendarTask
  pointerId: number
  startX: number
  startY: number
  active: boolean
  target: CalendarDropTarget | null
}

const HEADS = {
  1: ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"],
  0: ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"],
} as const

const LIST_DAYS = 14
const PRIORITY_COLOR: Record<string, string> = {
  none: "nexora-calendar-priority-none",
  low: "nexora-calendar-priority-low",
  medium: "nexora-calendar-priority-medium",
  high: "nexora-calendar-priority-high",
  critical: "nexora-calendar-priority-critical",
}

function canDragCalendarTask(task: CalendarTask) {
  return !task.virtualOccurrence || Boolean(task.recurrenceParentId && task.occurrenceDate)
}

function localTimeLabel(minutes: number) {
  const normalized = Math.max(0, Math.min(24 * 60, minutes))
  return `${String(Math.floor(normalized / 60)).padStart(2, "0")}:${String(normalized % 60).padStart(2, "0")}`
}

function taskMinutes(task: Task, day?: string): TaskMinutes | null {
  if (!task.startAt || task.allDay || (day && isCalendarTaskDueOnlyOnDay(task, day))) return null
  const start = new Date(task.startAt)
  if (Number.isNaN(start.getTime())) return null

  const startMin = start.getHours() * 60 + start.getMinutes()
  let endMin = startMin + 60
  if (task.endAt) {
    const end = new Date(task.endAt)
    if (!Number.isNaN(end.getTime())) {
      endMin = end.toDateString() === start.toDateString()
        ? end.getHours() * 60 + end.getMinutes()
        : 24 * 60
      endMin = Math.max(startMin + 15, endMin)
    }
  }
  return { start: startMin, end: endMin }
}

function isTaskOnDay(task: Task, day: string) {
  if (task.deletedAt || task.archived) return false
  return task.scheduledDate === day || task.dueDate === day || dateTimeLocalDateKey(task.startAt) === day
}

function formatRange(start: number, end: number) {
  return `${localTimeLabel(start)} - ${localTimeLabel(end)}`
}

function monthName(year: number, month: number) {
  return format(new Date(year, month, 1), "LLLL", { locale: ru })
}

export function CalendarPage() {
  const navigate = useNavigate()
  const settings = useNexora((s) => s.settings)
  const updateSettings = useNexora((s) => s.updateSettings)
  const snapMinutes = settings.calendarSnapMinutes ?? 15
  const pixelsPerHour = settings.calendarPixelsPerHour ?? 88
  const fitToWindow = settings.calendarFitToWindow ?? false
  const { startHour: slotStartHour, endHour: slotEndHour } = normalizeCalendarTimeRange(
    settings.calendarStartHour,
    settings.calendarEndHour,
  )
  const [now, setNow] = useState(() => new Date())
  const calendarScrollRef = useRef<HTMLDivElement | null>(null)
  const monthGridRef = useRef<HTMLDivElement | null>(null)
  const miniCalendarRef = useRef<HTMLDivElement | null>(null)
  const miniCalendarTriggerRef = useRef<HTMLButtonElement | null>(null)
  const today = isoDate(now)
  const initial = parseISODate(today)
  const [view, setView] = useState<CalendarViewMode>(() => normalizeCalendarView(settings.calendarView))
  const [cursor, setCursor] = useState({ year: initial.getFullYear(), month: initial.getMonth() })
  const [selected, setSelected] = useState(today)
  const [monthFocusDay, setMonthFocusDay] = useState(today)
  const [draft, setDraft] = useState("")
  const [selectedSlot, setSelectedSlot] = useState<number | null>(null)
  const [showDue, setShowDue] = useState(true)
  const [showScheduled, setShowScheduled] = useState(true)
  const [showWeekends, setShowWeekends] = useState(true)
  const [dayCount, setDayCount] = useState(() => normalizeCalendarDayCount(settings.calendarDayCount))
  const [agendaDayCount, setAgendaDayCount] = useState(7)
  const [agendaStartDate, setAgendaStartDate] = useState(today)
  const [agendaHasScrolled, setAgendaHasScrolled] = useState(false)
  const [agendaScrollDirection, setAgendaScrollDirection] = useState<"up" | "down">("down")
  const agendaScrollRef = useRef<HTMLDivElement | null>(null)
  const agendaTopSentinelRef = useRef<HTMLDivElement | null>(null)
  const agendaBottomSentinelRef = useRef<HTMLDivElement | null>(null)
  const agendaPrependHeightRef = useRef<number | null>(null)
  const agendaProgrammaticScrollRef = useRef(false)
  const agendaLastScrollTopRef = useRef(0)
  const [miniCalendarOpen, setMiniCalendarOpen] = useState(false)
  const gridSlotHeight = (pixelsPerHour * snapMinutes) / 60
  const [resizeDraft, setResizeDraft] = useState<ResizeDraft | null>(null)
  const resizeDraftRef = useRef<ResizeDraft | null>(null)
  const [slotSelection, setSlotSelection] = useState<SlotSelectionDraft | null>(null)
  const slotSelectionRef = useRef<SlotSelectionDraft | null>(null)
  const [selectedDuration, setSelectedDuration] = useState(60)
  const [showComposer, setShowComposer] = useState(false)
  const [quickDay, setQuickDay] = useState(today)
  const [quickAnchor, setQuickAnchor] = useState<{ x: number; y: number }>({ x: 0, y: 0 })
  const [panel, setPanel] = useState<"filter" | "properties" | null>(null)
  const [searchOpen, setSearchOpen] = useState(false)
  const [ctxMenu, setCtxMenu] = useState<{ task: CalendarTask; x: number; y: number } | null>(null)
  const [showTimeEntries, setShowTimeEntries] = useState(true)
  const [searchQuery, setSearchQuery] = useState("")
  const [filterProjectId, setFilterProjectId] = useState("")
  const [filterPriority, setFilterPriority] = useState("")
  const [filterStatus, setFilterStatus] = useState("")
  const [filterTag, setFilterTag] = useState("")
  const [touchTaskDrag, setTouchTaskDrag] = useState<TouchTaskDrag | null>(null)
  const touchTaskDragRef = useRef<TouchTaskDrag | null>(null)
  const touchDragPointerRef = useRef<{ pointerId: number; x: number; y: number } | null>(null)
  const touchDragScrollFrameRef = useRef<number | null>(null)
  const dragGrabMinutesRef = useRef(0)
  const draggedTaskRef = useRef<CalendarTask | null>(null)
  const suppressTouchClickRef = useRef(false)

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => () => {
    if (touchDragScrollFrameRef.current !== null) {
      window.cancelAnimationFrame(touchDragScrollFrameRef.current)
    }
  }, [])

  useEffect(() => {
    if (!miniCalendarOpen) return
    const handleOutsidePointerDown = (event: Event) => {
      if (!miniCalendarRef.current?.contains(event.target as Node)) setMiniCalendarOpen(false)
    }
    window.addEventListener("pointerdown", handleOutsidePointerDown)
    return () => window.removeEventListener("pointerdown", handleOutsidePointerDown)
  }, [miniCalendarOpen])

  useEffect(() => {
    if (!miniCalendarOpen) return
    const frame = window.requestAnimationFrame(() => {
      const target = miniCalendarRef.current?.querySelector<HTMLButtonElement>('[data-mini-day="' + selected + '"]')
        ?? miniCalendarRef.current?.querySelector<HTMLButtonElement>("[data-mini-day]")
      target?.focus()
    })
    return () => window.cancelAnimationFrame(frame)
  }, [miniCalendarOpen, selected])

  useEffect(() => {
    if (view !== "month") return
    const frame = window.requestAnimationFrame(() => {
      const target = monthGridRef.current?.querySelector<HTMLButtonElement>('[data-month-day="' + monthFocusDay + '"]')
        ?? monthGridRef.current?.querySelector<HTMLButtonElement>("[data-month-day]")
      target?.focus()
    })
    return () => window.cancelAnimationFrame(frame)
  }, [view, monthFocusDay, cursor.year, cursor.month])

  useEffect(() => {
    if (view !== "agenda" || agendaDayCount >= 365) return
    if (!("IntersectionObserver" in window)) return
    const root = agendaScrollRef.current
    const bottomSentinel = agendaBottomSentinelRef.current
    if (!root || !bottomSentinel) return

    const nextObserver = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setAgendaDayCount((count) => Math.min(365, count + getAgendaLoadIncrement(count)))
      }
    }, { root, rootMargin: "180px 0px 180px 0px" })
    nextObserver.observe(bottomSentinel)

    let previousObserver: IntersectionObserver | null = null
    const topSentinel = agendaTopSentinelRef.current
    if (agendaHasScrolled && agendaScrollDirection === "up" && root.scrollHeight > root.clientHeight + 2 && topSentinel) {
      previousObserver = new IntersectionObserver((entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return
        if (agendaPrependHeightRef.current !== null) return
        const increment = getAgendaLoadIncrement(agendaDayCount)
        if (increment <= 0) return
        agendaPrependHeightRef.current = root.scrollHeight
        setAgendaStartDate((start) => addDays(start, -increment))
        setAgendaDayCount((count) => Math.min(365, count + increment))
      }, { root, rootMargin: "140px 0px 0px 0px" })
      previousObserver.observe(topSentinel)
    }

    return () => {
      nextObserver.disconnect()
      previousObserver?.disconnect()
    }
  }, [view, agendaHasScrolled, agendaScrollDirection, agendaDayCount, agendaStartDate])

  useEffect(() => {
    const previousHeight = agendaPrependHeightRef.current
    if (previousHeight === null) return
    agendaProgrammaticScrollRef.current = true
    const frame = window.requestAnimationFrame(() => {
      const container = agendaScrollRef.current
      if (container) {
        container.scrollTop += container.scrollHeight - previousHeight
        agendaLastScrollTopRef.current = container.scrollTop
      }
      agendaPrependHeightRef.current = null
      window.requestAnimationFrame(() => { agendaProgrammaticScrollRef.current = false })
    })
    return () => window.cancelAnimationFrame(frame)
  }, [agendaStartDate, agendaDayCount])

  useEffect(() => {
    if (!fitToWindow || (view !== "week" && view !== "days" && view !== "day")) return
    const container = calendarScrollRef.current
    if (!container) return

    let frame = 0
    const updateFit = () => {
      const grid = container.querySelector<HTMLElement>(".nexora-calendar-time-grid")
      if (!grid) return
      const fixedHeight = container.scrollHeight - grid.getBoundingClientRect().height
      const next = getCalendarFitPixelsPerHour(container.clientHeight, fixedHeight, slotStartHour, slotEndHour)
      if (next === null) return
      if (pixelsPerHour !== next) updateSettings({ calendarPixelsPerHour: next })
    }
    const scheduleFit = () => {
      if (frame) window.cancelAnimationFrame(frame)
      frame = window.requestAnimationFrame(updateFit)
    }

    const observer = new ResizeObserver(scheduleFit)
    observer.observe(container)
    const allDayRow = container.querySelector(".nexora-calendar-all-day")?.parentElement
    if (allDayRow) observer.observe(allDayRow)
    scheduleFit()

    return () => {
      observer.disconnect()
      if (frame) window.cancelAnimationFrame(frame)
    }
  }, [fitToWindow, view, slotStartHour, slotEndHour, snapMinutes, pixelsPerHour, updateSettings])

  useEffect(() => {
    if (fitToWindow || (view !== "week" && view !== "days" && view !== "day")) return
    const frame = window.requestAnimationFrame(() => {
      const container = calendarScrollRef.current
      const marker = container?.querySelector<HTMLElement>("[data-calendar-now-marker]")
      if (!container || !marker) return
      const markerTop = marker.getBoundingClientRect().top - container.getBoundingClientRect().top + container.scrollTop
      const targetTop = markerTop - container.clientHeight * 0.34
      const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"
      container.scrollTo({ top: Math.max(0, targetTop), behavior })
    })
    return () => window.cancelAnimationFrame(frame)
  }, [view, selected, slotStartHour, slotEndHour, fitToWindow])

  const weekStartsOn = useNexora((s) => s.settings.weekStartsOn)
  const tasks = useNexora((s) => s.tasks)
  const projects = useNexora((s) => s.projects)
  const habits = useNexora((s) => s.habits)
  const habitLogs = useNexora((s) => s.habitLogs)
  const entries = useNexora((s) => s.entries)
  const sessions = useNexora((s) => s.sessions)
  const activeTimer = useNexora((s) => s.activeTimer)
  const startTimer = useNexora((s) => s.startTimer)
  const setTaskStatus = useNexora((s) => s.setTaskStatus)
  const addTask = useNexora((s) => s.addTask)
  const updateTask = useNexora((s) => s.updateTask)
  const materializeTaskOccurrence = useNexora((s) => s.materializeTaskOccurrence)
  const removeTask = useNexora((s) => s.removeTask)
  const skipVirtualTaskOccurrence = useNexora((s) => s.skipVirtualTaskOccurrence)
  const setTaskId = useUI((s) => s.setTaskId)
  const setTaskOccurrence = useUI((s) => s.setTaskOccurrence)
  const priorityLabels = getTaskPriorityLabels(settings)
  const statusDefinitions = getTaskStatusDefinitions(settings).filter((status) => !status.hidden)
  const doneStatusId = statusDefinitions.find((status) => status.category === "done")?.id
    ?? getTaskStatusDefinitions(settings).find((status) => status.category === "done")?.id

  const weekDays = useMemo(() => {
    const weekStart = startOfWeek(selected, weekStartsOn)
    return Array.from({ length: 7 }, (_, i) => addDays(weekStart, i))
  }, [selected, weekStartsOn])

  const visibleWeekDays = useMemo(
    () => showWeekends ? weekDays : weekDays.filter((day) => ![0, 6].includes(parseISODate(day).getDay())),
    [showWeekends, weekDays],
  )

  const customDays = useMemo(
    () => Array.from({ length: dayCount }, (_, i) => addDays(selected, i)),
    [dayCount, selected],
  )

  const listDays = useMemo(
    () => Array.from({ length: LIST_DAYS }, (_, i) => addDays(selected, i)),
    [selected],
  )

  const agendaDays = useMemo(
    () => Array.from({ length: agendaDayCount }, (_, i) => addDays(agendaStartDate, i)),
    [agendaDayCount, agendaStartDate],
  )

  const cells = useMemo(
    () => monthGrid(cursor.year, cursor.month, weekStartsOn),
    [cursor, monthGrid, weekStartsOn],
  )

  const yearCells = useMemo(
    () => Array.from({ length: 12 }, (_, month) => ({
      month,
      days: monthGrid(cursor.year, month, weekStartsOn),
    })),
    [cursor.year, weekStartsOn],
  )

  const miniMonthDays = useMemo(() => {
    const firstOfMonth = isoDate(new Date(cursor.year, cursor.month, 1))
    const gridStart = startOfWeek(firstOfMonth, weekStartsOn)
    return Array.from({ length: cells.length }, (_, index) => addDays(gridStart, index))
  }, [cursor.year, cursor.month, weekStartsOn, cells.length])

  const calendarActivityDays = useMemo(
    () =>
      [...new Set([
        selected,
        ...miniMonthDays,
        ...weekDays,
        ...customDays,
        ...listDays,
        ...agendaDays,
        ...yearCells.flatMap(({ days }) => days.filter((day): day is string => Boolean(day))),
      ])],
    [selected, miniMonthDays, weekDays, customDays, listDays, agendaDays, yearCells],
  )

  const calendarDailyActivity = useMemo(
    () => getCalendarDailyActivity(habits, habitLogs, entries, calendarActivityDays),
    [habits, habitLogs, entries, calendarActivityDays],
  )

  const miniCalendarTasks = useMemo<CalendarTask[]>(() => {
    const firstDay = miniMonthDays[0]
    const lastDay = miniMonthDays[miniMonthDays.length - 1]
    if (!firstDay || !lastDay) return []

    const activeSeriesIds = new Set(
      tasks
        .filter((task) =>
          (task.recurrenceParentId ?? task.id) === task.id &&
          Boolean(task.recurrenceRule || task.repeat) &&
          !task.deletedAt &&
          !task.archived
        )
        .map((task) => task.id),
    )
    const ordinaryTasks = tasks.filter((task) =>
      !task.deletedAt &&
      !task.archived &&
      !task.recurrenceRule &&
      !task.repeat &&
      (!task.recurrenceParentId || !activeSeriesIds.has(task.recurrenceParentId))
    )
    const savedCandidates = tasks.filter((task) =>
      Boolean(task.recurrenceParentId && task.occurrenceDate && activeSeriesIds.has(task.recurrenceParentId)) &&
      !task.deletedAt &&
      !task.archived
    )
    const savedByOccurrence = new Map<string, Task>()
    for (const task of savedCandidates) {
      savedByOccurrence.set(task.recurrenceParentId + "::" + task.occurrenceDate, task)
    }
    const savedInstances = [...savedByOccurrence.values()]
    const occurrences = expandTaskOccurrences(tasks, firstDay, lastDay).map(({ task, isVirtual, seriesId }) => ({
      ...task,
      virtualOccurrence: isVirtual,
      recurrenceSeriesId: seriesId,
    }))
    const uniqueTasks = new Map<string, CalendarTask>()
    for (const task of [...ordinaryTasks, ...savedInstances, ...occurrences]) uniqueTasks.set(task.id, task)
    return [...uniqueTasks.values()]
  }, [tasks, miniMonthDays])

  const miniCalendarActivity = useMemo(
    () => getCalendarDayActivity(
      miniCalendarTasks,
      sessions,
      miniMonthDays,
      (status) => isDoneStatus(status, settings),
    ),
    [miniCalendarTasks, sessions, miniMonthDays, settings],
  )

  const miniCalendarFocusDay = miniMonthDays.includes(selected)
    ? selected
    : miniMonthDays.includes(today) ? today : miniMonthDays[0]

  const recurrenceRange = useMemo(() => {
    if (view === "year") {
      return [
        isoDate(new Date(cursor.year, 0, 1)),
        isoDate(new Date(cursor.year, 11, 31)),
      ]
    }
    if (view === "month") {
      const monthDays = cells.filter((day): day is string => Boolean(day))
      return [monthDays[0] ?? selected, monthDays[monthDays.length - 1] ?? selected]
    }
    if (view === "week") {
      const days = visibleWeekDays
      return [days[0] ?? selected, days[days.length - 1] ?? selected]
    }
    if (view === "days") return [customDays[0] ?? selected, customDays[customDays.length - 1] ?? selected]
    if (view === "day") return [selected, selected]
    if (view === "agenda") return [agendaDays[0] ?? selected, agendaDays[agendaDays.length - 1] ?? selected]
    return [listDays[0] ?? selected, listDays[listDays.length - 1] ?? selected]
  }, [view, cursor.year, cells, selected, visibleWeekDays, customDays, listDays, agendaDays])

  const visibleTasks = useMemo<CalendarTask[]>(() => {
    const activeSeriesIds = new Set(
      tasks
        .filter((task) =>
          (task.recurrenceParentId ?? task.id) === task.id &&
          Boolean(task.recurrenceRule || task.repeat) &&
          !task.deletedAt &&
          !task.archived
        )
        .map((task) => task.id),
    )
    const ordinaryTasks = tasks.filter((task) =>
      !task.deletedAt &&
      !task.archived &&
      !task.recurrenceRule &&
      !task.repeat &&
      (!task.recurrenceParentId || !activeSeriesIds.has(task.recurrenceParentId))
    )
    const occurrences = expandTaskOccurrences(tasks, recurrenceRange[0], recurrenceRange[1])
      .map((occurrence) => ({
        ...occurrence.task,
        virtualOccurrence: occurrence.isVirtual,
        recurrenceSeriesId: occurrence.seriesId,
      }))
    return [...ordinaryTasks, ...occurrences]
  }, [tasks, recurrenceRange])

  const calendarTags = useMemo(
    () => Array.from(new Set(visibleTasks.flatMap((task) => task.tags ?? []).filter(Boolean)))
      .sort((a, b) => a.localeCompare(b, "ru")),
    [visibleTasks],
  )

  const normalizedSearch = searchQuery.trim().toLocaleLowerCase()
  const filteredCalendarTasks = useMemo(() => visibleTasks.filter((task) => {
    if (normalizedSearch) {
      const searchable = [task.title, task.description, ...(task.tags ?? []), ...(task.contexts ?? [])]
        .filter(Boolean)
        .join(" ")
        .toLocaleLowerCase()
      if (!searchable.includes(normalizedSearch)) return false
    }
    if (filterProjectId && task.projectId !== filterProjectId && !task.projectIds?.includes(filterProjectId)) return false
    if (filterPriority && task.priority !== filterPriority) return false
    if (filterStatus && task.status !== filterStatus) return false
    if (filterTag && !task.tags?.includes(filterTag)) return false
    return true
  }), [visibleTasks, normalizedSearch, filterProjectId, filterPriority, filterStatus, filterTag])

  const tasksForDay = (day: string) =>
    filteredCalendarTasks.filter((task) => {
      if (!isTaskOnDay(task, day)) return false
      const startDate = dateTimeLocalDateKey(task.startAt)
      const isDueOnly =
        task.dueDate === day && task.scheduledDate !== day && startDate !== day
      const isScheduled =
        task.scheduledDate === day || startDate === day
      if (isDueOnly && !showDue) return false
      if (isScheduled && !showScheduled && !isDueOnly) return false
      return showDue || showScheduled
    })

  const dayCounts = useMemo(
    () => getCalendarDayTaskCounts(filteredCalendarTasks),
    [filteredCalendarTasks],
  )

  const title = useMemo(() => {
    if (view === "year") return String(cursor.year)
    if (view === "month") return format(new Date(cursor.year, cursor.month, 1), "LLLL yyyy", { locale: ru })
    if (view === "week") {
      return `${format(parseISODate(visibleWeekDays[0] ?? weekDays[0]), "d MMM", { locale: ru })} – ${format(parseISODate(visibleWeekDays[visibleWeekDays.length - 1] ?? weekDays[6]), "d MMM yyyy", { locale: ru })}`
    }
    if (view === "days") {
      return `${format(parseISODate(customDays[0]), "d MMM", { locale: ru })} – ${format(parseISODate(customDays[customDays.length - 1]), "d MMM yyyy", { locale: ru })}`
    }
    if (view === "day") return format(parseISODate(selected), "EEEE, d MMMM yyyy", { locale: ru })
    if (view === "agenda") return `${format(parseISODate(agendaDays[0] ?? selected), "d MMM", { locale: ru })} – ${format(parseISODate(agendaDays[agendaDays.length - 1] ?? selected), "d MMM yyyy", { locale: ru })}`
    return `${format(parseISODate(listDays[0]), "d MMM", { locale: ru })} – ${format(parseISODate(listDays[LIST_DAYS - 1]), "d MMM yyyy", { locale: ru })}`
  }, [view, cursor, weekDays, visibleWeekDays, customDays, selected, listDays, agendaDays])

  const resetAgendaScrollPosition = () => {
    agendaProgrammaticScrollRef.current = true
    window.requestAnimationFrame(() => {
      if (agendaScrollRef.current) agendaScrollRef.current.scrollTop = 0
      agendaLastScrollTopRef.current = 0
      setAgendaScrollDirection("down")
      setAgendaHasScrolled(false)
      window.requestAnimationFrame(() => { agendaProgrammaticScrollRef.current = false })
    })
  }

  const shift = (direction: -1 | 1) => {
    if (view === "agenda") {
      const next = addDays(agendaStartDate, direction * agendaDayCount)
      setSelected(next)
      setAgendaStartDate(next)
      setAgendaDayCount(7)
      setAgendaHasScrolled(false)
      agendaPrependHeightRef.current = null
      setSelectedSlot(null)
      const parsed = parseISODate(next)
      setCursor({ year: parsed.getFullYear(), month: parsed.getMonth() })
      resetAgendaScrollPosition()
      return
    }
    if (view === "year") {
      const year = cursor.year + direction
      setCursor({ year, month: cursor.month })
      const next = isoDate(new Date(year, cursor.month, 1))
      setSelected(next)
      setSelectedSlot(null)
      return
    }
    if (view === "month") {
      const date = new Date(cursor.year, cursor.month + direction, 1)
      setCursor({ year: date.getFullYear(), month: date.getMonth() })
      setSelected(isoDate(date))
      setMonthFocusDay(isoDate(date))
      setSelectedSlot(null)
      return
    }
    const step = view === "list" ? LIST_DAYS : view === "day" ? 1 : view === "days" ? dayCount : 7
    const next = addDays(selected, direction * step)
    setSelected(next)
    setSelectedSlot(null)
    const parsed = parseISODate(next)
    setCursor({ year: parsed.getFullYear(), month: parsed.getMonth() })
  }
  const goToday = () => {
    setSelected(today)
    setMonthFocusDay(today)
    setAgendaStartDate(today)
    setAgendaDayCount(7)
    setAgendaHasScrolled(false)
    agendaPrependHeightRef.current = null
    setCursor({ year: now.getFullYear(), month: now.getMonth() })
    setSelectedSlot(null)
    resetAgendaScrollPosition()
  }

  const setCalendarView = (nextView: CalendarViewMode) => {
    if (nextView === "agenda") {
      setAgendaStartDate(selected)
      setAgendaDayCount(7)
      setAgendaHasScrolled(false)
      agendaPrependHeightRef.current = null
    }
    setView(nextView)
    updateSettings({ calendarView: nextView })
    if (nextView === "month") setMonthFocusDay(selected)
    setSelectedSlot(null)
    const date = parseISODate(selected)
    setCursor({ year: date.getFullYear(), month: date.getMonth() })
    if (nextView === "agenda") {
      resetAgendaScrollPosition()
    }
  }

  const changeDayCount = (value: number) => {
    const nextCount = normalizeCalendarDayCount(value)
    setDayCount(nextCount)
    updateSettings({ calendarDayCount: nextCount })
  }

  const loadPreviousAgendaDays = () => {
    const increment = getAgendaLoadIncrement(agendaDayCount)
    if (increment <= 0) return
    const container = agendaScrollRef.current
    if (container && agendaPrependHeightRef.current === null) agendaPrependHeightRef.current = container.scrollHeight
    setAgendaStartDate((start) => addDays(start, -increment))
    setAgendaDayCount((count) => Math.min(365, count + increment))
  }

  const loadNextAgendaDays = () => {
    setAgendaDayCount((count) => Math.min(365, count + getAgendaLoadIncrement(count)))
  }

  const completeAgendaTask = (task: CalendarTask) => {
    if (!doneStatusId) return
    const taskId = task.virtualOccurrence ? materializeTaskOccurrence(task) : task.id
    if (taskId) setTaskStatus(taskId, doneStatusId)
  }

  const startAgendaTimer = (task: CalendarTask) => {
    if (activeTimer) return
    const taskId = task.virtualOccurrence ? materializeTaskOccurrence(task) : task.id
    if (taskId) startTimer({ taskId, title: task.title, kind: "focus" })
  }

  const onEventClick = (task: CalendarTask) => {
    if (task.virtualOccurrence && task.recurrenceParentId && task.occurrenceDate) {
      const seriesId = task.recurrenceSeriesId ?? task.recurrenceParentId
      setTaskId(seriesId)
      setTaskOccurrence({ seriesId, occurrenceDate: task.occurrenceDate, task })
      return
    }
    setTaskOccurrence(null)
    setTaskId(task.id)
  }

  const eventChipClass = (task: CalendarTask, kind: "scheduled" | "due") =>
    cn(
      "nexora-calendar-event-chip block w-full truncate rounded-md border px-1.5 py-1 text-left text-[11px] leading-tight transition hover:brightness-110 focus-visible:z-20",
      PRIORITY_COLOR[task.priority] ?? PRIORITY_COLOR.none,
      isDoneStatus(task.status, settings) && "opacity-55 line-through",
      (kind === "due" || task.virtualOccurrence) && "border-dashed",
    )

  const renderEventChip = (task: CalendarTask, day: string) => {
    const isDue = isCalendarTaskDueOnlyOnDay(task, day)
    const hasDeadline = task.dueDate === day
    const time = getCalendarTaskTime(task, day)
    return (
      <button
        key={task.id}
        type="button"
        draggable={canDragCalendarTask(task)}
        onPointerDownCapture={() => { suppressTouchClickRef.current = false }}
        onContextMenu={(event) => openContextMenu(event, task)}
        onClick={(event) => {
          if (handleTouchTaskClick(event)) return
          event.stopPropagation()
          onEventClick(task)
        }}
        onDragStart={(event) => {
          draggedTaskRef.current = task
          event.dataTransfer.setData("text/task-id", task.id)
          event.dataTransfer.effectAllowed = "move"
        }}
        onDragEnd={() => { draggedTaskRef.current = null }}
        className={eventChipClass(task, isDue ? "due" : "scheduled")}
        title={`${task.title}${time ? ` · ${time}` : ""}${isDue ? " · срок" : ""}${task.virtualOccurrence ? " · повторение" : ""}`}
      >
        {renderTouchDragHandle(task)}
        {time ? <span className="mr-1 tabular-nums opacity-80">{time}</span> : null}
        <span className="inline-flex min-w-0 items-center gap-1">
          {task.title}
          {hasDeadline ? <span className="ml-1 inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-rose-300" title="Дедлайн" /> : null}
        </span>
      </button>
    )
  }

  const resolveCalendarTaskSource = (id: string): { id: string; task: CalendarTask } | null => {
    const dragged = draggedTaskRef.current
    if (dragged?.id === id && dragged.virtualOccurrence) {
      const materializedId = materializeTaskOccurrence(dragged)
      return materializedId ? { id: materializedId, task: dragged } : null
    }
    const task = tasks.find((item) => item.id === id)
    return task ? { id: task.id, task } : null
  }

  const handleDayDrop = (day: string) => (event: DragEvent) => {
    event.preventDefault()
    const id = event.dataTransfer.getData("text/task-id")
    const source = resolveCalendarTaskSource(id)
    if (!source) return
    updateTask(source.id, getCalendarDayDropPatch(source.task, day))
    draggedTaskRef.current = null
  }

  const handleAllDayDrop = (day: string) => (event: DragEvent) => {
    event.preventDefault()
    const id = event.dataTransfer.getData("text/task-id")
    const source = resolveCalendarTaskSource(id)
    if (!source) return
    updateTask(source.id, {
      scheduledDate: day,
      startAt: undefined,
      endAt: undefined,
      allDay: true,
    })
    draggedTaskRef.current = null
  }

  const handleSlotDrop = (day: string, minutes: number) => (event: DragEvent) => {
    event.preventDefault()
    const id = event.dataTransfer.getData("text/task-id")
    const source = resolveCalendarTaskSource(id)
    if (!source) return
    const oldStart = source.task.startAt ? new Date(source.task.startAt).getTime() : NaN
    const oldEnd = source.task.endAt ? new Date(source.task.endAt).getTime() : NaN
    const duration = Number.isFinite(oldStart) && Number.isFinite(oldEnd) && oldEnd > oldStart
      ? Math.min(24 * 60, Math.round((oldEnd - oldStart) / 60000))
      : 60
    const start = Math.max(0, Math.min(minutes - dragGrabMinutesRef.current, 24 * 60 - duration))
    updateTask(source.id, getCalendarDropPatch(source.task, day, start))
    dragGrabMinutesRef.current = 0
    draggedTaskRef.current = null
  }

  const resolveCalendarDropTarget = (clientX: number, clientY: number): CalendarDropTarget | null => {
    const element = window.document.elementFromPoint(clientX, clientY)
    const zone = element?.closest<HTMLElement>("[data-calendar-drop-day]")
    const day = zone?.dataset.calendarDropDay
    if (!day) return null
    if (zone?.dataset.calendarDropAllDay === "true") return { day, minutes: null, allDay: true }
    const explicitMinutes = zone?.dataset.calendarDropMinutes
    if (explicitMinutes !== undefined) return { day, minutes: Number(explicitMinutes), allDay: false }
    if (zone?.dataset.calendarDropGrid === "true") {
      const rect = zone.getBoundingClientRect()
      const minutes = getCalendarDropMinutes(
        clientY,
        rect.top,
        rect.height,
        Number(zone.dataset.calendarDropStart),
        Number(zone.dataset.calendarDropEnd),
        snapMinutes,
      )
      return { day, minutes, allDay: false }
    }
    return { day, minutes: null, allDay: false }
  }

  const stopTouchDragAutoScroll = () => {
    touchDragPointerRef.current = null
    if (touchDragScrollFrameRef.current !== null) {
      window.cancelAnimationFrame(touchDragScrollFrameRef.current)
      touchDragScrollFrameRef.current = null
    }
  }

  const scheduleTouchDragAutoScroll = () => {
    if (touchDragScrollFrameRef.current !== null) return

    const tick = () => {
      touchDragScrollFrameRef.current = null
      const drag = touchTaskDragRef.current
      const resize = resizeDraftRef.current
      const pointer = touchDragPointerRef.current
      // Agenda has its own scroll viewport; timeline views use the calendar grid.
      const container = agendaScrollRef.current ?? calendarScrollRef.current
      if (!pointer || !container) return

      const dragActive = Boolean(drag?.active && drag.pointerId === pointer.pointerId)
      const resizeActive = Boolean(resize && resize.pointerId === pointer.pointerId)
      if (!dragActive && !resizeActive) return

      const bounds = container.getBoundingClientRect()
      const delta = getCalendarAutoScrollDelta(pointer.y, bounds.top, bounds.bottom)
      if (delta === 0) return

      const previousTop = container.scrollTop
      const maxTop = Math.max(0, container.scrollHeight - container.clientHeight)
      container.scrollTop = Math.max(0, Math.min(maxTop, previousTop + delta))
      if (container.scrollTop === previousTop) return

      if (dragActive && drag) {
        const nextDrag = {
          ...drag,
          target: resolveCalendarDropTarget(pointer.x, pointer.y),
        }
        touchTaskDragRef.current = nextDrag
        setTouchTaskDrag(nextDrag)
      }

      if (resizeActive && resize) {
        const preview = getResizePreviewAtPointer(resize, pointer.y, container.scrollTop)
        const nextResize = {
          ...resize,
          previewStart: preview.start,
          previewEnd: preview.end,
        }
        resizeDraftRef.current = nextResize
        setResizeDraft(nextResize)
      }

      touchDragScrollFrameRef.current = window.requestAnimationFrame(tick)
    }

    touchDragScrollFrameRef.current = window.requestAnimationFrame(tick)
  }

  const applyCalendarTouchDrop = (task: CalendarTask, target: CalendarDropTarget) => {
    const taskId = task.virtualOccurrence ? materializeTaskOccurrence(task) : task.id
    if (!taskId) return
    if (target.allDay) {
      updateTask(taskId, {
        scheduledDate: target.day,
        startAt: undefined,
        endAt: undefined,
        allDay: true,
      })
      return
    }
    if (target.minutes !== null && Number.isFinite(target.minutes)) {
      updateTask(taskId, getCalendarDropPatch(task, target.day, target.minutes))
      return
    }
    updateTask(taskId, getCalendarDayDropPatch(task, target.day))
  }

  const beginTouchTaskDrag = (event: PointerEvent<HTMLElement>, task: CalendarTask) => {
    if (event.pointerType !== "touch" || !event.isPrimary) return
    if (task.virtualOccurrence && (!task.recurrenceParentId || !task.occurrenceDate)) return
    suppressTouchClickRef.current = false
    touchDragPointerRef.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY }
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    const drag: TouchTaskDrag = {
      task,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      active: false,
      target: null,
    }
    touchTaskDragRef.current = drag
    setTouchTaskDrag(drag)
  }

  const moveTouchTaskDrag = (event: PointerEvent<HTMLElement>) => {
    const current = touchTaskDragRef.current
    if (!current || current.pointerId !== event.pointerId) return
    touchDragPointerRef.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY }
    const distance = Math.hypot(event.clientX - current.startX, event.clientY - current.startY)
    const active = current.active || distance >= 9
    if (!active) return
    event.preventDefault()
    const target = resolveCalendarDropTarget(event.clientX, event.clientY)
    const next = { ...current, active, target }
    touchTaskDragRef.current = next
    setTouchTaskDrag(next)
    scheduleTouchDragAutoScroll()
  }

  const finishTouchTaskDrag = (event: PointerEvent<HTMLElement>) => {
    const current = touchTaskDragRef.current
    if (!current || current.pointerId !== event.pointerId) return
    stopTouchDragAutoScroll()
    const target = current.active
      ? resolveCalendarDropTarget(event.clientX, event.clientY) ?? current.target
      : null
    if (current.active) {
      suppressTouchClickRef.current = true
      if (target) applyCalendarTouchDrop(current.task, target)
    }
    touchTaskDragRef.current = null
    setTouchTaskDrag(null)
  }

  const cancelTouchTaskDrag = (event: PointerEvent<HTMLElement>) => {
    const current = touchTaskDragRef.current
    if (!current || current.pointerId !== event.pointerId) return
    stopTouchDragAutoScroll()
    if (current.active) suppressTouchClickRef.current = true
    touchTaskDragRef.current = null
    setTouchTaskDrag(null)
  }

  const handleTouchTaskClick = (event: ReactMouseEvent<HTMLButtonElement>) => {
    if (!suppressTouchClickRef.current) return false
    suppressTouchClickRef.current = false
    event.preventDefault()
    event.stopPropagation()
    return true
  }

  const renderTouchDragHandle = (task: CalendarTask) => {
    if (!canDragCalendarTask(task)) return null
    return (
      <span
        aria-hidden="true"
        className="nexora-calendar-drag-handle"
        onPointerDown={(event) => beginTouchTaskDrag(event, task)}
        onPointerMove={moveTouchTaskDrag}
        onPointerUp={finishTouchTaskDrag}
        onPointerCancel={cancelTouchTaskDrag}
        onLostPointerCapture={cancelTouchTaskDrag}
      >
        <GripVertical size={13} strokeWidth={2.2} />
      </span>
    )
  }

  /** Open the floating quick-create form next to the clicked cell without moving the visible range. */
  const selectSlot = (day: string, minutes: number | null, anchor?: { x: number; y: number }, duration = 60) => {
    setQuickDay(day)
    setSelectedSlot(minutes)
    setSelectedDuration(duration)
    setDraft("")
    setPanel(null)
    if (anchor) setQuickAnchor(anchor)
    setShowComposer(true)
  }

  const closeComposer = () => {
    setShowComposer(false)
    setDraft("")
  }

  const handleResizeStart = (
    event: PointerEvent<HTMLSpanElement>,
    task: CalendarTask,
    day: string,
    range: TaskMinutes,
    edge: "start" | "end",
  ) => {
    if (!event.isPrimary || (event.pointerType !== "touch" && event.button !== 0)) return
    if (task.virtualOccurrence && (!task.recurrenceParentId || !task.occurrenceDate)) return
    event.preventDefault()
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    const nextDraft: ResizeDraft = {
      taskId: task.id,
      day,
      pointerId: event.pointerId,
      startY: event.clientY,
      startScrollTop: calendarScrollRef.current?.scrollTop ?? 0,
      start: range.start,
      end: range.end,
      edge,
      previewStart: range.start,
      previewEnd: range.end,
    }
    resizeDraftRef.current = nextDraft
    setResizeDraft(nextDraft)
    if (event.pointerType === "touch") {
      touchDragPointerRef.current = {
        pointerId: event.pointerId,
        x: event.clientX,
        y: event.clientY,
      }
    }
  }

  const getResizePreviewAtPointer = (
    draft: ResizeDraft,
    clientY: number,
    scrollTop = calendarScrollRef.current?.scrollTop ?? draft.startScrollTop,
  ) => {
    const steps = getCalendarResizeDeltaSteps(
      clientY,
      draft.startY,
      scrollTop,
      draft.startScrollTop,
      gridSlotHeight,
    )
    return getCalendarResizeRange(draft.start, draft.end, draft.edge, steps, snapMinutes)
  }

  const handleResizeMove = (event: PointerEvent<HTMLSpanElement>, taskId: string) => {
    const current = resizeDraftRef.current
    if (!current || current.taskId !== taskId || current.pointerId !== event.pointerId) return
    event.preventDefault()
    if (event.pointerType === "touch") {
      touchDragPointerRef.current = {
        pointerId: event.pointerId,
        x: event.clientX,
        y: event.clientY,
      }
    }
    const preview = getResizePreviewAtPointer(current, event.clientY)
    const next = { ...current, previewStart: preview.start, previewEnd: preview.end }
    resizeDraftRef.current = next
    setResizeDraft(next)
    if (event.pointerType === "touch") scheduleTouchDragAutoScroll()
  }

  const handleResizeEnd = (event: PointerEvent<HTMLSpanElement>, task: CalendarTask) => {
    const current = resizeDraftRef.current
    if (!current || current.taskId !== task.id || current.pointerId !== event.pointerId) return
    if (touchDragPointerRef.current?.pointerId === event.pointerId) stopTouchDragAutoScroll()
    const preview = getResizePreviewAtPointer(current, event.clientY)
    const taskId = task.virtualOccurrence ? materializeTaskOccurrence(task) : task.id
    if (taskId) updateTask(taskId, getCalendarResizePatch(task, current.day, preview.start, preview.end))
    resizeDraftRef.current = null
    setResizeDraft(null)
  }

  const handleResizeCancel = (event: PointerEvent<HTMLSpanElement>) => {
    const current = resizeDraftRef.current
    if (!current || current.pointerId !== event.pointerId) return
    if (touchDragPointerRef.current?.pointerId === event.pointerId) stopTouchDragAutoScroll()
    resizeDraftRef.current = null
    setResizeDraft(null)
  }

  const beginTimeSelection = (
    event: PointerEvent<HTMLElement>,
    day: string,
    minutes: number,
    slotStart: number,
    slotEnd: number,
  ) => {
    if (event.button !== 0 || !event.isPrimary) return
    if (event.pointerType !== "touch") event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    const selection: SlotSelectionDraft = {
      day,
      pointerId: event.pointerId,
      startY: event.clientY,
      anchorMinutes: minutes,
      start: minutes,
      end: minutes + snapMinutes,
      slotStart,
      slotEnd,
    }
    slotSelectionRef.current = selection
    setSlotSelection(selection)
  }

  const updateTimeSelection = (event: PointerEvent<HTMLElement>) => {
    const current = slotSelectionRef.current
    if (!current || current.pointerId !== event.pointerId) return
    const deltaSteps = Math.round((event.clientY - current.startY) / gridSlotHeight)
    const range = getCalendarSelectionRange(current.anchorMinutes, deltaSteps, snapMinutes, current.slotStart, current.slotEnd)
    const next = { ...current, start: range.start, end: range.end }
    slotSelectionRef.current = next
    setSlotSelection(next)
  }

  const finishTimeSelection = (event: PointerEvent<HTMLElement>) => {
    const current = slotSelectionRef.current
    if (!current || current.pointerId !== event.pointerId) return
    const deltaSteps = Math.round((event.clientY - current.startY) / gridSlotHeight)
    const range = getCalendarSelectionRange(current.anchorMinutes, deltaSteps, snapMinutes, current.slotStart, current.slotEnd)
    slotSelectionRef.current = null
    setSlotSelection(null)
    selectSlot(
      current.day,
      range.start,
      { x: event.clientX, y: event.clientY },
      deltaSteps === 0 ? 60 : range.end - range.start,
    )
  }

  const cancelTimeSelection = () => {
    slotSelectionRef.current = null
    setSlotSelection(null)
  }

  const openJournalDay = (day: string) => {
    void navigate({ to: "/journal", search: { date: day } })
  }

  const renderDailyMarkers = (day: string, interactive = true, compact = false) => {
    const activity = calendarDailyActivity.get(day)
    if (!activity || (!activity.habitsDue && !activity.hasJournalEntry)) return null

    const dayLabel = format(parseISODate(day), "EEEE, d MMMM yyyy", { locale: ru })
    const mood = activity.journalMood != null ? ` · настроение ${activity.journalMood}` : ""
    const energy = activity.journalEnergy != null ? ` · энергия ${activity.journalEnergy}` : ""
    const habitTitle = `Привычки: выполнено ${activity.habitsDone} из ${activity.habitsDue}; частично ${activity.habitsPartial}; пропущено ${activity.habitsSkipped}`
    const journalTitle = `Запись дневника есть${mood}${energy}${activity.journalFocus ? ` · ${activity.journalFocus}` : ""}`

    return (
      <div className={cn("flex flex-wrap items-center gap-1.5", compact && "nexora-calendar-month-markers")}>
        {activity.habitsDue > 0 && (
          interactive ? (
            <button
              type="button"
              className="inline-flex cursor-pointer items-center gap-1 rounded border-0 bg-emerald-500/10 px-1.5 py-0.5 text-[9px] text-emerald-200/80 transition-colors hover:bg-emerald-500/20 focus-visible:outline focus-visible:outline-1 focus-visible:outline-emerald-300"
              title={habitTitle}
              aria-label={`Открыть дневник за ${dayLabel}. ${habitTitle}`}
              onClick={(event) => {
                event.stopPropagation()
                openJournalDay(day)
              }}
            >
              <span aria-hidden="true">◉</span>
              {!compact ? `Привычки ${activity.habitsDone}/${activity.habitsDue}` : null}
            </button>
          ) : (
            <span
              className="inline-flex items-center gap-1 rounded bg-emerald-500/10 px-1.5 py-0.5 text-[9px] text-emerald-200/80"
              title={habitTitle}
            >
              <span aria-hidden="true">◉</span>
              {!compact ? `Привычки ${activity.habitsDone}/${activity.habitsDue}` : null}
            </span>
          )
        )}
        {activity.hasJournalEntry && (
          interactive ? (
            <button
              type="button"
              className="inline-flex cursor-pointer items-center gap-1 rounded border-0 bg-sky-500/10 px-1.5 py-0.5 text-[9px] text-sky-200/80 transition-colors hover:bg-sky-500/20 focus-visible:outline focus-visible:outline-1 focus-visible:outline-sky-300"
              title={journalTitle}
              aria-label={`Открыть запись дневника за ${dayLabel}${mood}${energy}`}
              onClick={(event) => {
                event.stopPropagation()
                openJournalDay(day)
              }}
            >
              <span aria-hidden="true">▤</span>
              {!compact ? `Дневник${activity.journalMood != null ? ` · ${activity.journalMood}/10` : ""}` : null}
            </button>
          ) : (
            <span
              className="inline-flex items-center gap-1 rounded bg-sky-500/10 px-1.5 py-0.5 text-[9px] text-sky-200/80"
              title={journalTitle}
            >
              <span aria-hidden="true">▤</span>
              {!compact ? `Дневник${activity.journalMood != null ? ` · ${activity.journalMood}/10` : ""}` : null}
            </span>
          )
        )}
      </div>
    )
  }

  const renderTimeGrid = (days: string[]) => {
    const slotStart = slotStartHour * 60
    const slotEnd = slotEndHour * 60
    const timeSlots = Array.from({ length: (slotEnd - slotStart) / snapMinutes }, (_, i) => slotStart + i * snapMinutes)
    const gridHeight = timeSlots.length * gridSlotHeight
    const nowMinutes = now.getHours() * 60 + now.getMinutes()

    return (
      <>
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
                onDrop={handleAllDayDrop(day)}
                onClick={(event) => selectSlot(day, null, { x: event.clientX, y: event.clientY })}
              >
                {visible.map((task) => renderEventChip(task, day))}
                {allDay.length > visible.length && (
                  <span className="block px-1 text-[10px] text-white/45">+{allDay.length - visible.length} ещё</span>
                )}
                {renderDailyMarkers(day)}
              </div>
            )
          })}
        </div>

        <div
          className="nexora-calendar-time-grid grid"
          style={{ gridTemplateColumns: `3.5rem repeat(${days.length}, minmax(9.5rem, 1fr))` }}
        >
          <div className="nexora-calendar-time-gutter relative border-r border-white/10" style={{ height: gridHeight }}>
            {timeSlots.map((minutes) => minutes % 60 === 0 ? (
              <div
                key={minutes}
                className="nexora-calendar-time-label absolute right-2 -translate-y-1/2 text-[10px] tabular-nums text-white/45"
                style={{ top: ((minutes - slotStart) / snapMinutes) * gridSlotHeight }}
              >
                {localTimeLabel(minutes)}
              </div>
            ) : null)}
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
                    tabIndex={0}
                    aria-label={`Создать задачу ${localTimeLabel(minutes)}`}
                    onPointerDown={(event) => beginTimeSelection(event, day, minutes, slotStart, slotEnd)}
                    onPointerMove={updateTimeSelection}
                    onPointerUp={finishTimeSelection}
                    onPointerCancel={cancelTimeSelection}
                    onLostPointerCapture={cancelTimeSelection}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault()
                        const rect = event.currentTarget.getBoundingClientRect()
                        selectSlot(day, minutes, { x: rect.left + 24, y: rect.top + 8 })
                      }
                    }}
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={handleSlotDrop(day, minutes)}
                  >
                    <span
                      aria-hidden="true"
                      className="nexora-calendar-slot-selection-handle"
                      onPointerDown={(event) => {
                        event.stopPropagation()
                        beginTimeSelection(event, day, minutes, slotStart, slotEnd)
                      }}
                      onPointerMove={updateTimeSelection}
                      onPointerUp={finishTimeSelection}
                      onPointerCancel={cancelTimeSelection}
                      onLostPointerCapture={cancelTimeSelection}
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
                  const previewStart = resizeDraft?.taskId === task.id ? resizeDraft.previewStart : rawStart
                  const previewEnd = resizeDraft?.taskId === task.id ? resizeDraft.previewEnd : rawEnd
                  const visibleStart = Math.max(slotStart, previewStart)
                  const visibleEnd = Math.min(slotEnd, previewEnd)
                  const top = ((visibleStart - slotStart) / snapMinutes) * gridSlotHeight
                  const height = Math.max(Math.min(25, gridSlotHeight), ((visibleEnd - visibleStart) / snapMinutes) * gridSlotHeight)
                  const isDueOnly = task.dueDate === day && task.scheduledDate !== day && dateTimeLocalDateKey(task.startAt) !== day
                  const colorClass = PRIORITY_COLOR[task.priority] ?? PRIORITY_COLOR.none
                  return (
                    <button
                      key={task.id}
                      type="button"
                      draggable={canDragCalendarTask(task)}
                      onPointerDownCapture={() => { suppressTouchClickRef.current = false }}
                      onDragStart={(event) => {
                        draggedTaskRef.current = task
                        // Remember where inside the block it was grabbed so the drop keeps that point under the cursor.
                        const blockTop = event.currentTarget.getBoundingClientRect().top
                        const grabSteps = Math.max(0, Math.floor((event.clientY - blockTop) / gridSlotHeight))
                        dragGrabMinutesRef.current = Math.min(grabSteps * snapMinutes, Math.max(0, rawEnd - rawStart - snapMinutes))
                        event.dataTransfer.setData("text/task-id", task.id)
                        event.dataTransfer.effectAllowed = "move"
                      }}
                      onDragEnd={() => {
                        draggedTaskRef.current = null
                        dragGrabMinutesRef.current = 0
                      }}
                      onContextMenu={(event) => openContextMenu(event, task)}
                      onClick={(event) => {
                        if (handleTouchTaskClick(event)) return
                        event.stopPropagation()
                        onEventClick(task)
                      }}
                      className={cn(
                        "nexora-calendar-event absolute z-[2] overflow-hidden rounded-md border px-2 py-1.5 text-left transition-[filter,opacity] hover:brightness-110 focus-visible:z-20",
                        height < 56 && "nexora-calendar-event-compact",
                        colorClass,
                        isDoneStatus(task.status, settings) && "opacity-55",
                        (task.virtualOccurrence || isDueOnly) && "border-dashed",
                        resizeDraft?.taskId === task.id && "ring-1 ring-white/70",
                      )}
                      style={{
                        top,
                        height,
                        left: `calc(${layoutItem.leftPercent}% + 2px)`,
                        width: `calc(${layoutItem.widthPercent}% - 4px)`,
                        zIndex: 2 + layoutItem.column,
                      }}
                      title={`${task.title} · ${formatRange(previewStart, previewEnd)}${task.virtualOccurrence ? " · повторение" : ""} · Shift+↑/↓: конец, Alt+Shift+↑/↓: начало`}
                      aria-keyshortcuts="Shift+ArrowUp Shift+ArrowDown Alt+Shift+ArrowUp Alt+Shift+ArrowDown"
                      onKeyDown={(event) => {
                        const range = getCalendarKeyboardResizeRange(
                          rawStart,
                          rawEnd,
                          event.key,
                          event.shiftKey,
                          event.altKey,
                          snapMinutes,
                        )
                        if (!range) return
                        event.preventDefault()
                        event.stopPropagation()
                        if (range.start === rawStart && range.end === rawEnd) return
                        const taskId = task.virtualOccurrence ? materializeTaskOccurrence(task) : task.id
                        if (taskId) updateTask(taskId, getCalendarResizePatch(task, day, range.start, range.end))
                      }}
                    >
                      {renderTouchDragHandle(task)}
                      <span className="nexora-calendar-event-time">
                        {formatRange(previewStart, previewEnd)}
                      </span>
                      <span className="nexora-calendar-event-title">
                        {task.title}
                      </span>
                      {task.dueDate === day ? (
                        <span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-rose-300" title="Дедлайн" />
                      ) : null}
                      {task.description ? (
                        <span className="mt-1 block line-clamp-2 text-[10px] leading-tight opacity-70">
                          {task.description}
                        </span>
                      ) : null}
                      {!task.virtualOccurrence || Boolean(task.recurrenceParentId && task.occurrenceDate) ? (
                        <>
                          <span
                            role="presentation"
                            className="nexora-calendar-resize-handle nexora-calendar-resize-handle-start absolute inset-x-1 top-0 flex h-2 cursor-ns-resize items-center justify-center"
                            title="Изменить начало"
                            onPointerDown={(event) => handleResizeStart(event, task, day, { start: rawStart, end: rawEnd }, "start")}
                            onPointerMove={(event) => handleResizeMove(event, task.id)}
                            onPointerUp={(event) => handleResizeEnd(event, task)}
                            onPointerCancel={handleResizeCancel}
                            onLostPointerCapture={handleResizeCancel}
                            onClick={(event) => event.stopPropagation()}
                          >
                            <span className="h-0.5 w-7 rounded-full bg-current/65" />
                          </span>
                          <span
                            role="presentation"
                            className="nexora-calendar-resize-handle nexora-calendar-resize-handle-end absolute inset-x-1 bottom-0 flex h-2 cursor-ns-resize items-center justify-center"
                            title="Изменить конец"
                            onPointerDown={(event) => handleResizeStart(event, task, day, { start: rawStart, end: rawEnd }, "end")}
                            onPointerMove={(event) => handleResizeMove(event, task.id)}
                            onPointerUp={(event) => handleResizeEnd(event, task)}
                            onPointerCancel={handleResizeCancel}
                            onLostPointerCapture={handleResizeCancel}
                            onClick={(event) => event.stopPropagation()}
                          >
                            <span className="h-0.5 w-7 rounded-full bg-current/65" />
                          </span>
                        </>
                      ) : null}
                    </button>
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
                      onClick={() => session.taskId && setTaskId(session.taskId)}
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

  const createQuickTask = (openDetails: boolean) => {
    const value = draft.trim() || (openDetails ? "Новая задача" : "")
    if (!value) return
    const schedulePatch = selectedSlot === null
      ? { scheduledDate: quickDay, allDay: true }
      : getCalendarCreatePatch(quickDay, selectedSlot, selectedDuration)
    const id = addTask({
      title: value,
      status: "planned",
      priority: "none",
      ...schedulePatch,
    })
    closeComposer()
    if (openDetails) setTaskId(id)
  }

  const handleCreateTask = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    createQuickTask(false)
  }

  const openNewFromButton = (event: ReactMouseEvent<HTMLButtonElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    const day = view === "day" || view === "year" || view === "month" || view === "list" || view === "agenda" ? selected : today
    const start = Math.min(22 * 60, (now.getHours() + 1) * 60)
    selectSlot(day, start, { x: rect.right - 300, y: rect.bottom + 8 })
  }

  const openContextMenu = (event: ReactMouseEvent, task: CalendarTask) => {
    event.preventDefault()
    event.stopPropagation()
    setShowComposer(false)
    setPanel(null)
    setCtxMenu({ task, x: event.clientX, y: event.clientY })
  }

  const duplicateCalendarTask = (task: CalendarTask) => {
    addTask({
      title: `${task.title} (копия)`,
      description: task.description,
      notes: task.notes,
      status: "planned",
      priority: task.priority,
      projectId: task.projectId,
      projectIds: task.projectIds,
      directionId: task.directionId,
      tags: task.tags,
      contexts: task.contexts,
      estimatedMinutes: task.estimatedMinutes,
      scheduledDate: task.scheduledDate,
      dueDate: task.dueDate,
      startAt: task.startAt,
      endAt: task.endAt,
      allDay: task.allDay,
    })
  }

  const setSelectedDate = (day: string) => {
    setMiniCalendarOpen(false)
    setSelected(day)
    setMonthFocusDay(day)
    setAgendaStartDate(day)
    setAgendaDayCount(7)
    setAgendaHasScrolled(false)
    agendaPrependHeightRef.current = null
    setSelectedSlot(null)
    setShowComposer(false)
    const date = parseISODate(day)
    setCursor({ year: date.getFullYear(), month: date.getMonth() })
    resetAgendaScrollPosition()
  }

  const shiftMiniCalendarMonth = (direction: -1 | 1) => {
    const next = new Date(cursor.year, cursor.month + direction, 1)
    setCursor({ year: next.getFullYear(), month: next.getMonth() })
    if (view === "month") setMonthFocusDay(isoDate(next))
  }

  const handleMonthDayKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>, day: string) => {
    const offset = getCalendarKeyboardDayOffset(event.key, day, weekStartsOn)
    if (offset === null) return

    event.preventDefault()
    const targetDay = addDays(day, offset)
    setMonthFocusDay(targetDay)
    const nextDate = parseISODate(targetDay)
    setCursor({ year: nextDate.getFullYear(), month: nextDate.getMonth() })
  }

  const handleMiniCalendarDayKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>, day: string) => {
    let offset: number | null = null
    if (event.key === "ArrowLeft") offset = -1
    else if (event.key === "ArrowRight") offset = 1
    else if (event.key === "ArrowUp") offset = -7
    else if (event.key === "ArrowDown") offset = 7
    else if (event.key === "Home") {
      const weekday = parseISODate(day).getDay()
      offset = -((weekday - weekStartsOn + 7) % 7)
    } else if (event.key === "End") {
      const weekday = parseISODate(day).getDay()
      offset = 6 - ((weekday - weekStartsOn + 7) % 7)
    }
    if (offset === null) return
    event.preventDefault()
    const targetDay = addDays(day, offset)
    const target = miniCalendarRef.current?.querySelector<HTMLButtonElement>('[data-mini-day="' + targetDay + '"]')
    if (target) {
      target.focus()
      return
    }
    const nextDate = parseISODate(targetDay)
    setCursor({ year: nextDate.getFullYear(), month: nextDate.getMonth() })
    window.requestAnimationFrame(() => {
      miniCalendarRef.current?.querySelector<HTMLButtonElement>('[data-mini-day="' + targetDay + '"]')?.focus()
    })
  }

  // Keyboard: ← / → change period, T = today, N = new task. Ignored while typing or with modifiers.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return
      const target = event.target as HTMLElement | null
      if (target && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))) return
      if (showComposer || ctxMenu) return
      if (event.key === "ArrowLeft") {
        event.preventDefault()
        shift(-1)
      } else if (event.key === "ArrowRight") {
        event.preventDefault()
        shift(1)
      } else if (event.key === "t" || event.key === "T" || event.key === "е" || event.key === "Е") {
        event.preventDefault()
        goToday()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  })

  return (
    <div className="nexora-calendar-page mx-auto w-full max-w-none space-y-3 pb-6">
      <div className="nexora-calendar-toolbar">
        <div className="nexora-calendar-toolbar-title">
          <CheckCheck size={15} />
          <span>Календарь</span>
          <span className="nexora-calendar-count">{filteredCalendarTasks.length} результатов</span>
        </div>

        <div className="nexora-calendar-toolbar-actions">
          <div className="nexora-calendar-menu-wrap">
            <button
              type="button"
              className="nexora-calendar-tool"
              aria-expanded={panel === "filter"}
              onClick={() => setPanel(panel === "filter" ? null : "filter")}
            >
              <Filter size={14} />
              Фильтр
              {filterProjectId || filterStatus || filterTag || filterPriority ? <span className="nexora-calendar-tool-dot" /> : null}
            </button>
            {panel === "filter" ? (
              <div className="nexora-calendar-menu" role="dialog" aria-label="Фильтр">
                <label className="nexora-calendar-menu-row">
                  <span>Проект</span>
                  <select className="nexora-calendar-control" value={filterProjectId} onChange={(event) => setFilterProjectId(event.target.value)}>
                    <option value="">Все проекты</option>
                    {projects.filter((project) => !project.archived).map((project) => (
                      <option key={project.id} value={project.id}>{project.title}</option>
                    ))}
                  </select>
                </label>
                <label className="nexora-calendar-menu-row">
                  <span>Статус</span>
                  <select className="nexora-calendar-control" value={filterStatus} onChange={(event) => setFilterStatus(event.target.value)}>
                    <option value="">Все статусы</option>
                    {statusDefinitions.map((status) => (
                      <option key={status.id} value={status.id}>{status.label}</option>
                    ))}
                  </select>
                </label>
                <label className="nexora-calendar-menu-row">
                  <span>Метка</span>
                  <select className="nexora-calendar-control" value={filterTag} onChange={(event) => setFilterTag(event.target.value)}>
                    <option value="">Все метки</option>
                    {calendarTags.map((tag) => (
                      <option key={tag} value={tag}>{tag}</option>
                    ))}
                  </select>
                </label>
                <label className="nexora-calendar-menu-row">
                  <span>Приоритет</span>
                  <select className="nexora-calendar-control" value={filterPriority} onChange={(event) => setFilterPriority(event.target.value)}>
                    <option value="">Все приоритеты</option>
                    {Object.entries(priorityLabels).map(([id, label]) => (
                      <option key={id} value={id}>{label}</option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  className="nexora-calendar-menu-reset"
                  onClick={() => {
                    setFilterProjectId("")
                    setFilterStatus("")
                    setFilterTag("")
                    setFilterPriority("")
                  }}
                >
                  Сбросить фильтры
                </button>
              </div>
            ) : null}
          </div>

          <div className="nexora-calendar-menu-wrap">
            <button
              type="button"
              className="nexora-calendar-tool"
              aria-expanded={panel === "properties"}
              onClick={() => setPanel(panel === "properties" ? null : "properties")}
            >
              <SlidersHorizontal size={14} />
              Свойства
            </button>
            {panel === "properties" ? (
              <div className="nexora-calendar-menu nexora-calendar-menu-wide" role="dialog" aria-label="Свойства календаря">
                <label className="nexora-calendar-menu-check">
                  <input type="checkbox" checked={showScheduled} onChange={(event) => setShowScheduled(event.target.checked)} />
                  Запланировано
                </label>
                <label className="nexora-calendar-menu-check">
                  <input type="checkbox" checked={showDue} onChange={(event) => setShowDue(event.target.checked)} />
                  Дедлайны
                </label>
                <label className="nexora-calendar-menu-check">
                  <input type="checkbox" checked={showTimeEntries} onChange={(event) => setShowTimeEntries(event.target.checked)} />
                  Фактическое время
                </label>
                <label className="nexora-calendar-menu-check">
                  <input type="checkbox" checked={showWeekends} onChange={(event) => setShowWeekends(event.target.checked)} />
                  Выходные
                </label>
                <div className="nexora-calendar-menu-sep" />
                <label className="nexora-calendar-menu-row">
                  <span>Шаг сетки</span>
                  <select
                    className="nexora-calendar-control"
                    value={snapMinutes}
                    onChange={(event) => updateSettings({ calendarSnapMinutes: Number(event.target.value) as 15 | 30 | 60 })}
                  >
                    <option value={15}>15 мин</option>
                    <option value={30}>30 мин</option>
                    <option value={60}>1 час</option>
                  </select>
                </label>
                <div className="nexora-calendar-menu-row">
                  <span>Масштаб</span>
                  <div className="nexora-calendar-zoom" role="group" aria-label="Масштаб сетки">
                    <button
                      type="button"
                      aria-label="Уменьшить масштаб"
                      disabled={pixelsPerHour <= 20}
                      onClick={() => updateSettings({ calendarFitToWindow: false, calendarPixelsPerHour: Math.max(20, pixelsPerHour - 11) })}
                    >−</button>
                    <output aria-live="polite">{pixelsPerHour} px/ч</output>
                    <button
                      type="button"
                      aria-label="Увеличить масштаб"
                      disabled={pixelsPerHour >= 200}
                      onClick={() => updateSettings({ calendarFitToWindow: false, calendarPixelsPerHour: Math.min(200, pixelsPerHour + 11) })}
                    >+</button>
                  </div>
                </div>
                <label className="nexora-calendar-menu-check">
                  <input type="checkbox" checked={fitToWindow} onChange={(event) => updateSettings({ calendarFitToWindow: event.target.checked })} />
                  Вписать диапазон в окно
                </label>
                <label className="nexora-calendar-menu-row">
                  <span>Время с</span>
                  <select
                    className="nexora-calendar-control"
                    value={slotStartHour}
                    onChange={(event) => updateSettings({ calendarStartHour: Math.min(Number(event.target.value), slotEndHour - 1) })}
                  >
                    {Array.from({ length: 24 }, (_, hour) => hour).filter((hour) => hour < slotEndHour).map((hour) => (
                      <option key={hour} value={hour}>{localTimeLabel(hour * 60)}</option>
                    ))}
                  </select>
                </label>
                <label className="nexora-calendar-menu-row">
                  <span>Время до</span>
                  <select
                    className="nexora-calendar-control"
                    value={slotEndHour}
                    onChange={(event) => updateSettings({ calendarEndHour: Math.max(Number(event.target.value), slotStartHour + 1) })}
                  >
                    {Array.from({ length: 24 }, (_, hour) => hour + 1).filter((hour) => hour > slotStartHour).map((hour) => (
                      <option key={hour} value={hour}>{localTimeLabel(hour * 60)}</option>
                    ))}
                  </select>
                </label>
                <label className="nexora-calendar-menu-row">
                  <span>Дней в режиме «{dayCount}Д»</span>
                  <select className="nexora-calendar-control" value={dayCount} onChange={(event) => changeDayCount(Number(event.target.value))}>
                    {Array.from({ length: 9 }, (_, i) => i + 2).map((count) => (
                      <option key={count} value={count}>{count}</option>
                    ))}
                  </select>
                </label>
              </div>
            ) : null}
          </div>

          {searchOpen || searchQuery ? (
            <input
              type="search"
              className="nexora-calendar-search"
              placeholder="Поиск"
              aria-label="Поиск задач"
              autoFocus
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              onBlur={() => { if (!searchQuery) setSearchOpen(false) }}
            />
          ) : (
            <button type="button" className="nexora-calendar-tool" onClick={() => setSearchOpen(true)}>
              <Search size={14} />
              Поиск
            </button>
          )}

          <button type="button" className="nexora-calendar-tool nexora-calendar-new" onClick={openNewFromButton}>
            <Plus size={14} />
            Новый
          </button>
        </div>
      </div>

      <div className="nexora-calendar-period-bar">
        <div className="nexora-calendar-navigation">
          <button type="button" className="nexora-calendar-icon-button" aria-label="Предыдущий период" onClick={() => shift(-1)}>
            <ChevronLeft size={17} />
          </button>
          <button type="button" className="nexora-calendar-icon-button" aria-label="Следующий период" onClick={() => shift(1)}>
            <ChevronRight size={17} />
          </button>
          <button type="button" className="nexora-calendar-today" onClick={goToday}>Сегодня</button>
          <button
            type="button"
            className="nexora-calendar-icon-button"
            aria-label="Обновить"
            title="Обновить"
            onClick={() => setNow(new Date())}
          >
            <RefreshCw size={14} />
          </button>
          <div className="nexora-calendar-mini" ref={miniCalendarRef}>
            <button
              ref={miniCalendarTriggerRef}
              type="button"
              className="nexora-calendar-mini-toggle"
              aria-expanded={miniCalendarOpen}
              aria-controls="nexora-mini-calendar-popover"
              aria-label={miniCalendarOpen ? "Закрыть мини-календарь" : "Открыть мини-календарь"}
              onClick={() => setMiniCalendarOpen((open) => !open)}
            >
              <CalendarDays size={14} />
              Месяц
            </button>
            {miniCalendarOpen ? (
              <div
                id="nexora-mini-calendar-popover"
                className="nexora-calendar-mini-popover"
                role="dialog"
                aria-label="Мини-календарь"
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    event.preventDefault()
                    setMiniCalendarOpen(false)
                    miniCalendarTriggerRef.current?.focus()
                  }
                }}
              >
                <div className="nexora-calendar-mini-header">
                  <button type="button" aria-label="Предыдущий месяц" onClick={() => shiftMiniCalendarMonth(-1)}>
                    <ChevronLeft size={15} />
                  </button>
                  <span>{format(new Date(cursor.year, cursor.month, 1), "LLLL yyyy", { locale: ru })}</span>
                  <button type="button" aria-label="Следующий месяц" onClick={() => shiftMiniCalendarMonth(1)}>
                    <ChevronRight size={15} />
                  </button>
                  <button type="button" className="nexora-calendar-mini-today" onClick={() => setSelectedDate(today)}>Сегодня</button>
                </div>
                <div className="nexora-calendar-mini-weekdays" aria-hidden="true">
                  {HEADS[weekStartsOn].map((label) => <span key={label}>{label}</span>)}
                </div>
                <div className="nexora-calendar-mini-days">
                  {miniMonthDays.map((day) => {
                    const activity = miniCalendarActivity.get(day)
                    const dayLabel = format(parseISODate(day), "EEEE, d MMMM", { locale: ru })
                    const scheduled = activity?.scheduled ?? 0
                    const deadlines = activity?.deadlines ?? 0
                    const completed = activity?.completed ?? 0
                    const timeBlocks = activity?.timeBlocks ?? 0
                    const sessionsCount = activity?.sessions ?? 0
                    const daily = calendarDailyActivity.get(day)
                    const habitsDue = daily?.habitsDue ?? 0
                    const hasJournal = daily?.hasJournalEntry ?? false
                    return (
                      <button
                        key={day}
                        type="button"
                        data-mini-day={day}
                        aria-current={day === today ? "date" : undefined}
                        aria-pressed={day === selected}
                        aria-label={dayLabel + ". Запланировано: " + scheduled + "; дедлайны: " + deadlines + "; завершено: " + completed + "; временные блоки: " + timeBlocks + "; сессии: " + sessionsCount + "; привычек по плану: " + (daily?.habitsDue ?? 0) + "; выполнено привычек: " + (daily?.habitsDone ?? 0) + "; записей дневника: " + (daily?.hasJournalEntry ? 1 : 0) + "."}
                        title={dayLabel}
                        tabIndex={day === miniCalendarFocusDay ? 0 : -1}
                        className={cn(
                          "nexora-calendar-mini-day",
                          day === today && "nexora-calendar-mini-day-today",
                          day === selected && "nexora-calendar-mini-day-selected",
                          parseISODate(day).getMonth() !== cursor.month && "nexora-calendar-mini-day-outside",
                        )}
                        onClick={() => setSelectedDate(day)}
                        onKeyDown={(event) => handleMiniCalendarDayKeyDown(event, day)}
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
        </div>

        <p className="nexora-calendar-period-title">{title}</p>

        <div className="nexora-calendar-view-switch" role="group" aria-label="Вид календаря">
          {([
            ["year", "Г"],
            ["month", "М"],
            ["week", "Н"],
            ["days", `${dayCount}Д`],
            ["day", "Д"],
            ["list", "С"],
            ["agenda", "П"],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className="nexora-calendar-view-button"
              onClick={() => setCalendarView(id)}
              aria-pressed={view === id}
              title={{ year: "Год", month: "Месяц", week: "Неделя", days: "Несколько дней", day: "День", list: "Список", agenda: "Повестка дня" }[id]}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {panel ? <div className="nexora-calendar-backdrop" onPointerDown={() => setPanel(null)} /> : null}

      <div className="nexora-calendar-card">
        {view === "year" ? (
          <div className="grid grid-cols-2 gap-px bg-white/[0.07] p-px sm:grid-cols-3 xl:grid-cols-4">
            {yearCells.map(({ month, days }) => (
              <section key={month} className="min-w-0 bg-[#111518] p-3">
                <button
                  type="button"
                  className="mb-2 text-sm font-semibold capitalize text-white/85 hover:text-accent"
                  onClick={() => {
                    setCursor({ year: cursor.year, month })
                    setSelected(isoDate(new Date(cursor.year, month, 1)))
                    setMonthFocusDay(isoDate(new Date(cursor.year, month, 1)))
                    setCalendarView("month")
                  }}
                >
                  {monthName(cursor.year, month)}
                </button>
                <div className="mb-1 grid grid-cols-7 text-center text-[9px] text-white/35">
                  {HEADS[weekStartsOn].map((label, index) => <span key={index}>{label}</span>)}
                </div>
                <div className="grid grid-cols-7 gap-y-1 text-center">
                  {days.map((day, index) => {
                    if (!day) return <span key={`empty-${index}`} />
                    const date = parseISODate(day)
                    const daily = calendarDailyActivity.get(day)
                    const hasTaskItems = (dayCounts.get(day) ?? 0) > 0
                    const hasDailyItems = (daily?.habitsDue ?? 0) > 0 || Boolean(daily?.hasJournalEntry)
                    return (
                      <button
                        key={day}
                        type="button"
                        aria-label={`${format(parseISODate(day), "d MMMM", { locale: ru })}: задач ${dayCounts.get(day) ?? 0}, привычек ${daily?.habitsDue ?? 0}, дневник ${daily?.hasJournalEntry ? "есть" : "нет"}`}
                        title={`${format(parseISODate(day), "d MMMM", { locale: ru })} · задач ${dayCounts.get(day) ?? 0} · привычек ${daily?.habitsDone ?? 0}/${daily?.habitsDue ?? 0}${daily?.hasJournalEntry ? " · запись дневника" : ""}`}
                        onClick={() => {
                          setSelectedDate(day)
                          setCalendarView("day")
                        }}
                        className={cn(
                          "relative mx-auto flex h-6 w-6 items-center justify-center rounded-full text-[10px] transition hover:bg-white/10",
                          date.getMonth() !== month && "opacity-25",
                          day === today && "bg-accent font-semibold text-slate-950 hover:bg-accent",
                          day === selected && day !== today && "ring-1 ring-inset ring-accent/70",
                        )}
                      >
                        {date.getDate()}
                        {(hasTaskItems || hasDailyItems) && (
                          <span className="absolute -bottom-0.5 left-1/2 flex -translate-x-1/2 items-center gap-[2px]" aria-hidden="true">
                            {hasTaskItems && <i className="h-1 w-1 rounded-full bg-sky-400" />}
                            {daily?.habitsDue ? <i className="h-1 w-1 rounded-full bg-emerald-400" /> : null}
                            {daily?.hasJournalEntry ? <i className="h-1 w-1 rounded-full bg-indigo-300" /> : null}
                          </span>
                        )}
                      </button>
                    )
                  })}
                </div>
              </section>
            ))}
          </div>
        ) : null}

        {view === "month" ? (
          <div className="p-2">
            <div className="grid grid-cols-7 border-b border-white/10 text-center text-[11px] font-medium text-white/45">
              {HEADS[weekStartsOn].map((label) => <div key={label} className="py-2">{label}</div>)}
            </div>
            <div ref={monthGridRef} className="nexora-calendar-month-grid grid grid-cols-7">
              {cells.map((day, index) => {
                if (!day) {
                  return <div key={`empty-${index}`} className="nexora-calendar-month-cell min-h-[7.5rem] border-b border-r border-white/[0.07] bg-black/10" />
                }
                const dayList = tasksForDay(day)
                const isToday = day === today
                const isSelected = day === selected
                const inMonth = parseISODate(day).getMonth() === cursor.month
                return (
                  <div
                    key={day}
                    data-calendar-drop-day={day}
                    className={cn(
                      "nexora-calendar-month-cell min-h-[7.5rem] border-b border-r border-white/[0.07] p-1.5 transition hover:bg-white/[0.025]",
                      !inMonth && "opacity-35",
                      isToday && "bg-accent/[0.06]",
                      isSelected && "ring-1 ring-inset ring-accent/55",
                      touchTaskDrag?.active && touchTaskDrag.target?.day === day && "nexora-calendar-drop-target",
                    )}
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={handleDayDrop(day)}
                    title="Нажмите, чтобы добавить задачу"
                    onClick={(event) => selectSlot(day, null, { x: event.clientX, y: event.clientY })}
                  >
                    <div className="mb-1 flex items-center justify-between px-0.5">
                      <button
                        type="button"
                        data-month-day={day}
                        tabIndex={day === monthFocusDay ? 0 : -1}
                        aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown Home End Enter Space"
                        className={cn(
                          "nexora-calendar-month-date inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent p-0 text-xs text-inherit transition-colors hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                          isToday && "bg-accent font-semibold text-slate-950 hover:bg-accent",
                        )}
                        aria-label={`Открыть ${format(parseISODate(day), "EEEE, d MMMM yyyy", { locale: ru })}. Стрелки перемещают фокус по дням и неделям; Home и End — к границам недели.`}
                        title="Открыть этот день"
                        onFocus={() => setMonthFocusDay(day)}
                        onKeyDown={(event) => handleMonthDayKeyDown(event, day)}
                        onClick={(event) => {
                          event.stopPropagation()
                          setSelectedDate(day)
                          setCalendarView("day")
                        }}
                      >
                        {parseISODate(day).getDate()}
                      </button>
                      {dayList.length > 0 ? <span className="nexora-calendar-month-task-count text-[9px] tabular-nums text-white/35">{dayList.length}</span> : null}
                    </div>
                    <div onClick={(event) => event.stopPropagation()}>
                      {renderDailyMarkers(day, true, true)}
                    </div>
                    <div className="nexora-calendar-month-events">
                      <div className="nexora-calendar-month-event-list space-y-1">
                        {dayList.slice(0, 4).map((task) => renderEventChip(task, day))}
                      </div>
                      {dayList.length > 4 ? (
                        <span className="nexora-calendar-month-more-desktop block px-1 text-[10px] text-white/40">+{dayList.length - 4} ещё</span>
                      ) : null}
                      {dayList.length > 2 ? (
                        <span className="nexora-calendar-month-more-mobile block px-1 text-[10px] text-white/40">+{dayList.length - 2} ещё</span>
                      ) : null}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        ) : null}

        {view === "week" ? (
          <div ref={calendarScrollRef} className="nexora-calendar-scroll">
            <div style={{ width: `max(100%, calc(3.5rem + ${visibleWeekDays.length} * 9.5rem))` }}>
            <div
              className="nexora-calendar-day-header grid border-b border-white/10 bg-black/25 text-center text-xs"
              style={{ gridTemplateColumns: `3.5rem repeat(${visibleWeekDays.length}, minmax(9.5rem, 1fr))` }}
            >
              <div className="nexora-calendar-header-corner" />
              {visibleWeekDays.map((day) => (
                <button
                  key={day}
                  type="button"
                  className={cn("nexora-calendar-day-link flex-col gap-1 py-1", day === today && "nexora-calendar-today-header")}
                  title="Открыть день"
                  aria-label={`${format(parseISODate(day), "EEEE, d MMMM", { locale: ru })}. ${calendarDailyActivity.get(day)?.habitsDue ?? 0} привычек по расписанию. ${calendarDailyActivity.get(day)?.hasJournalEntry ? "Есть запись дневника." : "Нет записи дневника."}`}
                  onClick={() => {
                    setSelectedDate(day)
                    setCalendarView("day")
                  }}
                >
                  <span className="block text-[11px] font-medium tabular-nums">
                    {format(parseISODate(day), "EEE d.MM", { locale: ru })}
                  </span>
                  {renderDailyMarkers(day, false)}
                </button>
              ))}
            </div>
            {renderTimeGrid(visibleWeekDays)}
            </div>
          </div>
        ) : null}

        {view === "days" ? (
          <div ref={calendarScrollRef} className="nexora-calendar-scroll">
            <div style={{ width: `max(100%, calc(3.5rem + ${customDays.length} * 9.5rem))` }}>
            <div
              className="nexora-calendar-day-header grid border-b border-white/10 bg-black/25 text-center text-xs"
              style={{ gridTemplateColumns: `3.5rem repeat(${customDays.length}, minmax(9.5rem, 1fr))` }}
            >
              <div className="nexora-calendar-header-corner" />
              {customDays.map((day) => (
                <button
                  key={day}
                  type="button"
                  className={cn("nexora-calendar-day-link flex-col gap-1 py-1", day === today && "nexora-calendar-today-header")}
                  title="Открыть день"
                  aria-label={`${format(parseISODate(day), "EEEE, d MMMM", { locale: ru })}. ${calendarDailyActivity.get(day)?.habitsDue ?? 0} привычек по расписанию. ${calendarDailyActivity.get(day)?.hasJournalEntry ? "Есть запись дневника." : "Нет записи дневника."}`}
                  onClick={() => {
                    setSelectedDate(day)
                    setCalendarView("day")
                  }}
                >
                  <span className="block text-[11px] font-medium tabular-nums">{format(parseISODate(day), "EEE d.MM", { locale: ru })}</span>
                  {renderDailyMarkers(day, false)}
                </button>
              ))}
            </div>
            {renderTimeGrid(customDays)}
            </div>
          </div>
        ) : null}

        {view === "day" ? (
          <div ref={calendarScrollRef} className="nexora-calendar-scroll">
            <div style={{ width: "max(100%, 13rem)" }}>
              <div className="nexora-calendar-day-title flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-black/25 px-4 py-3 text-sm font-medium capitalize text-white/70">
                <span>{format(parseISODate(selected), "EEEE, d MMMM", { locale: ru })}</span>
                {renderDailyMarkers(selected)}
              </div>
              {renderTimeGrid([selected])}
            </div>
          </div>
        ) : null}


        {view === "agenda" ? (
          <div
            ref={agendaScrollRef}
            className="nexora-calendar-agenda-scroll"
            onScroll={() => {
              const container = agendaScrollRef.current
              if (!container) return
              const nextTop = container.scrollTop
              if (!agendaProgrammaticScrollRef.current && nextTop !== agendaLastScrollTopRef.current) {
                setAgendaHasScrolled(true)
                setAgendaScrollDirection(nextTop < agendaLastScrollTopRef.current ? "up" : "down")
              }
              agendaLastScrollTopRef.current = nextTop
            }}
          >
            <div ref={agendaTopSentinelRef} className="nexora-calendar-agenda-sentinel" aria-hidden="true" />
            <div className="nexora-calendar-agenda divide-y divide-white/[0.08]">
            {agendaDays.filter((day) => showWeekends || ![0, 6].includes(parseISODate(day).getDay())).map((day) => {
              const dayTasks = [...tasksForDay(day)].sort((a, b) => {
                const aTime = taskMinutes(a, day)?.start ?? -1
                const bTime = taskMinutes(b, day)?.start ?? -1
                return aTime - bTime || a.title.localeCompare(b.title, "ru")
              })
              const daySessions = showTimeEntries ? sessions.flatMap((session) => {
                const ranges = getCalendarSessionRanges(session, day)
                return ranges.length > 0
                  ? [{ session, ranges, sortStart: Math.min(...ranges.map((range) => range.start)) }]
                  : []
              }).sort((a, b) => a.sortStart - b.sortStart) : []
              const allDayTasks = dayTasks.filter((task) =>
                task.allDay ||
                isCalendarTaskDueOnlyOnDay(task, day) ||
                (!taskMinutes(task, day) && !task.startAt)
              )
              const allDayIds = new Set(allDayTasks.map((task) => task.id))
              const isToday = day === today
              const isPast = day < today
              return (
                <section
                  key={day}
                  data-calendar-drop-day={day}
                  className={cn(
                    "nexora-calendar-agenda-day px-4 py-4",
                    isToday && "nexora-calendar-agenda-today",
                    touchTaskDrag?.active && touchTaskDrag.target?.day === day && "nexora-calendar-drop-target",
                  )}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={handleDayDrop(day)}
                >
                  <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      className={cn("text-left text-sm font-semibold capitalize", isToday ? "text-accent" : "text-white/80")}
                      onClick={() => setSelectedDate(day)}
                    >
                      {format(parseISODate(day), "EEEE, d MMMM", { locale: ru })}
                      {isToday ? " · сегодня" : ""}
                    </button>
                    <span className="text-[10px] tabular-nums text-white/40">
                      {dayTasks.length} задач{daySessions.length ? " · " + daySessions.length + " сессий" : ""}
                    </span>
                  </header>
                  <div className="mb-2">{renderDailyMarkers(day)}</div>

                  {dayTasks.length === 0 && daySessions.length === 0 ? (
                    <p className="py-2 text-xs text-white/35">{isPast ? "Нет запланированных задач" : "Пока ничего не запланировано"}</p>
                  ) : (
                    <div className="space-y-2">
                      {allDayTasks.map((task) => (
                        <div key={task.id} className="nexora-calendar-agenda-row">
                          <button
                            type="button"
                            className={cn("nexora-calendar-agenda-task min-w-0 flex-1", PRIORITY_COLOR[task.priority] ?? PRIORITY_COLOR.none, isDoneStatus(task.status, settings) && "opacity-55 line-through", task.virtualOccurrence && "border-dashed")}
                            onPointerDownCapture={() => { suppressTouchClickRef.current = false }}
                            onClick={(event) => {
                              if (handleTouchTaskClick(event)) return
                              onEventClick(task)
                            }}
                            draggable={canDragCalendarTask(task)}
                            onDragStart={(event) => {
                              draggedTaskRef.current = task
                              event.dataTransfer.setData("text/task-id", task.id)
                              event.dataTransfer.effectAllowed = "move"
                            }}
                            onDragEnd={() => { draggedTaskRef.current = null }}
                          >
                            {renderTouchDragHandle(task)}
                            <span className="block truncate text-[12px] font-semibold">{task.title}</span>
                            <span className="mt-1 block text-[10px] opacity-65">
                              {task.dueDate === day && task.scheduledDate !== day && dateTimeLocalDateKey(task.startAt) !== day
                                ? "Дедлайн"
                                : task.allDay ? "Весь день" : "Запланировано"}
                              {task.dueDate === day && (task.scheduledDate === day || dateTimeLocalDateKey(task.startAt) === day) ? " · срок сегодня" : ""}
                              {task.virtualOccurrence ? " · повтор " + task.occurrenceDate : ""}
                            </span>
                          </button>
                          <div className="nexora-calendar-agenda-actions">
                            {doneStatusId && !isDoneStatus(task.status, settings) ? (
                              <button type="button" aria-label="Завершить задачу" title="Завершить" onClick={() => completeAgendaTask(task)}>
                                <CheckCircle2 size={14} />
                              </button>
                            ) : null}
                            <button type="button" aria-label="Запустить таймер" title={activeTimer ? "Сначала остановите текущий таймер" : "Запустить таймер"} disabled={Boolean(activeTimer)} onClick={() => startAgendaTimer(task)}>
                              <Play size={13} />
                            </button>
                          </div>
                        </div>
                      ))}

                      {dayTasks.filter((task) => !allDayIds.has(task.id)).map((task) => {
                        const range = taskMinutes(task, day)
                        const isDueOnly = isCalendarTaskDueOnlyOnDay(task, day)
                        const isCompleted = isDoneStatus(task.status, settings)
                        return (
                          <div key={task.id} className="nexora-calendar-agenda-row">
                            <button
                              type="button"
                              className={cn("nexora-calendar-agenda-task min-w-0 flex-1", PRIORITY_COLOR[task.priority] ?? PRIORITY_COLOR.none, isCompleted && "opacity-55 line-through", (isDueOnly || task.virtualOccurrence) && "border-dashed")}
                              onPointerDownCapture={() => { suppressTouchClickRef.current = false }}
                              onClick={(event) => {
                                if (handleTouchTaskClick(event)) return
                                onEventClick(task)
                              }}
                              draggable={canDragCalendarTask(task)}
                              onDragStart={(event) => {
                                draggedTaskRef.current = task
                                event.dataTransfer.setData("text/task-id", task.id)
                                event.dataTransfer.effectAllowed = "move"
                              }}
                              onDragEnd={() => { draggedTaskRef.current = null }}
                            >
                              {renderTouchDragHandle(task)}
                              <span className="block truncate text-[12px] font-semibold">{task.title}</span>
                              <span className="mt-1 block text-[10px] tabular-nums opacity-65">
                                {range ? formatRange(range.start, range.end) : isDueOnly ? "Дедлайн" : "Запланировано"}
                                {task.virtualOccurrence ? " · повтор " + task.occurrenceDate : ""}
                              </span>
                            </button>
                            <div className="nexora-calendar-agenda-actions">
                              {doneStatusId && !isCompleted ? (
                                <button type="button" aria-label="Завершить задачу" title="Завершить" onClick={() => completeAgendaTask(task)}>
                                  <CheckCircle2 size={14} />
                                </button>
                              ) : null}
                              <button type="button" aria-label="Запустить таймер" title={activeTimer ? "Сначала остановите текущий таймер" : "Запустить таймер"} disabled={Boolean(activeTimer)} onClick={() => startAgendaTimer(task)}>
                                <Play size={13} />
                              </button>
                            </div>
                          </div>
                        )
                      })}

                      {daySessions.map(({ session, ranges }) => {
                        const linkedTask = session.taskId ? tasks.find((task) => task.id === session.taskId) : undefined
                        const rangeLabel = ranges.map((range) => formatRange(range.start, range.end)).join(" · ")
                        return (
                          <div key={session.id} className="nexora-calendar-agenda-session">
                            <span
                              className="max-w-40 shrink-0 truncate text-[10px] tabular-nums text-teal-200/75"
                              title={rangeLabel}
                            >
                              {rangeLabel}
                            </span>
                            {session.taskId ? (
                              <button type="button" className="min-w-0 flex-1 truncate text-left text-[11px] text-teal-100/85 hover:underline" onClick={() => setTaskId(session.taskId!)}>
                                {session.title ?? linkedTask?.title ?? "Фактическое время"}
                              </button>
                            ) : (
                              <span className="min-w-0 flex-1 truncate text-[11px] text-teal-100/75">{session.title ?? "Фактическое время"}</span>
                            )}
                            <span className="text-[9px] uppercase tracking-wide text-teal-200/50">факт</span>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </section>
              )
            })}
            </div>
            <div ref={agendaBottomSentinelRef} className="nexora-calendar-agenda-sentinel" aria-hidden="true" />
            <div className="flex justify-center gap-2 p-4">
              <button type="button" className="nexora-calendar-today" disabled={agendaDayCount >= 365} onClick={loadPreviousAgendaDays}>
                Предыдущие дни
              </button>
              <button type="button" className="nexora-calendar-new" disabled={agendaDayCount >= 365} onClick={loadNextAgendaDays}>
                Показать ещё 7 дней
              </button>
            </div>
          </div>
        ) : null}

        {view === "list" ? (
          <div className="divide-y divide-white/[0.08]">
            {listDays.map((day) => {
              const dayList = tasksForDay(day)
              return (
                <div
                  key={day}
                  data-calendar-drop-day={day}
                  className={cn("px-4 py-4", touchTaskDrag?.active && touchTaskDrag.target?.day === day && "nexora-calendar-drop-target")}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={handleDayDrop(day)}
                >
                  <button
                    type="button"
                    className={cn(
                      "mb-2 text-left text-sm font-semibold capitalize",
                      day === today ? "text-accent" : "text-white/80",
                    )}
                    onClick={() => {
                      setSelectedDate(day)
                      setCalendarView("day")
                    }}
                  >
                    {format(parseISODate(day), "EEEE, d MMMM", { locale: ru })}
                    {day === today ? " · сегодня" : ""}
                  </button>
                  <div className="mb-2">{renderDailyMarkers(day)}</div>
                  {dayList.length === 0 ? (
                    <p className="text-xs text-white/35">Нет задач</p>
                  ) : (
                    <div className="space-y-1.5">
                      {dayList.map((task) => {
                        const time = getCalendarTaskTime(task, day)
                        const isDue = isCalendarTaskDueOnlyOnDay(task, day)
                        return (
                          <button
                            key={task.id}
                            type="button"
                            className={cn(
                              "nexora-calendar-list-event flex w-full items-center gap-3 rounded-md border px-3 py-2 text-left text-sm transition hover:bg-white/[0.04]",
                              PRIORITY_COLOR[task.priority] ?? "border-white/10",
                              isDoneStatus(task.status, settings) && "opacity-55 line-through",
                              (isDue || task.virtualOccurrence) && "border-dashed",
                            )}
                            onPointerDownCapture={() => { suppressTouchClickRef.current = false }}
                            onClick={(event) => {
                              if (handleTouchTaskClick(event)) return
                              onEventClick(task)
                            }}
                            draggable={canDragCalendarTask(task)}
                            onDragStart={(event) => {
                              draggedTaskRef.current = task
                              event.dataTransfer.setData("text/task-id", task.id)
                              event.dataTransfer.effectAllowed = "move"
                            }}
                            onDragEnd={() => { draggedTaskRef.current = null }}
                          >
                            {renderTouchDragHandle(task)}
                            <span className="flex w-20 shrink-0 items-center gap-1.5 text-xs tabular-nums text-white/55">
                              <Clock3 size={12} />
                              {time ?? (isDue ? "дедлайн" : "весь день")}
                            </span>
                            <span className="min-w-0 flex-1 truncate">{task.title}</span>
                            <span className="shrink-0 text-[10px] text-white/45">
                              {priorityLabels[task.priority] ?? task.priority}
                            </span>
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        ) : null}
      </div>

      {ctxMenu ? (
        <>
          <div
            className="nexora-quick-backdrop"
            onPointerDown={() => setCtxMenu(null)}
            onContextMenu={(event) => {
              event.preventDefault()
              setCtxMenu(null)
            }}
          />
          <div
            className="nexora-calendar-ctx"
            role="menu"
            style={{
              left: Math.max(8, Math.min(ctxMenu.x, (typeof window === "undefined" ? 1200 : window.innerWidth) - 232)),
              top: Math.max(8, Math.min(ctxMenu.y, (typeof window === "undefined" ? 800 : window.innerHeight) - 250)),
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape") setCtxMenu(null)
            }}
          >
            <p className="nexora-calendar-ctx-title">{ctxMenu.task.title}</p>
            <button type="button" role="menuitem" autoFocus onClick={() => { onEventClick(ctxMenu.task); setCtxMenu(null) }}>
              Открыть
            </button>
            {doneStatusId && !isDoneStatus(ctxMenu.task.status, settings) ? (
              <button type="button" role="menuitem" onClick={() => { completeAgendaTask(ctxMenu.task); setCtxMenu(null) }}>
                Завершить
              </button>
            ) : null}
            {!activeTimer ? (
              <button type="button" role="menuitem" onClick={() => { startAgendaTimer(ctxMenu.task); setCtxMenu(null) }}>
                Запустить таймер
              </button>
            ) : null}
            <button type="button" role="menuitem" onClick={() => { duplicateCalendarTask(ctxMenu.task); setCtxMenu(null) }}>
              Дублировать
            </button>
            {ctxMenu.task.virtualOccurrence && ctxMenu.task.recurrenceParentId && ctxMenu.task.occurrenceDate ? (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  skipVirtualTaskOccurrence(ctxMenu.task.recurrenceSeriesId ?? ctxMenu.task.recurrenceParentId!, ctxMenu.task.occurrenceDate!)
                  setCtxMenu(null)
                }}
              >
                Пропустить повторение
              </button>
            ) : null}
            {!ctxMenu.task.virtualOccurrence ? (
              <button
                type="button"
                role="menuitem"
                className="is-danger"
                onClick={() => { removeTask(ctxMenu.task.id); setCtxMenu(null) }}
              >
                Удалить
              </button>
            ) : null}
          </div>
        </>
      ) : null}

      {showComposer ? (
        <>
          <div className="nexora-quick-backdrop" onPointerDown={closeComposer} />
          <form
            className="nexora-quick"
            style={{
              left: Math.max(8, Math.min(quickAnchor.x, (typeof window === "undefined" ? 1200 : window.innerWidth) - 324)),
              top: Math.max(8, Math.min(quickAnchor.y, (typeof window === "undefined" ? 800 : window.innerHeight) - 250)),
            }}
            onSubmit={handleCreateTask}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.stopPropagation()
                closeComposer()
              }
            }}
          >
            <div className="nexora-quick-head">
              <span className="nexora-quick-date">{format(parseISODate(quickDay), "EEEE, d MMMM", { locale: ru })}</span>
              <button type="button" className="nexora-quick-close" aria-label="Закрыть" onClick={closeComposer}>×</button>
            </div>
            <input
              className="nexora-quick-input"
              placeholder="Название задачи"
              autoFocus
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
            />
            <div className="nexora-quick-time">
              {selectedSlot === null ? (
                <span>Весь день</span>
              ) : (
                <>
                  <input
                    type="time"
                    step={900}
                    className="nexora-calendar-control"
                    aria-label="Начало"
                    value={localTimeLabel(selectedSlot)}
                    onChange={(event) => {
                      const [h, m] = event.target.value.split(":").map(Number)
                      if (Number.isNaN(h) || Number.isNaN(m)) return
                      setSelectedSlot(h * 60 + m)
                    }}
                  />
                  <span>—</span>
                  <input
                    type="time"
                    step={900}
                    className="nexora-calendar-control"
                    aria-label="Конец"
                    value={localTimeLabel(Math.min(selectedSlot + selectedDuration, 24 * 60 - 1))}
                    onChange={(event) => {
                      const [h, m] = event.target.value.split(":").map(Number)
                      if (Number.isNaN(h) || Number.isNaN(m)) return
                      setSelectedDuration(Math.max(15, h * 60 + m - selectedSlot))
                    }}
                  />
                </>
              )}
              <button
                type="button"
                className="nexora-quick-toggle"
                onClick={() => setSelectedSlot(selectedSlot === null ? 9 * 60 : null)}
              >
                {selectedSlot === null ? "Указать время" : "На весь день"}
              </button>
            </div>
            <div className="nexora-quick-actions">
              <button type="button" className="nexora-calendar-tool" onClick={() => createQuickTask(true)}>
                Подробнее
              </button>
              <button type="submit" className="nexora-calendar-tool nexora-calendar-new" disabled={!draft.trim()}>
                <Plus size={14} />
                Создать
              </button>
            </div>
          </form>
        </>
      ) : null}
    </div>
  )
}
