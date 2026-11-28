/**
 * Direction activity metrics (PRODUCT_SPECIFICATION §8.3).
 */
import type { Direction, Project, Task } from "./types"

export type DirectionActivity = {
  direction: Direction
  projectCount: number
  openTaskCount: number
  doneTaskCount: number
  /** 0..100 from done/(open+done) among linked tasks. */
  taskProgress: number
  /** Average of linked active project.progress or task-based fallback. */
  projectProgressAvg: number
}

function taskLinkedToDirection(task: Task, directionId: string, projectIds: Set<string>): boolean {
  if (task.directionId === directionId) return true
  if (task.projectId && projectIds.has(task.projectId)) return true
  if (task.projectIds?.some((id) => projectIds.has(id))) return true
  return false
}

export function projectsForDirection(directionId: string, projects: Project[]): Project[] {
  return projects.filter((p) => !p.archived && p.directionId === directionId)
}

/**
 * Aggregate projects & tasks per direction for the directions board.
 */
export function buildDirectionActivity(
  directions: Direction[],
  projects: Project[],
  tasks: Task[],
): DirectionActivity[] {
  const sorted = [...directions].sort((a, b) => a.order - b.order || a.title.localeCompare(b.title, "ru"))

  return sorted.map((direction) => {
    const linkedProjects = projectsForDirection(direction.id, projects)
    const projectIds = new Set(linkedProjects.map((p) => p.id))
    const linkedTasks = tasks.filter(
      (t) => !t.archived && t.status !== "cancelled" && taskLinkedToDirection(t, direction.id, projectIds),
    )
    const openTaskCount = linkedTasks.filter((t) => t.status !== "done").length
    const doneTaskCount = linkedTasks.filter((t) => t.status === "done").length
    const denom = openTaskCount + doneTaskCount
    const taskProgress = denom === 0 ? 0 : Math.round((doneTaskCount / denom) * 100)

    const activeProjects = linkedProjects.filter((p) => p.status === "active")
    let projectProgressAvg = 0
    if (activeProjects.length > 0) {
      const sum = activeProjects.reduce((s, p) => {
        if (typeof p.progress === "number") return s + p.progress
        const pt = tasks.filter(
          (t) =>
            !t.archived &&
            t.status !== "cancelled" &&
            (t.projectId === p.id || t.projectIds?.includes(p.id)),
        )
        if (pt.length === 0) return s
        const done = pt.filter((t) => t.status === "done").length
        return s + Math.round((done / pt.length) * 100)
      }, 0)
      projectProgressAvg = Math.round(sum / activeProjects.length)
    }

    return {
      direction,
      projectCount: linkedProjects.length,
      openTaskCount,
      doneTaskCount,
      taskProgress,
      projectProgressAvg,
    }
  })
}

export const DIRECTION_COLORS: Array<{ id: Direction["color"]; label: string }> = [
  { id: "accent", label: "Акцент" },
  { id: "ok", label: "Спокойный" },
  { id: "warn", label: "Внимание" },
]
