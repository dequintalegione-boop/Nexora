import test from "node:test"
import assert from "node:assert/strict"
import { getCalendarDailyActivity } from "./calendar-daily-activity.ts"
import type { DailyEntry, Habit, HabitLog } from "./types.ts"

const date = "2026-11-29"

function habit(partial: Partial<Habit> & { id: string; title: string }): Habit {
  return {
    id: partial.id,
    title: partial.title,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    measurementType: "boolean",
    schedule: { days: [0] },
    active: true,
    ...partial,
  }
}

function log(partial: Partial<HabitLog> & { id: string; habitId: string; value: number | boolean }): HabitLog {
  return {
    id: partial.id,
    habitId: partial.habitId,
    date,
    value: partial.value,
    createdAt: "2026-11-29T08:00:00.000Z",
    updatedAt: "2026-11-29T08:00:00.000Z",
    ...partial,
  }
}

test("calendar daily activity summarizes due, completed, partial and skipped habits", () => {
  const habits = [
    habit({ id: "done", title: "Walk" }),
    habit({ id: "partial", title: "Read", measurementType: "number", targetValue: 20 }),
    habit({ id: "skipped", title: "Stretch", measurementType: "duration", targetValue: 15 }),
    habit({ id: "inactive", title: "Inactive", active: false }),
    habit({ id: "wrong-day", title: "Wrong day", schedule: { days: [1] } }),
    habit({ id: "not-started", title: "Not started", startDate: "2026-11-30" }),
    habit({ id: "ended", title: "Ended", endDate: "2026-11-28" }),
  ]
  const logs = [
    log({ id: "l1", habitId: "done", value: true }),
    log({ id: "l2", habitId: "partial", value: 10 }),
    log({ id: "l3", habitId: "skipped", value: 0, skipped: true }),
  ]

  const summary = getCalendarDailyActivity(habits, logs, [], [date]).get(date)
  assert.deepEqual(summary, {
    habitsDue: 3,
    habitsDone: 1,
    habitsPartial: 1,
    habitsSkipped: 1,
    hasJournalEntry: false,
    journalMood: undefined,
    journalEnergy: undefined,
    journalFocus: undefined,
  })
})

test("calendar daily activity includes journal metadata for matching date only", () => {
  const entries: DailyEntry[] = [
    {
      id: "today",
      date,
      createdAt: "2026-11-29T10:00:00.000Z",
      updatedAt: "2026-11-29T10:00:00.000Z",
      mood: 8,
      energy: 6,
      focus: "Finish the release",
    },
    {
      id: "tomorrow",
      date: "2026-11-30",
      createdAt: "2026-11-30T10:00:00.000Z",
      updatedAt: "2026-11-30T10:00:00.000Z",
    },
  ]
  const summary = getCalendarDailyActivity([], [], entries, [date, "2026-11-28"])
  assert.equal(summary.get(date)?.hasJournalEntry, true)
  assert.equal(summary.get(date)?.journalMood, 8)
  assert.equal(summary.get(date)?.journalEnergy, 6)
  assert.equal(summary.get(date)?.journalFocus, "Finish the release")
  assert.equal(summary.get("2026-11-28")?.hasJournalEntry, false)
})

test("calendar daily activity returns empty summaries for dates without data", () => {
  const summary = getCalendarDailyActivity([], [], [], [date]).get(date)
  assert.deepEqual(summary, {
    habitsDue: 0,
    habitsDone: 0,
    habitsPartial: 0,
    habitsSkipped: 0,
    hasJournalEntry: false,
    journalMood: undefined,
    journalEnergy: undefined,
    journalFocus: undefined,
  })
})
