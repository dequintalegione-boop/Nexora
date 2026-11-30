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
})
