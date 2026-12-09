import { useEffect, useRef, useState } from "react"
import { installApp, requestPersistentStorage, useInstallStatus } from "@/lib/nexora/pwa"
import { Button, Card } from "./ui"

const isAppleMobile = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)

export function PwaSettings() {
  const installStatus = useInstallStatus()
  const [showInstructions, setShowInstructions] = useState(false)
  const [storage, setStorage] = useState("")
  const [requestingStorage, setRequestingStorage] = useState(false)

  useEffect(() => {
    void navigator.storage?.persisted?.().then((granted) => {
      if (granted) setStorage("Постоянное хранилище разрешено браузером.")
    }).catch(() => {})
  }, [])

  async function enableStorage() {
    setRequestingStorage(true)
    try {
      const granted = await requestPersistentStorage()
      setStorage(granted
        ? "Постоянное хранилище разрешено браузером."
        : "Браузер не предоставил постоянное хранилище. Данные по-прежнему сохраняются в этом профиле браузера.")
    } catch {
      setStorage("Не удалось запросить постоянное хранилище.")
    } finally {
      setRequestingStorage(false)
    }
  }

  return (
    <Card className="space-y-3 p-4">
      <h2 className="font-medium">Приложение Nexora</h2>
      <p className="text-sm text-muted">
        Установка и обновления сохраняют данные этого профиля браузера. Очистка данных сайта может удалить профиль.
      </p>
      <div className="flex flex-wrap gap-2">
        {installStatus === "installed" ? <span className="self-center text-sm">Приложение установлено</span> : (
          <Button variant="secondary" onClick={() => {
            if (installStatus === "ready") {
              void installApp().then((accepted) => {
                if (accepted) void enableStorage()
              }).catch(() => setShowInstructions(true))
            } else {
              setShowInstructions((visible) => !visible)
            }
          }}>
            Установить как приложение PWA
          </Button>
        )}
        <Button variant="secondary" disabled={requestingStorage} onClick={() => void enableStorage()}>
          Защитить локальные данные
        </Button>
      </div>
      {installStatus !== "installed" && showInstructions && (
        <p className="text-sm text-muted">
          {isAppleMobile
            ? "Откройте Nexora в Safari, нажмите «Поделиться» и выберите «На экран Домой». Перенос профиля между Safari и установленным приложением зависит от версии iOS. Для переноса используйте JSON-резервную копию во вкладке «Данные»."
            : "Откройте опубликованную Nexora в Edge или Chrome и выберите установку сайта как приложения в меню браузера."}
        </p>
      )}
      {storage && <p role="status" className="text-sm text-muted">{storage}</p>}
      {import.meta.env.PROD && navigator.userAgent.includes("Windows") && (
        <div className="space-y-2 border-t border-border pt-3">
          <h3 className="text-sm font-medium">Виджеты на рабочем столе Windows</h3>
          <p className="text-sm text-muted">
            Запустите программу после открытия Nexora в нужном профиле Microsoft Edge.
            Календарь, быстрая задача и таймер откроются поверх обоев.
          </p>
          <div className="flex flex-wrap gap-3 text-sm text-accent">
            <a className="underline" href={import.meta.env.BASE_URL + "downloads/NexoraWidgets-amd64.exe"} download>Скачать для Intel и AMD</a>
            <a className="underline" href={import.meta.env.BASE_URL + "downloads/NexoraWidgets-arm64.exe"} download>Скачать для ARM64</a>
          </div>
        </div>
      )}
      <p className="text-sm text-muted">
        В Windows 11 после установки через Microsoft Edge откройте панель Win + W и добавьте виджеты Nexora.
      </p>
    </Card>
  )
}

export function PwaUpdate() {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null)
  const [applying, setApplying] = useState(false)
  const [failed, setFailed] = useState(false)
  const [reloadAvailable, setReloadAvailable] = useState(false)
  const updateRequested = useRef(false)

  useEffect(() => {
    if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return
    const serviceWorker = navigator.serviceWorker
    let controller = serviceWorker.controller
    let registration: ServiceWorkerRegistration | undefined
    let installing: ServiceWorker | null = null
    let disposed = false
    let checkedAt = 0

    const check = () => {
      if (!registration || document.hidden || !navigator.onLine || Date.now() - checkedAt < 30_000) return
      checkedAt = Date.now()
      void registration.update().catch(() => {})
    }
    const showWaiting = () => {
      setWaiting(serviceWorker.controller ? registration?.waiting ?? null : null)
    }
    const watchInstallation = () => {
      installing?.removeEventListener("statechange", showWaiting)
      installing = registration?.installing ?? null
      installing?.addEventListener("statechange", showWaiting)
      showWaiting()
    }
    const controllerChanged = () => {
      const next = serviceWorker.controller
      if (next && controller && next !== controller) {
        setWaiting(null)
        setFailed(false)
        if (updateRequested.current) {
          window.location.reload()
          return
        }
        setApplying(false)
        setReloadAvailable(true)
      }
      controller = next
    }

    serviceWorker.addEventListener("controllerchange", controllerChanged)
    document.addEventListener("visibilitychange", check)
    window.addEventListener("online", check)
    const interval = window.setInterval(check, 60_000)
    void serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { updateViaCache: "none" }).then((result) => {
      if (disposed) return
      registration = result
      registration.addEventListener("updatefound", watchInstallation)
      watchInstallation()
      check()
    }).catch((error: unknown) => console.error("Не удалось запустить офлайн-режим Nexora:", error))

    return () => {
      disposed = true
      window.clearInterval(interval)
      serviceWorker.removeEventListener("controllerchange", controllerChanged)
      document.removeEventListener("visibilitychange", check)
      window.removeEventListener("online", check)
      registration?.removeEventListener("updatefound", watchInstallation)
      installing?.removeEventListener("statechange", showWaiting)
    }
  }, [])

  useEffect(() => {
    if (!applying) return
    const timeout = window.setTimeout(() => {
      updateRequested.current = false
      setApplying(false)
      setFailed(true)
    }, 15_000)
    return () => window.clearTimeout(timeout)
  }, [applying])

  if (!waiting && !reloadAvailable) return null

  return (
    <aside className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-2 border-b border-border bg-[#10141b] px-4 py-2" aria-label="Обновление Nexora">
      <p role="status" className="text-sm">
        {failed ? "Обновление не применилось. Попробуйте ещё раз." : "Доступно обновление Nexora"}
      </p>
      <Button size="sm" disabled={applying} onClick={() => {
        if (reloadAvailable) {
          window.location.reload()
          return
        }
        setFailed(false)
        updateRequested.current = true
        setApplying(true)
        waiting?.postMessage({ type: "SKIP_WAITING" })
      }}>
        {applying ? "Обновляем…" : "Обновить"}
      </Button>
    </aside>
  )
}
