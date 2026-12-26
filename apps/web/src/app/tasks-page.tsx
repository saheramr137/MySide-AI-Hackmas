import { genericTasks } from "@myside/contracts/fixtures";
import { tasksToDataset } from "@/adapters/tasks";
import type { RenderPlan } from "@/features/renderer/render-plan";
import { DatasetPage } from "./dataset-page";

const dataset = tasksToDataset(genericTasks);

const urgentCards: RenderPlan = {
  component: "cards",
  fields: ["priority"],
  sort: { field: "priority", direction: "asc" },
};

export function TasksPage() {
  return <DatasetPage dataset={dataset} alternative={urgentCards} />;
}
