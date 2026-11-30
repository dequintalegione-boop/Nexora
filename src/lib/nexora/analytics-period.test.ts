import test from "node:test"
import assert from "node:assert/strict"
import {
  getAnalyticsPeriodRange,
  shiftAnalyticsPeriod,
} from "./analytics-period.ts"

test("builds a day range and the previous day", () => {
  assert.deepEqual(
    getAnalyticsPeriodRange("day", "2026-11-30", 1),
    {
      period: "day",
      start: "2026-11-30",
      end: "2026-11-30",
      previousStart: "2026-11-29",
      previousEnd: "2026-11-29",
      days: 1,
    },
  )
})

test("respects Monday or Sunday week starts", () => {
  const monday = getAnalyticsPeriodRange("week", "2026-11-29", 1)
  assert.equal(monday.start, "2026-11-23")
  assert.equal(monday.end, "2026-11-29")
  assert.equal(monday.previousStart, "2026-11-16")

  const sunday = getAnalyticsPeriodRange("week", "2026-11-29", 0)
  assert.equal(sunday.start, "2026-11-29")
  assert.equal(sunday.end, "2026-12-05")
})

test("builds calendar month ranges including leap-year February", () => {
  const leap = getAnalyticsPeriodRange("month", "2024-02-14", 1)
  assert.equal(leap.start, "2024-02-01")
  assert.equal(leap.end, "2024-02-29")
  assert.equal(leap.previousStart, "2024-01-01")
  assert.equal(leap.previousEnd, "2024-01-31")
  assert.equal(leap.days, 29)
})

test("builds calendar quarter ranges and the previous quarter", () => {
  const quarter = getAnalyticsPeriodRange("quarter", "2026-11-30", 1)
  assert.equal(quarter.start, "2026-10-01")
  assert.equal(quarter.end, "2026-12-31")
  assert.equal(quarter.previousStart, "2026-07-01")
  assert.equal(quarter.previousEnd, "2026-09-30")
})

test("builds year ranges and accounts for leap years", () => {
  const year = getAnalyticsPeriodRange("year", "2024-06-20", 1)
  assert.equal(year.start, "2024-01-01")
  assert.equal(year.end, "2024-12-31")
  assert.equal(year.days, 366)
  assert.equal(year.previousStart, "2023-01-01")
  assert.equal(year.previousEnd, "2023-12-31")
})

test("normalizes a reversed custom range and compares with the preceding equal-length range", () => {
  const custom = getAnalyticsPeriodRange("custom", "2026-11-30", 1, "2026-11-10", "2026-11-01")
  assert.equal(custom.start, "2026-11-01")
  assert.equal(custom.end, "2026-11-10")
  assert.equal(custom.days, 10)
  assert.equal(custom.previousStart, "2026-10-22")
  assert.equal(custom.previousEnd, "2026-10-31")
})

test("shifts month, quarter and year without overflowing short months", () => {
  assert.equal(shiftAnalyticsPeriod("month", "2026-03-01", -1, 1).anchorDate, "2026-02-01")
  assert.equal(shiftAnalyticsPeriod("quarter", "2026-04-01", -1, 1).anchorDate, "2026-01-01")
  assert.equal(shiftAnalyticsPeriod("year", "2026-01-01", 1, 1).anchorDate, "2027-01-01")
})

test("shifts a custom range by its full inclusive duration", () => {
  const shifted = shiftAnalyticsPeriod("custom", "2026-11-01", 1, 1, "2026-11-01", "2026-11-10")
  assert.equal(shifted.customStart, "2026-11-11")
  assert.equal(shifted.customEnd, "2026-11-20")
})

test("falls back safely when the anchor date is invalid", () => {
  const range = getAnalyticsPeriodRange("day", "not-a-date", 1)
  assert.match(range.start, /^\d{4}-\d{2}-\d{2}$/)
  assert.equal(range.start, range.end)
})
