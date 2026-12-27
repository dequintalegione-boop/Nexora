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

async function dispatchTouchPointerSequence(locator, destination, pointerId, hitSelector = null, terminalEvent = "pointerup") {
  await locator.evaluate((element, options) => {
    const rect = element.getBoundingClientRect()
    const start = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
    const originalElementFromPoint = Object.getOwnPropertyDescriptor(document, "elementFromPoint")
    const hitTarget = options.hitSelector ? document.querySelector(options.hitSelector) : null
    if (options.hitSelector && !hitTarget) throw new Error("Touch drop target not found: " + options.hitSelector)

    if (hitTarget) {
      Object.defineProperty(document, "elementFromPoint", {
        configurable: true,
        writable: true,
        value: () => hitTarget,
      })
    }

    Object.defineProperty(element, "setPointerCapture", {
      configurable: true,
      value: () => {},
    })
    const dispatch = (type, point) => element.dispatchEvent(new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerId: options.pointerId,
      pointerType: "touch",
      isPrimary: true,
      clientX: point.x,
      clientY: point.y,
      button: 0,
      buttons: type === "pointerup" || type === "pointercancel" ? 0 : 1,
    }))

    try {
      dispatch("pointerdown", start)
      dispatch("pointermove", options.destination)
      dispatch(options.terminalEvent, options.destination)
    } finally {
      if (hitTarget) {
        if (originalElementFromPoint) Object.defineProperty(document, "elementFromPoint", originalElementFromPoint)
        else delete document.elementFromPoint
      }
    }
  }, { destination, pointerId, hitSelector, terminalEvent })
}


test.describe("calendar browser smoke tests", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/calendar")
    await expect(page.locator(".nexora-calendar-page")).toBeVisible()
    await expect(page.locator(".nexora-calendar-page-title")).toContainText("Календарь")
  })

  test("shows the calendar through the 24:00 boundary and marks the current time", async ({ page }) => {
    await expect(page.locator("[data-calendar-end-time='true']")).toHaveText("24:00")
    await expect(page.locator(".nexora-calendar-time-grid [data-calendar-drop-minutes='0']").first()).toBeVisible()

    await page.getByRole("button", { name: "Сегодня", exact: true }).click()
    await page.getByRole("button", { name: "День", exact: true }).click()
    await expect(page.locator('[data-calendar-now-marker="true"]')).toBeVisible()
  })

  test("filters calendar tasks by direction inherited from their projects", async ({ page }) => {
    await page.evaluate(() => {
      const storageKey = "nexora-v1"
      const persisted = JSON.parse(localStorage.getItem(storageKey) ?? "{}")
      const state = persisted.state ?? {}
      const now = new Date().toISOString()
      const date = new Date()
      const today = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`
      state.directions = [
        { id: "e2e-direction-work", createdAt: now, updatedAt: now, title: "Работа E2E", color: "accent", order: 0 },
        { id: "e2e-direction-health", createdAt: now, updatedAt: now, title: "Здоровье E2E", color: "ok", order: 1 },
      ]
      state.projects = [
        { id: "e2e-project-work", createdAt: now, updatedAt: now, title: "Проект работы E2E", status: "active", priority: "high", directionId: "e2e-direction-work" },
        { id: "e2e-project-health", createdAt: now, updatedAt: now, title: "Проект здоровья E2E", status: "active", priority: "medium", directionId: "e2e-direction-health" },
      ]
      state.tasks = [
        { id: "e2e-task-work", createdAt: now, updatedAt: now, title: "E2E задача работы", status: "planned", priority: "medium", projectId: "e2e-project-work", scheduledDate: today, allDay: true },
        { id: "e2e-task-health", createdAt: now, updatedAt: now, title: "E2E задача здоровья", status: "planned", priority: "medium", projectId: "e2e-project-health", scheduledDate: today, allDay: true },
      ]
      state.settings = {
        ...state.settings,
        initialized: true,
        calendarShowScheduled: true,
      }
      localStorage.setItem(storageKey, JSON.stringify({ ...persisted, state }))
    })
    await page.reload()
    await expect(page.locator(".nexora-calendar-page")).toBeVisible()
    await page.getByRole("button", { name: "Месяц", exact: true }).click()
    const trigger = page.locator(".nexora-calendar-period-bar").getByRole("button", { name: "Фильтр", exact: true })
    await trigger.click()

    const panel = page.getByRole("dialog", { name: "Фильтр" })
    await expect(panel).toBeVisible()
    const direction = panel.getByLabel("Направление")
    await direction.selectOption({ label: "Работа E2E" })

    await page.reload()
    await expect(page.locator(".nexora-calendar-page")).toBeVisible()
    await page.getByRole("button", { name: "Месяц", exact: true }).click()
    const monthTasks = page.locator(".nexora-calendar-month-grid [data-calendar-task-id]")
    await expect(monthTasks.filter({ hasText: "E2E задача работы" })).toBeVisible()
    await expect(monthTasks.filter({ hasText: "E2E задача здоровья" })).toHaveCount(0)

    await trigger.click()
    const restoredPanel = page.getByRole("dialog", { name: "Фильтр" })
    await expect(restoredPanel.getByLabel("Направление")).toHaveValue("e2e-direction-work")
    await restoredPanel.getByRole("button", { name: "Сбросить фильтры" }).click()
    await expect(monthTasks.filter({ hasText: "E2E задача здоровья" })).toBeVisible()
  })

  test("opens the filter panel and closes it with Escape, restoring focus", async ({ page }) => {
    const trigger = page.locator(".nexora-calendar-period-bar").getByRole("button", { name: "Фильтр", exact: true })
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

  test("dismisses the properties panel from outside and restores focus", async ({ page }) => {
    const trigger = page.locator(".nexora-calendar-period-bar").getByRole("button", { name: "Свойства" })
    await trigger.click()

    const panel = page.getByRole("dialog", { name: "Свойства календаря" })
    await expect(panel).toBeVisible()

    await page.locator(".nexora-calendar-page-title").dispatchEvent("pointerdown")

    await expect(panel).toHaveCount(0)
    await expect(trigger).toHaveAttribute("aria-expanded", "false")
    await expect(trigger).toBeFocused()
  })

  test("keeps the properties panel inside a narrow mobile viewport", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.reload()

    const trigger = page.locator(".nexora-calendar-period-bar").getByRole("button", { name: "Свойства" })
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

    const trigger = page.locator(".nexora-calendar-period-bar").getByRole("button", { name: "Новый", exact: true })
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
    expect(Number.parseFloat(positioning.bottom)).toBeGreaterThanOrEqual(8)
    expect(positioning.overflowY).toBe("auto")
  })

  test("snaps mobile timeline swipes to day columns and keeps the time gutter pinned", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.reload()
    await page.getByRole("button", { name: "Неделя", exact: true }).click()

    const scrollRegion = page.locator(".nexora-calendar-scroll-timeline")
    await expect(scrollRegion).toBeVisible()
    await expect.poll(() => scrollRegion.evaluate((element) => getComputedStyle(element).scrollSnapType))
      .toMatch(/^x(?: proximity)?$/)

    const dayHeaders = page.locator(".nexora-calendar-day-header [data-calendar-day]")
    await expect(dayHeaders).toHaveCount(7)
    const targetDay = await dayHeaders.last().getAttribute("data-calendar-day")
    expect(targetDay).toBeTruthy()

    await page.locator(".nexora-calendar-mini-toggle").click()
    await page.locator(`.nexora-calendar-mini-popover [data-mini-day="${targetDay}"]`).click()

    const targetHeader = page.locator(`.nexora-calendar-day-header [data-calendar-day="${targetDay}"]`)
    const timeGutter = page.locator(".nexora-calendar-time-grid .nexora-calendar-time-gutter")
    await expect.poll(async () => {
      const containerBounds = await scrollRegion.boundingBox()
      const targetBounds = await targetHeader.boundingBox()
      const gutterBounds = await timeGutter.boundingBox()
      if (!containerBounds || !targetBounds || !gutterBounds) return false
      return targetBounds.x >= containerBounds.x + gutterBounds.width - 2 &&
        targetBounds.x + targetBounds.width <= containerBounds.x + containerBounds.width + 2 &&
        Math.abs(gutterBounds.x - containerBounds.x) <= 2
    }).toBe(true)
    await expect.poll(() => scrollRegion.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0)
  })

  test("context menu is near the cursor and can copy/paste tasks to a selected slot", async ({ page }) => {
    const title = `Calendar copied task ${Date.now()}`
    await page.locator(".nexora-calendar-period-bar").getByRole("button", { name: "Новый", exact: true }).click()
    const composer = page.locator(".nexora-quick")
    await composer.getByPlaceholder("Название задачи").fill(title)
    await composer.getByLabel("Начало").fill("10:00")
    await composer.getByLabel("Конец").fill("11:30")
    await composer.getByRole("button", { name: "Создать" }).click()
    await expect(composer).toHaveCount(0)
    await page.getByRole("button", { name: "Неделя", exact: true }).click()
    const original = page.locator(".nexora-calendar-time-grid .nexora-calendar-event").filter({hasText:title})
    // In the last weekly column the element's full bounding-box center can
    // be clipped by the scroll container. Click its actual visible hit area.
    await page.evaluate(() => {
      window.addEventListener("contextmenu", event => {
        window.__calendarContextPoint = { x: event.clientX, y: event.clientY }
      }, { capture: true, once: true })
    })
    await original.click({ button: "right" })
    const { x, y } = await page.evaluate(() => window.__calendarContextPoint)
    const menu=page.getByRole("menu")
    await expect(menu).toBeVisible()
    const menuBox=await menu.boundingBox()
    const viewport=page.viewportSize()
    expect(menuBox.x).toBeGreaterThanOrEqual(0)
    expect(menuBox.x+menuBox.width).toBeLessThanOrEqual(viewport.width+1)
    expect(Math.min(Math.abs(menuBox.x-x),Math.abs(menuBox.x+menuBox.width-x))).toBeLessThan(12)
    expect(menuBox.y+menuBox.height).toBeLessThanOrEqual(viewport.height+1)
    await menu.getByRole("menuitem", {name:"Копировать",exact:true}).click()
    const day=await original.evaluate(e=>e.closest("[data-calendar-drop-grid='true']")?.getAttribute("data-calendar-drop-day"))
    const slot=page.locator(`[data-calendar-drop-day="${day}"][data-calendar-drop-minutes="780"]`)
    await slot.scrollIntoViewIfNeeded()
    await slot.click({button:"right"})
    await expect(menu.getByRole("menuitem",{name:"Создать задачу"})).toBeVisible()
    await menu.getByRole("menuitem",{name:"Вставить задачу"}).click()
    const both=page.locator(".nexora-calendar-time-grid .nexora-calendar-event").filter({hasText:title})
    await expect(both).toHaveCount(2)
    await expect(both.filter({hasText:"13:00 - 14:30"}).locator(".nexora-calendar-event-duration")).toHaveText("1 час 30 минут")
    await expect(both.filter({hasText:"10:00 - 11:30"})).toHaveCount(1)
  })

  test("completes tasks directly from the calendar task details", async ({ page }) => {
    await page.evaluate(() => {
      const storageKey = "nexora-v1"
      const persisted = JSON.parse(localStorage.getItem(storageKey) ?? "{}")
      const state = persisted.state ?? {}
      const now = new Date()
      const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`
      const common = { createdAt: now.toISOString(), updatedAt: now.toISOString(), status: "planned", priority: "none", scheduledDate: today, allDay: true }
      state.tasks = [
        { ...common, id: "completion-ordinary", title: "Complete ordinary E2E" },
        { ...common, id: "completion-series", title: "Complete series E2E", recurrenceStartDate: today, occurrenceDate: today, recurrenceRule: { frequency: "daily", interval: 1 } },
      ]
      state.settings = { ...state.settings, initialized: true, calendarShowScheduled: true }
      localStorage.setItem(storageKey, JSON.stringify({ ...persisted, state }))
    })
    await page.reload()
    await page.getByRole("button", { name: "Неделя", exact: true }).click()
    const ordinary = page.locator('[data-calendar-task-id="completion-ordinary"]')
    await ordinary.click()
    const complete = page.getByRole("button", { name: "Отметить выполненной", exact: true })
    await expect(complete).toBeVisible()
    await complete.click()
    await expect(complete).toHaveCount(0)
    await expect.poll(() => page.evaluate(() => {
      const task = JSON.parse(localStorage.getItem("nexora-v1")).state.tasks.find(t => t.id === "completion-ordinary")
      return [task.status, Boolean(task.completedAt)]
    })).toEqual(["done", true])
    await page.reload()
    await ordinary.click()
    await expect(page.getByRole("button", { name: "Закрыть", exact: true })).toBeVisible()
    await expect(complete).toHaveCount(0)
    await page.getByRole("button", { name: "Закрыть", exact: true }).click()

    await page.getByRole("button", { name: "Следующий период", exact: true }).click()
    const occurrences = page.locator("[data-calendar-task-id]").filter({ hasText: "Complete series E2E" })
    await expect(occurrences).toHaveCount(7)
    await occurrences.nth(1).click()
    await expect(complete).toBeVisible()
    await complete.click()
    await expect(complete).toHaveCount(0)
    await expect.poll(() => page.evaluate(() => {
      const tasks = JSON.parse(localStorage.getItem("nexora-v1")).state.tasks
      return [tasks.find(t => t.id === "completion-series").status, tasks.filter(t => t.recurrenceParentId === "completion-series" && t.status === "done" && t.completedAt).length]
    })).toEqual(["planned", 1])
    await occurrences.nth(2).click()
    await expect(complete).toBeVisible()
  })

  test("recurrence deletion offers single instance or future instances", async ({ page }) => {
    await page.evaluate(() => {
      const persisted=JSON.parse(localStorage.getItem("nexora-v1")??"{}")
      const state=persisted.state??{}
      const now=new Date(), day=(d)=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`
      const today=day(now)
      state.tasks=[{id:"test-recurring-delete",title:"Daily series E2E",createdAt:now.toISOString(),updatedAt:now.toISOString(),status:"planned",priority:"none",scheduledDate:today,allDay:true,recurrenceStartDate:today,occurrenceDate:today,recurrenceRule:{frequency:"daily",interval:1}}]
      state.settings={...state.settings,initialized:true,calendarShowScheduled:true}
      localStorage.setItem("nexora-v1",JSON.stringify({...persisted,state}))
    })
    await page.reload()
    await page.getByRole("button",{name:"Неделя",exact:true}).click()
    await page.getByRole("button",{name:"Следующий период",exact:true}).click()
    const instances=page.locator("[data-calendar-task-id]").filter({hasText:"Daily series E2E"})
    await expect(instances).toHaveCount(7)
    await instances.nth(1).click({button:"right"})
    await page.getByRole("menuitem",{name:"Удалить",exact:true}).click()
    let dialog=page.getByRole("dialog",{name:"Удалить повторяющуюся задачу"})
    await dialog.getByRole("button",{name:"Только эту задачу"}).click()
    await expect(instances).toHaveCount(6)
    await instances.nth(2).click({button:"right"})
    await page.getByRole("menuitem",{name:"Удалить",exact:true}).click()
    await dialog.getByRole("button",{name:"Эту и все последующие"}).click()
    await expect(instances).toHaveCount(2)
    await page.getByRole("button",{name:"Следующий период",exact:true}).click()
    await expect(instances).toHaveCount(0)
  })

  test("moves and resizes timed events with touch pointers and discards canceled resize", async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    })

    try {
      const touchPage = await context.newPage()
      await touchPage.goto("http://127.0.0.1:8080/calendar")
      await expect(touchPage.locator(".nexora-calendar-page")).toBeVisible()

      const title = `E2E touch calendar task ${Date.now()}`
      await touchPage.locator(".nexora-calendar-period-bar").getByRole("button", { name: "Новый", exact: true }).click()
      const composer = touchPage.locator(".nexora-quick")
      await composer.getByPlaceholder("Название задачи").fill(title)
      await composer.getByLabel("Начало").fill("10:00")
      await composer.getByLabel("Конец").fill("11:00")
      await composer.getByRole("button", { name: "Создать" }).click()
      await expect(composer).toHaveCount(0)

      await touchPage.getByRole("button", { name: "Неделя", exact: true }).click()
      const task = touchPage.locator(".nexora-calendar-time-grid .nexora-calendar-event").filter({ hasText: title })
      await expect(task).toBeVisible()
      await expect(task.locator(".nexora-calendar-event-time")).toHaveText("10:00 - 11:00")
      await expect(task.locator(".nexora-calendar-event-duration")).toHaveText("1 час")

      const day = await task.evaluate((element) =>
        element.closest("[data-calendar-drop-grid='true']")?.getAttribute("data-calendar-drop-day"),
      )
      expect(day).toBeTruthy()
      const targetSlot = touchPage.locator(
        `.nexora-calendar-time-grid [data-calendar-drop-day="${day}"][data-calendar-drop-minutes="720"]`,
      )
      await targetSlot.scrollIntoViewIfNeeded()
      const targetBounds = await targetSlot.boundingBox()
      expect(targetBounds).not.toBeNull()

      expect(targetBounds.x).toBeGreaterThanOrEqual(0)
      expect(targetBounds.x + targetBounds.width).toBeLessThanOrEqual(390)
      const taskId = await task.getAttribute("data-calendar-task-id")
      expect(taskId).toBeTruthy()

      const dragHandle = task.locator(".nexora-calendar-drag-handle")
      await expect(dragHandle).toBeVisible()
      const targetSelector = `.nexora-calendar-time-grid [data-calendar-drop-day="${day}"][data-calendar-drop-minutes="720"]`
      await dispatchTouchPointerSequence(
        dragHandle,
        { x: targetBounds.x + targetBounds.width / 2, y: targetBounds.y + 1 },
        71,
        targetSelector,
      )

      const movedTask = touchPage.locator(`[data-calendar-task-id="${taskId}"]`)
      await expect(movedTask).toHaveCount(1)
      await expect(movedTask.locator(".nexora-calendar-event-time")).toHaveText("12:00 - 13:00")

      const resizeHandle = movedTask.locator(".nexora-calendar-resize-handle-end")
      const resizeBounds = await resizeHandle.boundingBox()
      expect(resizeBounds).not.toBeNull()
      const slotHeight = targetBounds.height
      await dispatchTouchPointerSequence(
        resizeHandle,
        { x: resizeBounds.x + resizeBounds.width / 2, y: resizeBounds.y + resizeBounds.height / 2 + slotHeight },
        72,
      )
      await expect(movedTask.locator(".nexora-calendar-event-time")).toHaveText("12:00 - 13:30")
      await expect(movedTask.locator(".nexora-calendar-event-duration")).toHaveText("1 час 30 минут")
      await expect(movedTask).toHaveAttribute("title", /1 час 30 минут/)

      const cancelBounds = await resizeHandle.boundingBox()
      expect(cancelBounds).not.toBeNull()
      await dispatchTouchPointerSequence(
        resizeHandle,
        { x: cancelBounds.x + cancelBounds.width / 2, y: cancelBounds.y + cancelBounds.height / 2 + slotHeight * 2 },
        73,
        null,
        "pointercancel",
      )
      await expect(movedTask.locator(".nexora-calendar-event-time")).toHaveText("12:00 - 13:30")
      await expect(movedTask.locator(".nexora-calendar-event-duration")).toHaveText("1 час 30 минут")
      await expect(movedTask).toHaveAttribute("title", /1 час 30 минут/)
    } finally {
      await context.close()
    }
  })

  test("keeps compact touch-event controls distinct and resizable", async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    })

    try {
      const touchPage = await context.newPage()
      await touchPage.goto("http://127.0.0.1:8080/calendar")
      await expect(touchPage.locator(".nexora-calendar-page")).toBeVisible()

      const title = `E2E compact touch task ${Date.now()}`
      await touchPage.locator(".nexora-calendar-period-bar").getByRole("button", { name: "Новый", exact: true }).click()
      const composer = touchPage.locator(".nexora-quick")
      await composer.getByPlaceholder("Название задачи").fill(title)
      await composer.getByLabel("Начало").fill("10:00")
      await composer.getByLabel("Конец").fill("10:15")
      await composer.getByRole("button", { name: "Создать" }).click()
      await expect(composer).toHaveCount(0)

      await touchPage.getByRole("button", { name: "Неделя", exact: true }).click()
      const task = touchPage.locator(".nexora-calendar-time-grid .nexora-calendar-event").filter({ hasText: title })
      await expect(task).toBeVisible()
      await expect(task).toHaveClass(/nexora-calendar-event-compact/)

      const startHandle = task.locator(".nexora-calendar-resize-handle-start")
      const endHandle = task.locator(".nexora-calendar-resize-handle-end")
      const dragHandle = task.locator(".nexora-calendar-drag-handle")
      await expect(startHandle).toBeVisible()
      await expect(endHandle).toBeVisible()
      await expect(dragHandle).toBeVisible()

      const geometry = await task.evaluate((element) => {
        const bounds = (selector) => {
          const rect = element.querySelector(selector).getBoundingClientRect()
          return { left: rect.left, right: rect.right, width: rect.width, height: rect.height }
        }
        const titleElement = element.querySelector(".nexora-calendar-event-title")
        return {
          start: bounds(".nexora-calendar-resize-handle-start"),
          end: bounds(".nexora-calendar-resize-handle-end"),
          drag: bounds(".nexora-calendar-drag-handle"),
          titleDisplay: getComputedStyle(titleElement).display,
          titleShadow: getComputedStyle(titleElement).textShadow,
          startTouchAction: getComputedStyle(element.querySelector(".nexora-calendar-resize-handle-start")).touchAction,
          endTouchAction: getComputedStyle(element.querySelector(".nexora-calendar-resize-handle-end")).touchAction,
        }
      })
      expect(geometry.start.width).toBeGreaterThanOrEqual(24)
      expect(geometry.end.width).toBeGreaterThanOrEqual(24)
      expect(geometry.start.height).toBeGreaterThanOrEqual(27)
      expect(geometry.end.height).toBeGreaterThanOrEqual(27)
      expect(geometry.start.right).toBeLessThan(geometry.end.left)
      expect(geometry.end.right).toBeLessThan(geometry.drag.left)
      expect(geometry.titleDisplay).not.toBe("none")
      expect(geometry.titleShadow).not.toBe("none")
      expect(geometry.startTouchAction).toBe("none")
      expect(geometry.endTouchAction).toBe("none")

      const day = await task.evaluate((element) =>
        element.closest("[data-calendar-drop-grid='true']")?.getAttribute("data-calendar-drop-day"),
      )
      expect(day).toBeTruthy()
      const nextSlot = touchPage.locator(
        `.nexora-calendar-time-grid [data-calendar-drop-day="${day}"][data-calendar-drop-minutes="630"]`,
      )
      await nextSlot.scrollIntoViewIfNeeded()
      const slotBounds = await nextSlot.boundingBox()
      expect(slotBounds).not.toBeNull()

      const resizeBounds = await endHandle.boundingBox()
      expect(resizeBounds).not.toBeNull()
      await dispatchTouchPointerSequence(
        endHandle,
        { x: resizeBounds.x + resizeBounds.width / 2, y: resizeBounds.y + resizeBounds.height / 2 + slotBounds.height },
        74,
      )
      await expect(task.locator(".nexora-calendar-event-time")).toHaveText("10:00 - 11:00")
    } finally {
      await context.close()
    }
  })

  test("keeps list-view task details readable without overlapping the mobile drag grip", async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 320, height: 740 },
      isMobile: true,
      hasTouch: true,
    })

    try {
      const touchPage = await context.newPage()
      await touchPage.goto("http://127.0.0.1:8080/calendar")
      await expect(touchPage.locator(".nexora-calendar-page")).toBeVisible()

      const title = `Narrow list view task ${Date.now()}`
      await touchPage.locator(".nexora-calendar-period-bar").getByRole("button", { name: "Новый", exact: true }).click()
      const composer = touchPage.locator(".nexora-quick")
      await composer.getByPlaceholder("Название задачи").fill(title)
      await composer.getByLabel("Начало").fill("10:00")
      await composer.getByLabel("Конец").fill("11:00")
      await composer.getByRole("button", { name: "Создать" }).click()
      await expect(composer).toHaveCount(0)

      await touchPage.getByRole("button", { name: "Список", exact: true }).click()
      const task = touchPage.locator(".nexora-calendar-list-event").filter({ hasText: title })
      await expect(task).toBeVisible()

      const geometry = await task.evaluate((element) => {
        const rect = (selector) => {
          const bounds = element.querySelector(selector).getBoundingClientRect()
          return { left: bounds.left, right: bounds.right, width: bounds.width }
        }
        const titleElement = element.querySelector(".nexora-calendar-list-title")
        const priorityElement = element.querySelector(".nexora-calendar-list-priority")
        const grip = element.querySelector(".nexora-calendar-drag-handle")
        const row = element.getBoundingClientRect()
        const card = element.closest(".nexora-calendar-card").getBoundingClientRect()
        return {
          row: { left: row.left, right: row.right },
          card: { left: card.left, right: card.right },
          time: rect(".nexora-calendar-list-time"),
          title: rect(".nexora-calendar-list-title"),
          priority: rect(".nexora-calendar-list-priority"),
          grip: grip.getBoundingClientRect().toJSON(),
          titleOverflow: getComputedStyle(titleElement).textOverflow,
          titleWhiteSpace: getComputedStyle(titleElement).whiteSpace,
          priorityOverflow: getComputedStyle(priorityElement).textOverflow,
        }
      })

      expect(geometry.row.left).toBeGreaterThanOrEqual(geometry.card.left)
      expect(geometry.row.right).toBeLessThanOrEqual(geometry.card.right)
      expect(geometry.time.right).toBeLessThanOrEqual(geometry.title.left + 1)
      expect(geometry.title.left).toBeGreaterThanOrEqual(geometry.time.right - 1)
      expect(geometry.title.right).toBeLessThanOrEqual(geometry.priority.left + 1)
      expect(geometry.priority.right).toBeLessThanOrEqual(geometry.grip.left + 1)
      expect(geometry.titleOverflow).toBe("ellipsis")
      expect(geometry.titleWhiteSpace).toBe("nowrap")
      expect(geometry.priorityOverflow).toBe("ellipsis")
      expect(geometry.title.width).toBeGreaterThan(24)
    } finally {
      await context.close()
    }
  })

  test("autoscrolls the Agenda viewport while a touch task drag is held at its edge", async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 740 },
      isMobile: true,
      hasTouch: true,
    })

    try {
      const touchPage = await context.newPage()
      await touchPage.goto("http://127.0.0.1:8080/calendar")
      await expect(touchPage.locator(".nexora-calendar-page")).toBeVisible()

      const title = `Agenda edge drag task ${Date.now()}`
      await touchPage.locator(".nexora-calendar-period-bar")
        .getByRole("button", { name: "Новый", exact: true }).click()
      const composer = touchPage.locator(".nexora-quick")
      await composer.getByPlaceholder("Название задачи").fill(title)
      await composer.getByLabel("Начало").fill("10:00")
      await composer.getByLabel("Конец").fill("11:00")
      await composer.getByRole("button", { name: "Создать" }).click()
      await expect(composer).toHaveCount(0)

      await touchPage.getByRole("button", { name: "Повестка дня", exact: true }).click()
      const task = touchPage.locator(".nexora-calendar-agenda-task").filter({ hasText: title })
      await expect(task).toBeVisible()

      const taskId = await task.getAttribute("data-calendar-task-id")
      const sourceDay = await task.evaluate((element) =>
        element.closest("[data-calendar-drop-day]")?.getAttribute("data-calendar-drop-day"),
      )
      expect(taskId).toBeTruthy()
      expect(sourceDay).toBeTruthy()

      const targetSection = touchPage.locator(".nexora-calendar-agenda-day").last()
      const targetDay = await targetSection.getAttribute("data-calendar-drop-day")
      expect(targetDay).toBeTruthy()
      expect(targetDay).not.toBe(sourceDay)

      const dragHandle = task.locator(".nexora-calendar-drag-handle")
      await expect(dragHandle).toBeVisible()
      const scrolledDuringDrag = await dragHandle.evaluate(async (element, options) => {
        const container = document.querySelector(".nexora-calendar-agenda-scroll")
        const dropTarget = document.querySelector(options.targetSelector)
        if (!container || !dropTarget) throw new Error("Agenda scroll region or drop day was not found")

        const containerBounds = container.getBoundingClientRect()
        const handleBounds = element.getBoundingClientRect()
        const start = {
          x: handleBounds.left + handleBounds.width / 2,
          y: handleBounds.top + handleBounds.height / 2,
        }
        const edgePoint = {
          x: containerBounds.left + Math.min(24, containerBounds.width / 4),
          y: containerBounds.bottom - 4,
        }
        const originalElementFromPoint = Object.getOwnPropertyDescriptor(document, "elementFromPoint")
        Object.defineProperty(document, "elementFromPoint", {
          configurable: true,
          writable: true,
          value: () => dropTarget,
        })
        Object.defineProperty(element, "setPointerCapture", {
          configurable: true,
          value: () => {},
        })

        const dispatch = (type, point) => element.dispatchEvent(new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          pointerId: options.pointerId,
          pointerType: "touch",
          isPrimary: true,
          clientX: point.x,
          clientY: point.y,
          button: 0,
          buttons: type === "pointerup" ? 0 : 1,
        }))

        try {
          dispatch("pointerdown", start)
          dispatch("pointermove", edgePoint)
          const deadline = performance.now() + 2000
          while (!container.scrollTop && performance.now() < deadline) {
            await new Promise(resolve => requestAnimationFrame(resolve))
          }
          const scrollTop = container.scrollTop
          dispatch("pointerup", edgePoint)
          return scrollTop
        } finally {
          if (originalElementFromPoint) Object.defineProperty(document, "elementFromPoint", originalElementFromPoint)
          else delete document.elementFromPoint
        }
      }, {
        targetSelector: `.nexora-calendar-agenda-day[data-calendar-drop-day="${targetDay}"]`,
        pointerId: 91,
      })

      expect(scrolledDuringDrag).toBeGreaterThan(0)
      const movedTask = touchPage.locator(`.nexora-calendar-agenda-day[data-calendar-drop-day="${targetDay}"] .nexora-calendar-agenda-task`)
        .filter({ hasText: title })
      await expect(movedTask).toBeVisible()
      await expect(touchPage.locator(`[data-calendar-task-id="${taskId}"]`)).toHaveCount(1)
    } finally {
      await context.close()
    }
  })

  test("keeps Agenda quick actions at touch-friendly size on narrow phones", async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 320, height: 740 },
      isMobile: true,
      hasTouch: true,
    })

    try {
      const touchPage = await context.newPage()
      await touchPage.goto("http://127.0.0.1:8080/calendar")
      await expect(touchPage.locator(".nexora-calendar-page")).toBeVisible()

      const title = `Agenda touch target task ${Date.now()}`
      await touchPage.locator(".nexora-calendar-period-bar").getByRole("button", { name: "Новый", exact: true }).click()
      const composer = touchPage.locator(".nexora-quick")
      await composer.getByPlaceholder("Название задачи").fill(title)
      await composer.getByLabel("Начало").fill("10:00")
      await composer.getByLabel("Конец").fill("11:00")
      await composer.getByRole("button", { name: "Создать" }).click()
      await expect(composer).toHaveCount(0)

      await touchPage.getByRole("button", { name: "Повестка дня", exact: true }).click()
      const task = touchPage.locator(".nexora-calendar-agenda-task").filter({ hasText: title })
      await expect(task).toBeVisible()

      const row = task.locator("..")
      const actions = row.locator(".nexora-calendar-agenda-actions button")
      await expect(actions).toHaveCount(2)
      const geometry = await row.evaluate((element) => {
        const actionButtons = [...element.querySelectorAll(".nexora-calendar-agenda-actions button")]
          .map((button) => {
            const rect = button.getBoundingClientRect()
            return { left: rect.left, right: rect.right, width: rect.width, height: rect.height }
          })
        const taskButton = element.querySelector(".nexora-calendar-agenda-task")
        const taskRect = taskButton.getBoundingClientRect()
        const grip = taskButton.querySelector(".nexora-calendar-drag-handle")
        const gripRect = grip.getBoundingClientRect()
        const rowRect = element.getBoundingClientRect()
        return {
          row: { left: rowRect.left, right: rowRect.right },
          task: { left: taskRect.left, right: taskRect.right, width: taskRect.width },
          grip: { left: gripRect.left, right: gripRect.right },
          actionButtons,
          titleWidth: element.querySelector(".nexora-calendar-agenda-task span").getBoundingClientRect().width,
        }
      })

      for (const button of geometry.actionButtons) {
        expect(button.width).toBeGreaterThanOrEqual(44)
        expect(button.height).toBeGreaterThanOrEqual(44)
        expect(button.left).toBeGreaterThanOrEqual(0)
        expect(button.right).toBeLessThanOrEqual(320)
      }
      expect(geometry.task.left).toBeGreaterThanOrEqual(geometry.row.left)
      expect(geometry.task.right).toBeLessThan(geometry.actionButtons[0].left)
      expect(geometry.grip.right).toBeLessThanOrEqual(geometry.task.right)
      expect(geometry.titleWidth).toBeGreaterThan(24)
    } finally {
      await context.close()
    }
  })

  test("highlights the current hour and keeps the now marker visible in day view", async ({ page }) => {
    await page.clock.install({ time: new Date(2026, 10, 30, 12, 15, 0) })
    await page.goto("http://127.0.0.1:8080/calendar")
    await expect(page.locator(".nexora-calendar-page")).toBeVisible()

    await page.getByRole("button", { name: "Сегодня", exact: true }).click()
    await page.getByRole("button", { name: "День", exact: true }).click()

    const region = page.getByRole("region", { name: "Календарь на выбранный день." })
    const currentHour = region.locator('[data-calendar-current-hour="true"]')
    const nowMarker = region.locator('[data-calendar-now-marker="true"]')

    await expect(currentHour).toBeVisible()
    await expect(currentHour).toHaveText("12:00")
    await expect(currentHour).toHaveClass(/nexora-calendar-time-label-current/)
    await expect(nowMarker).toBeVisible()

    await expect.poll(async () => {
      const viewport = await region.boundingBox()
      const marker = await nowMarker.boundingBox()
      if (!viewport || !marker) return false
      return marker.y >= viewport.y && marker.y <= viewport.y + viewport.height
    }).toBe(true)
  })

  test("opens quick create with the N shortcut and restores focus after Escape", async ({ page }) => {
    const trigger = page.locator(".nexora-calendar-period-bar").getByRole("button", { name: "Новый", exact: true })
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
    await page.locator(".nexora-calendar-period-bar").getByRole("button", { name: "Новый", exact: true }).click()

    const composer = page.locator(".nexora-quick")
    const title = `E2E calendar task ${Date.now()}`
    await composer.getByPlaceholder("Название задачи").fill(title)
    await composer.getByRole("button", { name: "На весь день" }).click()
    await expect(composer).toContainText("Весь день")
    await composer.getByRole("button", { name: "Создать" }).click()

    await expect(composer).toHaveCount(0)
    const event = page.locator(".nexora-calendar-month-grid [data-calendar-task-id]").filter({ hasText: title })
    await expect(event).toBeVisible()

    const eventStyle = await event.evaluate((element) => {
      const style = getComputedStyle(element)
      return {
        borderLeftWidth: style.borderLeftWidth,
        borderLeftColor: style.borderLeftColor,
        borderTopColor: style.borderTopColor,
        color: style.color,
        backgroundColor: style.backgroundColor,
        cellBackground: getComputedStyle(element.closest(".nexora-calendar-month-cell")).backgroundColor,
      }
    })
    expect(eventStyle.borderLeftWidth).toBe("3px")
    expect(eventStyle.borderLeftColor).not.toBe(eventStyle.borderTopColor)
    expect(eventStyle.color).not.toBe(eventStyle.borderLeftColor)
    expect(eventStyle.backgroundColor).not.toBe("rgba(0, 0, 0, 0)")
    expect(eventStyle.cellBackground).toBe("rgba(0, 0, 0, 0)")
  })

  test("navigates the weekly time grid with arrow keys and opens quick create", async ({ page }) => {
    await page.getByRole("button", { name: "Неделя", exact: true }).click()

    const grid = page.locator(".nexora-calendar-time-grid")
    await expect(grid).toBeVisible()
    const firstSlot = grid.locator('[data-calendar-drop-minutes][tabindex="0"]')
    await expect(firstSlot).toBeVisible()

    const first = await firstSlot.evaluate((element) => {
      const day = element.getAttribute("data-calendar-drop-day")
      const minutes = Number(element.getAttribute("data-calendar-drop-minutes"))
      const slots = Array.from(
        element.closest(".nexora-calendar-time-grid").querySelectorAll(
          '[data-calendar-drop-day="' + day + '"][data-calendar-drop-minutes]',
        ),
      )
      const next = slots[slots.indexOf(element) + 1]
      return {
        day,
        minutes,
        nextMinutes: next ? Number(next.getAttribute("data-calendar-drop-minutes")) : null,
      }
    })
    expect(first.day).not.toBeNull()
    expect(first.nextMinutes).not.toBeNull()
    expect(first.nextMinutes).toBeGreaterThan(first.minutes)

    await firstSlot.focus()
    await page.keyboard.press("ArrowDown")

    const nextVerticalSlot = grid.locator(
      '[data-calendar-drop-day="' + first.day + '"][data-calendar-drop-minutes="' + first.nextMinutes + '"]',
    )
    await expect(nextVerticalSlot).toBeFocused()

    const nextDay = await grid.locator('[data-calendar-drop-grid="true"]').evaluateAll((columns, currentDay) => {
      const days = columns.map((column) => column.getAttribute("data-calendar-drop-day"))
      return days[days.indexOf(currentDay) + 1] ?? null
    }, first.day)
    expect(nextDay).not.toBeNull()

    await page.keyboard.press("ArrowRight")
    const nextDaySlot = grid.locator(
      '[data-calendar-drop-day="' + nextDay + '"][data-calendar-drop-minutes="' + first.nextMinutes + '"]',
    )
    await expect(nextDaySlot).toBeFocused()

    await page.keyboard.press("Enter")
    const composer = page.locator(".nexora-quick")
    const titleInput = composer.getByPlaceholder("Название задачи")
    await expect(composer).toBeVisible()
    await expect(titleInput).toBeFocused()

    await page.keyboard.press("Escape")
    await expect(composer).toHaveCount(0)
    await expect(nextDaySlot).toBeFocused()
  })

  test("moves and resizes a timed event with keyboard shortcuts", async ({ page }) => {
    await page.getByRole("button", { name: "Неделя", exact: true }).click()

    const grid = page.locator(".nexora-calendar-time-grid")
    await expect(grid).toBeVisible()
    const firstSlot = grid.locator('[data-calendar-drop-minutes][tabindex="0"]')
    await expect(firstSlot).toBeVisible()

    const slot = await firstSlot.evaluate((element) => ({
      day: element.getAttribute("data-calendar-drop-day"),
      minutes: Number(element.getAttribute("data-calendar-drop-minutes")),
    }))
    expect(slot.day).not.toBeNull()

    await firstSlot.focus()
    await page.keyboard.press("Enter")

    const composer = page.locator(".nexora-quick")
    const titleInput = composer.getByPlaceholder("Название задачи")
    const title = `E2E keyboard event ${Date.now()}`
    await titleInput.fill(title)
    await composer.getByRole("button", { name: "Создать", exact: true }).click()

    const event = page.locator("[data-calendar-task-id]").filter({ hasText: title })
    await expect(event).toBeVisible()
    const eventStyle = await event.evaluate((element) => {
      const style = getComputedStyle(element)
      return {
        borderLeftWidth: style.borderLeftWidth,
        borderLeftColor: style.borderLeftColor,
        borderTopColor: style.borderTopColor,
        color: style.color,
      }
    })
    expect(eventStyle.borderLeftWidth).toBe("3px")
    expect(eventStyle.borderLeftColor).not.toBe(eventStyle.borderTopColor)
    expect(eventStyle.color).not.toBe(eventStyle.borderLeftColor)
    await event.focus()
    await expect(event).toBeFocused()

    const before = await event.evaluate((element) => ({
      day: element.closest('[data-calendar-drop-grid="true"]')?.getAttribute("data-calendar-drop-day"),
      range: element.querySelector(".nexora-calendar-event-time")?.textContent?.trim() ?? "",
    }))
    expect(before.day).toBe(slot.day)
    expect(before.range).toMatch(/^\d{2}:\d{2}\s*[–-]\s*\d{2}:\d{2}$/)

    await page.keyboard.press("Control+ArrowRight")
    await expect(event).toBeFocused()

    const moved = await event.evaluate((element) => ({
      day: element.closest('[data-calendar-drop-grid="true"]')?.getAttribute("data-calendar-drop-day"),
      range: element.querySelector(".nexora-calendar-event-time")?.textContent?.trim() ?? "",
    }))
    const expectedDay = new Date(`${before.day}T12:00:00`)
    expectedDay.setDate(expectedDay.getDate() + 1)
    expect(moved.day).toBe(expectedDay.toISOString().slice(0, 10))
    expect(moved.range).toBe(before.range)

    await page.keyboard.press("Shift+ArrowDown")
    const resized = await event.locator(".nexora-calendar-event-time").textContent()
    expect(resized).not.toBeNull()
    const parseRange = (value) => {
      const match = value.match(/(\d{2}):(\d{2})\s*[–-]\s*(\d{2}):(\d{2})/)
      if (!match) return null
      return {
        start: Number(match[1]) * 60 + Number(match[2]),
        end: Number(match[3]) * 60 + Number(match[4]),
      }
    }
    const previousRange = parseRange(before.range)
    const nextRange = parseRange(resized)
    expect(previousRange).not.toBeNull()
    expect(nextRange).not.toBeNull()
    expect(nextRange.start).toBe(previousRange.start)
    expect(nextRange.end).toBeGreaterThan(previousRange.end)
    await expect(event).toBeFocused()
  })

  test("moves an all-day task to the next date with keyboard shortcuts", async ({ page }) => {
    await page.getByRole("button", { name: "Месяц", exact: true }).click()
    await page.locator(".nexora-calendar-period-bar").getByRole("button", { name: "Новый", exact: true }).click()

    const composer = page.locator(".nexora-quick")
    const title = `E2E month keyboard task ${Date.now()}`
    await composer.getByPlaceholder("Название задачи").fill(title)
    await composer.getByRole("button", { name: "На весь день", exact: true }).click()
    await expect(composer).toContainText("Весь день")
    await composer.getByRole("button", { name: "Создать", exact: true }).click()

    const event = page.locator(".nexora-calendar-month-grid [data-calendar-task-id]").filter({ hasText: title })
    await expect(event).toBeVisible()
    await event.focus()
    await expect(event).toBeFocused()

    const previousDay = await event.evaluate((element) =>
      element.closest("[data-calendar-drop-day]")?.getAttribute("data-calendar-drop-day") ?? null,
    )
    expect(previousDay).not.toBeNull()

    await event.press("Control+ArrowRight")

    const announcement = page.locator(".nexora-calendar-page > span[aria-live='polite']")
    await expect(announcement).toContainText("перемещена на")
    const persistedTask = await page.evaluate((taskTitle) => {
      const raw = localStorage.getItem("nexora-v1")
      if (!raw) return null
      const parsed = JSON.parse(raw)
      const task = (parsed.state?.tasks ?? parsed.tasks ?? []).find((item) => item.title === taskTitle)
      return task ? {
        id: task.id,
        scheduledDate: task.scheduledDate ?? null,
        dueDate: task.dueDate ?? null,
        startAt: task.startAt ?? null,
        allDay: task.allDay ?? false,
      } : null
    }, title)
    const expectedDay = new Date(`${previousDay}T12:00:00`)
    expectedDay.setDate(expectedDay.getDate() + 1)
    const targetDay = expectedDay.toISOString().slice(0, 10)
    expect(persistedTask).toMatchObject({ scheduledDate: targetDay, allDay: true })
    await expect(page.locator(".nexora-calendar-period-title")).toContainText(/декабрь/i)
    const movedEvent = page.locator(`[data-calendar-drop-day="${targetDay}"] [data-calendar-task-id]`).filter({ hasText: title })
    await expect(movedEvent).toBeVisible()
    await expect(movedEvent).toBeFocused()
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

    const expectedDate = new Date(`${currentDate}T12:00:00`)
    expectedDate.setDate(expectedDate.getDate() + 1)
    await expect(nextFocusedDay).toHaveAttribute("data-month-day", expectedDate.toISOString().slice(0, 10))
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


  test("keeps quick-create controls touch-friendly on narrow phones", async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 320, height: 640 },
      isMobile: true,
      hasTouch: true,
    })

    try {
      const mobilePage = await context.newPage()
      await mobilePage.goto("http://127.0.0.1:8080/calendar")
      await expect(mobilePage.locator(".nexora-calendar-page")).toBeVisible()
      await mobilePage.locator(".nexora-calendar-period-bar")
        .getByRole("button", { name: "Новый", exact: true }).click()

      const composer = mobilePage.locator(".nexora-quick")
      await expect(composer).toBeVisible()
      await composer.evaluate(async (element) => {
        await Promise.all(element.getAnimations().map((animation) => animation.finished))
      })
      const controls = [
        composer.locator(".nexora-quick-close"),
        composer.locator(".nexora-quick-input"),
        composer.locator(".nexora-quick-toggle"),
        composer.locator(".nexora-quick-actions button"),
      ]
      for (const control of controls) {
        const count = await control.count()
        for (let index = 0; index < count; index += 1) {
          const box = await control.nth(index).boundingBox()
          expect(box).not.toBeNull()
          expect(box.width).toBeGreaterThanOrEqual(44)
          expect(box.height).toBeGreaterThanOrEqual(44)
        }
      }
      const composerBox = await composer.boundingBox()
      expect(composerBox).not.toBeNull()
      expect(composerBox.width).toBeLessThanOrEqual(304)
      expect(composerBox.x).toBeGreaterThanOrEqual(0)
      expect(composerBox.x + composerBox.width).toBeLessThanOrEqual(320)
    } finally {
      await context.close()
    }
  })




  test("edits and restores BYSETPOS in the recurrence editor", async ({ page }) => {
    const title = `BYSETPOS editor task ${Date.now()}`
    await page.locator(".nexora-calendar-period-bar")
      .getByRole("button", { name: "Новый", exact: true }).click()

    const composer = page.locator(".nexora-quick")
    await composer.getByPlaceholder("Название задачи").fill(title)
    await composer.getByRole("button", { name: "На весь день" }).click()
    await composer.getByRole("button", { name: "Создать" }).click()
    await expect(composer).toHaveCount(0)

    const event = page.locator("[data-calendar-task-id]").filter({ hasText: title }).first()
    await expect(event).toBeVisible()
    await event.click()

    await page.getByText("Дополнительно", { exact: true }).click()
    const frequency = page.getByLabel("Частота повторения")
    await expect(frequency).toBeVisible()
    await frequency.selectOption("monthly")
    await page.getByLabel("День недели повторения").selectOption("1")
    await page.getByLabel("Порядок дня недели").selectOption("-1")

    const setPosition = page.getByLabel("Позиции совпадений BYSETPOS")
    await expect(setPosition).toBeEnabled()
    await setPosition.fill("-1")
    await expect(setPosition).toHaveValue("-1")

    await page.getByRole("button", { name: "✕" }).click()
    await expect(setPosition).toHaveCount(0)

    await event.click()
    await page.getByText("Дополнительно", { exact: true }).click()
    await expect(page.getByLabel("Частота повторения")).toHaveValue("monthly")
    await expect(page.getByLabel("Позиции совпадений BYSETPOS")).toHaveValue("-1")
  })

})
