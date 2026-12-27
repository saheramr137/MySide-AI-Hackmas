import { useQuery } from "@tanstack/react-query";
import { tasksToDataset } from "@/adapters/tasks";
import { useI18n } from "@/i18n/i18n";
import { tasksQuery, viewQuery } from "@/lib/queries";
import { DatasetPage } from "./dataset-page";
import { PendingPage } from "./pending-page";

export function TasksPage() {
  const i18n = useI18n();
  const { t, formatNumber } = i18n;
  const tasks = useQuery(tasksQuery);
  const view = useQuery(viewQuery("tasks"));

  if (!tasks.data || !view.data) return <PendingPage text={t.tasks} queries={[tasks, view]} />;

  const records = tasks.data.tasks;
  const urgent = records.filter((task) => task.priority === "urgent").length;
  return (
    <DatasetPage
      view={view.data}
      dataset={tasksToDataset(records, i18n)}
      brief={
        <p className="text-xl font-semibold text-balance">
          {t.tasks.brief(t.units.tasks(records.length, formatNumber), formatNumber(urgent))}
        </p>
      }
      offline={tasks.isError || view.isError}
    />
  );
}
