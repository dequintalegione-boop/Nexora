import type { ActivePomodoroState, PomodoroPhase, PomodoroSettings } from "./types"

export const DEFAULT_POMODORO_SETTINGS: PomodoroSettings = {
  focusMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  cyclesBeforeLongBreak: 4,
  autoStartNext: false,
  soundEnabled: true,
  notifyOnPhaseEnd: true,
}

function boundedInteger(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, Math.round(value)))
}

export function normalizePomodoroSettings(
  value?: Partial<PomodoroSettings> | null,
): PomodoroSettings {
  return {
    focusMinutes: boundedInteger(value?.focusMinutes, DEFAULT_POMODORO_SETTINGS.focusMinutes, 1, 180),
    shortBreakMinutes: boundedInteger(value?.shortBreakMinutes, DEFAULT_POMODORO_SETTINGS.shortBreakMinutes, 1, 60),
    longBreakMinutes: boundedInteger(value?.longBreakMinutes, DEFAULT_POMODORO_SETTINGS.longBreakMinutes, 1, 90),
    cyclesBeforeLongBreak: boundedInteger(value?.cyclesBeforeLongBreak, DEFAULT_POMODORO_SETTINGS.cyclesBeforeLongBreak, 2, 12),
    autoStartNext: typeof value?.autoStartNext === "boolean"
      ? value.autoStartNext
      : DEFAULT_POMODORO_SETTINGS.autoStartNext,
    soundEnabled: typeof value?.soundEnabled === "boolean"
      ? value.soundEnabled
      : DEFAULT_POMODORO_SETTINGS.soundEnabled,
    notifyOnPhaseEnd: typeof value?.notifyOnPhaseEnd === "boolean"
      ? value.notifyOnPhaseEnd
      : DEFAULT_POMODORO_SETTINGS.notifyOnPhaseEnd,
  }
}

export function pomodoroPhaseLabel(phase: PomodoroPhase): string {
  if (phase === "focus") return "Фокус"
  if (phase === "long_break") return "Длинный перерыв"
  return "Короткий перерыв"
}

/** Short two-tone chime via Web Audio API (no external assets). */
export function playPomodoroChime(): void {
  if (typeof window === "undefined") return
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    const now = ctx.currentTime
    const tones = [
      { freq: 660, start: 0, dur: 0.12 },
      { freq: 880, start: 0.14, dur: 0.18 },
    ]
    for (const tone of tones) {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = "sine"
      osc.frequency.value = tone.freq
      gain.gain.setValueAtTime(0.0001, now + tone.start)
      gain.gain.exponentialRampToValueAtTime(0.18, now + tone.start + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + tone.start + tone.dur)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now + tone.start)
      osc.stop(now + tone.start + tone.dur + 0.02)
    }
    window.setTimeout(() => {
      void ctx.close().catch(() => undefined)
    }, 500)
  } catch {
    // Audio may be blocked until a user gesture; ignore.
  }
}

export function notifyPomodoroPhaseEnd(
  completedPhase: PomodoroPhase,
  nextPhase: PomodoroPhase | null,
  settings?: Partial<PomodoroSettings> | null,
): void {
  if (typeof window === "undefined") return
  const config = normalizePomodoroSettings(settings)
  if (config.soundEnabled) playPomodoroChime()
  if (!config.notifyOnPhaseEnd) return
  if (!("Notification" in window) || Notification.permission !== "granted") return
  const body = nextPhase
    ? `${pomodoroPhaseLabel(completedPhase)} завершён · далее: ${pomodoroPhaseLabel(nextPhase)}`
    : `${pomodoroPhaseLabel(completedPhase)} завершён`
  try {
    const notification = new Notification("Nexora · Pomodoro", {
      body,
      tag: "nexora-pomodoro-phase",
    })
    notification.onclick = () => {
      window.focus()
      notification.close()
    }
  } catch {
    // Notification API may throw in restricted contexts.
  }
}

export function getPomodoroPhaseDurationMs(phase: PomodoroPhase, settings: PomodoroSettings): number {
  const minutes = phase === "focus"
    ? settings.focusMinutes
    : phase === "short_break"
      ? settings.shortBreakMinutes
      : settings.longBreakMinutes
  return minutes * 60_000
}

export function getNextPomodoroPhase(
  phase: PomodoroPhase,
  completedFocusCycles: number,
  cyclesBeforeLongBreak: number,
): Pick<ActivePomodoroState, "phase" | "completedFocusCycles"> {
  if (phase === "focus") {
    const completed = completedFocusCycles + 1
    return {
      phase: completed >= cyclesBeforeLongBreak ? "long_break" : "short_break",
      completedFocusCycles: completed,
    }
  }
  if (phase === "long_break") return { phase: "focus", completedFocusCycles: 0 }
  return { phase: "focus", completedFocusCycles }
}
