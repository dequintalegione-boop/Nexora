import { expect, test } from "@playwright/test"

async function openWidget(context, baseURL, widget) {
  const page = await context.newPage()
  await page.goto(new URL(`?desktop-widget=${widget}&desktop-instance=abcdef123456`, baseURL).href)
  await expect(page).toHaveTitle(`Nexora Desktop abcdef123456 ${widget}`)
  return page
}

test("desktop quick capture shares tasks with Nexora and the calendar widget", async ({ page, context, baseURL }) => {
  await page.goto(new URL("tasks", baseURL).href)
  const desktopCalendar = await openWidget(context, baseURL, "calendar")
  await expect(desktopCalendar.getByRole("heading", { name: "Календарь" })).toBeVisible()

  const quickTask = await openWidget(context, baseURL, "quick-task")
  const taskName = "Задача с рабочего стола"
  await quickTask.getByRole("textbox", { name: "Название задачи" }).fill(taskName)
  await quickTask.getByRole("button", { name: "Добавить задачу" }).click()
  await expect(quickTask.getByRole("status")).toHaveText("Задача добавлена во входящие.")
  await expect(page.getByText(taskName, { exact: true })).toBeVisible()

  await page.getByText(taskName, { exact: true }).click()
  await page.locator('input[type="date"]').first().fill(await desktopCalendar.evaluate(() => {
    const date = new Date()
    return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-")
  }))
  await expect(desktopCalendar.getByText(taskName, { exact: true })).toBeVisible()
})

test("desktop timer shares its state and saved session with Nexora", async ({ page, context, baseURL }) => {
  await page.goto(new URL("timer", baseURL).href)
  const widget = await openWidget(context, baseURL, "timer")
  await widget.getByRole("button", { name: "Запустить" }).click()
  await expect(widget.getByRole("timer")).not.toHaveText("00:00:00")
  await expect(page.getByRole("button", { name: "Пауза" })).toBeVisible()

  await widget.getByRole("button", { name: "Пауза" }).click()
  await expect(page.getByRole("button", { name: "Продолжить" })).toBeVisible()
  await widget.getByRole("button", { name: "Продолжить" }).click()
  await expect(page.getByRole("button", { name: "Пауза" })).toBeVisible()
  await widget.getByRole("button", { name: "Завершить" }).click()
  await expect(widget.getByRole("button", { name: "Запустить" })).toBeVisible()
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("nexora-v1")).state.sessions.length)).toBe(1)
})
