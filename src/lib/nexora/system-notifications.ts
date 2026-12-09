export function canShowSystemNotifications() {
  return typeof window !== "undefined" && "Notification" in window && Notification.permission === "granted"
}

export async function showSystemNotification(title: string, options: NotificationOptions) {
  if (!canShowSystemNotifications()) return false

  const registration = await navigator.serviceWorker?.getRegistration()
  if (registration?.active) {
    await registration.showNotification(title, {
      icon: new URL("icon-192.png", registration.scope).href,
      ...options,
    })
  } else {
    const notification = new Notification(title, options)
    notification.onclick = () => {
      window.focus()
      notification.close()
    }
  }

  return true
}
