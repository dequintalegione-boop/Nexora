import { useEffect, useState } from "react"
import { useNexora } from "@/lib/nexora/store"
import { addDays, isoDate } from "@/lib/nexora/dates"
import { Button, Card, Input, Textarea } from "./ui"

export function JournalPage() {
  const entries = useNexora((s) => s.entries)
  const upsertEntry = useNexora((s) => s.upsertEntry)
  const [date, setDate] = useState(isoDate())
  const entry = entries.find((e) => e.date === date)

  const [mood, setMood] = useState("")
  const [energy, setEnergy] = useState("")
  const [focus, setFocus] = useState("")
  const [gratitude, setGratitude] = useState("")
  const [wins, setWins] = useState("")
  const [wentWell, setWentWell] = useState("")
  const [improve, setImprove] = useState("")
  const [thoughts, setThoughts] = useState("")
  const [notes, setNotes] = useState("")
  const [tomorrowFocus, setTomorrowFocus] = useState("")
  const [tomorrowNotes, setTomorrowNotes] = useState("")

  useEffect(() => {
    const e = entries.find((x) => x.date === date)
    setMood(e?.mood != null ? String(e.mood) : "")
    setEnergy(e?.energy != null ? String(e.energy) : "")
    setFocus(e?.focus ?? "")
    setGratitude(e?.reflection?.gratitude ?? "")
    setWins(e?.reflection?.wins ?? e?.wins ?? "")
    setWentWell(e?.reflection?.wentWell ?? "")
    setImprove(e?.reflection?.improve ?? "")
    setThoughts(e?.freeThoughts ?? "")
    setNotes(e?.notes ?? "")
    setTomorrowFocus(e?.tomorrowFocus ?? "")
    setTomorrowNotes(e?.tomorrowNotes ?? "")
  }, [date, entries])

  const save = () => {
    upsertEntry(date, {
      mood: mood ? Number(mood) : undefined,
      energy: energy ? Number(energy) : undefined,
      focus: focus || undefined,
      notes: notes || undefined,
      wins: wins || undefined,
      reflection: {
        gratitude: gratitude || undefined,
        wins: wins || undefined,
        wentWell: wentWell || undefined,
        improve: improve || undefined,
      },
      freeThoughts: thoughts || undefined,
      tomorrowFocus: tomorrowFocus || undefined,
      tomorrowNotes: tomorrowNotes || undefined,
    })
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6 p-4 md:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Ежедневник</h1>
          <p className="mt-1 text-sm text-muted">Самочувствие, фокус, рефлексия и свободные мысли</p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="ghost" onClick={() => setDate(addDays(date, -1))}>
            ←
          </Button>
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-40" />
          <Button size="sm" variant="ghost" onClick={() => setDate(addDays(date, 1))}>
            →
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setDate(isoDate())}>
            Сегодня
          </Button>
        </div>
      </div>

      <Card className="space-y-4 p-4">
        <h2 className="text-[15px] font-medium">Самочувствие</h2>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="text-sm text-muted">Настроение (1–10)</label>
            <Input type="number" min={1} max={10} value={mood} onChange={(e) => setMood(e.target.value)} />
          </div>
          <div>
            <label className="text-sm text-muted">Энергия (1–10)</label>
            <Input type="number" min={1} max={10} value={energy} onChange={(e) => setEnergy(e.target.value)} />
          </div>
        </div>
        <div>
          <label className="text-sm text-muted">Фокус дня</label>
          <Input value={focus} onChange={(e) => setFocus(e.target.value)} placeholder="Главное на этот день…" />
        </div>
      </Card>

      <Card className="space-y-4 p-4">
        <h2 className="text-[15px] font-medium">Рефлексия</h2>
        <div>
          <label className="text-sm text-muted">Благодарность</label>
          <Textarea value={gratitude} onChange={(e) => setGratitude(e.target.value)} rows={2} />
        </div>
        <div>
          <label className="text-sm text-muted">Победы</label>
          <Textarea value={wins} onChange={(e) => setWins(e.target.value)} rows={2} />
        </div>
        <div>
          <label className="text-sm text-muted">Что прошло хорошо</label>
          <Textarea value={wentWell} onChange={(e) => setWentWell(e.target.value)} rows={2} />
        </div>
        <div>
          <label className="text-sm text-muted">Что улучшить</label>
          <Textarea value={improve} onChange={(e) => setImprove(e.target.value)} rows={2} />
        </div>
      </Card>

      <Card className="space-y-4 p-4">
        <h2 className="text-[15px] font-medium">Заметки</h2>
        <div>
          <label className="text-sm text-muted">Свободные мысли</label>
          <Textarea value={thoughts} onChange={(e) => setThoughts(e.target.value)} rows={3} />
        </div>
        <div>
          <label className="text-sm text-muted">Прочие заметки</label>
          <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
        </div>
      </Card>

      <Card className="space-y-4 p-4">
        <h2 className="text-[15px] font-medium">Завтра</h2>
        <div>
          <label className="text-sm text-muted">Главный результат</label>
          <Input value={tomorrowFocus} onChange={(e) => setTomorrowFocus(e.target.value)} placeholder="Что должно быть сделано завтра…" />
        </div>
        <div>
          <label className="text-sm text-muted">Подготовка</label>
          <Textarea value={tomorrowNotes} onChange={(e) => setTomorrowNotes(e.target.value)} rows={2} placeholder="Что подготовить с вечера…" />
        </div>
      </Card>

      <div className="flex gap-2">
        <Button onClick={save}>Сохранить</Button>
        {!entry && <span className="self-center text-xs text-muted">Записи за этот день ещё нет</span>}
      </div>
    </div>
  )
}
