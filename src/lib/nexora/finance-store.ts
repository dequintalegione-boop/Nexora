import { create } from "zustand"
import { persist } from "zustand/middleware"

export type FinanceKind = "income" | "expense"
export type FinanceCurrency = "RUB" | "EUR" | "USD"

export interface FinanceTransaction {
  id: string
  kind: FinanceKind
  amount: number
  currency: FinanceCurrency
  category: string
  date: string
  description?: string
  projectId?: string
  directionId?: string
  createdAt: string
  updatedAt: string
}

interface FinanceState {
  transactions: FinanceTransaction[]
  addTransaction: (input: Omit<FinanceTransaction, "id" | "createdAt" | "updatedAt">) => string
  updateTransaction: (id: string, patch: Partial<Omit<FinanceTransaction, "id" | "createdAt">>) => void
  removeTransaction: (id: string) => void
}

const id = () => `txn_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`

export const useFinanceStore = create<FinanceState>()(persist((set) => ({
  transactions: [],
  addTransaction: (input) => {
    const transactionId = id()
    const now = new Date().toISOString()
    set((state) => ({ transactions: [{ ...input, id: transactionId, createdAt: now, updatedAt: now }, ...state.transactions] }))
    return transactionId
  },
  updateTransaction: (transactionId, patch) => set((state) => ({
    transactions: state.transactions.map((item) => item.id === transactionId
      ? { ...item, ...patch, updatedAt: new Date().toISOString() }
      : item),
  })),
  removeTransaction: (transactionId) => set((state) => ({
    transactions: state.transactions.filter((item) => item.id !== transactionId),
  })),
}), {
  name: "nexora-finance-v1",
  version: 1,
  migrate: (persisted) => {
    const state = (persisted ?? {}) as Partial<FinanceState>
    return { transactions: Array.isArray(state.transactions) ? state.transactions : [] }
  },
}))
