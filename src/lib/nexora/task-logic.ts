import type { RecurrenceRule, Task } from "./types"
import { dateTimeLocalDateKey, shiftDateTimeByCalendarDays } from "./dates.ts"
import { getNextRecurrenceOccurrence, getRecurrenceOccurrences } from "./recurrence.ts"

export interface DependencyState {
  blockedBy: Task[]
  missingDependencyIds: string[]
  isBlocked: boolean
}

export function getTaskChildren(tasks: Task[], taskId: string): Task[] {
  return tasks.filter((task) => task.parentId === taskId && !task.deletedAt)
}

export function getDependencyState(task: Task, tasks: Task[]): DependencyState {
  const byId = new Map(tasks.map((item) => [item.id, item]))
  const dependencyIds = task.dependsOn ?? []
  const blockedBy = dependencyIds
    .map((id) => byId.get(id))
    .filter((item): item is Task => Boolean(item && item.status !== "done" && !item.deletedAt))
  const missingDependencyIds = dependencyIds.filter((id) => !byId.has(id) || Boolean(byId.get(id)?.deletedAt))
  return {
    blockedBy,
    missingDependencyIds,
    isBlocked: blockedBy.length > 0 || missingDependencyIds.length > 0,
  }
}

export function canSetTaskParent(tasks: Task[], taskId: string, parentId?: string): boolean {
  if (!parentId) return true
  if (parentId === taskId || !tasks.some((task) => task.id === parentId && !task.deletedAt && !task.archived)) return false

  const visited = new Set([taskId])
  let cursor: string | undefined = parentId
  while (cursor) {
    if (visited.has(cursor)) return false
    visited.add(cursor)
    cursor = tasks.find((task) => task.id === cursor)?.parentId
  }
  return true
}

export function canAddTaskDependency(tasks: Task[], taskId: string, dependencyId: string): boolean {
  if (taskId === dependencyId || !tasks.some((task) => task.id === dependencyId && !task.deletedAt && !task.archived)) {
    return false
  }

  const byId = new Map(tasks.map((task) => [task.id, task]))
  const stack = [dependencyId]
  const visited = new Set<string>()

  while (stack.length > 0) {
    const currentId = stack.pop()!
    if (currentId === taskId) return false
    if (visited.has(currentId)) continue
    visited.add(currentId)
    stack.push(...(byId.get(currentId)?.dependsOn ?? []))
  }

  return true
}

function shiftCalendarDays(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number)
  const value = new Date(Date.UTC(year, month - 1, day + days, 12))
  return value.toISOString().slice(0, 10)
}

export function buildNextTaskOccurrence(task: Task, now: string): Omit<Task, "id"> | null {
  const rule: RecurrenceRule | undefined = task.recurrenceRule ?? (
    task.repeat ? { frequency: task.repeat, interval: 1 } : undefined
  )
  if (!rule) return null
  if (rule.count != null && (task.occurrenceNumber ?? 1) >= rule.count) return null

  const baseDate = task.recurrenceStartDate ?? task.occurrenceDate ?? task.scheduledDate ?? task.dueDate ?? dateTimeLocalDateKey(task.startAt, task.timezone) ?? now.slice(0, 10)
  const currentOccurrenceDate = task.occurrenceDate ?? baseDate
  const nextOccurrence = getNextRecurrenceOccurrence(
    rule,
    baseDate,
    currentOccurrenceDate,
    task.skippedOccurrences ?? [],
  )
  if (!nextOccurrence) return null

  const dayOffset = Math.round(
    (new Date(nextOccurrence.date + "T12:00:00.000Z").getTime() -
      new Date(baseDate + "T12:00:00.000Z").getTime()) / 86400000
  )
  const scheduledAnchor = task.recurrenceStartScheduledDate ?? task.scheduledDate
  const dueAnchor = task.recurrenceStartDueDate ?? task.dueDate
  const startAtAnchor = task.recurrenceStartStartAt ?? task.startAt
  const endAtAnchor = task.recurrenceStartEndAt ?? task.endAt

  return {
    ...task,
    createdAt: now,
    updatedAt: now,
    archived: false,
    archivedAt: undefined,
    deletedAt: undefined,
    completedAt: undefined,
    status: "planned",
    scheduledDate: scheduledAnchor ? shiftCalendarDays(scheduledAnchor, dayOffset) : undefined,
    dueDate: dueAnchor ? shiftCalendarDays(dueAnchor, dayOffset) : undefined,
    startAt: shiftDateTimeByCalendarDays(startAtAnchor, dayOffset, task.timezone),
    endAt: shiftDateTimeByCalendarDays(endAtAnchor, dayOffset, task.timezone),
    recurrenceStartStartAt: startAtAnchor,
    recurrenceStartEndAt: endAtAnchor,
    occurrenceDate: nextOccurrence.date,
    occurrenceNumber: nextOccurrence.number,
    recurrenceStartDate: baseDate,
    recurrenceStartScheduledDate: scheduledAnchor,
    recurrenceStartDueDate: dueAnchor,
    recurrenceParentId: task.recurrenceParentId ?? task.id,
    parentId: task.parentId,
    dependsOn: [...(task.dependsOn ?? [])],
    skippedOccurrences: [...(task.skippedOccurrences ?? [])],
    history: [{ at: now, change: "Создано следующее повторение" }],
  }
}

export function updateRecurrenceSeriesTasks(
  tasks: Task[],
  taskId: string,
  rule: RecurrenceRule | undefined,
  now: string
): { tasks: Task[]; updatedCount: number } {
  const current = tasks.find((task) => task.id === taskId)
  if (!current || current.deletedAt || current.archived) return { tasks, updatedCount: 0 }

  const seriesId = current.recurrenceParentId ?? current.id
  let updatedCount = 0
  const nextTasks = tasks.map((task) => {
    const belongsToSeries = task.id === seriesId || task.recurrenceParentId === seriesId
    const isEditableOccurrence =
      task.id === seriesId ||
      (task.recurrenceOverride !== true &&
        task.status !== "done" &&
        task.status !== "cancelled" &&
        !task.archived &&
        !task.deletedAt)
    if (!belongsToSeries || !isEditableOccurrence) return task

    updatedCount += 1
    return {
      ...task,
      recurrenceRule: rule
        ? {
            ...rule,
            ...(rule.weekdays ? { weekdays: [...rule.weekdays] } : {}),
            ...(rule.byDay ? { byDay: rule.byDay.map((item) => ({ ...item })) } : {}),
            ...(rule.byMonthDay ? { byMonthDay: [...rule.byMonthDay] } : {}),
            ...(rule.byMonth ? { byMonth: [...rule.byMonth] } : {}),
            ...(rule.excludeDates ? { excludeDates: [...rule.excludeDates] } : {}),
          }
        : undefined,
      repeat: rule?.frequency === "daily" || rule?.frequency === "weekly" ? rule.frequency : undefined,
      updatedAt: now,
      history: [
        ...(task.history ?? []),
        { at: now, change: "Правило повторения обновлено для всей серии" },
      ].slice(-100),
    }
  })

  return { tasks: nextTasks, updatedCount }
}


/** Create a persisted, independently editable copy of one virtual series occurrence. */
export function buildMaterializedTaskOccurrence(
  occurrence: Task & { virtualOccurrence?: boolean; recurrenceSeriesId?: string },
  id: string,
  now: string,
): Task | null {
  if (!occurrence.recurrenceParentId || !occurrence.occurrenceDate || !id.trim()) return null
  const persistedOccurrence = { ...occurrence }
  delete persistedOccurrence.virtualOccurrence
  delete persistedOccurrence.recurrenceSeriesId
  return {
    ...persistedOccurrence,
    id,
    createdAt: now,
    updatedAt: now,
    archived: false,
    archivedAt: undefined,
    deletedAt: undefined,
    completedAt: undefined,
    recurrenceOverride: true,
    repeat: undefined,
    recurrenceRule: undefined,
    skippedOccurrences: undefined,
    history: [
      ...(occurrence.history ?? []),
      { at: now, change: "Экземпляр повторения отделён от серии" },
    ].slice(-100),
  }
}

/** Exclude a single virtual date without cancelling or editing the recurrence series. */
export function skipRecurrenceOccurrenceTask(
  tasks: Task[],
  seriesId: string,
  occurrenceDate: string,
  now: string,
): { tasks: Task[]; updatedCount: number } {
  const root = tasks.find((task) => task.id === seriesId)
  if (!root || root.deletedAt || root.archived) return { tasks, updatedCount: 0 }
  const rule = root.recurrenceRule ?? (
    root.repeat ? { frequency: root.repeat, interval: 1 } : undefined
  )
  const startDate = root.recurrenceStartDate ?? root.occurrenceDate ?? root.scheduledDate ?? root.dueDate ?? dateTimeLocalDateKey(root.startAt, root.timezone)
  if (!rule || !startDate) return { tasks, updatedCount: 0 }

  const exists = getRecurrenceOccurrences(
    rule,
    startDate,
    occurrenceDate,
    occurrenceDate,
    root.skippedOccurrences ?? [],
    1,
  ).some((item) => item.date === occurrenceDate)
  if (!exists) return { tasks, updatedCount: 0 }

  const skippedOccurrences = [...new Set([...(root.skippedOccurrences ?? []), occurrenceDate])].sort()
  if (skippedOccurrences.length === (root.skippedOccurrences ?? []).length) {
    return { tasks, updatedCount: 0 }
  }
  const nextRoot: Task = {
    ...root,
    skippedOccurrences,
    updatedAt: now,
    history: [
      ...(root.history ?? []),
      { at: now, change: `Повторение ${occurrenceDate} пропущено отдельно` },
    ].slice(-100),
  }
  return {
    tasks: tasks.map((task) => task.id === seriesId ? nextRoot : task),
    updatedCount: 1,
  }
}

/** Delete one occurrence or stop a series at the selected occurrence (inclusive).
 * Past materialized instances and their completion history remain intact. */
export function deleteCalendarRecurrenceTasks(
  tasks: Task[], seriesId: string, occurrenceDate: string, scope: "single" | "future", now: string,
): { tasks: Task[]; updatedCount: number } {
  const root = tasks.find((task) => task.id === seriesId && !task.deletedAt && !task.archived)
  const rule = root?.recurrenceRule ?? (root?.repeat ? { frequency: root.repeat, interval: 1 } : undefined)
  const start = root?.recurrenceStartDate ?? root?.occurrenceDate ?? root?.scheduledDate ?? root?.dueDate ?? dateTimeLocalDateKey(root?.startAt, root?.timezone)
  if (!root || !rule || !start || !/^\d{4}-\d{2}-\d{2}$/.test(occurrenceDate) || occurrenceDate < start) return { tasks, updatedCount: 0 }
  const ownDate = (task: Task) => task.occurrenceDate ?? (task.id === seriesId ? start : undefined)
  const belongs = (task: Task) => task.id === seriesId || task.recurrenceParentId === seriesId
  const existing = tasks.some((task) => belongs(task) && ownDate(task) === occurrenceDate && !task.deletedAt && !task.archived)
  const occurs = getRecurrenceOccurrences(rule, start, occurrenceDate, occurrenceDate, root.skippedOccurrences ?? []).length > 0
  if (!existing && !occurs) return { tasks, updatedCount: 0 }
  const previousDate = shiftCalendarDays(occurrenceDate, -1)
  const skipped = [...new Set([...(root.skippedOccurrences ?? []), occurrenceDate])].sort()
  let nextRule = rule
  if (scope === "future") {
    // COUNT and UNTIL cannot coexist in exported RRULEs. Retain the old
    // count's last eligible date if it ends earlier than the new cutoff.
    const prior = rule.count == null ? [] : getRecurrenceOccurrences(rule, start, start, previousDate)
    const until = [previousDate, rule.until, rule.count == null ? undefined : prior.at(-1)?.date].filter((value): value is string => Boolean(value)).sort()[0]
    const {count: _count, ...rest} = rule
    nextRule = { ...rest, until }
  }
  let updatedCount = 0
  const updated = tasks.map((task) => {
    if (!belongs(task) || task.deletedAt || task.archived) return task
    const date = ownDate(task)
    const affected = date !== undefined && (scope === "single" ? date === occurrenceDate : date >= occurrenceDate)
    const deletePhysical = affected && (task.id !== seriesId || scope === "future" && occurrenceDate === start)
    const keepsRule = task.id === seriesId || task.recurrenceOverride !== true && (task.recurrenceRule || task.repeat)
    if (!keepsRule && !deletePhysical) return task
    updatedCount += 1
    return {
      ...task,
      ...(keepsRule ? {recurrenceRule: nextRule, skippedOccurrences: [...new Set([...(task.skippedOccurrences ?? []), ...skipped])].sort()} : {}),
      ...(deletePhysical ? {deletedAt: now} : {}),
      updatedAt: now,
      history: [...(task.history ?? []), {at: now, change: scope === "single" ? `Удалено повторение ${occurrenceDate}` : `Повторения прекращены с ${occurrenceDate}`}].slice(-100),
    }
  })
  return { tasks: updated, updatedCount }
}
