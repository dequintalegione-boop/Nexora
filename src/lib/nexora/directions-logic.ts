/**
 * Direction activity metrics (PRODUCT_SPECIFICATION §8.3).
 */
import { projectProgress } from "./project-progress.ts"
import type { Project, Task } from "./types.ts"
import type { ProjectProgressOptions } from "./project-progress.ts"

export type DirectionActivity = {
  direction: import("./types.ts").Direction
  projectCount: number
  openTaskCount: number
  doneTaskCount: number
  /** 0..100 from done/(open+done) among linked tasks. */
  taskProgress: number
  /** Average of active projects using each project's configured progress mode. */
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

/** Aggregate projects & tasks per direction for the directions board. */
export function buildDirectionActivity(
  directions: import("./types.ts").Direction[],
  projects: Project[],
  tasks: Task[],
  progressOptions: ProjectProgressOptions = {},
): DirectionActivity[] {
  const isDone = progressOptions.isDoneStatus ?? ((status: string) => status === "done")
  const isCancelled = progressOptions.isCancelledStatus ?? ((status: string) => status === "cancelled")
  const sorted = [...directions].sort((a, b) => a.order - b.order || a.title.localeCompare(b.title, "ru"))

  return sorted.map((direction) => {
    const linkedProjects = projectsForDirection(direction.id, projects)
    const projectIds = new Set(linkedProjects.map((p) => p.id))
    const linkedTasks = tasks.filter(
      (task) =>
        !task.archived &&
        !task.deletedAt &&
        !isCancelled(task.status) &&
        taskLinkedToDirection(task, direction.id, projectIds),
    )
    const openTaskCount = linkedTasks.filter((task) => !isDone(task.status)).length
    const doneTaskCount = linkedTasks.length - openTaskCount
    const totalTasks = openTaskCount + doneTaskCount
    const taskProgress = totalTasks === 0 ? 0 : Math.round((doneTaskCount / totalTasks) * 100)

    const activeProjects = linkedProjects.filter((project) => project.status === "active")
    const projectProgressAvg = activeProjects.length > 0
      ? Math.round(
          activeProjects.reduce((sum, project) => sum + projectProgress(project, tasks, progressOptions), 0) /
          activeProjects.length,
        )
      : 0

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

export const DIRECTION_COLORS: Array<{ id: import("./types.ts").Direction["color"]; label: string }> = [
  { id: "accent", label: "Акцент" },
  { id: "ok", label: "Спокойный" },
  { id: "warn", label: "Внимание" },
]
