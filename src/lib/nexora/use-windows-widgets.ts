import { useEffect } from "react"
import { getCalendarDayTaskCounts } from "./calendar"
import { addDays, isoDate } from "./dates"
import { expandTasksForView } from "./task-view-occurrences"
import { useNexora } from "./store"

export function useWindowsWidgets() {
  useEffect(() => {
    if (!import.meta.env.PROD || !("serviceWorker" in navigator) || !/Windows.*Edg\//.test(navigator.userAgent)) return
    const worker = navigator.serviceWorker

    function publish() {
      if (!worker.controller || document.hidden) return
      const { tasks, activeTimer } = useNexora.getState()
      const today = isoDate()
      const counts = getCalendarDayTaskCounts(expandTasksForView(tasks, { start: today, end: addDays(today, 6) }))
      const calendar = Object.fromEntries(Array.from({ length: 7 }, (_, index) => {
        const day = addDays(today, index)
        return [day, counts.get(day) ?? 0]
      }))
      const timer = activeTimer ? {
        started: new Date(activeTimer.startedAt).getTime(),
        accumulated: activeTimer.accumulatedMs ?? 0,
        paused: Boolean(activeTimer.pausedAt),
        duration: activeTimer.pomodoro?.phaseDurationMs,
      } : null
      worker.controller.postMessage({ type: "NEXORA_WIDGET_PROFILE", snapshot: { calendar, timer } })
    }

    const unsubscribe = useNexora.subscribe((state, previous) => {
      if (state.tasks !== previous.tasks || state.activeTimer !== previous.activeTimer) publish()
    })
    worker.addEventListener("controllerchange", publish)
    document.addEventListener("visibilitychange", publish)
    const interval = window.setInterval(publish, 60_000)
    publish()
    return () => {
      unsubscribe()
      worker.removeEventListener("controllerchange", publish)
      document.removeEventListener("visibilitychange", publish)
      window.clearInterval(interval)
    }
  }, [])
}
