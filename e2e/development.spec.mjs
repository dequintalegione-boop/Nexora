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
  await page.locator('input[accept*="json"]').setInputFiles({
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
  const map = page.getByRole("region", { name: "Баланс активности" })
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
  const radar = map.getByRole("img", { name: /Баланс времени/ })
  await expect(radar).toBeVisible()
  await expect(radar).toHaveAccessibleName(/7 дней — 0 мин, за предыдущие — 20 мин/)
  await expect(map).toContainText("нет записей")
  await map.getByRole("button", { name: "30 дней" }).click()
  await expect(radar).toHaveAccessibleName(/30 дней — 20 мин, за предыдущие — 0 мин/)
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

test("radar is visible immediately on home and analytics with shared scale and dense axes", async ({
  page,
  baseURL,
}) => {
  await dataTab(page, baseURL)
  const backup = await download(page)
  const now = new Date().toISOString()
  const base = { createdAt: now, updatedAt: now }
  const map = page.getByRole("region", { name: "Баланс активности" })
  for (const n of [6, 2, 18]) {
    backup.data.directions = Array.from({ length: n }, (_, i) => ({
      ...base,
      id: "dir" + i,
      title: "Длинное название направления " + i,
      order: i,
      color: "accent",
    }))
    backup.data.tasks =
      n === 6
        ? backup.data.directions.map((dir, i) => ({
            ...base,
            id: "task" + i,
            title: dir.title,
            directionId: dir.id,
            status: "planned",
            priority: "medium",
          }))
        : []
    backup.data.sessions = backup.data.tasks.flatMap((t, i) =>
      [0, 8].map((days, j) => {
        const start = Date.now() - days * 86400000
        const durationMinutes = (i + 1) * (j + 1) * 10
        return {
          ...base,
          id: t.id + "-" + j,
          kind: "focus",
          taskId: t.id,
          durationMinutes,
          startedAt: new Date(start).toISOString(),
          endedAt: new Date(start + durationMinutes * 60000).toISOString(),
        }
      }),
    )
    await restore(page, backup)
    await page.goto(baseURL)
    await expect(map.getByRole("img")).toBeVisible()
    await expect(map.getByRole("img").locator("line")).toHaveCount(n)
    await expect(map.locator("polygon[stroke-dasharray]")).toHaveCount(1)
    if (n === 6) {
      await expect(map.getByRole("img")).toHaveAccessibleName(/7 дней — 210 мин, за предыдущие — 420 мин/)
      await expect(map).toContainText("Шкала · 0–120 мин")
      const radii = await map
        .locator("svg > polygon")
        .evaluateAll((shapes) =>
          shapes.map((shape) =>
            Math.max(...Array.from(shape.points, (p) => Math.hypot(p.x - 200, p.y - 160))),
          ),
        )
      expect(radii[0]).toBeCloseTo(50)
      expect(radii[1]).toBeCloseTo(100)
    } else await expect(map).toContainText("Нет записей времени")
    await expect(map.getByRole("button", { name: /Длинное название/ })).toHaveCount(n)
    await page.setViewportSize({ width: 320, height: 700 })
    expect(
      await map.evaluate(
        (el) => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().right <= innerWidth,
      ),
    ).toBe(true)
    await dataTab(page, baseURL)
  }
  await page.goto(new URL("analytics", baseURL).href)
  await expect(map.getByRole("img")).toBeVisible()
})

test("radar modes, fourth direction, visibility and backup survive reload at phone width", async ({
  page,
  baseURL,
}) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await dataTab(page, baseURL)
  const original = await download(page)
  const time = new Date().toISOString()
  const base = { createdAt: time, updatedAt: time }
  original.data.directions = ["Музыка", "Чтение", "Спорт"].map((title, i) => ({
    ...base,
    title,
    id: "d" + i,
    order: i,
    color: "accent",
  }))
  original.data.tasks = [0, 10, 35].map((days, i) => ({
    ...base,
    id: "t" + i,
    title: "Урок " + i,
    status: "done",
    priority: "medium",
    directionId: "d0",
    completedAt: new Date(Date.now() - days * 86400000).toISOString(),
  }))
  await restore(page, original)
  await page.goto(baseURL)
  const map = page.getByRole("region", { name: "Баланс активности" })
  const chart = map.getByRole("img")
  const button = (name) => map.getByRole("button", { name, exact: true })
  const options = map.locator("summary")
  const axis = (name) => map.getByRole("checkbox", { name })
  await button("Выполненные задачи").click()
  await expect(chart).toHaveAccessibleName(/7 дней — 1 задача, за предыдущие — 1 задача/)
  await button("90 дней").click()
  await expect(chart).toHaveAccessibleName(/90 дней — 3 задачи, за предыдущие — 0 задач/)
  await button("30 дней").click()
  await expect(chart).toHaveAccessibleName(/30 дней — 2 задачи, за предыдущие — 1 задача/)
  await options.click()
  await map.getByLabel("Новое направление").fill("Плавание")
  await button("Создать направление").click()
  await expect(chart.locator("line")).toHaveCount(4)
  await expect(axis("Плавание")).toBeChecked()
  await map.getByLabel("Новое направление").fill(" плавание ")
  await expect(button("Уже добавлено")).toBeDisabled()
  await axis("Музыка").uncheck()
  await expect(chart).toHaveAccessibleName(/30 дней — 0 задач, за предыдущие — 0 задач/)
  await axis("Чтение").uncheck()
  await expect(chart.locator("line")).toHaveCount(2)
  await axis("Спорт").uncheck()
  await expect(chart.locator("line")).toHaveCount(1)
  await axis("Плавание").uncheck()
  await expect(chart).toHaveCount(0)
  await expect(map).toContainText("Все направления скрыты")
  await axis("Музыка").check()
  await page.reload()
  await expect(button("Выполненные задачи")).toHaveAttribute("aria-pressed", "true")
  await expect(button("30 дней")).toHaveAttribute("aria-pressed", "true")
  await expect(chart.locator("line")).toHaveCount(1)
  await expect(chart).toHaveAccessibleName(/30 дней — 2 задачи, за предыдущие — 1 задача/)
  await dataTab(page, baseURL)
  const saved = await download(page)
  expect(saved.data.tasks).toEqual(original.data.tasks)
  expect(saved.data.directions).toHaveLength(4)
  await restore(page, original)
  await dataTab(page, baseURL)
  await restore(page, saved)
  await page.goto(new URL("analytics", baseURL).href)
  await expect(chart).toHaveAccessibleName(/30 дней — 2 задачи, за предыдущие — 1 задача/)
  await options.click()
  await expect(axis("Плавание")).not.toBeChecked()
  await axis("Плавание").check()
  await expect(chart.locator("line")).toHaveCount(2)
  await button("Время").click()
  await expect(chart).toHaveAccessibleName(/30 дней — 0 мин, за предыдущие — 0 мин/)
  expect(await map.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
})
