import { genericTasks } from "@myside/contracts/fixtures";
import { tasksToDataset } from "@/adapters/tasks";
import { createSampleAgent } from "@/features/agent/sample/sample-agent";
import { useI18n } from "@/i18n/i18n";
import { DatasetPage } from "./dataset-page";

export function TasksPage() {
  const i18n = useI18n();
  return (
    <DatasetPage
      dataset={tasksToDataset(genericTasks, i18n.t)}
      agent={createSampleAgent("tasks", i18n)}
    />
  );
}
