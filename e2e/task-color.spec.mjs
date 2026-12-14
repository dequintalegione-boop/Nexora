import { expect, test } from "@playwright/test"
test("calendar color burst, persistence and reset", async ({ page, baseURL }) => {
  await page.goto(new URL("calendar", baseURL).href)
  const title = `Color task ${Date.now()}`
  await page
    .locator(".nexora-calendar-period-bar")
    .getByRole("button", { name: "Новый", exact: true })
    .click()

  const composer = page.locator(".nexora-quick")
  await composer.getByPlaceholder("Название задачи").fill(title)
  await composer.getByRole("button", { name: "На весь день" }).click()
  await composer.getByRole("button", { name: "Создать" }).click()
  await expect(composer).toHaveCount(0)

  const event = page.locator("[data-calendar-task-id]").filter({ hasText: title }).first()
  await expect(event).toBeVisible()
  await event.click()
  const color = page.getByLabel("Цвет в календаре")
  const initial = await color.inputValue()
  const metrics = await color.evaluate((el) => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set
    const start = performance.now()
    let writes = 0
    const save = Storage.prototype.setItem
    Storage.prototype.setItem = function (...args) {
      if (args[0] === "nexora-v1") writes++
      return save.apply(this, args)
    }
    try {
      for (let i = 0; i < 80; i++) {
        set.call(el, "#ab12" + i.toString(16).padStart(2, "0"))
        el.dispatchEvent(new Event("input", { bubbles: true }))
      }
      el.dispatchEvent(new Event("change", { bubbles: true }))
      return { writes, ms: performance.now() - start }
    } finally {
      Storage.prototype.setItem = save
    }
  })
  console.log("Picker burst", metrics)
  expect(metrics.writes).toBeLessThanOrEqual(2)
  await expect(color).toHaveValue("#ab124f")
  await page.reload()
  await expect.poll(() => event.evaluate((el) => el.style.borderLeftColor)).toBe("rgb(171, 18, 79)")
  await event.click()
  await expect(color).toHaveValue("#ab124f")
  await page.getByText("По настройкам календаря", { exact: true }).click()
  await page.reload()
  await event.click()
  await expect(color).toHaveValue(initial)
})

test("mobile editor keeps advanced values through collapse and rapid reset", async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto(baseURL)
  const input = page.getByLabel("Что нужно сделать", { exact: true })
  await input.fill("Тест редактора")
  await input.press("Enter")
  const focus = page.getByRole("region", { name: "Фокус дня" })
  await focus.getByText("Выбрать задачу").click()
  await page.getByRole("dialog").getByText("Тест редактора").click()
  await focus.getByRole("button", { name: "Тест редактора", exact: true }).click()
  const color = page.getByLabel("Цвет в календаре")
  const initial = await color.inputValue()
  const more = page.locator("summary").filter({ hasText: "Дополнительно" })
  const frequency = page.getByLabel("Частота повторения")
  await expect(frequency).toBeHidden()
  await more.click()
  await frequency.selectOption("weekly")
  await more.click()
  await expect(frequency).toBeHidden()
  await color.fill("#aaffcc")
  const reset = page.getByText("По настройкам календаря", { exact: true })
  await expect(reset).toBeVisible()
  expect(await reset.evaluate((el) => el.getBoundingClientRect().right <= innerWidth)).toBe(true)
  await color.fill("#567891")
  await reset.click()
  await page.getByRole("button", { name: "✕" }).click()
  await page.reload()
  await focus.getByRole("button", { name: "Тест редактора", exact: true }).click()
  await expect(color).toHaveValue(initial)
  await expect(reset).toHaveCount(0)
  await more.click()
  await expect(frequency).toHaveValue("weekly")
})
