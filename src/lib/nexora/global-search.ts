/**
 * Global search across Nexora entities (PRODUCT_SPECIFICATION §16).
 */
import type {
  DailyEntry,
  Direction,
  Goal,
  Habit,
  Project,
  ReadingItem,
  Task,
} from "./types"

export type SearchEntityKind =
  | "task"
  | "project"
  | "goal"
  | "habit"
  | "direction"
  | "journal"
  | "literature"

export type SearchHit = {
  id: string
  kind: SearchEntityKind
  title: string
  subtitle?: string
  /** Navigation path or query hint. */
  href?: string
  score: number
}

export type SearchCorpus = {
  tasks?: Task[]
  projects?: Project[]
  goals?: Goal[]
  habits?: Habit[]
  directions?: Direction[]
  entries?: DailyEntry[]
  literature?: ReadingItem[]
}

const KIND_WEIGHT: Record<SearchEntityKind, number> = {
  task: 10,
  project: 9,
  goal: 8,
  habit: 7,
  direction: 6,
  literature: 5,
  journal: 4,
}

function norm(s: string): string {
  return s.trim().toLowerCase()
}

function scoreText(query: string, ...fields: Array<string | undefined>): number {
  const q = norm(query)
  if (!q) return 0
  let best = 0
  for (const field of fields) {
    if (!field) continue
    const t = norm(field)
    if (t === q) best = Math.max(best, 100)
    else if (t.startsWith(q)) best = Math.max(best, 80)
    else if (t.includes(q)) best = Math.max(best, 50)
    else {
      const tokens = q.split(/\s+/).filter(Boolean)
      if (tokens.length > 1 && tokens.every((tok) => t.includes(tok))) best = Math.max(best, 40)
    }
  }
  return best
}

function pushHit(hits: SearchHit[], hit: SearchHit) {
  if (hit.score <= 0) return
  hits.push(hit)
}

/**
 * Ranked search across the provided corpus. Empty query → empty list.
 */
export function globalSearch(query: string, corpus: SearchCorpus, limit = 40): SearchHit[] {
  const q = query.trim()
  if (!q) return []

  const hits: SearchHit[] = []

  for (const task of corpus.tasks ?? []) {
    if (task.archived || task.deletedAt) continue
    const s = scoreText(q, task.title, task.description, task.notes, ...(task.tags ?? []))
    pushHit(hits, {
      id: task.id,
      kind: "task",
      title: task.title,
      subtitle: task.status,
      href: "/tasks",
      score: s + KIND_WEIGHT.task,
    })
  }

  for (const project of corpus.projects ?? []) {
    if (project.archived) continue
    const s = scoreText(
      q,
      project.title,
      project.description,
      project.nextStep,
      project.notes,
      ...(project.stages ?? []).map((stage) => stage.title),
      ...(project.tags ?? []),
    )
    pushHit(hits, {
      id: project.id,
      kind: "project",
      title: project.title,
      subtitle: project.status,
      href: "/projects",
      score: s + KIND_WEIGHT.project,
    })
  }

  for (const goal of corpus.goals ?? []) {
    if (goal.archived) continue
    const s = scoreText(
      q,
      goal.title,
      goal.description,
      goal.notes,
      goal.actualResult,
      ...(goal.milestones ?? []).map((milestone) => milestone.title),
    )
    pushHit(hits, {
      id: goal.id,
      kind: "goal",
      title: goal.title,
      subtitle: goal.status,
      href: "/goals",
      score: s + KIND_WEIGHT.goal,
    })
  }

  for (const habit of corpus.habits ?? []) {
    if (habit.archived) continue
    const s = scoreText(q, habit.title)
    pushHit(hits, {
      id: habit.id,
      kind: "habit",
      title: habit.title,
      subtitle: habit.active ? "активна" : "выкл",
      href: "/habits",
      score: s + KIND_WEIGHT.habit,
    })
  }

  for (const direction of corpus.directions ?? []) {
    const s = scoreText(q, direction.title, direction.description)
    pushHit(hits, {
      id: direction.id,
      kind: "direction",
      title: direction.title,
      subtitle: "направление",
      href: "/projects",
      score: s + KIND_WEIGHT.direction,
    })
  }

  for (const entry of corpus.entries ?? []) {
    const s = scoreText(
      q,
      entry.notes,
      entry.wins,
      entry.lessons,
      entry.freeThoughts,
      entry.focus,
      entry.reflection?.gratitude,
      entry.reflection?.wins,
      entry.reflection?.wentWell,
      entry.reflection?.improve,
    )
    pushHit(hits, {
      id: entry.id,
      kind: "journal",
      title: `Дневник ${entry.date}`,
      subtitle: entry.focus || entry.notes?.slice(0, 60),
      href: "/journal",
      score: s + KIND_WEIGHT.journal,
    })
  }

  for (const book of corpus.literature ?? []) {
    if (book.archived) continue
    const s = scoreText(q, book.title, book.author, book.notes, ...(book.tags ?? []))
    pushHit(hits, {
      id: book.id,
      kind: "literature",
      title: book.title,
      subtitle: book.author || book.status,
      href: "/literature",
      score: s + KIND_WEIGHT.literature,
    })
  }

  hits.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title, "ru"))
  return hits.slice(0, Math.max(1, limit))
}

export const SEARCH_KIND_LABEL: Record<SearchEntityKind, string> = {
  task: "Задача",
  project: "Проект",
  goal: "Цель",
  habit: "Привычка",
  direction: "Направление",
  journal: "Дневник",
  literature: "Книга",
}
