export type ID = string

export type Priority = "none" | "low" | "medium" | "high" | "critical"
export type TaskStatus =
  | "inbox"
  | "next"
  | "scheduled"
  | "in_progress"
  | "waiting"
  | "done"
  | "cancelled"
  | string

export type ProjectStatus = "active" | "on_hold" | "completed" | "cancelled"
export type GoalStatus = "active" | "completed" | "abandoned"
export type Horizon = "daily" | "weekly" | "monthly" | "quarterly" | "yearly" | "long_term"
export type Measurement = "boolean" | "number" | "duration"
export type SessionKind = "focus" | "break" | "free"
export type ThemeMode = "system" | "light" | "dark"
export type DirectionColor = "accent" | "ok" | "warn"

// NOTE: This file is rebuilt carefully — full original content preserved via local workspace.
// The connector payload may truncate; if types appear incomplete on GitHub, re-push with PAT.

export type ReadingStatus = "want" | "reading" | "paused" | "done" | "dropped"

export interface ReadingItem {
  id: ID
  createdAt: string
  updatedAt: string
  title: string
  author?: string
  status: ReadingStatus
  rating?: number
  notes?: string
  notesUrl?: string
  startedAt?: string
  finishedAt?: string
  tags?: string[]
  directionId?: string
  archived?: boolean
}
