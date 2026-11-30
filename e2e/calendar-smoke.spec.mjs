import { expect, test } from "@playwright/test"

function shiftCalendarDate(day, months) {
  const date = new Date(`${day}T12:00:00`)
  const dayOfMonth = date.getDate()
  date.setDate(1)
  date.setMonth(date.getMonth() + months)
  const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0, 12).getDate()
  date.setDate(Math.min(dayOfMonth, lastDay))
  const pad = (value) => String(value).padStart(2, "0")
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

test.describe("calendar browser smoke tests", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/calendar")
    await expect(page.locator(".nexora-calendar-page")).toBeVisible()
    await expect(page.locator(".nexora-calendar-toolbar-title")).toContainText("Календарь")
  })

  test("opens the filter panel and closes it with Escape, restoring focus", async ({ page }) => {
    const trigger = page.locator(".nexora-calendar-toolbar").getByRole("button", { name: "Фильтр", exact: true })
    await trigger.click()

    const panel = page.getByRole("dialog", { name: "Фильтр" })
    await expect(panel).toBeVisible()
    await expect(trigger).toHaveAttribute("aria-expanded", "true")
    await expect(trigger).toHaveAttribute("aria-controls", "nexora-calendar-filter-panel")

    await page.keyboard.press("Escape")

    await expect(panel).toHaveCount(0)
    await expect(trigger).toHaveAttribute("aria-expanded", "false")
    await expect(trigger).not.toHaveAttribute("aria-controls", /.+/)
    await expect(trigger).toBeFocused()
  })

  test("dismisses the properties panel from the backdrop and restores focus", async ({ page }) => {
    const trigger = page.locator(".nexora-calendar-toolbar").getByRole("button", { name: "Свойства" })
    await trigger.click()

    const panel = page.getByRole("dialog", { name: "Свойства календаря" })
    await expect(panel).toBeVisible()

    await page.locator(".nexora-calendar-backdrop").dispatchEvent("pointerdown")

    await expect(panel).toHaveCount(0)
    await expect(trigger).toHaveAttribute("aria-expanded", "false")
    await expect(trigger).toBeFocused()
  })

  test("keeps the properties panel inside a narrow mobile viewport", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.reload()

    const trigger = page.locator(".nexora-calendar-toolbar").getByRole("button", { name: "Свойства" })
    await trigger.click()
    const panel = page.getByRole("dialog", { name: "Свойства календаря" })
    await expect(panel).toBeVisible()

    const bounds = await panel.boundingBox()
    expect(bounds).not.toBeNull()
    expect(bounds.x).toBeGreaterThanOrEqual(0)
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(390)
  })

  test("keeps quick create inside a short mobile viewport", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 320 })
    await page.reload()

    const trigger = page.locator(".nexora-calendar-toolbar").getByRole("button", { name: "Новый", exact: true })
    await trigger.click()

    const composer = page.locator(".nexora-quick")
    await expect(composer).toBeVisible()

    const bounds = await composer.boundingBox()
    expect(bounds).not.toBeNull()
    expect(bounds.x).toBeGreaterThanOrEqual(0)
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(390)
    expect(bounds.y).toBeGreaterThanOrEqual(0)
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(320)

    const positioning = await composer.evaluate((element) => ({
      top: getComputedStyle(element).top,
      bottom: getComputedStyle(element).bottom,
      overflowY: getComputedStyle(element).overflowY,
    }))
    expect(positioning.top).toBe("auto")
    expect(Number.parseFloat(positioning.bottom)).toBeGreaterThanOrEqual(0)
    expect(positioning.overflowY).toBe("auto")
  })

  test("opens quick create with the N shortcut and restores focus after Escape", async ({ page }) => {
    const trigger = page.locator(".nexora-calendar-toolbar").getByRole("button", { name: "Новый", exact: true })
    await trigger.focus()

    await page.keyboard.press("N")

    const composer = page.locator(".nexora-quick")
    const titleInput = composer.getByPlaceholder("Название задачи")
    await expect(composer).toBeVisible()
    await expect(titleInput).toBeFocused()

    await page.keyboard.press("Escape")

    await expect(composer).toHaveCount(0)
    await expect(trigger).toBeFocused()
  })

  test("creates an all-day task from quick create and displays it in the month", async ({ page }) => {
    await page.getByRole("button", { name: "Месяц" }).click()
    await page.locator(".nexora-calendar-toolbar").getByRole("button", { name: "Новый", exact: true }).click()

    const composer = page.locator(".nexora-quick")
    const title = `E2E calendar task ${Date.now()}`
    await composer.getByPlaceholder("Название задачи").fill(title)
    await composer.getByRole("button", { name: "На весь день" }).click()
    await expect(composer).toContainText("Весь день")
    await composer.getByRole("button", { name: "Создать" }).click()

    await expect(composer).toHaveCount(0)
    await expect(page.locator("[data-calendar-task-id]").filter({ hasText: title })).toBeVisible()
  })

  test("moves keyboard focus to the next date in the month grid", async ({ page }) => {
    await page.getByRole("button", { name: "Месяц" }).click()

    const focusedDay = page.locator(".nexora-calendar-month-grid [data-month-day]:focus")
    await expect(focusedDay).toBeVisible()
    const currentDate = await focusedDay.getAttribute("data-month-day")
    expect(currentDate).not.toBeNull()

    await page.keyboard.press("ArrowRight")

    const nextFocusedDay = page.locator(".nexora-calendar-month-grid [data-month-day]:focus")
    await expect(nextFocusedDay).toBeVisible()
    const nextDate = await nextFocusedDay.getAttribute("data-month-day")

    const expectedDate = new Date(`${currentDate}T12:00:00`)
    expectedDate.setDate(expectedDate.getDate() + 1)
    expect(nextDate).toBe(expectedDate.toISOString().slice(0, 10))
  })

  test("moves the month grid by month and year with keyboard shortcuts", async ({ page }) => {
    await page.getByRole("button", { name: "Месяц", exact: true }).click()

    const focusedDay = page.locator(".nexora-calendar-month-grid [data-month-day]:focus")
    await expect(focusedDay).toBeVisible()
    const initialDate = await focusedDay.getAttribute("data-month-day")
    expect(initialDate).not.toBeNull()

    await page.keyboard.press("PageDown")
    const nextMonth = shiftCalendarDate(initialDate, 1)
    await expect(focusedDay).toHaveAttribute("data-month-day", nextMonth)

    await page.keyboard.press("Shift+PageDown")
    const nextYear = shiftCalendarDate(nextMonth, 12)
    await expect(focusedDay).toHaveAttribute("data-month-day", nextYear)
  })

  test("moves the mini calendar by month and year with keyboard shortcuts", async ({ page }) => {
    await page.locator(".nexora-calendar-mini-toggle").click()

    const focusedDay = page.locator(".nexora-calendar-mini-popover [data-mini-day]:focus")
    await expect(focusedDay).toBeVisible()
    const initialDate = await focusedDay.getAttribute("data-mini-day")
    expect(initialDate).not.toBeNull()

    await page.keyboard.press("PageUp")
    const previousMonth = shiftCalendarDate(initialDate, -1)
    await expect(focusedDay).toHaveAttribute("data-mini-day", previousMonth)

    await page.keyboard.press("Shift+PageUp")
    const previousYear = shiftCalendarDate(previousMonth, -12)
    await expect(focusedDay).toHaveAttribute("data-mini-day", previousYear)
  })

})
