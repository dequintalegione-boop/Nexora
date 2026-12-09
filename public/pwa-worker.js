const widgetRoutes = {
  calendar: "calendar",
  "quick-task": "?widget=quick-task",
  timer: "timer",
}

const snapshotKey = new URL("widgets/profile-summary", self.registration.scope).href
const snapshotCache = "nexora-widget-summary-v1"
let updates = Promise.resolve()

function widgetDateKey(date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-")
}

function widgetData(tag, snapshot) {
  const now = new Date()
  if (tag === "calendar") {
    const day = widgetDateKey(now)
    const count = snapshot?.calendar[day]
    return {
      date: now.toLocaleDateString("ru-RU", { weekday: "long", day: "numeric", month: "long" }),
      summary: count === undefined ? "Откройте Nexora для обновления" : `Задач сегодня: ${count}`,
      week: Array.from({ length: 7 }, (_, index) => {
        const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + index)
        const tasks = snapshot?.calendar[widgetDateKey(date)]
        return {
          day: date.toLocaleDateString("ru-RU", { weekday: "short" }),
          date: String(date.getDate()),
          tasks: tasks === undefined ? "·" : String(tasks),
          weight: index === 0 ? "Bolder" : "Default",
        }
      }),
    }
  }
  if (tag !== "timer") return {}
  if (!snapshot) return { status: "Откройте Nexora для обновления" }
  const timer = snapshot.timer
  if (!timer) return { status: "Таймер остановлен" }
  const elapsed = timer.accumulated + (timer.paused ? 0 : Math.max(0, now.getTime() - timer.started))
  const minutes = Math.floor(elapsed / 60_000)
  if (timer.duration && elapsed >= timer.duration) return { status: "Время этапа вышло · откройте таймер" }
  return { status: `${timer.paused ? "На паузе" : "Идёт сессия"} · ${minutes} мин` }
}

async function renderWidgets(cache, tag) {
  const response = await cache.match(snapshotKey)
  const snapshot = response ? await response.json() : null
  const widgets = await self.widgets.matchAll(tag ? { installed: true, tag } : { installed: true })
  await Promise.all(widgets.map(async (widget) => {
    const { tag, msAcTemplate } = widget.definition
    if (!Object.hasOwn(widgetRoutes, tag)) return
    const templateResponse = await caches.match(msAcTemplate) ?? await fetch(msAcTemplate)
    if (!templateResponse.ok) return
    const template = await templateResponse.text()
    await self.widgets.updateByTag(tag, {
      template,
      data: JSON.stringify(widgetData(tag, snapshot)),
    })
  }))
}

function queueWidgetUpdate(event, tag, snapshot) {
  if (!self.widgets) return
  updates = updates.catch(() => {}).then(async () => {
    const cache = await caches.open(snapshotCache)
    if (snapshot) await cache.put(snapshotKey, Response.json(snapshot))
    await renderWidgets(cache, tag)
  })
  event.waitUntil(updates.catch((error) => console.warn("Nexora widgets:", error)))
}

self.addEventListener("activate", (event) => queueWidgetUpdate(event))
for (const name of ["widgetinstall", "widgetresume"]) {
  self.addEventListener(name, (event) => queueWidgetUpdate(event, event.widget?.definition?.tag))
}

self.addEventListener("message", (event) => {
  if (event.data?.type !== "NEXORA_WIDGET_PROFILE" || !event.source?.url.startsWith(self.registration.scope)) return
  queueWidgetUpdate(event, undefined, event.data.snapshot)
})

self.addEventListener("widgetclick", (event) => {
  if (!event.action?.startsWith("open-")) return
  const tag = event.action.slice("open-".length)
  if (!Object.hasOwn(widgetRoutes, tag)) return
  event.waitUntil(self.clients.openWindow(new URL(widgetRoutes[tag], self.registration.scope).href))
})

self.addEventListener("notificationclick", (event) => {
  event.notification.close()
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true })
    const existing = windows.find((client) => client.url.startsWith(self.registration.scope))
    if (existing) {
      await existing.focus()
    } else {
      await self.clients.openWindow(self.registration.scope)
    }
  })())
})
