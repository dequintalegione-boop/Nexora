import type { Priority, Task, TaskStatus } from "./types"

/** Versioned standalone template pack for export/import. */
export const TASK_TEMPLATE_PACK_VERSION = 1

export type TaskTemplate = {
  id: string
  name: string
  title: string
  description?: string
  /** Optional grouping label, e.g. "Работа", "Личное". */
  category?: string
  priority: Priority
  /** Default status when creating from template (defaults to inbox). */
  status?: TaskStatus
  estimatedMinutes?: number
  projectId?: string
  projectIds?: string[]
  recurrenceRule?: Task["recurrenceRule"]
  tags?: string[]
  contexts?: string[]
  links?: NonNullable<Task["links"]>
  notes?: string
  /**
   * Relative due date: days from the creation day (0 = today, 7 = in a week).
   * Absolute dates are intentionally not stored so templates stay reusable.
   */
  dueOffsetDays?: number
  /** Relative scheduled/plan date from the creation day. */
  scheduledOffsetDays?: number
  updatedAt?: string
}

export type TaskTemplateDraft = Omit<TaskTemplate, "id">

export type TaskTemplatePack = {
  format: "nexora-task-templates"
  version: number
  exportedAt: string
  templates: TaskTemplate[]
}

export type TaskTemplateImportResult = {
  ok: boolean
  imported: TaskTemplate[]
  errors: string[]
  warnings: string[]
}

function addDaysISO(base: string, days: number): string {
  const [y, m, d] = base.split("-").map(Number)
  const date = new Date(Date.UTC(y!, (m ?? 1) - 1, d ?? 1))
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

function localDateISO(date = new Date()): string {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-")
}

function cloneRecurrence(rule: Task["recurrenceRule"] | undefined): Task["recurrenceRule"] | undefined {
  if (!rule) return undefined
  const cloned: NonNullable<Task["recurrenceRule"]> = {
    frequency: rule.frequency,
    interval: rule.interval,
  }
  if (rule.weekdays) cloned.weekdays = [...rule.weekdays]
  if (rule.byDay) cloned.byDay = rule.byDay.map((item) => ({ ...item }))
  if (rule.byMonthDay) cloned.byMonthDay = [...rule.byMonthDay]
  if (rule.byMonth) cloned.byMonth = [...rule.byMonth]
  if (rule.excludeDates) cloned.excludeDates = [...rule.excludeDates]
  if (rule.weekStart !== undefined) cloned.weekStart = rule.weekStart
  if (rule.count !== undefined) cloned.count = rule.count
  if (rule.until !== undefined) cloned.until = rule.until
  return cloned
}

export function createTaskTemplateFromTask(
  task: Task,
  name: string,
  options?: { category?: string; dueOffsetDays?: number; scheduledOffsetDays?: number },
): TaskTemplateDraft {
  return {
    name: name.trim(),
    title: task.title,
    description: task.description,
    category: options?.category?.trim() || undefined,
    priority: task.priority,
    status: task.status === "done" || task.status === "cancelled" ? "inbox" : task.status,
    estimatedMinutes: task.estimatedMinutes,
    projectId: task.projectId,
    projectIds: [...(task.projectIds ?? (task.projectId ? [task.projectId] : []))],
    recurrenceRule: cloneRecurrence(task.recurrenceRule),
    tags: [...(task.tags ?? [])],
    contexts: [...(task.contexts ?? [])],
    links: (task.links ?? []).map((link) => ({ ...link })),
    notes: task.notes,
    dueOffsetDays: options?.dueOffsetDays,
    scheduledOffsetDays: options?.scheduledOffsetDays,
    updatedAt: new Date().toISOString(),
  }
}

export function buildTaskInputFromTemplate(
  template: TaskTemplate,
  options?: { today?: string },
): Partial<Task> & { title: string } {
  const today = options?.today ?? localDateISO()
  const dueDate =
    typeof template.dueOffsetDays === "number" && Number.isFinite(template.dueOffsetDays)
      ? addDaysISO(today, Math.trunc(template.dueOffsetDays))
      : undefined
  const scheduledDate =
    typeof template.scheduledOffsetDays === "number" && Number.isFinite(template.scheduledOffsetDays)
      ? addDaysISO(today, Math.trunc(template.scheduledOffsetDays))
      : undefined

  return {
    title: template.title,
    description: template.description,
    priority: template.priority,
    status: template.status ?? "inbox",
    estimatedMinutes: template.estimatedMinutes,
    projectId: template.projectId,
    projectIds: [...(template.projectIds ?? (template.projectId ? [template.projectId] : []))],
    recurrenceRule: cloneRecurrence(template.recurrenceRule),
    tags: [...(template.tags ?? [])],
    contexts: [...(template.contexts ?? [])],
    links: (template.links ?? []).map((link) => ({ ...link })),
    notes: template.notes,
    dueDate,
    scheduledDate,
  }
}

export function listTemplateCategories(templates: TaskTemplate[]): string[] {
  const set = new Set<string>()
  for (const template of templates) {
    const category = template.category?.trim()
    if (category) set.add(category)
  }
  return [...set].sort((a, b) => a.localeCompare(b, "ru"))
}

export function filterTemplatesByCategory(
  templates: TaskTemplate[],
  category: string | "all",
): TaskTemplate[] {
  if (!category || category === "all") return templates
  if (category === "__none__") {
    return templates.filter((template) => !template.category?.trim())
  }
  return templates.filter((template) => (template.category?.trim() || "") === category)
}

export function exportTaskTemplatePack(templates: TaskTemplate[]): TaskTemplatePack {
  return {
    format: "nexora-task-templates",
    version: TASK_TEMPLATE_PACK_VERSION,
    exportedAt: new Date().toISOString(),
    templates: templates.map((template) => ({
      ...template,
      tags: [...(template.tags ?? [])],
      contexts: [...(template.contexts ?? [])],
      projectIds: [...(template.projectIds ?? [])],
      links: (template.links ?? []).map((link) => ({ ...link })),
      recurrenceRule: cloneRecurrence(template.recurrenceRule),
    })),
  }
}

export function parseTaskTemplatePack(raw: unknown): TaskTemplateImportResult {
  const errors: string[] = []
  const warnings: string[] = []
  if (!raw || typeof raw !== "object") {
    return { ok: false, imported: [], errors: ["Файл не является JSON-объектом."], warnings }
  }
  const data = raw as Record<string, unknown>
  if (data.format !== "nexora-task-templates") {
    errors.push('Ожидался format: "nexora-task-templates".')
  }
  if (typeof data.version !== "number" || !Number.isFinite(data.version)) {
    errors.push("Отсутствует или некорректен version.")
  } else if (data.version > TASK_TEMPLATE_PACK_VERSION) {
    errors.push(`Версия пакета ${data.version} новее поддерживаемой ${TASK_TEMPLATE_PACK_VERSION}.`)
  } else if (data.version < 1) {
    errors.push("Некорректная версия пакета.")
  }
  if (!Array.isArray(data.templates)) {
    errors.push("Поле templates должно быть массивом.")
  }
  if (errors.length > 0) {
    return { ok: false, imported: [], errors, warnings }
  }

  const imported: TaskTemplate[] = []
  const seenIds = new Set<string>()
  for (let index = 0; index < (data.templates as unknown[]).length; index++) {
    const item = (data.templates as unknown[])[index]
    if (!item || typeof item !== "object") {
      warnings.push(`Строка ${index + 1}: пропущена (не объект).`)
      continue
    }
    const row = item as Record<string, unknown>
    const name = typeof row.name === "string" ? row.name.trim() : ""
    const title = typeof row.title === "string" ? row.title.trim() : ""
    if (!name || !title) {
      warnings.push(`Строка ${index + 1}: нужны name и title.`)
      continue
    }
    let id = typeof row.id === "string" && row.id.trim() ? row.id.trim() : `template_import_${index}`
    if (seenIds.has(id)) {
      id = `${id}_${index}`
      warnings.push(`Строка ${index + 1}: дублирующийся id, переименован в ${id}.`)
    }
    seenIds.add(id)
    imported.push({
      id,
      name,
      title,
      description: typeof row.description === "string" ? row.description : undefined,
      category: typeof row.category === "string" && row.category.trim() ? row.category.trim() : undefined,
      priority: (typeof row.priority === "string" ? row.priority : "none") as Priority,
      status: typeof row.status === "string" ? (row.status as TaskStatus) : undefined,
      estimatedMinutes:
        typeof row.estimatedMinutes === "number" && Number.isFinite(row.estimatedMinutes)
          ? Math.max(0, Math.round(row.estimatedMinutes))
          : undefined,
      projectId: typeof row.projectId === "string" ? row.projectId : undefined,
      projectIds: Array.isArray(row.projectIds)
        ? row.projectIds.filter((value): value is string => typeof value === "string")
        : undefined,
      recurrenceRule:
        row.recurrenceRule && typeof row.recurrenceRule === "object"
          ? (row.recurrenceRule as Task["recurrenceRule"])
          : undefined,
      tags: Array.isArray(row.tags) ? row.tags.filter((value): value is string => typeof value === "string") : undefined,
      contexts: Array.isArray(row.contexts)
        ? row.contexts.filter((value): value is string => typeof value === "string")
        : undefined,
      links: Array.isArray(row.links)
        ? row.links
            .filter((link): link is { id: string; title: string; url: string } => {
              if (!link || typeof link !== "object") return false
              const item = link as Record<string, unknown>
              return typeof item.id === "string" && typeof item.title === "string" && typeof item.url === "string"
            })
            .map((link) => ({ ...link }))
        : undefined,
      notes: typeof row.notes === "string" ? row.notes : undefined,
      dueOffsetDays:
        typeof row.dueOffsetDays === "number" && Number.isFinite(row.dueOffsetDays)
          ? Math.trunc(row.dueOffsetDays)
          : undefined,
      scheduledOffsetDays:
        typeof row.scheduledOffsetDays === "number" && Number.isFinite(row.scheduledOffsetDays)
          ? Math.trunc(row.scheduledOffsetDays)
          : undefined,
      updatedAt: typeof row.updatedAt === "string" ? row.updatedAt : undefined,
    })
  }

  if (imported.length === 0) {
    return { ok: false, imported: [], errors: ["В пакете нет корректных шаблонов."], warnings }
  }
  return { ok: true, imported, errors: [], warnings }
}

export function mergeImportedTemplates(
  existing: TaskTemplate[],
  incoming: TaskTemplate[],
  mode: "skip" | "replace" | "rename" = "skip",
): TaskTemplate[] {
  const byId = new Map(existing.map((template) => [template.id, template]))
  const result = [...existing]
  for (const template of incoming) {
    if (!byId.has(template.id)) {
      result.push(template)
      byId.set(template.id, template)
      continue
    }
    if (mode === "skip") continue
    if (mode === "replace") {
      const index = result.findIndex((item) => item.id === template.id)
      if (index >= 0) result[index] = template
      byId.set(template.id, template)
      continue
    }
    // rename
    let nextId = `${template.id}_imported`
    let n = 1
    while (byId.has(nextId)) {
      nextId = `${template.id}_imported_${n}`
      n += 1
    }
    const renamed = { ...template, id: nextId }
    result.push(renamed)
    byId.set(nextId, renamed)
  }
  return result
}
