import { genericTasks } from "@myside/contracts/fixtures";
import { tasksToDataset } from "@/adapters/tasks";
import type { RenderPlan } from "@/features/renderer/render-plan";
import { useI18n } from "@/i18n/i18n";
import { DatasetPage } from "./dataset-page";

const urgentCards: RenderPlan = {
  component: "cards",
  fields: ["priority"],
  sort: { field: "priority", direction: "asc" },
};

export function TasksPage() {
  const { t } = useI18n();
  return <DatasetPage dataset={tasksToDataset(genericTasks, t)} alternative={urgentCards} />;
}
