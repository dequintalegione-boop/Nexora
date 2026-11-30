import { useEffect, useMemo, useState } from "react"
import { useNavigate, useSearch } from "@tanstack/react-router"
import { useNexora } from "@/lib/nexora/store"
import { addDays, isoDate } from "@/lib/nexora/dates"
import { doneTasksForDate, habitLogFor, habitsForDate, isHabitDone, openTasksForDate, overdueOpenTasks } from "@/lib/nexora/journal-day"
import { buildMetricsPatch, getWellbeingMetrics, readMetricValue } from "@/lib/nexora/wellbeing"
import { Button, Card, Input, Textarea } from "./ui"

const dateLabel = (value: string) => new Date(value + "T12:00:00").toLocaleDateString("ru-RU", { day: "numeric", month: "short", year: "numeric" })

export function JournalPage() {
  const navigate = useNavigate()
  const search = useSearch({ from: "/journal" })
  const entries = useNexora((s) => s.entries)
  const upsertEntry = useNexora((s) => s.upsertEntry)
  const habits = useNexora((s) => s.habits)
  const habitLogs = useNexora((s) => s.habitLogs)
  const tasks = useNexora((s) => s.tasks)
  const setHabitValue = useNexora((s) => s.setHabitValue)
  const clearHabitLog = useNexora((s) => s.clearHabitLog)
  const setTaskStatus = useNexora((s) => s.setTaskStatus)
  const settings = useNexora((s) => s.settings)
  const wellbeingMetrics = useMemo(() => getWellbeingMetrics(settings), [settings])
  const moodMetric = wellbeingMetrics.find((m) => m.legacyKey === "mood") ?? wellbeingMetrics.find((m) => m.id === "mood")
  const energyMetric = wellbeingMetrics.find((m) => m.legacyKey === "energy") ?? wellbeingMetrics.find((m) => m.id === "energy")
  const [date, setDate] = useState(search.date ?? isoDate())
  const [screen, setScreen] = useState<"home" | "list" | "editor">("home")
  const [metricValues, setMetricValues] = useState<Record<string, string>>({})
  const [focus, setFocus] = useState("")
  const [gratitude, setGratitude] = useState("")
  const [wins, setWins] = useState("")
  const [wentWell, setWentWell] = useState("")
  const [improve, setImprove] = useState("")
  const [thoughts, setThoughts] = useState("")
  const [notes, setNotes] = useState("")
  const [tomorrowFocus, setTomorrowFocus] = useState("")
  const [tomorrowNotes, setTomorrowNotes] = useState("")

  useEffect(() => { if (search.date) { setDate(search.date); setScreen("editor") } }, [search.date])
  useEffect(() => {
    const e = entries.find((x) => x.date === date)
    const next: Record<string, string> = {}
    for (const m of getWellbeingMetrics(settings)) {
      const v = readMetricValue(e, m)
      if (v != null) next[m.id] = String(v)
    }
    setMetricValues(next)
    setFocus(e?.focus ?? "")
    setGratitude(e?.reflection?.gratitude ?? "")
    setWins(e?.reflection?.wins ?? e?.wins ?? "")
    setWentWell(e?.reflection?.wentWell ?? "")
    setImprove(e?.reflection?.improve ?? "")
    setThoughts(e?.freeThoughts ?? "")
    setNotes(e?.notes ?? "")
    setTomorrowFocus(e?.tomorrowFocus ?? "")
    setTomorrowNotes(e?.tomorrowNotes ?? "")
  }, [date, entries, settings])

  const entry = entries.find((e) => e.date === date)
  const today = isoDate()
  const dayHabits = useMemo(() => habitsForDate(habits, date), [habits, date])
  const openTasks = useMemo(() => openTasksForDate(tasks, date), [tasks, date])
  const doneTasks = useMemo(() => doneTasksForDate(tasks, date), [tasks, date])
  const overdue = useMemo(() => overdueOpenTasks(tasks, date), [tasks, date])
  const habitsDoneCount = dayHabits.filter((h) => isHabitDone(habitLogFor(habitLogs, h.id, date), h)).length
  const sortedEntries = useMemo(() => [...entries].sort((a,b) => b.date.localeCompare(a.date)), [entries])
  const yearStart = new Date(new Date().getFullYear(), 0, 1)
  const heatStart = new Date(yearStart)
  heatStart.setDate(heatStart.getDate() - ((heatStart.getDay() + 6) % 7))
  const heatDays = Array.from({ length: 371 }, (_, i) => {
    const d = new Date(heatStart); d.setDate(heatStart.getDate() + i)
    const key = [d.getFullYear(), String(d.getMonth()+1).padStart(2,"0"), String(d.getDate()).padStart(2,"0")].join("-")
    return { key, entry: entries.find((item) => item.date === key) }
  }).filter((item) => item.key <= today && item.key >= `${yearStart.getFullYear()}-01-01`)
  const monthCount = new Set(entries.filter((e) => e.date.startsWith(today.slice(0,7))).map((e) => e.date)).size
  const streak = (() => { let count = 0; const cursor = new Date(today + "T12:00:00"); while (true) { const key = [cursor.getFullYear(),String(cursor.getMonth()+1).padStart(2,"0"),String(cursor.getDate()).padStart(2,"0")].join("-"); if (!entries.some((e)=>e.date===key)) break; count++; cursor.setDate(cursor.getDate()-1) } return count })()

  const save = () => {
    upsertEntry(date, {
      ...buildMetricsPatch(wellbeingMetrics, metricValues),
      focus: focus || undefined, notes: notes || undefined, wins: wins || undefined,
      reflection: { gratitude: gratitude || undefined, wins: wins || undefined, wentWell: wentWell || undefined, improve: improve || undefined },
      freeThoughts: thoughts || undefined, tomorrowFocus: tomorrowFocus || undefined, tomorrowNotes: tomorrowNotes || undefined,
    })
    setScreen("home")
  }
  const openEditor = (target: string) => { setDate(target); setScreen("editor") }
  const toggleHabit = (habitId: string) => {
    const habit = habits.find((item) => item.id === habitId)
    if (!habit) return
    const log = habitLogFor(habitLogs, habitId, date)
    if (isHabitDone(log, habit)) {
      if (window.confirm("Снять отметку о выполнении привычки за этот день?")) clearHabitLog(habitId, date)
    } else setHabitValue(habitId, date, true)
  }
  const renderScale = (metric: typeof moodMetric, fallbackId: string, label: string) => {
    if (!metric) return null
    const value = metricValues[metric.id] ?? ""
    const numeric = value === "" ? 0 : Number(value)
    return <div className="space-y-2">
      <div className="flex items-center justify-between"><label className="text-sm text-muted">{label}</label><span className="text-lg font-semibold tabular-nums">{value === "" ? "—" : value}<span className="ml-1 text-xs text-muted">/ 10</span></span></div>
      <input aria-label={label} type="range" min={0} max={10} step={1} value={value === "" ? 0 : numeric} onChange={(e) => setMetricValues((prev) => ({...prev, [metric.id]: e.target.value}))} className="w-full accent-[var(--color-accent)]" />
      <div className="flex justify-between text-[10px] text-muted"><span>0 · минимум</span><span>10 · максимум</span></div>
    </div>
  }

  if (screen === "home") return <div className="space-y-6 p-4 md:p-6">
    <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between"><div><h1 className="text-[28px] font-medium tracking-tight md:text-[34px]">Дневник</h1><p className="mt-1 text-sm text-muted">История записей, самочувствие и регулярность</p></div><div className="flex flex-wrap gap-2"><Button variant="secondary" onClick={() => setScreen("list")}>Все заметки списком</Button><Button onClick={() => openEditor(today)}>Записать за сегодня</Button></div></header>
    <div className="grid gap-3 sm:grid-cols-3">
      <Card className="p-4"><p className="text-xs text-muted">Всего записей</p><p className="mt-1 text-2xl font-semibold tabular-nums">{entries.length}</p></Card>
      <Card className="p-4"><p className="text-xs text-muted">Записей в этом месяце</p><p className="mt-1 text-2xl font-semibold tabular-nums">{monthCount}</p></Card>
      <Card className="p-4"><p className="text-xs text-muted">Текущая серия</p><p className="mt-1 text-2xl font-semibold tabular-nums">{streak} <span className="text-sm font-normal text-muted">дн.</span></p></Card>
    </div>
    <Card className="space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-[15px] font-medium">Активность дневника</h2><p className="mt-1 text-xs text-muted">Каждая ячейка — один день. Подсвечены дни с сохранённой записью.</p></div><span className="text-xs text-muted">{heatDays.filter((d)=>d.entry).length} дней с заметками</span></div>
      <div className="grid gap-[3px]" style={{gridTemplateColumns:"repeat(7,minmax(0,1fr))"}}>
        {heatDays.map((day) => <button key={day.key} type="button" title={day.entry ? `${dateLabel(day.key)} · есть запись` : `${dateLabel(day.key)} · нет записи`} onClick={() => day.entry && openEditor(day.key)} disabled={!day.entry} className={`aspect-square rounded-[3px] transition hover:ring-1 hover:ring-[var(--color-accent)] ${day.entry ? "bg-[var(--color-accent)]/80" : "bg-white/[0.06]"}`} />)}
      </div>
      <div className="flex items-center justify-end gap-2 text-[10px] text-muted"><span>Нет записи</span><span className="h-3 w-3 rounded-sm bg-white/[0.06]"/><span>Есть запись</span><span className="h-3 w-3 rounded-sm bg-[var(--color-accent)]/80"/></div>
    </Card>
    <div className="grid gap-3 md:grid-cols-2">
      <Card className="space-y-3 p-4"><h2 className="text-[15px] font-medium">Последние заметки</h2>{sortedEntries.slice(0,4).length ? sortedEntries.slice(0,4).map((item)=><button key={item.id} onClick={()=>openEditor(item.date)} className="flex w-full items-center justify-between gap-3 border-b border-white/[0.07] py-2 text-left last:border-0"><span className="text-sm">{dateLabel(item.date)}</span><span className="max-w-[65%] truncate text-xs text-muted">{item.focus || item.freeThoughts || item.notes || "Запись без заголовка"}</span></button>) : <p className="text-sm text-muted">Пока нет записей. Начните с сегодняшней заметки.</p>}</Card>
      <Card className="space-y-3 p-4"><h2 className="text-[15px] font-medium">Быстрый переход</h2><p className="text-sm text-muted">Можно открыть любой день с записью через тепловую карту или перейти к полному списку.</p><Button variant="secondary" onClick={()=>setScreen("list")}>Открыть архив заметок</Button><Button onClick={()=>openEditor(today)}>Новая запись за сегодня</Button></Card>
    </div>
  </div>

  if (screen === "list") return <div className="space-y-5 p-4 md:p-6">
    <header className="flex items-center justify-between gap-3"><div><h1 className="text-[28px] font-medium tracking-tight md:text-[34px]">Все заметки</h1><p className="mt-1 text-sm text-muted">{entries.length} сохранённых записей</p></div><Button variant="secondary" onClick={()=>setScreen("home")}>Назад к обзору</Button></header>
    {sortedEntries.length ? <div className="space-y-2">{sortedEntries.map((item)=> <Card key={item.id} className="p-4"><button className="w-full text-left" onClick={()=>openEditor(item.date)}><div className="flex items-center justify-between gap-3"><span className="font-medium">{dateLabel(item.date)}</span><span className="text-xs text-muted">Открыть →</span></div><p className="mt-2 line-clamp-2 text-sm text-muted">{item.focus || item.freeThoughts || item.notes || item.reflection?.wentWell || "Без текста"}</p><div className="mt-3 flex gap-4 text-xs text-muted">{item.mood != null && <span>Настроение: {item.mood}/10</span>}{item.energy != null && <span>Энергия: {item.energy}/10</span>}</div></button></Card>)}</div> : <Card className="p-8 text-center text-sm text-muted">Заметок пока нет.</Card>}
  </div>

  return <div className="mx-auto max-w-2xl space-y-6 p-4 md:p-6">
    <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div><button onClick={()=>setScreen("home")} className="mb-2 text-xs text-muted hover:text-white">← К обзору дневника</button><h1 className="text-[28px] font-medium tracking-tight">Запись дневника</h1><p className="mt-1 text-sm text-muted">{dateLabel(date)}</p></div><div className="flex items-center gap-2"><Button size="sm" variant="ghost" onClick={()=>setDate(addDays(date,-1))}>←</Button><Input type="date" value={date} onChange={(e)=>setDate(e.target.value)} className="w-40"/><Button size="sm" variant="ghost" onClick={()=>setDate(addDays(date,1))}>→</Button><Button size="sm" variant="ghost" onClick={()=>setDate(today)}>Сегодня</Button></div></header>
    <Card className="space-y-5 p-4"><h2 className="text-[15px] font-medium">Самочувствие</h2><div className="grid gap-5 sm:grid-cols-2">{renderScale(moodMetric,"mood","Настроение")}{renderScale(energyMetric,"energy","Энергия")}</div><div><label className="text-sm text-muted">Фокус дня</label><Input value={focus} onChange={(e)=>setFocus(e.target.value)} placeholder="Главное на этот день…"/></div></Card>
    <Card className="space-y-3 p-4"><div className="flex items-center justify-between gap-2"><h2 className="text-[15px] font-medium">Привычки</h2><span className="text-xs text-muted">{habitsDoneCount}/{dayHabits.length}</span></div>{dayHabits.length===0?<p className="text-sm text-muted">На этот день нет активных привычек</p>:<ul className="space-y-2">{dayHabits.map((h)=>{const log=habitLogFor(habitLogs,h.id,date);const done=isHabitDone(log,h);return <li key={h.id}><button type="button" aria-pressed={done} onClick={()=>toggleHabit(h.id)} className="flex w-full items-center gap-3 rounded-xl border border-white/10 px-3 py-2 text-left text-sm"><span className={`flex h-5 w-5 items-center justify-center rounded-md border ${done?"border-emerald-400/60 bg-emerald-500/20 text-emerald-300":"border-white/20"}`}>{done?"✓":""}</span>{h.title}</button></li>})}</ul>}</Card>
    <Card className="space-y-3 p-4"><div className="flex items-center justify-between gap-2"><h2 className="text-[15px] font-medium">Задачи на день</h2><Button size="sm" variant="ghost" onClick={()=>void navigate({to:"/tasks"})}>Все задачи</Button></div>{overdue.length>0&&<div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-2"><p className="mb-1 text-xs font-medium text-amber-200/80">Просроченные</p>{overdue.slice(0,5).map((t)=><div key={t.id} className="flex items-center justify-between gap-2 text-sm"><span>{t.title}</span><Button size="sm" variant="ghost" onClick={()=>setTaskStatus(t.id,"done")}>✓</Button></div>)}</div>}{openTasks.map((t)=><div key={t.id} className="flex items-center justify-between gap-2 text-sm"><span>{t.title}</span><Button size="sm" variant="ghost" onClick={()=>setTaskStatus(t.id,"done")}>Готово</Button></div>)}{doneTasks.map((t)=><p key={t.id} className="text-sm text-white/40 line-through">{t.title}</p>)}{!openTasks.length&&!doneTasks.length&&<p className="text-sm text-muted">Нет задач с датой на этот день</p>}</Card>
    <Card className="space-y-4 p-4"><h2 className="text-[15px] font-medium">Рефлексия</h2><div><label className="text-sm text-muted">Благодарность</label><Textarea value={gratitude} onChange={(e)=>setGratitude(e.target.value)} rows={2}/></div><div><label className="text-sm text-muted">Победы</label><Textarea value={wins} onChange={(e)=>setWins(e.target.value)} rows={2}/></div><div><label className="text-sm text-muted">Что прошло хорошо</label><Textarea value={wentWell} onChange={(e)=>setWentWell(e.target.value)} rows={2}/></div><div><label className="text-sm text-muted">Что улучшить</label><Textarea value={improve} onChange={(e)=>setImprove(e.target.value)} rows={2}/></div></Card>
    <Card className="space-y-4 p-4"><h2 className="text-[15px] font-medium">Заметки</h2><div><label className="text-sm text-muted">Свободные мысли</label><Textarea value={thoughts} onChange={(e)=>setThoughts(e.target.value)} rows={3}/></div><div><label className="text-sm text-muted">Прочие заметки</label><Textarea value={notes} onChange={(e)=>setNotes(e.target.value)} rows={2}/></div></Card>
    <Card className="space-y-4 p-4"><h2 className="text-[15px] font-medium">Завтра</h2><div><label className="text-sm text-muted">Главный результат</label><Input value={tomorrowFocus} onChange={(e)=>setTomorrowFocus(e.target.value)} placeholder="Что должно быть сделано завтра…"/></div><div><label className="text-sm text-muted">Подготовка</label><Textarea value={tomorrowNotes} onChange={(e)=>setTomorrowNotes(e.target.value)} rows={2}/></div></Card>
    <div className="flex gap-2"><Button onClick={save}>Сохранить запись</Button><Button variant="ghost" onClick={()=>setScreen("home")}>Отмена</Button>{!entry&&<span className="self-center text-xs text-muted">Новая запись</span>}</div>
  </div>
}
