import { DesktopWidget, readDesktopWidget } from "@/components/nexora/desktop-widgets"
import { useEffect, useState, type ReactNode } from "react"
import { RouterProvider } from "@tanstack/react-router"
import { router } from "@/router"
import { db } from "@/db"
import { Button } from "@/components/nexora/ui"
import { defaultSettings, useNexora } from "@/lib/nexora/store"
import { createAppInitializer } from "@/lib/nexora/app-initialization"
import type { LegacyProfileSnapshot } from "@/lib/nexora/legacy-migration"
import type { Persisted } from "@/lib/nexora/types"
import { runAutomaticBackupIfDue } from "@/lib/nexora/automatic-backup"

const desktopWidget = readDesktopWidget(window.location.search)
if (desktopWidget?.instance) {
  // The Windows launcher only attaches the three Edge windows it opened.
  document.title = `Nexora Desktop ${desktopWidget.instance} ${desktopWidget.widget}`
}

const initializeApp = createAppInitializer({
  isInitialized: () => useNexora.getState().settings.initialized,
  readLegacyProfile: async (): Promise<LegacyProfileSnapshot> => {
    await db.open()
    const [tasks, projects, directions, habits, habitLogs, entries, goals, sessions, settings] =
      await Promise.all([
        db.tasks.toArray(),
        db.projects.toArray(),
        db.directions.toArray(),
        db.habits.toArray(),
        db.habitLogs.toArray(),
        db.dailyEntries.toArray(),
        db.goals.toArray(),
        db.timeSessions.toArray(),
        db.settings.get("settings"),
      ])

    return { tasks, projects, directions, habits, habitLogs, entries, goals, sessions, settings }
  },
  getDefaultSettings: defaultSettings,
  replaceAll: (profile: Persisted) => useNexora.getState().replaceAll(profile),
  updateSettings: (patch) => useNexora.getState().updateSettings(patch),
})

type BootState =
  | { status: "pending" }
  | { status: "ready" }
  | { status: "error"; message: string }

function BootScreen({ children }: { children: ReactNode }) {
  return (
    <main className="flex h-full min-h-full items-center justify-center bg-[var(--color-bg)] px-6 text-[var(--color-text)]">
      <section
        className="glass-static flex w-full max-w-md flex-col items-center gap-4 px-7 py-9 text-center"
        aria-live="polite"
      >
        {children}
      </section>
    </main>
  )
}

function LoadingScreen() {
  return (
    <BootScreen>
      <span
        className="h-8 w-8 animate-spin rounded-full border-2 border-white/10 border-t-[var(--color-accent)]"
        aria-hidden="true"
      />
      <div>
        <h1 className="text-base font-medium">Подготавливаем Nexora</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Проверяем локальный профиль и переносим старые данные при необходимости.
        </p>
      </div>
    </BootScreen>
  )
}

function InitializationErrorScreen({
  message,
  onRetry,
}: {
  message: string
  onRetry: () => void
}) {
  return (
    <BootScreen>
      <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[color-mix(in_srgb,var(--color-danger)_14%,transparent)] text-[var(--color-danger)]">
        <span className="text-xl" aria-hidden="true">!</span>
      </div>
      <div>
        <h1 className="text-base font-medium">Не удалось подготовить профиль</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Nexora не откроет рабочие разделы, пока не завершится проверка данных. Исходная база IndexedDB не удалялась.
        </p>
        <p className="mt-3 break-words rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-left text-xs text-muted">
          {message}
        </p>
      </div>
      <Button onClick={onRetry} className="mt-1 w-full">
        Повторить попытку
      </Button>
    </BootScreen>
  )
}

export default function App() {
  const hydrated = useNexora((state) => state.hydrated)
  const [boot, setBoot] = useState<BootState>({ status: "pending" })
  const [retryAttempt, setRetryAttempt] = useState(0)

  useEffect(() => {
    if (!hydrated) return

    let active = true
    setBoot({ status: "pending" })

    initializeApp().then(
      () => {
        if (!desktopWidget) void runAutomaticBackupIfDue().catch((error: unknown) => {
          console.error("Не удалось создать локальную резервную копию:", error)
        })
        if (active) setBoot({ status: "ready" })
      },
      (error: unknown) => {
        console.error("Не удалось инициализировать Nexora:", error)
        if (active) {
          setBoot({
            status: "error",
            message: error instanceof Error ? error.message : "Неизвестная ошибка инициализации",
          })
        }
      },
    )

    return () => {
      active = false
    }
  }, [hydrated, retryAttempt])

  if (!hydrated || boot.status === "pending") return <LoadingScreen />
  if (boot.status === "error") {
    return (
      <InitializationErrorScreen
        message={boot.message}
        onRetry={() => setRetryAttempt((attempt) => attempt + 1)}
      />
    )
  }

  if (desktopWidget) return <DesktopWidget widget={desktopWidget.widget} />
  return <RouterProvider router={router} />
}
