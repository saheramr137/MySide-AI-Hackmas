import type { Task } from "@myside/contracts";
import type { Dataset } from "@/features/renderer/dataset";
import type { I18n } from "@/i18n/i18n";

export function tasksToDataset(
  tasks: readonly Readonly<Task>[],
  { t: { tasks: t } }: Pick<I18n, "t">,
): Dataset {
  const priority = {
    urgent: { kind: "status", label: t.urgent, rank: 0, tone: "attention" },
    normal: { kind: "status", label: t.normal, rank: 1, tone: "neutral" },
  } as const;
  return {
    id: "tasks",
    label: t.label,
    titleLabel: t.record,
    emptyMessage: t.empty,
    fields: [
      {
        key: "priority",
        label: t.priority,
        sortLabels: { asc: t.urgentFirst, desc: t.urgentLast },
      },
    ],
    records: tasks.map((task) => ({
      id: task.id,
      title: task.title,
      emphasized: task.priority === "urgent",
      values: { priority: priority[task.priority] },
    })),
  };
}
