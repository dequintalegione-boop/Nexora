/**
 * Project helpers (PRODUCT_SPECIFICATION §8.2 inactive projects).
 * Never auto-archive or delete — only surface suggestions for the user.
 */
import type { Project, Task } from "./types"

function addDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.slice(0, 10).split("-").map(Number)
  const date = new Date(Date.UTC(y!, (m ?? 1) - 1, d ?? 1))
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

/** Default: no updates for 14 days → candidate for review. */
export const DEFAULT_STALE_PROJECT_DAYS = 14

export type ProjectAttentionKind = "stale" | "on_hold" | "no_open_tasks"

export type ProjectAttention = {
  project: Project
  kind: ProjectAttentionKind
  /** Human-readable reason for the attention list. */
  reason: string
  /** Days since last update (for stale). */
  idleDays?: number
}

function daysBetween(fromISO: string, toISO: string): number {
  const a = Date.parse(`${fromISO.slice(0, 10)}T00:00:00Z`)
  const b = Date.parse(`${toISO.slice(0, 10)}T00:00:00Z`)
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0
  return Math.floor((b - a) / 86_400_000)
}

export function isStaleProject(
  project: Project,
  today: string,
  staleDays = DEFAULT_STALE_PROJECT_DAYS,
): boolean {
  if (project.archived || project.status !== "active") return false
  const updated = (project.updatedAt || project.createdAt || "").slice(0, 10)
  if (!updated) return false
  return updated <= addDays(today, -staleDays)
}

export function projectIdleDays(project: Project, today: string): number {
  const updated = (project.updatedAt || project.createdAt || "").slice(0, 10)
  if (!updated) return 0
  return Math.max(0, daysBetween(updated, today))
}

/** Open (non-done, non-cancelled, non-archived) tasks linked to the project. */
export function openTasksForProject(projectId: string, tasks: Task[]): Task[] {
  return tasks.filter((task) => {
    if (task.archived || task.status === "done" || task.status === "cancelled") return false
    if (task.projectId === projectId) return true
    return Boolean(task.projectIds?.includes(projectId))
  })
}

/**
 * Projects that need user attention — never auto-mutated.
 * Includes: long-idle active, on_hold, active with zero open tasks.
 */
export function listProjectsNeedingAttention(
  projects: Project[],
  tasks: Task[],
  today: string,
  options?: { staleDays?: number },
): ProjectAttention[] {
  const staleDays = options?.staleDays ?? DEFAULT_STALE_PROJECT_DAYS
  const items: ProjectAttention[] = []

  for (const project of projects) {
    if (project.archived) continue
    if (project.status === "completed" || project.status === "cancelled") continue

    if (project.status === "on_hold") {
      items.push({
        project,
        kind: "on_hold",
        reason: "На паузе — возобновить или архивировать?",
        idleDays: projectIdleDays(project, today),
      })
      continue
    }

    if (project.status === "active") {
      if (isStaleProject(project, today, staleDays)) {
        const idle = projectIdleDays(project, today)
        items.push({
          project,
          kind: "stale",
          reason: `Без обновлений ${idle} дн.`,
          idleDays: idle,
        })
        continue
      }
      const open = openTasksForProject(project.id, tasks)
      if (open.length === 0) {
        items.push({
          project,
          kind: "no_open_tasks",
          reason: "Нет открытых задач",
          idleDays: projectIdleDays(project, today),
        })
      }
    }
  }

  items.sort((a, b) => (b.idleDays ?? 0) - (a.idleDays ?? 0))
  return items
}


/**
 * Return all descendants of a project, excluding the project itself.
 * A visited set makes the helper safe even if imported data contains a cycle.
 */
export function getProjectDescendantIds(projects: Project[], projectId: string): Set<string> {
  const descendants = new Set<string>()
  const pending = [projectId]

  while (pending.length > 0) {
    const parentId = pending.pop()!
    for (const project of projects) {
      if (project.parentProjectId !== parentId || descendants.has(project.id)) continue
      descendants.add(project.id)
      pending.push(project.id)
    }
  }

  return descendants
}

/** Prevent missing parents, self-parenting and cyclic hierarchies. */
export function canSetProjectParent(
  projects: Project[],
  projectId: string,
  parentProjectId?: string,
): boolean {
  if (!parentProjectId) return true
  if (parentProjectId === projectId) return false
  const currentProject = projects.find((project) => project.id === projectId)
  if (currentProject?.parentProjectId === parentProjectId) return true
  if (!projects.some((project) => project.id === parentProjectId && !project.archived)) return false
  return !getProjectDescendantIds(projects, projectId).has(parentProjectId)
}


/** Append a project history event, keeping a bounded list for small profiles. */
export function appendProjectHistory(
  history: import("./types").HistoryNote[] | undefined,
  at: string,
  change: string,
  limit = 100,
): import("./types").HistoryNote[] {
  const max = Math.max(1, Math.floor(limit))
  return [...(history ?? []), { at, change }].slice(-max)
}
