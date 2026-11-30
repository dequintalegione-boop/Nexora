import { expect, test } from "@playwright/test"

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
})
