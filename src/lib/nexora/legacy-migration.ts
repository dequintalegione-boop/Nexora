import type {
  AppSettings as LegacySettings,
  DailyEntry as LegacyDailyEntry,
  Direction as LegacyDirection,
  Goal as LegacyGoal,
  Habit as LegacyHabit,
  HabitLog as LegacyHabitLog,
  Project as LegacyProject,
  Task as LegacyTask,
  TimeSession as LegacyTimeSession,
} from "../../types/index.ts"
import type { Persisted, Settings } from "./types.ts"

export interface LegacyProfileSnapshot {
  tasks: LegacyTask[]
  projects: LegacyProject[]
  directions: LegacyDirection[]
  habits: LegacyHabit[]
  habitLogs: LegacyHabitLog[]
  entries: LegacyDailyEntry[]
  goals: LegacyGoal[]
  sessions: LegacyTimeSession[]
  settings?: LegacySettings
}

/** Detect actual legacy content without treating settings-only databases as empty configuration. */
export function hasLegacyProfileData(snapshot: LegacyProfileSnapshot): boolean {
  return [
    snapshot.tasks,
    snapshot.projects,
    snapshot.directions,
    snapshot.habits,
    snapshot.habitLogs,
    snapshot.entries,
    snapshot.goals,
    snapshot.sessions,
  ].some((items) => items.length > 0)
}

/** Preserve settings from the previous IndexedDB profile, even when it contains no entities. */
export function createLegacySettingsPatch(
  legacySettings: LegacySettings | undefined,
  defaults: Settings,
): Partial<Settings> {
  return {
    initialized: true,
    theme: legacySettings?.theme ?? defaults.theme,
    accent: legacySettings?.accentColor ?? defaults.accent,
    weekStartsOn: legacySettings?.weekStartsOn ?? defaults.weekStartsOn,
  }
}

/** Convert the old Dexie profile into the current canonical Zustand profile shape. */
export function createLegacyPersistedProfile(
  snapshot: LegacyProfileSnapshot,
  defaults: Settings,
): Persisted {
  return {
    tasks: snapshot.tasks.map((task) => ({ ...task })) as Persisted["tasks"],
    projects: snapshot.projects.map((project) => ({ ...project })) as Persisted["projects"],
    directions: snapshot.directions.map((direction) => ({
      ...direction,
      color:
        direction.color === "ok" || direction.color === "warn"
          ? direction.color
          : "accent",
      order: direction.order ?? 0,
    })) as Persisted["directions"],
    habits: snapshot.habits.map((habit) => ({ ...habit })) as Persisted["habits"],
    habitLogs: snapshot.habitLogs.map((log) => ({ ...log })) as Persisted["habitLogs"],
    entries: snapshot.entries.map((entry) => ({ ...entry })) as Persisted["entries"],
    goals: snapshot.goals.map((goal) => ({
      ...goal,
      progress: goal.progress ?? 0,
    })) as Persisted["goals"],
    literature: [],
    sessions: snapshot.sessions.map((session) => ({
      ...session,
      kind: session.isPomodoro ? "focus" : "free",
    })) as Persisted["sessions"],
    activeTimer: null,
    settings: {
      ...defaults,
      ...createLegacySettingsPatch(snapshot.settings, defaults),
    },
  }
}
