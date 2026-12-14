import { expect, test } from "@playwright/test"

test.describe("Analytics period ranges", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("./analytics")
    await expect(page.getByLabel("Период аналитики")).toBeVisible()
  })

  test("switches between day, month, quarter and year summaries", async ({ page }) => {
    const period = page.getByLabel("Период аналитики")

    await period.selectOption("day")
    await expect(page.getByRole("heading", { name: "Настроение и энергия по дням" })).toBeVisible()

    await period.selectOption("month")
    await expect(page.getByRole("heading", { name: "Настроение и энергия по дням" })).toBeVisible()

    await period.selectOption("quarter")
    await expect(page.getByRole("heading", { name: "Настроение и энергия по месяцам" })).toBeVisible()

    await period.selectOption("year")
    await expect(page.getByRole("heading", { name: "Настроение и энергия по месяцам" })).toBeVisible()
  })

  test("accepts a custom date range and shifts it without changing its length", async ({ page }) => {
    await page.getByLabel("Период аналитики").selectOption("custom")

    const start = page.getByLabel("Начало периода")
    const end = page.getByLabel("Конец периода")
    await start.fill("2026-11-01")
    await end.fill("2026-11-10")

    await expect(start).toHaveValue("2026-11-01")
    await expect(end).toHaveValue("2026-11-10")

    await page.getByRole("button", { name: "Следующий период" }).click()
    await expect(start).toHaveValue("2026-11-11")
    await expect(end).toHaveValue("2026-11-20")

    await page.getByRole("button", { name: "Предыдущий период" }).click()
    await expect(start).toHaveValue("2026-11-01")
    await expect(end).toHaveValue("2026-11-10")
  })

  test("returns the selected calendar period to the current date", async ({ page }) => {
    const period = page.getByLabel("Период аналитики")
    await period.selectOption("day")
    await page.getByRole("button", { name: "Предыдущий период" }).click()
    await page.getByRole("button", { name: "Текущий", exact: true }).click()

    await expect(page.getByRole("heading", { name: "Обзор периода" })).toBeVisible()
  })

  test("downloads a CSV report for the selected custom period", async ({ page }) => {
    await page.getByLabel("Период аналитики").selectOption("custom")
    await page.getByLabel("Начало периода").fill("2026-11-02")
    await page.getByLabel("Конец периода").fill("2026-11-08")

    const downloadPromise = page.waitForEvent("download")
    await page.getByRole("button", { name: "Экспорт CSV" }).click()
    const download = await downloadPromise

    expect(download.suggestedFilename()).toBe("nexora-analytics-2026-11-02-2026-11-08.csv")
    expect(await download.path()).toBeTruthy()
  })
})
