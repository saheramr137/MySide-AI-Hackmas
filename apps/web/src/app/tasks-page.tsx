import { genericTasks } from "@myside/contracts/fixtures";
import { tasksToDataset } from "@/adapters/tasks";
import { createSampleAgent } from "@/features/agent/sample/sample-agent";
import { useI18n } from "@/i18n/i18n";
import { DatasetPage } from "./dataset-page";

export function TasksPage() {
  const i18n = useI18n();
  const { t, formatNumber } = i18n;
  const urgent = genericTasks.filter((task) => task.priority === "urgent").length;
  return (
    <DatasetPage
      workspace="tasks"
      dataset={tasksToDataset(genericTasks, i18n)}
      brief={
        <p className="text-xl font-semibold text-balance">
          {t.tasks.brief(t.units.tasks(genericTasks.length, formatNumber), formatNumber(urgent))}
        </p>
      }
      agent={createSampleAgent("tasks", i18n)}
    />
  );
}
