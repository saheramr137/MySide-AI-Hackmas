import type { Task } from "@myside/contracts";
import { CircleAlert } from "lucide-react";
import { arrangeTasks, type LocalView } from "./local-view";

interface TaskListProps {
  tasks: readonly Readonly<Task>[];
  view: LocalView;
}

export function TaskList({ tasks, view }: TaskListProps) {
  if (tasks.length === 0) {
    return <p className="px-5 py-10 text-muted-foreground">There are no tasks here yet.</p>;
  }
  const arranged = arrangeTasks(tasks, view.order);
  return view.layout === "table" ? <TaskTable tasks={arranged} /> : <TaskCards tasks={arranged} />;
}

type ArrangedTasks = Pick<TaskListProps, "tasks">;

function TaskTable({ tasks }: ArrangedTasks) {
  return (
    <table className="w-full text-start">
      <caption className="sr-only">Tasks</caption>
      <thead>
        <tr className="border-b text-sm text-muted-foreground">
          <th scope="col" className="px-5 py-3 text-start font-normal">
            Task
          </th>
          <th scope="col" className="w-32 px-5 py-3 text-start font-normal">
            Priority
          </th>
        </tr>
      </thead>
      <tbody>
        {tasks.map((task) => (
          <tr
            key={task.id}
            className="border-b last:border-b-0"
            style={{ viewTransitionName: task.id }}
          >
            <th scope="row" className="px-5 py-4 text-start font-medium">
              {task.title}
            </th>
            <td className="px-5 py-4 text-sm">
              <Priority value={task.priority} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function TaskCards({ tasks }: ArrangedTasks) {
  return (
    <ul aria-label="Tasks" className="grid gap-3 p-5 sm:grid-cols-2 xl:grid-cols-3">
      {tasks.map((task) => (
        <li
          key={task.id}
          data-urgent={task.priority === "urgent" || undefined}
          className="flex min-h-32 flex-col justify-between gap-6 rounded-lg border p-4 data-urgent:border-transparent data-urgent:bg-urgent-surface"
          style={{ viewTransitionName: task.id }}
        >
          <h2 className="text-lg leading-snug font-medium">{task.title}</h2>
          <p className="text-sm">
            <Priority value={task.priority} />
          </p>
        </li>
      ))}
    </ul>
  );
}

function Priority({ value }: { value: Task["priority"] }) {
  if (value === "normal") return <span className="flex text-muted-foreground">Normal</span>;
  return (
    <span className="flex items-center gap-1.5 font-medium text-urgent">
      <CircleAlert aria-hidden className="size-4" />
      Urgent
    </span>
  );
}
