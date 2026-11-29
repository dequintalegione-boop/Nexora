import type { Project, ProjectProgressWeights, Task } from "./types.ts"

export type ProjectProgressOptions = {
  /** Respect the user's configurable task status catalog when supplied. */
  isDoneStatus?: (status: string) => boolean
  isCancelledStatus?: (status: string) => boolean
}

export const DEFAULT_PROJECT_PROGRESS_WEIGHTS: ProjectProgressWeights = {
  tasks: 50,
  stages: 30,
  manual: 20,
}

function clampPercentage(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)))
}

function getTaskProgress(
  project: Project,
  tasks: Task[],
  options: ProjectProgressOptions,
): { value: number; count: number } {
  const isDone = options.isDoneStatus ?? ((status: string) => status === "done")
  const isCancelled = options.isCancelledStatus ?? ((status: string) => status === "cancelled")
  const related = tasks.filter((task) => {
    if (task.archived || task.deletedAt || isCancelled(task.status)) return false
    return task.projectId === project.id || Boolean(task.projectIds?.includes(project.id))
  })
  if (related.length === 0) return { value: 0, count: 0 }

  const done = related.filter((task) => isDone(task.status)).length
  return { value: Math.round((done / related.length) * 100), count: related.length }
}

function getStageProgress(project: Project): { value: number; count: number } {
  const stages = project.stages ?? []
  if (stages.length === 0) return { value: 0, count: 0 }
  const done = stages.filter((stage) => stage.completed).length
  return { value: Math.round((done / stages.length) * 100), count: stages.length }
}

/** Resolve legacy projects without rewriting their persisted data. */
export function getProjectProgressMode(project: Project): "tasks" | "stages" | "manual" | "combined" {
  return project.progressMode ?? (typeof project.progress === "number" ? "manual" : "tasks")
}

/**
 * Project completion modes:
 * - tasks: completed linked tasks / all active linked tasks;
 * - stages: completed stages / all stages;
 * - manual: the user's explicit percentage;
 * - combined: weighted mean of available task, stage and manual inputs.
 *
 * In combined mode missing sources are omitted before normalizing weights, so
 * projects without stages or a manual estimate are not penalized for them.
 */
export function projectProgress(
  project: Project,
  tasks: Task[],
  options: ProjectProgressOptions = {},
): number {
  const mode = getProjectProgressMode(project)
  const taskResult = getTaskProgress(project, tasks, options)

  if (mode === "tasks") return taskResult.value
  if (mode === "stages") return getStageProgress(project).value
  if (mode === "manual") {
    return typeof project.progress === "number" && Number.isFinite(project.progress)
      ? clampPercentage(project.progress)
      : 0
  }

  const stageResult = getStageProgress(project)
  const weights = { ...DEFAULT_PROJECT_PROGRESS_WEIGHTS, ...(project.progressWeights ?? {}) }
  const components: Array<{ value: number; weight: number; available: boolean }> = [
    { ...taskResult, weight: Number(weights.tasks), available: taskResult.count > 0 },
    { ...stageResult, weight: Number(weights.stages), available: stageResult.count > 0 },
    {
      value: typeof project.progress === "number" && Number.isFinite(project.progress)
        ? clampPercentage(project.progress)
        : 0,
      weight: Number(weights.manual),
      available: typeof project.progress === "number" && Number.isFinite(project.progress),
    },
  ]

  let weightedTotal = 0
  let totalWeight = 0
  for (const component of components) {
    if (!component.available || !Number.isFinite(component.weight) || component.weight <= 0) continue
    const weight = Math.min(100, component.weight)
    weightedTotal += component.value * weight
    totalWeight += weight
  }

  return totalWeight > 0 ? clampPercentage(weightedTotal / totalWeight) : 0
}
