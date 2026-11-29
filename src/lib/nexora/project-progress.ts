import type { Project, Task } from "./types.ts"

/**
 * Project completion: respect an explicit manual percentage when present;
 * otherwise derive the percentage from active tasks linked through either
 * projectId or projectIds.
 */
export function projectProgress(project: Project, tasks: Task[]): number {
  if (typeof project.progress === "number") {
    return Math.max(0, Math.min(100, Math.round(project.progress)))
  }

  const related = tasks.filter((task) => {
    if (task.archived || task.deletedAt || task.status === "cancelled") return false
    return task.projectId === project.id || Boolean(task.projectIds?.includes(project.id))
  })
  if (related.length === 0) return 0

  const done = related.filter((task) => task.status === "done").length
  return Math.round((done / related.length) * 100)
}
