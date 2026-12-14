import { expect, test } from "@playwright/test"

test.describe("Dashboard layout", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("./")
    await expect(page.locator("[data-dashboard-widget='progress']")).toBeVisible()
  })

  test("reorders widgets and persists the arrangement and width", async ({ page }) => {
    const readOrder = () =>
      page.locator("[data-dashboard-widget]").evaluateAll((nodes) =>
        nodes.map((node) => node.getAttribute("data-dashboard-widget")),
      )

    await page.getByRole("button", { name: "Виджеты", exact: true }).click()
    await page.getByRole("button", { name: "Переместить Прогресс дня ниже" }).click()

    await expect.poll(async () => {
      const order = await readOrder()
      return order.indexOf("progress") > order.indexOf("capture")
    }).toBe(true)

    const width = page.getByLabel("Ширина Прогресс дня")
    await width.selectOption("xl:col-span-2")
    await expect(page.locator("[data-dashboard-widget='progress']")).toHaveClass(/xl:col-span-2/)

    await page.reload()
    await expect(page.locator("[data-dashboard-widget='progress']")).toBeVisible()
    const restoredOrder = await readOrder()
    expect(restoredOrder.indexOf("progress")).toBeGreaterThan(restoredOrder.indexOf("capture"))
    await expect(page.locator("[data-dashboard-widget='progress']")).toHaveClass(/xl:col-span-2/)
  })

  test("supports drag-and-drop ordering in the widget editor", async ({ page }) => {
    await page.getByRole("button", { name: "Виджеты", exact: true }).click()
    const progress = page.getByTestId("dashboard-widget-config-progress")
    const tasks = page.getByTestId("dashboard-widget-config-tasks")

    await progress.dragTo(tasks)

    await expect.poll(async () => {
      const order = await page.locator("[data-dashboard-widget]").evaluateAll((nodes) =>
        nodes.map((node) => node.getAttribute("data-dashboard-widget")),
      )
      return order.indexOf("progress") < order.indexOf("tasks") && order.indexOf("progress") > 0
    }).toBe(true)
  })
})
