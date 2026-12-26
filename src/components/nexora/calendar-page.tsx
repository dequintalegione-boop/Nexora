import { useEffect, useLayoutEffect, useMemo, useRef, useState, type DragEvent, type FormEvent, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent } from "react"
import { createPortal } from "react-dom"
import { format } from "date-fns"
import { useNavigate } from "@tanstack/react-router"
import { ru } from "date-fns/locale"
import { CheckCircle2, ChevronLeft, ChevronRight, Clock3, Filter, GripVertical, Play, Plus, RefreshCw, Search, SlidersHorizontal } from "lucide-react"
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
  getCalendarCreateRange,
  getCalendarAutoScrollDelta,
  getCalendarDayActivity,
  getCalendarDayDropPatch,
  getCalendarDropMinutes,
  getCalendarFitPixelsPerHour,
  getCalendarKeyboardDayOffset,
  getCalendarKeyboardMonthTarget,
  getCalendarDropPatch,
  getCalendarResizePatch,
  getCalendarResizeDeltaSteps,
  getCalendarResizeRange,
  getCalendarTaskTime,
  getCalendarDayTaskCounts,
  isCalendarTaskDueOnlyOnDay,
  getCalendarSelectionRange,
  getCalendarSessionRanges,
} from "@/lib/nexora/calendar"
import { getCalendarDailyActivity } from "@/lib/nexora/calendar-daily-activity"
import { CALENDAR_WEEKDAY_LABELS, MiniCalendar } from "./calendar/mini-calendar"
import { CalendarTimeGrid } from "./calendar/time-grid"
import { CalendarTimeRange } from "./calendar/time-range"
import type { CalendarDropTarget, ResizeDraft, SlotSelectionDraft, TouchTaskDrag } from "./calendar/time-grid"
import {
  canDragCalendarTask,
  calendarTaskMatchesDirection,
  getCalendarDayScrollLeft,
  getCalendarContextMenuPosition,
  getCalendarPasteTask,
  getCalendarKeyboardDayMoveTarget,
  getCalendarKeyboardTaskMovePatch,
  getCalendarEventColor,
  getCalendarEventValueColor,
  normalizeCalendarEventColorMode,
  getCalendarQuickCreateRange,
  formatRange,
  isTaskOnDay,
  localTimeLabel,
  monthName,
  taskMinutes,
} from "@/lib/nexora/calendar-display"
import type { CalendarTask, TaskMinutes } from "@/lib/nexora/calendar-display"
import { normalizeCalendarDayCount, normalizeCalendarView, normalizeCalendarVisibilityPreferences } from "@/lib/nexora/calendar-preferences"
import { expandTaskOccurrences } from "@/lib/nexora/recurrence"
import { getTaskStatusDefinitions, getTaskPriorityDefinitions, isDoneStatus, getTaskPriorityLabels } from "@/lib/nexora/copy"
import { useNexora } from "@/lib/nexora/store"
import { useUI } from "@/lib/nexora/ui-store"
import type { CalendarEventColorMode, CalendarViewMode, Task } from "@/lib/nexora/types"
import { cn } from "@/lib/cn"
import "./calendar-page.css"

const LIST_DAYS = 14

function formatTimelineDay(day: string): string {
  const label = format(parseISODate(day), "EEEE d.MM", { locale: ru })
  return label.charAt(0).toUpperCase() + label.slice(1)
}

export function CalendarPage() {
  const navigate = useNavigate()
  const settings = useNexora((s) => s.settings)
  const updateSettings = useNexora((s) => s.updateSettings)
  // Calendar grid is fixed to 30-minute slots; faint 15-minute guides are drawn in CSS.
  const snapMinutes = 30
  const pixelsPerHour = settings.calendarPixelsPerHour ?? 88
  const fitToWindow = settings.calendarFitToWindow ?? false
  // The day view always spans the complete local day.
  const slotStartHour = 0
  const slotEndHour = 24
  const [now, setNow] = useState(() => new Date())
  const calendarScrollRef = useRef<HTMLDivElement | null>(null)
  const zoomScrollDeltaRef = useRef(0)
  const addPanelRef = useRef<HTMLElement | null>(null)
  const addToggleRef = useRef<HTMLButtonElement | null>(null)
  const monthGridRef = useRef<HTMLDivElement | null>(null)
  const pendingCalendarChipFocusRef = useRef<{ taskId: string; day: string } | null>(null)
  const newTaskButtonRef = useRef<HTMLButtonElement | null>(null)
  const quickCreateTriggerRef = useRef<HTMLElement | null>(null)
  const toolbarMenuRef = useRef<HTMLDivElement | null>(null)
  const panelTriggerRef = useRef<HTMLButtonElement | null>(null)
  const today = isoDate(now)
  const initial = parseISODate(today)
  const [view, setView] = useState<CalendarViewMode>(() => normalizeCalendarView(settings.calendarView))
  const [cursor, setCursor] = useState({ year: initial.getFullYear(), month: initial.getMonth() })
  const [selected, setSelected] = useState(today)
  const [monthFocusDay, setMonthFocusDay] = useState(today)
  const [draft, setDraft] = useState("")
  const [calendarKeyboardAnnouncement, setCalendarKeyboardAnnouncement] = useState("")
  const [selectedSlot, setSelectedSlot] = useState<number | null>(null)
  const { showDue, showScheduled, showWeekends, showTimeEntries } = normalizeCalendarVisibilityPreferences(settings)
  const filterProjectId = settings.calendarFilterProjectId ?? ""
  const filterDirectionId = settings.calendarFilterDirectionId ?? ""
  const filterStatus = settings.calendarFilterStatusId ?? ""
  const filterTag = settings.calendarFilterTag ?? ""
  const filterPriority = settings.calendarFilterPriorityId ?? ""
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
  const gridSlotHeight = (pixelsPerHour * snapMinutes) / 60
  const [resizeDraft, setResizeDraft] = useState<ResizeDraft | null>(null)
  const resizeDraftRef = useRef<ResizeDraft | null>(null)
  const [slotSelection, setSlotSelection] = useState<SlotSelectionDraft | null>(null)
  const slotSelectionRef = useRef<SlotSelectionDraft | null>(null)
  const [selectedDuration, setSelectedDuration] = useState(60)
  const [lastTimedSelection, setLastTimedSelection] = useState<{ start: number; duration: number } | null>(null)
  const [showComposer, setShowComposer] = useState(false)
  const [calendarAddMode, setCalendarAddMode] = useState(false)
  const [quickDay, setQuickDay] = useState(today)
  const [, setQuickAnchor] = useState<{ x: number; y: number }>({ x: 0, y: 0 })
  const [panel, setPanel] = useState<"filter" | "properties" | null>(null)
  const closeToolbarPanel = (restoreFocus = false) => {
    const trigger = panelTriggerRef.current
    panelTriggerRef.current = null
    setPanel(null)
    if (restoreFocus) {
      window.requestAnimationFrame(() => {
        if (trigger?.isConnected && !trigger.disabled) trigger.focus()
      })
    }
  }
  useLayoutEffect(() => {
    const trigger = panelTriggerRef.current
    const menu = toolbarMenuRef.current
    if (!panel || !trigger || !menu) return

    const placeMenu = () => {
      const gap = 8
      const viewport = document.documentElement
      const anchor = trigger.getBoundingClientRect()
      const left = Math.max(gap, Math.min(anchor.left, viewport.clientWidth - menu.offsetWidth - gap))
      const below = Math.max(0, viewport.clientHeight - anchor.bottom - 2 * gap)
      const above = Math.max(0, anchor.top - 2 * gap)
      const opensAbove = below < menu.scrollHeight && above > below

      menu.style.left = `${left}px`
      menu.style.top = opensAbove ? "auto" : `${Math.max(gap, anchor.bottom + gap)}px`
      menu.style.bottom = opensAbove ? `${viewport.clientHeight - anchor.top + gap}px` : "auto"
      menu.style.maxHeight = `${opensAbove ? above : below}px`
    }
    const dismissOutside = (event: globalThis.PointerEvent) => {
      const target = event.target
      if (!(target instanceof Node) || trigger.contains(target) || menu.contains(target)) return
      // Do not steal focus from another control clicked outside the menu.
      closeToolbarPanel(target instanceof Element && !target.closest("button, a, input, select, textarea, [tabindex], [contenteditable]"))
    }

    placeMenu()
    menu.querySelector<HTMLElement>("select, input, button")?.focus({ preventScroll: true })
    window.addEventListener("resize", placeMenu)
    window.addEventListener("scroll", placeMenu, true)
    document.addEventListener("pointerdown", dismissOutside)
    return () => {
      window.removeEventListener("resize", placeMenu)
      window.removeEventListener("scroll", placeMenu, true)
      document.removeEventListener("pointerdown", dismissOutside)
    }
  }, [panel])

  const [searchOpen, setSearchOpen] = useState(false)
  const [ctxMenu, setCtxMenu] = useState<({ task: CalendarTask; day?: never; minutes?: never } | { task?: never; day: string; minutes: number | null }) & { x: number; y: number } | null>(null)
  const ctxMenuTriggerRef = useRef<HTMLElement | null>(null)
  const ctxMenuRef = useRef<HTMLDivElement | null>(null)
  const [copiedTask, setCopiedTask] = useState<CalendarTask | null>(null)
  const [recurrenceDelete, setRecurrenceDelete] = useState<{ task: CalendarTask; seriesId: string; date: string } | null>(null)
  useLayoutEffect(() => {
    const menu = ctxMenuRef.current
    if (!ctxMenu || !menu) return
    const place = () => {
      const pos = getCalendarContextMenuPosition(ctxMenu.x, ctxMenu.y, menu.offsetWidth, menu.offsetHeight, document.documentElement.clientWidth, document.documentElement.clientHeight)
      menu.style.left = `${pos.left}px`
      menu.style.top = `${pos.top}px`
    }
    place()
    window.addEventListener("resize", place)
    return () => window.removeEventListener("resize", place)
  }, [ctxMenu])
  const [searchQuery, setSearchQuery] = useState("")
  const [touchTaskDrag, setTouchTaskDrag] = useState<TouchTaskDrag | null>(null)
  const touchTaskDragRef = useRef<TouchTaskDrag | null>(null)
  const touchDragPointerRef = useRef<{ pointerId: number; x: number; y: number } | null>(null)
  const touchDragScrollFrameRef = useRef<number | null>(null)
  const dragGrabMinutesRef = useRef(0)
  const draggedTaskRef = useRef<CalendarTask | null>(null)
  const suppressTouchClickRef = useRef(false)

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1_000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => () => {
    if (touchDragScrollFrameRef.current !== null) {
      window.cancelAnimationFrame(touchDragScrollFrameRef.current)
    }
  }, [])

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
    if (!calendarAddMode) return
    const dismiss = (event: MouseEvent) => {
      if (event.button !== 0 || !(event.target instanceof Node)) return
      if (addPanelRef.current?.contains(event.target) || addToggleRef.current?.contains(event.target)) return
      setCalendarAddMode(false)
    }
    document.addEventListener("click", dismiss, true)
    return () => document.removeEventListener("click", dismiss, true)
  }, [calendarAddMode])

  useLayoutEffect(() => {
    const container = calendarScrollRef.current
    if (container && zoomScrollDeltaRef.current) container.scrollTop += zoomScrollDeltaRef.current
    zoomScrollDeltaRef.current = 0
  }, [pixelsPerHour, view])

  useEffect(() => {
    const container = calendarScrollRef.current
    if (!container) return
    const zoom = (event: WheelEvent) => {
      if (!event.ctrlKey || !event.deltaY) return
      event.preventDefault()
      if (resizeDraftRef.current || slotSelectionRef.current || draggedTaskRef.current) return

      const grid = container.querySelector<HTMLElement>(".nexora-calendar-time-grid")
      if (!grid) return
      const { settings } = useNexora.getState()
      const current = settings.calendarPixelsPerHour ?? 88
      const next = Math.max(20, Math.min(200, current - Math.sign(event.deltaY) * 11))
      if (current === next) return

      const rect = grid.getBoundingClientRect()
      const offset = Math.max(0, Math.min(rect.height, event.clientY - rect.top))
      zoomScrollDeltaRef.current = offset * (next / pixelsPerHour - 1)
      updateSettings({ calendarFitToWindow: false, calendarPixelsPerHour: next })
    }
    container.addEventListener("wheel", zoom, { passive: false })
    return () => container.removeEventListener("wheel", zoom)
  }, [pixelsPerHour, updateSettings, view])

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
    if (view !== "week" && view !== "days" && view !== "day") return
    const frame = window.requestAnimationFrame(() => {
      const container = calendarScrollRef.current
      if (!container) return

      let nextScrollLeft = container.scrollLeft
      if (view === "week" || view === "days") {
        const target = container.querySelector<HTMLElement>('[data-calendar-day="' + selected + '"]')
        if (target) {
          const containerRect = container.getBoundingClientRect()
          const targetRect = target.getBoundingClientRect()
          const stickyColumnWidth = container
            .querySelector<HTMLElement>(".nexora-calendar-header-corner")
            ?.getBoundingClientRect().width ?? 56
          nextScrollLeft = getCalendarDayScrollLeft({
            currentScrollLeft: container.scrollLeft,
            targetLeft: targetRect.left,
            targetRight: targetRect.right,
            containerLeft: containerRect.left,
            containerRight: containerRect.right,
            stickyColumnWidth,
            maxScrollLeft: container.scrollWidth - container.clientWidth,
          })
        }
      }

      let nextScrollTop = container.scrollTop
      if (!fitToWindow) {
        const marker = container.querySelector<HTMLElement>("[data-calendar-now-marker]")
        if (marker) {
          const markerTop = marker.getBoundingClientRect().top - container.getBoundingClientRect().top + container.scrollTop
          nextScrollTop = Math.max(0, markerTop - container.clientHeight * 0.34)
        }
      }

      if (Math.abs(nextScrollLeft - container.scrollLeft) < 1 && Math.abs(nextScrollTop - container.scrollTop) < 1) return
      const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"
      container.scrollTo({ left: nextScrollLeft, top: nextScrollTop, behavior })
    })
    return () => window.cancelAnimationFrame(frame)
  }, [view, selected, slotStartHour, slotEndHour, fitToWindow])

  const weekStartsOn = useNexora((s) => s.settings.weekStartsOn)
  const tasks = useNexora((s) => s.tasks)
  const projects = useNexora((s) => s.projects)
  const directions = useNexora((s) => s.directions)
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
  const deleteCalendarRecurrence = useNexora((s) => s.deleteCalendarRecurrence)
  const setTaskId = useUI((s) => s.setTaskId)
  const setTaskOccurrence = useUI((s) => s.setTaskOccurrence)
  const priorityLabels = getTaskPriorityLabels(settings)
  const statusDefinitions = getTaskStatusDefinitions(settings).filter((status) => !status.hidden)
  const doneStatusId = statusDefinitions.find((status) => status.category === "done")?.id
    ?? getTaskStatusDefinitions(settings).find((status) => status.category === "done")?.id
  const calendarEventColorMode = normalizeCalendarEventColorMode(settings.calendarEventColorMode)
  const calendarTaskColorStyle = (task: CalendarTask) => {
    const color = getCalendarEventColor(task, calendarEventColorMode)
    return { borderLeftColor: color }
  }

  const calendarColorLegendItems = calendarEventColorMode === "priority"
    ? getTaskPriorityDefinitions(settings).map((priority) => ({
      id: priority.id,
      label: priority.label,
      color: getCalendarEventValueColor(priority.id, "priority"),
    }))
    : calendarEventColorMode === "status"
      ? getTaskStatusDefinitions(settings).map((status) => ({
        id: status.id,
        label: status.label,
        color: getCalendarEventValueColor(status.id, "status"),
      }))
      : [
        ...projects
          .slice()
          .sort((a, b) => a.title.localeCompare(b.title, "ru"))
          .map((project) => ({
            id: project.id,
            label: project.archived ? `${project.title} · архив` : project.title,
            color: getCalendarEventValueColor(project.id, "project"),
          })),
        { id: "__no-project__", label: "Без проекта", color: "#94a3b8" },
      ]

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
    const occurrences = expandTaskOccurrences(tasks, firstDay, lastDay).map(({ task, isVirtual, seriesId, occurrenceDate }) => ({
      ...task, occurrenceDate,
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
        ...occurrence.task, occurrenceDate: occurrence.occurrenceDate,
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
    if (filterDirectionId && !calendarTaskMatchesDirection(task, filterDirectionId, projects)) return false
    if (filterPriority && task.priority !== filterPriority) return false
    if (filterStatus && task.status !== filterStatus) return false
    if (filterTag && !task.tags?.includes(filterTag)) return false
    return true
  }), [visibleTasks, normalizedSearch, filterProjectId, filterDirectionId, projects, filterPriority, filterStatus, filterTag])

  useEffect(() => {
    const pendingFocus = pendingCalendarChipFocusRef.current
    if (!pendingFocus) return
    const frame = window.requestAnimationFrame(() => {
      const target = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-calendar-task-id]"))
        .find((button) =>
          button.dataset.calendarTaskId === pendingFocus.taskId &&
          button.closest<HTMLElement>("[data-calendar-drop-day]")?.dataset.calendarDropDay === pendingFocus.day,
        )
      pendingCalendarChipFocusRef.current = null
      target?.focus()
    })
    return () => window.cancelAnimationFrame(frame)
  }, [tasks])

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

  const handleCalendarTaskKeyboardMove = (
    event: ReactKeyboardEvent<HTMLButtonElement>,
    task: CalendarTask,
    day: string,
  ) => {
    const targetDay = getCalendarKeyboardDayMoveTarget(
      day,
      event.key,
      event.ctrlKey,
      event.shiftKey,
      event.altKey,
      event.metaKey,
    )
    if (!targetDay) return
    event.preventDefault()
    event.stopPropagation()
    const taskId = task.virtualOccurrence ? materializeTaskOccurrence(task) : task.id
    if (!taskId) return
    pendingCalendarChipFocusRef.current = { taskId, day: targetDay }
    updateTask(taskId, getCalendarKeyboardTaskMovePatch(task, day, targetDay))
    if (view === "month") {
      const targetDate = parseISODate(targetDay)
      if (targetDate.getFullYear() !== cursor.year || targetDate.getMonth() !== cursor.month) {
        setCursor({ year: targetDate.getFullYear(), month: targetDate.getMonth() })
        setSelected(targetDay)
        setMonthFocusDay(targetDay)
      }
    }
    const targetLabel = format(parseISODate(targetDay), "d MMMM", { locale: ru })
    setCalendarKeyboardAnnouncement(
      `${task.title}: ${isCalendarTaskDueOnlyOnDay(task, day) ? "срок перенесён" : "перемещена"} на ${targetLabel}.`,
    )
  }

  const eventChipClass = (task: CalendarTask, kind: "scheduled" | "due") =>
    cn(
      "nexora-calendar-event-chip block w-full truncate rounded-md border px-1.5 py-1 text-left text-[11px] leading-tight transition hover:brightness-110 focus-visible:z-20",
      isDoneStatus(task.status, settings) && "opacity-55 line-through nexora-calendar-event-completed",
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
        data-calendar-task-id={task.id}
        draggable={canDragCalendarTask(task)}
onKeyDown={(event) => handleCalendarTaskKeyboardMove(event, task, day)}
        aria-keyshortcuts="Control+ArrowLeft Control+ArrowRight Meta+ArrowLeft Meta+ArrowRight"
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
        style={calendarTaskColorStyle(task)}
        title={`${task.title}${time ? ` · ${time}` : ""}${isDue ? " · срок" : ""}${task.virtualOccurrence ? " · повторение" : ""} · Ctrl/Cmd+←/→: переместить на день`}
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
  const selectSlot = (day: string, minutes: number | null, anchor?: { x: number; y: number }, trigger: HTMLElement | null = null, duration = 60) => {
    quickCreateTriggerRef.current = trigger
    setQuickDay(day)
    setSelectedSlot(minutes)
    setSelectedDuration(duration)
    setLastTimedSelection(minutes === null ? null : { start: minutes, duration })
    setDraft("")
    panelTriggerRef.current = null
    setPanel(null)
    if (anchor) setQuickAnchor(anchor)
    setShowComposer(true)
  }

  const closeComposer = (restoreFocus = true) => {
    const trigger = quickCreateTriggerRef.current
    quickCreateTriggerRef.current = null
    setShowComposer(false)
    setDraft("")
    if (restoreFocus) {
      window.requestAnimationFrame(() => {
        if (trigger?.isConnected && !(trigger instanceof HTMLButtonElement && trigger.disabled)) trigger.focus()
        else newTaskButtonRef.current?.focus()
      })
    }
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
      event.currentTarget.closest<HTMLElement>("[data-calendar-drop-minutes]") ?? event.currentTarget,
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

  const handleGridTaskDragStart = (
    event: DragEvent<HTMLButtonElement>,
    task: CalendarTask,
    rawStart: number,
    rawEnd: number,
  ) => {
    draggedTaskRef.current = task
    // Keep the grabbed point under the pointer when the event is dropped elsewhere.
    const blockTop = event.currentTarget.getBoundingClientRect().top
    const grabSteps = Math.max(0, Math.floor((event.clientY - blockTop) / gridSlotHeight))
    dragGrabMinutesRef.current = Math.min(
      grabSteps * snapMinutes,
      Math.max(0, rawEnd - rawStart - snapMinutes),
    )
    event.dataTransfer.setData("text/task-id", task.id)
    event.dataTransfer.effectAllowed = "move"
  }

  const handleGridTaskDragEnd = () => {
    draggedTaskRef.current = null
    dragGrabMinutesRef.current = 0
  }

  const handleGridTaskClick = (event: ReactMouseEvent<HTMLButtonElement>, task: CalendarTask) => {
    if (handleTouchTaskClick(event)) return
    event.stopPropagation()
    onEventClick(task)
  }

  const handleGridTaskKeyboardResize = (
    task: CalendarTask,
    day: string,
    start: number,
    end: number,
  ) => {
    const taskId = task.virtualOccurrence ? materializeTaskOccurrence(task) : task.id
    if (!taskId) return false
    updateTask(taskId, getCalendarResizePatch(task, day, start, end))
    return true
  }
  const handleGridTaskKeyboardMove = (task: CalendarTask, day: string, start: number) => {
    const taskId = task.virtualOccurrence ? materializeTaskOccurrence(task) : task.id
    if (taskId) updateTask(taskId, getCalendarDropPatch(task, day, start))
    return taskId
  }

  const renderTimeGrid = (days: string[]) => (
    <CalendarTimeGrid
      days={days}
      slotStartHour={slotStartHour}
      slotEndHour={slotEndHour}
      snapMinutes={snapMinutes}
      gridSlotHeight={gridSlotHeight}
      nowMinutes={now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60}
      today={today}
      settings={settings}
      tasks={tasks}
      sessions={sessions}
      showTimeEntries={showTimeEntries}
      touchTaskDrag={touchTaskDrag}
      slotSelection={slotSelection}
      resizeDraft={resizeDraft}
      tasksForDay={tasksForDay}
      onAllDayDrop={handleAllDayDrop}
      onSelectSlot={selectSlot}
      onShowDay={openMonthDay}
      renderEventChip={renderEventChip}
      renderDailyMarkers={renderDailyMarkers}
      onBeginTimeSelection={beginTimeSelection}
      onUpdateTimeSelection={updateTimeSelection}
      onFinishTimeSelection={finishTimeSelection}
      onCancelTimeSelection={cancelTimeSelection}
      onSlotDrop={handleSlotDrop}
      onTaskPointerDownCapture={() => { suppressTouchClickRef.current = false }}
      onTaskDragStart={handleGridTaskDragStart}
      onTaskDragEnd={handleGridTaskDragEnd}
      onOpenContextMenu={openContextMenu}
      onSlotContextMenu={openSlotContextMenu}
      onTaskClick={handleGridTaskClick}
      onTaskKeyboardResize={handleGridTaskKeyboardResize}
      onTaskKeyboardMove={handleGridTaskKeyboardMove}
      renderTouchDragHandle={renderTouchDragHandle}
      onResizeStart={handleResizeStart}
      onResizeMove={handleResizeMove}
      onResizeEnd={handleResizeEnd}
      onResizeCancel={handleResizeCancel}
      onSessionClick={setTaskId}
    />
  )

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
    closeComposer(!openDetails)
    if (openDetails) setTaskId(id)
  }

  const handleCreateTask = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    createQuickTask(false)
  }

  const openNewFromButton = (preferredDay?: string) => {
    const rect = newTaskButtonRef.current?.getBoundingClientRect()
    const day = preferredDay ?? selected
    const { start, duration } = getCalendarQuickCreateRange(
      now.getHours() * 60 + now.getMinutes(),
      day === today,
      slotStartHour,
      slotEndHour,
      snapMinutes,
    )
    const anchor = rect ? { x: rect.right - 300, y: rect.bottom + 8 } : { x: 8, y: 64 }
    const activeElement = document.activeElement
    const trigger = activeElement instanceof HTMLElement && activeElement !== document.body
      ? activeElement
      : newTaskButtonRef.current
    selectSlot(day, start, anchor, trigger, duration)
  }

  const openContextMenu = (event: ReactMouseEvent<HTMLButtonElement>, task: CalendarTask) => {
    event.preventDefault()
    event.stopPropagation()
    ctxMenuTriggerRef.current = event.currentTarget
    setShowComposer(false)
    panelTriggerRef.current = null
    setPanel(null)
    setCtxMenu({ task, x: event.clientX, y: event.clientY })
  }

  const openSlotContextMenu = (event: ReactMouseEvent<HTMLElement>, day: string, minutes: number | null) => {
    if (event.defaultPrevented) return
    event.preventDefault()
    event.stopPropagation()
    setShowComposer(false)
    panelTriggerRef.current = null
    setPanel(null)
    ctxMenuTriggerRef.current = event.currentTarget
    setCtxMenu({ day, minutes, x: event.clientX, y: event.clientY })
  }

  const requestCalendarDelete = (task: CalendarTask) => {
    setCtxMenu(null)
    const seriesId = task.recurrenceSeriesId ?? task.recurrenceParentId ?? (task.recurrenceRule || task.repeat ? task.id : undefined)
    const date = task.occurrenceDate ?? task.recurrenceStartDate ?? task.scheduledDate ?? task.dueDate ?? dateTimeLocalDateKey(task.startAt, task.timezone)
    if (seriesId && date) setRecurrenceDelete({ task, seriesId, date })
    else if (!task.virtualOccurrence && window.confirm(`Переместить задачу «${task.title}» в корзину?`)) removeTask(task.id)
  }

  const duplicateCalendarTask = (task: CalendarTask) => {
    addTask({
      title: `${task.title} (копия)`,
      description: task.description,
      notes: task.notes,
      status: "planned",
      priority: task.priority,
      calendarColor: task.calendarColor,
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

  const openMonthDay = (day: string) => {
    setSelectedDate(day)
    setView("day")
    updateSettings({ calendarView: "day" })
  }

  const shiftMiniCalendarMonth = (direction: -1 | 1) => {
    const next = new Date(cursor.year, cursor.month + direction, 1)
    setCursor({ year: next.getFullYear(), month: next.getMonth() })
    if (view === "month") setMonthFocusDay(isoDate(next))
  }

  const handleMonthDayKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>, day: string) => {
    const monthTarget = getCalendarKeyboardMonthTarget(event.key, day, event.shiftKey)
    if (monthTarget) {
      event.preventDefault()
      setMonthFocusDay(monthTarget)
      const nextDate = parseISODate(monthTarget)
      setCursor({ year: nextDate.getFullYear(), month: nextDate.getMonth() })
      return
    }

    const offset = getCalendarKeyboardDayOffset(event.key, day, weekStartsOn)
    if (offset === null) return

    event.preventDefault()
    const targetDay = addDays(day, offset)
    setMonthFocusDay(targetDay)
    const nextDate = parseISODate(targetDay)
    setCursor({ year: nextDate.getFullYear(), month: nextDate.getMonth() })
  }

  // Keyboard: ← / → change period, T = today, N = new task. Ignored while typing or with modifiers.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return

      if (event.key === "Escape" && panel) {
        event.preventDefault()
        closeToolbarPanel(true)
        return
      }

      if (event.ctrlKey || event.metaKey || event.altKey) return
      const target = event.target as HTMLElement | null
      if (target && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))) return
      if (showComposer || ctxMenu || panel || recurrenceDelete) return
      if (event.key === "ArrowLeft") {
        event.preventDefault()
        shift(-1)
      } else if (event.key === "ArrowRight") {
        event.preventDefault()
        shift(1)
      } else if (event.key === "n" || event.key === "N" || event.key === "т" || event.key === "Т") {
        event.preventDefault()
        const monthDay = view === "month"
          ? target?.closest<HTMLElement>("[data-month-day]")?.dataset.monthDay
          : undefined
        openNewFromButton(monthDay)
      } else if (event.key === "t" || event.key === "T" || event.key === "е" || event.key === "Е") {
        event.preventDefault()
        goToday()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  })

  const quickCreateRange = selectedSlot === null
    ? null
    : getCalendarCreateRange(selectedSlot, selectedDuration)

  return (
    <div className="nexora-calendar-page mx-auto w-full max-w-none space-y-3 pb-6">
      <span className="sr-only" aria-live="polite" aria-atomic="true">{calendarKeyboardAnnouncement}</span>
      <div className="nexora-calendar-toolbar">
        <h1 className="nexora-calendar-page-title nexora-calendar-toolbar-title">Календарь</h1>
        <button ref={addToggleRef} type="button" className={cn("nexora-calendar-tool", calendarAddMode && "is-active")} aria-pressed={calendarAddMode} onClick={() => setCalendarAddMode((value) => !value)}>
          {calendarAddMode ? "Завершить добавление" : "Добавить задачи"}
        </button>
      </div>
      {calendarAddMode ? (
        <aside ref={addPanelRef} className="nexora-calendar-add-panel" aria-label="Невыполненные задачи для календаря">
          <div className="nexora-calendar-add-panel-title">Невыполненные задачи <span>{tasks.filter((task) => !task.archived && !task.deletedAt && !isDoneStatus(task.status, settings)).length}</span></div>
          <p className="nexora-calendar-add-hint">Перетащите задачу на нужный день или время</p>
          <div className="nexora-calendar-add-list">
            {tasks.filter((task) => !task.archived && !task.deletedAt && !isDoneStatus(task.status, settings)).map((task) => (
              <div key={task.id} className="nexora-calendar-add-task" draggable onDragStart={(event) => { draggedTaskRef.current = task as CalendarTask; event.dataTransfer.setData("text/task-id", task.id); event.dataTransfer.effectAllowed = "move" }}>
                <GripVertical size={13} /><span>{task.title}</span>
              </div>
            ))}
          </div>
        </aside>
      ) : null}

      <div className="nexora-calendar-period-bar">
        <div className="nexora-calendar-toolbar-actions">
          <div className="nexora-calendar-menu-wrap">
            <button
              type="button"
              className="nexora-calendar-tool"
              aria-expanded={panel === "filter"}
              aria-haspopup="dialog"
              aria-controls={panel === "filter" ? "nexora-calendar-filter-panel" : undefined}
              onClick={(event) => {
                if (panel === "filter") {
                  closeToolbarPanel()
                  return
                }
                panelTriggerRef.current = event.currentTarget
                setPanel("filter")
              }}
            >
              <Filter size={14} />
              Фильтр
              {filterProjectId || filterDirectionId || filterStatus || filterTag || filterPriority ? <span className="nexora-calendar-tool-dot" /> : null}
            </button>
            {panel === "filter" ? createPortal(
              <div ref={toolbarMenuRef} id="nexora-calendar-filter-panel" className="nexora-calendar-menu" role="dialog" aria-label="Фильтр">
                <label className="nexora-calendar-menu-row">
                  <span>Проект</span>
                  <select className="nexora-calendar-control" value={filterProjectId} onChange={(event) => updateSettings({ calendarFilterProjectId: event.target.value })}>
                    <option value="">Все проекты</option>
                    {projects.filter((project) => !project.archived).map((project) => (
                      <option key={project.id} value={project.id}>{project.title}</option>
                    ))}
                  </select>
                </label>
                <label className="nexora-calendar-menu-row">
                  <span>Направление</span>
                  <select className="nexora-calendar-control" value={filterDirectionId} onChange={(event) => updateSettings({ calendarFilterDirectionId: event.target.value })}>
                    <option value="">Все направления</option>
                    {[...directions].sort((a, b) => a.order - b.order).map((direction) => (
                      <option key={direction.id} value={direction.id}>{direction.title}</option>
                    ))}
                  </select>
                </label>
                <label className="nexora-calendar-menu-row">
                  <span>Статус</span>
                  <select className="nexora-calendar-control" value={filterStatus} onChange={(event) => updateSettings({ calendarFilterStatusId: event.target.value })}>
                    <option value="">Все статусы</option>
                    {statusDefinitions.map((status) => (
                      <option key={status.id} value={status.id}>{status.label}</option>
                    ))}
                  </select>
                </label>
                <label className="nexora-calendar-menu-row">
                  <span>Метка</span>
                  <select className="nexora-calendar-control" value={filterTag} onChange={(event) => updateSettings({ calendarFilterTag: event.target.value })}>
                    <option value="">Все метки</option>
                    {calendarTags.map((tag) => (
                      <option key={tag} value={tag}>{tag}</option>
                    ))}
                  </select>
                </label>
                <label className="nexora-calendar-menu-row">
                  <span>Приоритет</span>
                  <select className="nexora-calendar-control" value={filterPriority} onChange={(event) => updateSettings({ calendarFilterPriorityId: event.target.value })}>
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
                    updateSettings({
                      calendarFilterProjectId: "",
                      calendarFilterDirectionId: "",
                      calendarFilterStatusId: "",
                      calendarFilterTag: "",
                      calendarFilterPriorityId: "",
                    })
                  }}
                >
                  Сбросить фильтры
                </button>
              </div>,
              document.body,
            ) : null}
          </div>

          <div className="nexora-calendar-menu-wrap">
            <button
              type="button"
              className="nexora-calendar-tool"
              aria-expanded={panel === "properties"}
              aria-haspopup="dialog"
              aria-controls={panel === "properties" ? "nexora-calendar-properties-panel" : undefined}
              onClick={(event) => {
                if (panel === "properties") {
                  closeToolbarPanel()
                  return
                }
                panelTriggerRef.current = event.currentTarget
                setPanel("properties")
              }}
            >
              <SlidersHorizontal size={14} />
              Свойства
            </button>
            {panel === "properties" ? createPortal(
              <div ref={toolbarMenuRef} id="nexora-calendar-properties-panel" className="nexora-calendar-menu nexora-calendar-menu-wide" role="dialog" aria-label="Свойства календаря">
                <label className="nexora-calendar-menu-check">
                  <input type="checkbox" checked={showScheduled} onChange={(event) => updateSettings({ calendarShowScheduled: event.target.checked })} />
                  Запланировано
                </label>
                <label className="nexora-calendar-menu-check">
                  <input type="checkbox" checked={showDue} onChange={(event) => updateSettings({ calendarShowDue: event.target.checked })} />
                  Дедлайны
                </label>
                <label className="nexora-calendar-menu-check">
                  <input type="checkbox" checked={showTimeEntries} onChange={(event) => updateSettings({ calendarShowTimeEntries: event.target.checked })} />
                  Фактическое время
                </label>
                <label className="nexora-calendar-menu-check">
                  <input type="checkbox" checked={showWeekends} onChange={(event) => updateSettings({ calendarShowWeekends: event.target.checked })} />
                  Выходные
                </label>
                <label className="nexora-calendar-menu-row">
                  <span>Цвет событий</span>
                  <select
                    className="nexora-calendar-control"
                    value={calendarEventColorMode}
                    onChange={(event) => updateSettings({ calendarEventColorMode: event.target.value as CalendarEventColorMode })}
                  >
                    <option value="priority">По приоритету</option>
                    <option value="status">По статусу</option>
                    <option value="project">По проекту</option>
                  </select>
                </label>
                <div className="nexora-calendar-color-legend" role="group" aria-label="Обозначения цветов событий">
                  <p className="nexora-calendar-color-legend-title">
                    {calendarEventColorMode === "priority" ? "Приоритеты" : calendarEventColorMode === "status" ? "Статусы" : "Проекты"}
                  </p>
                  <div className="nexora-calendar-color-legend-items">
                    {calendarColorLegendItems.map((item) => (
                      <span key={item.id} className="nexora-calendar-color-legend-item">
                        <span
                          className="nexora-calendar-color-legend-dot"
                          style={{ backgroundColor: item.color }}
                          aria-hidden="true"
                        />
                        <span className="nexora-calendar-color-legend-label">{item.label}</span>
                      </span>
                    ))}
                  </div>
                </div>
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
                <div className="nexora-calendar-menu-row">
                  <span>Диапазон дня</span>
                  <strong className="tabular-nums">00:00 — 24:00</strong>
                </div>
                <label className="nexora-calendar-menu-row">
                  <span>Дней в режиме «{dayCount}Д»</span>
                  <select className="nexora-calendar-control" value={dayCount} onChange={(event) => changeDayCount(Number(event.target.value))}>
                    {Array.from({ length: 9 }, (_, i) => i + 2).map((count) => (
                      <option key={count} value={count}>{count}</option>
                    ))}
                  </select>
                </label>
              </div>,
              document.body,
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

          <button ref={newTaskButtonRef} type="button" className="nexora-calendar-tool nexora-calendar-new" onClick={() => openNewFromButton()} aria-keyshortcuts="N" title="Создать задачу (N)">
            <Plus size={14} />
            Новый
          </button>
        </div>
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
          <MiniCalendar
            cursor={cursor}
            days={miniMonthDays}
            activityByDate={miniCalendarActivity}
            dailyActivityByDate={calendarDailyActivity}
            selected={selected}
            today={today}
            weekStartsOn={weekStartsOn}
            onSelectDate={setSelectedDate}
            onShiftMonth={shiftMiniCalendarMonth}
            onCursorChange={setCursor}
          />
        </div>

        <p className="nexora-calendar-period-title">{title}</p>

        <div className="nexora-calendar-view-switch" role="group" aria-label="Вид календаря">
          {([
            ["year", "Год", "Год", "Год"],
            ["month", "Месяц", "Мес", "Месяц"],
            ["week", "Неделя", "Нед", "Неделя"],
            ["days", `${dayCount} дн.`, `${dayCount}д`, `Несколько дней: ${dayCount}`],
            ["day", "День", "День", "День"],
            ["list", "Список", "Спис", "Список"],
            ["agenda", "Повестка дня", "План", "Повестка дня"],
          ] as const).map(([id, label, compactLabel, accessibleLabel]) => (
            <button
              key={id}
              type="button"
              className="nexora-calendar-view-button"
              onClick={() => setCalendarView(id)}
              aria-pressed={view === id}
              aria-label={accessibleLabel}
              title={accessibleLabel}
            >
              <span className="nexora-calendar-view-label">{label}</span>
              <span className="nexora-calendar-view-short">{compactLabel}</span>
            </button>
          ))}
        </div>
      </div>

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
                  {CALENDAR_WEEKDAY_LABELS[weekStartsOn].map((label, index) => <span key={index}>{label}</span>)}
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
            <div className="nexora-calendar-month-weekdays grid grid-cols-7 border-b border-white/10 text-center text-[11px] font-medium text-white/45">
              {CALENDAR_WEEKDAY_LABELS[weekStartsOn].map((label) => <div key={label} className="py-2">{label}</div>)}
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
                      isToday && "nexora-calendar-month-cell-today",
                      isSelected && "nexora-calendar-month-cell-selected ring-1 ring-inset ring-accent/55",
                      touchTaskDrag?.active && touchTaskDrag.target?.day === day && "nexora-calendar-drop-target",
                    )}
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={handleDayDrop(day)}
                    title="Нажмите, чтобы добавить задачу"
                    onContextMenu={(event) => openSlotContextMenu(event, day, null)}
                    onClick={(event) => selectSlot(
                      day,
                      null,
                      { x: event.clientX, y: event.clientY },
                      event.currentTarget.querySelector<HTMLButtonElement>("[data-month-day]"),
                    )}
                  >
                    <div className="mb-1 flex items-center justify-between px-0.5">
                      <button
                        type="button"
                        data-month-day={day}
                        tabIndex={day === monthFocusDay ? 0 : -1}
                        aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown Home End PageUp PageDown Shift+PageUp Shift+PageDown Enter Space"
                        className={cn(
                          "nexora-calendar-month-date inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent p-0 text-xs text-inherit transition-colors hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                          isToday && "bg-accent font-semibold text-slate-950 hover:bg-accent",
                        )}
                        aria-label={`Открыть ${format(parseISODate(day), "EEEE, d MMMM yyyy", { locale: ru })}. Стрелки перемещают фокус по дням и неделям; Home и End — к границам недели; PageUp и PageDown — по месяцам, Shift+PageUp и Shift+PageDown — по годам.`}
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
                        <button
                          type="button"
                          className="nexora-calendar-month-more nexora-calendar-month-more-desktop px-1 text-[10px] text-white/40"
                          aria-label={`Показать все ${dayList.length} задач за ${format(parseISODate(day), "d MMMM", { locale: ru })}`}
                          title="Открыть все задачи этого дня"
                          onClick={(event) => { event.stopPropagation(); openMonthDay(day) }}
                        >
                          +{dayList.length - 4} ещё
                        </button>
                      ) : null}
                      {dayList.length > 2 ? (
                        <button
                          type="button"
                          className="nexora-calendar-month-more nexora-calendar-month-more-mobile px-1 text-[10px] text-white/40"
                          aria-label={`Показать все ${dayList.length} задач за ${format(parseISODate(day), "d MMMM", { locale: ru })}`}
                          title="Открыть все задачи этого дня"
                          onClick={(event) => { event.stopPropagation(); openMonthDay(day) }}
                        >
                          +{dayList.length - 2} ещё
                        </button>
                      ) : null}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        ) : null}

        {view === "week" ? (
          <div ref={calendarScrollRef} className="nexora-calendar-scroll nexora-calendar-scroll-timeline" role="region" aria-label="Календарь на неделю. Используйте горизонтальную прокрутку, чтобы увидеть остальные дни." tabIndex={0}>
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
                  data-calendar-day={day}
                  className={cn("nexora-calendar-day-link flex-col gap-1 py-1", day === today && "nexora-calendar-today-header")}
                  title="Открыть день"
                  aria-label={`${format(parseISODate(day), "EEEE, d MMMM", { locale: ru })}. ${calendarDailyActivity.get(day)?.habitsDue ?? 0} привычек по расписанию. ${calendarDailyActivity.get(day)?.hasJournalEntry ? "Есть запись дневника." : "Нет записи дневника."}`}
                  onClick={() => {
                    setSelectedDate(day)
                    setCalendarView("day")
                  }}
                >
                  <span className="block text-[11px] font-medium tabular-nums">
                    {formatTimelineDay(day)}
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
          <div ref={calendarScrollRef} className="nexora-calendar-scroll nexora-calendar-scroll-timeline" role="region" aria-label="Календарь на несколько дней. Используйте горизонтальную прокрутку, чтобы увидеть остальные дни." tabIndex={0}>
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
                  data-calendar-day={day}
                  className={cn("nexora-calendar-day-link flex-col gap-1 py-1", day === today && "nexora-calendar-today-header")}
                  title="Открыть день"
                  aria-label={`${format(parseISODate(day), "EEEE, d MMMM", { locale: ru })}. ${calendarDailyActivity.get(day)?.habitsDue ?? 0} привычек по расписанию. ${calendarDailyActivity.get(day)?.hasJournalEntry ? "Есть запись дневника." : "Нет записи дневника."}`}
                  onClick={() => {
                    setSelectedDate(day)
                    setCalendarView("day")
                  }}
                >
                  <span className="block text-[11px] font-medium tabular-nums">{formatTimelineDay(day)}</span>
                  {renderDailyMarkers(day, false)}
                </button>
              ))}
            </div>
            {renderTimeGrid(customDays)}
            </div>
          </div>
        ) : null}

        {view === "day" ? (
          <div ref={calendarScrollRef} className="nexora-calendar-scroll" role="region" aria-label="Календарь на выбранный день." tabIndex={0}>
            <div style={{ width: "max(100%, 13rem)" }}>
              <div className={cn("nexora-calendar-day-title flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-black/25 px-4 py-3 text-sm font-medium capitalize text-white/70", selected === today && "nexora-calendar-today-header")}>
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
                            data-calendar-task-id={task.id}
                            aria-keyshortcuts="Control+ArrowLeft Control+ArrowRight Meta+ArrowLeft Meta+ArrowRight"
                            title="Ctrl/Cmd+←/→: переместить на соседний день"
                            onKeyDown={(event) => handleCalendarTaskKeyboardMove(event, task, day)}
                            className={cn("nexora-calendar-agenda-task min-w-0 flex-1", isDoneStatus(task.status, settings) && "opacity-55 line-through", task.virtualOccurrence && "border-dashed")}
                            style={calendarTaskColorStyle(task)}
                            onPointerDownCapture={() => { suppressTouchClickRef.current = false }}
                            onContextMenu={(event) => openContextMenu(event, task)}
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
                              data-calendar-task-id={task.id}
                              aria-keyshortcuts="Control+ArrowLeft Control+ArrowRight Meta+ArrowLeft Meta+ArrowRight"
                              title="Ctrl/Cmd+←/→: переместить на соседний день"
                              onKeyDown={(event) => handleCalendarTaskKeyboardMove(event, task, day)}
                              className={cn("nexora-calendar-agenda-task min-w-0 flex-1", isCompleted && "opacity-55 line-through", (isDueOnly || task.virtualOccurrence) && "border-dashed")}
                              style={calendarTaskColorStyle(task)}
                              onPointerDownCapture={() => { suppressTouchClickRef.current = false }}
                              onContextMenu={(event) => openContextMenu(event, task)}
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
                                {range ? <CalendarTimeRange start={range.start} end={range.end} /> : isDueOnly ? "Дедлайн" : "Запланировано"}
                                {task.virtualOccurrence && (
                                  <span className={range ? "block" : undefined}>
                                    {range ? "Повтор " : " · повтор "}{task.occurrenceDate}
                                  </span>
                                )}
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
                            data-calendar-task-id={task.id}
                            aria-keyshortcuts="Control+ArrowLeft Control+ArrowRight Meta+ArrowLeft Meta+ArrowRight"
                            title="Ctrl/Cmd+←/→: переместить на соседний день"
                            onKeyDown={(event) => handleCalendarTaskKeyboardMove(event, task, day)}
                            className={cn(
                              "nexora-calendar-list-event flex w-full items-center gap-3 rounded-md border px-3 py-2 text-left text-sm transition hover:bg-white/[0.04]",
                              isDoneStatus(task.status, settings) && "opacity-55 line-through",
                              (isDue || task.virtualOccurrence) && "border-dashed",
                            )}
                            style={calendarTaskColorStyle(task)}
                            onPointerDownCapture={() => { suppressTouchClickRef.current = false }}
                            onContextMenu={(event) => openContextMenu(event, task)}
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
                            <span className="nexora-calendar-list-time flex w-20 shrink-0 items-center gap-1.5 text-xs tabular-nums text-white/55">
                              <Clock3 size={12} />
                              {time ?? (isDue ? "дедлайн" : "весь день")}
                            </span>
                            <span className="nexora-calendar-list-title min-w-0 flex-1 truncate">{task.title}</span>
                            <span className="nexora-calendar-list-priority shrink-0 text-[10px] text-white/45">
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

      {ctxMenu ? createPortal(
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
            ref={ctxMenuRef}
            className="nexora-calendar-ctx"
            role="menu"
            style={{
              left: ctxMenu.x,
              top: ctxMenu.y,
              maxHeight: "calc(100vh - 16px)",
              overflowY: "auto",
              overscrollBehavior: "contain",
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault()
                const trigger = ctxMenuTriggerRef.current
                setCtxMenu(null)
                window.requestAnimationFrame(() => {
                  if (trigger?.isConnected) trigger.focus()
                })
                return
              }

              const items = Array.from(
                event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)'),
              )
              if (items.length === 0) return

              const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement)
              let nextIndex: number | null = null
              if (event.key === "ArrowDown") nextIndex = (currentIndex + 1) % items.length
              if (event.key === "ArrowUp") nextIndex = (currentIndex <= 0 ? items.length : currentIndex) - 1
              if (event.key === "Home") nextIndex = 0
              if (event.key === "End") nextIndex = items.length - 1

              if (nextIndex !== null) {
                event.preventDefault()
                items[nextIndex]?.focus()
              }
            }}
          >
            {ctxMenu.task ? (() => {
              const task = ctxMenu.task
              return <>
                <p className="nexora-calendar-ctx-title">{task.title}</p>
                <button type="button" role="menuitem" autoFocus onClick={() => { onEventClick(task); setCtxMenu(null) }}>Открыть</button>
                {doneStatusId && !isDoneStatus(task.status, settings) ? <button type="button" role="menuitem" onClick={() => { completeAgendaTask(task); setCtxMenu(null) }}>Завершить</button> : null}
                {!activeTimer ? <button type="button" role="menuitem" onClick={() => { startAgendaTimer(task); setCtxMenu(null) }}>Запустить таймер</button> : null}
                <button type="button" role="menuitem" onClick={() => { setCopiedTask(task); setCtxMenu(null) }}>Копировать</button>
                <button type="button" role="menuitem" onClick={() => { duplicateCalendarTask(task); setCtxMenu(null) }}>Дублировать</button>
                <button type="button" role="menuitem" className="is-danger" onClick={() => requestCalendarDelete(task)}>Удалить</button>
              </>
            })() : (() => {
              const {day, minutes, x, y} = ctxMenu
              return <>
                <p className="nexora-calendar-ctx-title">{formatTimelineDay(day)} · {minutes === null ? "Весь день" : localTimeLabel(minutes)}</p>
                <button type="button" role="menuitem" autoFocus onClick={() => { setCtxMenu(null); selectSlot(day, minutes, {x,y}, ctxMenuTriggerRef.current) }}>Создать задачу</button>
                <button type="button" role="menuitem" disabled={!copiedTask} onClick={() => { if (copiedTask) addTask(getCalendarPasteTask(copiedTask, day, minutes)); setCtxMenu(null) }}>Вставить задачу</button>
              </>
            })()}
          </div>
        </>, document.body
      ) : null}

      {recurrenceDelete ? createPortal(<>
        <div className="nexora-quick-backdrop" onPointerDown={() => setRecurrenceDelete(null)} />
        <div className="nexora-calendar-ctx nexora-calendar-delete-scope" role="dialog" aria-modal="true" aria-label="Удалить повторяющуюся задачу" onKeyDown={(event) => { if (event.key === "Escape") setRecurrenceDelete(null) }}>
          <p className="nexora-calendar-ctx-title">Удалить «{recurrenceDelete.task.title}»?</p>
          <button type="button" autoFocus onClick={() => { deleteCalendarRecurrence(recurrenceDelete.seriesId, recurrenceDelete.date, "single"); setRecurrenceDelete(null) }}>Только эту задачу</button>
          <button type="button" className="is-danger" onClick={() => { deleteCalendarRecurrence(recurrenceDelete.seriesId, recurrenceDelete.date, "future"); setRecurrenceDelete(null) }}>Эту и все последующие</button>
          <button type="button" onClick={() => setRecurrenceDelete(null)}>Отмена</button>
        </div>
      </>, document.body) : null}

      {showComposer ? (
        <>
          <div className="nexora-quick-backdrop" onPointerDown={() => closeComposer()} />
          <form
            className="nexora-quick"
            style={{ left: "50%", top: "50%", transform: "translate(-50%, -50%)" }}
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
              <button type="button" className="nexora-quick-close" aria-label="Закрыть" onClick={() => closeComposer()}>×</button>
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
                      const start = h * 60 + m
                      setSelectedSlot(start)
                      setLastTimedSelection({ start, duration: selectedDuration })
                    }}
                  />
                  <span>—</span>
                  {quickCreateRange?.end === 24 * 60 ? (
                    <button
                      type="button"
                      className="nexora-calendar-control nexora-quick-midnight"
                      aria-label="Конец в полночь, 24:00. Нажмите, чтобы сдвинуть конец раньше."
                      title="Задача заканчивается в полночь. Нажмите, чтобы изменить время."
                      disabled={quickCreateRange.start >= 24 * 60 - 15}
                      onClick={() => {
                        const duration = Math.max(15, selectedDuration - 15)
                        setSelectedDuration(duration)
                        setLastTimedSelection({ start: selectedSlot, duration })
                      }}
                    >
                      24:00
                    </button>
                  ) : (
                    <input
                      type="time"
                      step={900}
                      className="nexora-calendar-control"
                      aria-label="Конец"
                      value={localTimeLabel(quickCreateRange?.end ?? selectedSlot + selectedDuration)}
                      onChange={(event) => {
                        const [h, m] = event.target.value.split(":").map(Number)
                        if (Number.isNaN(h) || Number.isNaN(m)) return
                        const duration = Math.max(15, h * 60 + m - selectedSlot)
                        setSelectedDuration(duration)
                        setLastTimedSelection({ start: selectedSlot, duration })
                      }}
                    />
                  )}
                </>
              )}
              <button
                type="button"
                className="nexora-quick-toggle"
                onClick={() => {
                  if (selectedSlot === null) {
                    const restored = lastTimedSelection ?? getCalendarQuickCreateRange(
                      now.getHours() * 60 + now.getMinutes(),
                      quickDay === today,
                      slotStartHour,
                      slotEndHour,
                      snapMinutes,
                    )
                    setSelectedSlot(restored.start)
                    setSelectedDuration(restored.duration)
                    setLastTimedSelection(restored)
                  } else {
                    const current = { start: selectedSlot, duration: selectedDuration }
                    setLastTimedSelection(current)
                    setSelectedSlot(null)
                  }
                }}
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
