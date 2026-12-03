import { useEffect, useMemo, useState } from "react"
import { ArrowDownLeft, ArrowUpRight, Download, Pencil, Plus, Trash2, Wallet } from "lucide-react"
import { DEFAULT_FINANCE_CURRENCIES, DEFAULT_FINANCE_EXPENSE_CATEGORIES, DEFAULT_FINANCE_INCOME_CATEGORIES, useNexora } from "@/lib/nexora/store"
import type { FinanceCurrency, FinanceKind, FinanceTransaction } from "@/lib/nexora/types"
import { Button, Card, Input, Select, Textarea } from "./ui"

const today = () => {
  const date = new Date()
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-")
}
const money = (value: number, currency: FinanceCurrency) => {
  try {
    return new Intl.NumberFormat("ru-RU", { style: "currency", currency, maximumFractionDigits: 2 }).format(value)
  } catch {
    return value.toLocaleString("ru-RU", { maximumFractionDigits: 2 }) + " " + currency
  }
}

export function FinancePage() {
  const transactions = useNexora((state) => state.transactions)
  const addTransaction = useNexora((state) => state.addFinanceTransaction)
  const updateTransaction = useNexora((state) => state.updateFinanceTransaction)
  const removeTransaction = useNexora((state) => state.removeFinanceTransaction)
  const projects = useNexora((state) => state.projects)
  const directions = useNexora((state) => state.directions)
  const settings = useNexora((state) => state.settings)
  const currencies = settings.financeCurrencies?.length ? settings.financeCurrencies : DEFAULT_FINANCE_CURRENCIES
  const incomeCategories = settings.financeIncomeCategories?.length ? settings.financeIncomeCategories : DEFAULT_FINANCE_INCOME_CATEGORIES
  const expenseCategories = settings.financeExpenseCategories?.length ? settings.financeExpenseCategories : DEFAULT_FINANCE_EXPENSE_CATEGORIES
  const defaultCurrency = currencies.includes(settings.financeDefaultCurrency ?? "")
    ? settings.financeDefaultCurrency as FinanceCurrency
    : currencies[0]

  const [kind, setKind] = useState<FinanceKind>("expense")
  const [amount, setAmount] = useState("")
  const [currency, setCurrency] = useState<FinanceCurrency>(defaultCurrency ?? "EUR")
  const [category, setCategory] = useState("Продукты")
  const [date, setDate] = useState(today())
  const [projectId, setProjectId] = useState("")
  const [directionId, setDirectionId] = useState("")
  const [description, setDescription] = useState("")
  const [editingId, setEditingId] = useState<string | null>(null)
  const [filter, setFilter] = useState<"all" | FinanceKind>("all")
  const [error, setError] = useState("")

  const categoryOptions = kind === "income" ? incomeCategories : expenseCategories
  const currencyOptions = editingId && !currencies.includes(currency) ? [...currencies, currency] : currencies

  useEffect(() => {
    if (!editingId && !currencies.includes(currency)) setCurrency(defaultCurrency ?? "EUR")
    if (!editingId && !categoryOptions.includes(category)) setCategory(categoryOptions[0] ?? "Другое")
  }, [currencies, defaultCurrency, categoryOptions, currency, category, editingId])

  const totals = useMemo(() => {
    const byCurrency = new Map<FinanceCurrency, { income: number; expense: number }>()
    for (const item of transactions) {
      const current = byCurrency.get(item.currency) ?? { income: 0, expense: 0 }
      current[item.kind] += item.amount
      byCurrency.set(item.currency, current)
    }
    return [...byCurrency.entries()]
  }, [transactions])

  const reset = () => {
    setEditingId(null); setAmount(""); setDescription(""); setProjectId(""); setDirectionId("")
    setDate(today()); setKind("expense"); setCurrency(defaultCurrency ?? "EUR"); setCategory(expenseCategories[0] ?? "Другое"); setError("")
  }

  const save = () => {
    const value = Number(amount.replace(",", "."))
    if (!Number.isFinite(value) || value <= 0) { setError("Укажи сумму больше нуля."); return }
    if (!category.trim() || !date) { setError("Укажи категорию и дату."); return }
    const input = { kind, amount: value, currency, category: category.trim(), date, projectId: projectId || undefined, directionId: directionId || undefined, description: description.trim() || undefined }
    if (editingId) updateTransaction(editingId, input)
    else addTransaction(input)
    reset()
  }

  const edit = (item: FinanceTransaction) => {
    setEditingId(item.id); setKind(item.kind); setAmount(String(item.amount)); setCurrency(item.currency)
    setCategory(item.category); setDate(item.date); setProjectId(item.projectId ?? "")
    setDirectionId(item.directionId ?? ""); setDescription(item.description ?? ""); setError("")
    window.scrollTo({ top: 0, behavior: "smooth" })
  }

  const exportCsv = () => {
    const rows = [["Дата","Тип","Сумма","Валюта","Категория","Проект","Направление","Описание"], ...transactions.map((item) => [
      item.date, item.kind === "income" ? "Доход" : "Расход", String(item.amount), item.currency, item.category,
      projects.find((project) => project.id === item.projectId)?.title ?? "",
      directions.find((direction) => direction.id === item.directionId)?.title ?? "", item.description ?? "",
    ])]
    const csv = "\uFEFF" + rows.map((row) => row.map((cell) => '"' + String(cell).replaceAll('"', '""') + '"').join(";")).join("\n")
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }))
    const link = document.createElement("a"); link.href = url; link.download = "nexora-finances.csv"; link.click()
    URL.revokeObjectURL(url)
  }

  const visible = transactions.filter((item) => filter === "all" || item.kind === filter).sort((a,b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))

  return <div className="space-y-6 p-4 md:p-6">
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div><p className="text-xs uppercase tracking-[.16em] text-muted">Личный учёт</p><h1 className="mt-1 text-2xl font-semibold">Финансы</h1><p className="mt-1 text-sm text-muted">Доходы и расходы, связанные с проектами и направлениями</p></div>
      <Button variant="secondary" onClick={exportCsv}><Download size={15}/> Экспорт CSV</Button>
    </header>

    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {totals.length ? totals.map(([code, value]) => <Card key={code} className="space-y-2 p-4">
        <p className="text-xs text-muted">Баланс · {code}</p>
        <p className="text-2xl font-semibold tabular-nums">{money(value.income - value.expense, code)}</p>
        <div className="flex justify-between text-xs"><span className="text-emerald-400">Доходы {money(value.income, code)}</span><span className="text-rose-400">Расходы {money(value.expense, code)}</span></div>
      </Card>) : <Card className="p-4 text-sm text-muted">Добавь первую операцию — здесь появится сводка.</Card>}
    </div>

    <Card className="space-y-4 p-4 md:p-5">
      <div className="flex items-center gap-2"><Wallet size={18}/><h2 className="font-medium">{editingId ? "Редактировать операцию" : "Новая операция"}</h2></div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant={kind === "income" ? "primary" : "secondary"} onClick={() => { setKind("income"); setCategory(incomeCategories[0] ?? "Другое") }}><ArrowDownLeft size={15}/> Доход</Button>
        <Button size="sm" variant={kind === "expense" ? "primary" : "secondary"} onClick={() => { setKind("expense"); setCategory(expenseCategories[0] ?? "Другое") }}><ArrowUpRight size={15}/> Расход</Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="space-y-1 text-xs text-muted">Сумма<Input inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0,00"/></label>
        <label className="space-y-1 text-xs text-muted">Валюта<Select value={currency} onChange={(event) => setCurrency(event.target.value as FinanceCurrency)}>{currencyOptions.map((code) => <option key={code} value={code}>{code}</option>)}</Select></label>
        <label className="space-y-1 text-xs text-muted">Категория<Select value={category} onChange={(event) => setCategory(event.target.value)}>{[...new Set([...categoryOptions, ...(editingId && !categoryOptions.includes(category) ? [category] : [])])].map((value) => <option key={value}>{value}</option>)}</Select></label>
        <label className="space-y-1 text-xs text-muted">Дата<Input type="date" value={date} onChange={(event) => setDate(event.target.value)}/></label>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-xs text-muted">Проект<Select value={projectId} onChange={(event) => { setProjectId(event.target.value); if (event.target.value) setDirectionId(projects.find((p) => p.id === event.target.value)?.directionId ?? "") }}><option value="">Без привязки</option>{projects.filter((project) => !project.archived).map((project) => <option key={project.id} value={project.id}>{project.title}</option>)}</Select></label>
        <label className="space-y-1 text-xs text-muted">Направление<Select value={directionId} onChange={(event) => setDirectionId(event.target.value)}><option value="">Без привязки</option>{directions.map((direction) => <option key={direction.id} value={direction.id}>{direction.title}</option>)}</Select></label>
      </div>
      <label className="block space-y-1 text-xs text-muted">Комментарий<Textarea rows={2} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="За что получены или на что потрачены деньги"/></label>
      {error && <p role="alert" className="text-sm text-rose-400">{error}</p>}
      <div className="flex justify-end gap-2">{editingId && <Button variant="ghost" onClick={reset}>Отмена</Button>}<Button onClick={save}><Plus size={15}/>{editingId ? "Сохранить" : "Добавить операцию"}</Button></div>
    </Card>

    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold">История операций</h2><div className="flex gap-1"><Button size="sm" variant={filter === "all" ? "primary" : "ghost"} onClick={() => setFilter("all")}>Все</Button><Button size="sm" variant={filter === "income" ? "primary" : "ghost"} onClick={() => setFilter("income")}>Доходы</Button><Button size="sm" variant={filter === "expense" ? "primary" : "ghost"} onClick={() => setFilter("expense")}>Расходы</Button></div></div>
      {visible.length ? <div className="space-y-2">{visible.map((item) => <Card key={item.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
        <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><span className={item.kind === "income" ? "text-emerald-400" : "text-rose-400"}>{item.kind === "income" ? <ArrowDownLeft size={15}/> : <ArrowUpRight size={15}/>}</span><strong className="text-sm">{item.category}</strong><span className="text-xs text-muted">{item.date}</span></div><p className="mt-1 text-xs text-muted">{item.description || "Без комментария"}{item.projectId ? " · " + (projects.find((p) => p.id === item.projectId)?.title ?? "Проект удалён") : ""}{item.directionId ? " · " + (directions.find((d) => d.id === item.directionId)?.title ?? "Направление удалено") : ""}</p></div>
        <div className="flex items-center gap-2"><strong className={item.kind === "income" ? "text-emerald-400" : "text-rose-400"}>{item.kind === "income" ? "+" : "−"}{money(item.amount, item.currency)}</strong><Button size="sm" variant="ghost" onClick={() => edit(item)} aria-label="Редактировать"><Pencil size={14}/></Button><Button size="sm" variant="ghost" onClick={() => removeTransaction(item.id)} aria-label="Удалить"><Trash2 size={14}/></Button></div>
      </Card>)}</div> : <Card className="p-8 text-center text-sm text-muted">Операций пока нет.</Card>}
    </section>
  </div>
}
