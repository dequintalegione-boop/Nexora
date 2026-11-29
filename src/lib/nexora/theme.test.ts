import test from "node:test"
import assert from "node:assert/strict"
import { resolveTheme } from "./theme.ts"

test("explicit light and dark preferences override the system", () => {
  assert.equal(resolveTheme("light", true), "light")
  assert.equal(resolveTheme("light", false), "light")
  assert.equal(resolveTheme("dark", true), "dark")
  assert.equal(resolveTheme("dark", false), "dark")
})

test("system preference follows the operating-system theme", () => {
  assert.equal(resolveTheme("system", true), "dark")
  assert.equal(resolveTheme("system", false), "light")
})
