import { createFileRoute } from "@tanstack/react-router"
import { WeeklyPage } from "@/components/nexora/weekly-page"

export const Route = createFileRoute("/weekly")({
  component: WeeklyPage,
})
