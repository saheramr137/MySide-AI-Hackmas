import type { Task } from "@myside/contracts";
import type { Dataset } from "@/features/renderer/dataset";

const PRIORITY = {
  urgent: { label: "Urgent", rank: 0, tone: "attention" },
  normal: { label: "Normal", rank: 1, tone: "neutral" },
} as const;

export function tasksToDataset(tasks: readonly Readonly<Task>[]): Dataset {
  return {
    id: "tasks",
    label: "Tasks",
    titleLabel: "Task",
    emptyMessage: "There are no tasks here yet.",
    fields: [
      {
        key: "priority",
        label: "Priority",
        sortLabels: { asc: "urgent first", desc: "urgent last" },
      },
    ],
    records: tasks.map((task) => ({
      id: task.id,
      title: task.title,
      emphasized: task.priority === "urgent",
      values: { priority: { kind: "status", ...PRIORITY[task.priority] } },
    })),
  };
}
