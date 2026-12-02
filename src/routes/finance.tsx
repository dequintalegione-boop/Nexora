import { createFileRoute } from "@tanstack/react-router"
import { FinancePage } from "@/components/nexora/finance-page"

export const Route = createFileRoute("/finance")({
  component: FinancePage,
})
