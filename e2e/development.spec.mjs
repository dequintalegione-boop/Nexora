import { test, expect } from "@playwright/test"
import { readFile } from "node:fs/promises"

async function dataTab(page, baseURL) {
  await page.goto(new URL("settings", baseURL).href)
  await page.getByRole("button", { name: "Данные", exact: true }).click()
}
async function download(page) {
  const download = page.waitForEvent("download")
  await page.getByRole("button", { name: "Экспорт JSON-бэкапа" }).click()
  return JSON.parse(await readFile(await (await download).path(), "utf8"))
}
async function restore(page, backup) {
  await page
    .locator('input[accept*="json"]')
    .setInputFiles({
      name: "profile.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(backup)),
    })
  page.once("dialog", (d) => d.accept())
  await page.getByText("Скачать страховочную копию и восстановить", { exact: true }).click({ timeout: 4000 })
  await expect(page.getByText(/Данные восстановлены/)).toBeVisible()
}
const focus = (page) => page.getByRole("region", { name: "Фокус дня" })
test("focus, budget, linked timer and full profile restore", async ({ page, baseURL }) => {
  await page.goto(baseURL)
  await expect(focus(page)).toContainText("Начните с первой задачи")
  const input = page.getByLabel("Что нужно сделать", { exact: true })
  for (const name of ["Большая работа", "Маленький шаг"]) {
    await input.fill(name)
    await input.press("Enter")
  }
  await dataTab(page, baseURL)
  const original = await download(page)
  for (const t of original.data.tasks) t.estimatedMinutes = t.title === "Большая работа" ? 90 : 25
  await restore(page, original)
  await page.goto(baseURL)
  const card = focus(page)
  await card.getByLabel("Бюджет дня в минутах").fill("30")
  await expect(card).toContainText("В фокус → Маленький шаг")
  await card.getByText("Выбрать задачу").click()
  await page.getByRole("dialog").getByText("Большая работа").click()
  await expect(card).toContainText("превышает")
  await card.getByText("Сменить").click()
  await page.getByRole("dialog").getByText("Маленький шаг").click()
  await page.reload()
  await expect(card.getByLabel("Бюджет дня в минутах")).toHaveValue("30")
  await expect(card).toContainText("Оценка · 25 мин")
  await card.getByText("Начать", { exact: true }).click()
  await expect(page.getByRole("button", { name: "Пауза" })).toBeVisible()
  await dataTab(page, baseURL)
  const saved = await download(page)
  const task = saved.data.tasks.find((t) => t.title === "Маленький шаг")
  expect(saved.data.activeTimer.taskId).toBe(task.id)
  expect(saved.data.settings.dailyFocus).toMatchObject({ taskId: task.id, minutes: 30 })
  expect(saved.data.tasks).toEqual(original.data.tasks)
  await restore(page, original)
  await page.goto(baseURL)
  await expect(card).toContainText("Выбрать задачу")
  await dataTab(page, baseURL)
  await restore(page, saved)
  await page.goto(baseURL)
  if (new URL(baseURL).pathname === "/Nexora/") {
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true))
    await page.context().setOffline(true)
    await page.reload()
  }
  await expect(card).toContainText("К таймеру")
  await expect(card).toContainText("Маленький шаг")
})

test("development chart and periods at mobile width", async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.goto(baseURL)
  const open = () => focus(page).getByRole("button", { name: "Карта развития" }).click()
  await open()
  const map = page.getByRole("region", { name: "Карта развития" })
  await expect(map).toContainText("Создайте направление")
  await dataTab(page, baseURL)
  const backup = await download(page)
  const time = new Date(Date.now() - 10 * 86400000).toISOString()
  const base = { createdAt: time, updatedAt: time }
  backup.data.directions = [{ ...base, id: "dir", title: "Дизайн", order: 0, color: "accent" }]
  backup.data.tasks = [
    {
      ...base,
      id: "t",
      title: "Прототип",
      status: "done",
      priority: "high",
      completedAt: time,
      directionId: "dir",
      estimatedMinutes: 60,
    },
  ]
  backup.data.sessions = [
    {
      ...base,
      id: "s",
      title: "Эскизы",
      kind: "focus",
      taskId: "t",
      startedAt: time,
      endedAt: new Date(Date.parse(time) + 1200000).toISOString(),
      durationMinutes: 20,
    },
  ]
  backup.data.goals = [
    {
      ...base,
      id: "g",
      title: "Портфолио",
      directionId: "dir",
      progress: 42,
      status: "active",
      horizon: "yearly",
    },
  ]
  await restore(page, backup)
  await page.goto(baseURL)
  await open()
  await expect(map).toContainText("нет записей")
  await map.getByRole("button", { name: "30 дней" }).click()
  await map.getByRole("button", { name: /Дизайн/ }).click()
  await expect(map).toContainText("Фактическое время · 20 мин")
  await expect(map).toContainText("Прототип · оценка 1 ч")
  await expect(map).toContainText("Портфолио · 42%")
  await map.getByRole("button", { name: "90 дней" }).click()
  await expect(map).toContainText("Эскизы")
  await map.getByRole("button", { name: "7 дней" }).click()
  await expect(map).not.toContainText("Эскизы")
  expect(
    await map.evaluate(
      (el) => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().right <= innerWidth,
    ),
  ).toBe(true)
})
