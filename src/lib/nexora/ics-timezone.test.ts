import test from "node:test"
import assert from "node:assert/strict"
import {
  buildIcsVTimezone,
  formatIcsDateTimeInZone,
  normalizeIanaTimeZone,
} from "./ics-timezone.ts"

test("formats absolute timestamps as wall-clock time on both sides of Amsterdam DST changes", () => {
  assert.equal(formatIcsDateTimeInZone("2026-03-29T00:30:00.000Z", "Europe/Amsterdam"), "20260329T013000")
  assert.equal(formatIcsDateTimeInZone("2026-03-29T01:30:00.000Z", "Europe/Amsterdam"), "20260329T033000")
  assert.equal(formatIcsDateTimeInZone("2026-10-25T00:30:00.000Z", "Europe/Amsterdam"), "20261025T023000")
  assert.equal(formatIcsDateTimeInZone("2026-10-25T01:30:00.000Z", "Europe/Amsterdam"), "20261025T023000")
})

test("builds VTIMEZONE with standard and daylight transitions for an IANA zone", () => {
  const definition = buildIcsVTimezone("Europe/Amsterdam")
  assert.ok(definition)
  assert.match(definition!, /TZID:Europe\/Amsterdam/)
  assert.match(definition!, /BEGIN:DAYLIGHT/)
  assert.match(definition!, /BEGIN:STANDARD/)
  assert.match(definition!, /DTSTART:19700101T010000/)
  assert.match(definition!, /TZOFFSETFROM:\+0100/)
  assert.match(definition!, /TZOFFSETTO:\+0200/)
  assert.match(definition!, /TZOFFSETFROM:\+0200/)
  assert.match(definition!, /TZOFFSETTO:\+0100/)
  assert.match(definition!, /RDATE:/)
  assert.match(definition!, /DTSTART:19700101T000000/)
  assert.match(definition!, /END:VTIMEZONE/)
  assert.equal(buildIcsVTimezone("Europe/Amsterdam"), definition)
})

test("fixed-offset IANA zones receive a STANDARD observance", () => {
  const definition = buildIcsVTimezone("Etc/GMT+5")
  assert.ok(definition)
  assert.match(definition!, /BEGIN:STANDARD/)
  assert.match(definition!, /TZOFFSETFROM:-0500/)
  assert.match(definition!, /TZOFFSETTO:-0500/)
  assert.equal(definition!.includes("BEGIN:DAYLIGHT"), false)
})

test("invalid timezone identifiers are rejected without throwing", () => {
  assert.equal(normalizeIanaTimeZone("Not/A_Real_Zone"), undefined)
  assert.equal(buildIcsVTimezone("Not/A_Real_Zone"), null)
})
