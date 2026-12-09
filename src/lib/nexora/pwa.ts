import { useSyncExternalStore } from "react"

interface InstallPromptEvent extends Event {
  prompt(): Promise<{ outcome: "accepted" | "dismissed" }>
}

const standalone = window.matchMedia("(display-mode: standalone)")
const listeners = new Set<() => void>()
let prompt: InstallPromptEvent | undefined
let installed = standalone.matches || (navigator as Navigator & { standalone?: boolean }).standalone === true

function notify() {
  listeners.forEach((listener) => listener())
}

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault()
  prompt = event as InstallPromptEvent
  notify()
})

window.addEventListener("appinstalled", () => {
  installed = true
  prompt = undefined
  notify()
})

standalone.addEventListener("change", () => {
  if (standalone.matches) {
    installed = true
    notify()
  }
})

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function useInstallStatus() {
  return useSyncExternalStore(subscribe, () => installed ? "installed" : prompt ? "ready" : "manual")
}

export async function installApp() {
  if (!prompt) return false
  const currentPrompt = prompt
  prompt = undefined
  try {
    const { outcome } = await currentPrompt.prompt()
    if (outcome === "accepted") installed = true
    return outcome === "accepted"
  } finally {
    notify()
  }
}

export async function requestPersistentStorage() {
  if (!navigator.storage?.persist) return false
  return navigator.storage.persist()
}
