import { CheckCircle2, ListChecks, RotateCcw, Sparkles } from "lucide-react";
import type { TaskDto } from "../../types/TaskCardData";

function formatFinished(value: string | null | undefined): string {
  if (!value) return "Finished";
  const date = new Date(value);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);

  const time = date.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
  if (date.toDateString() === today.toDateString()) return `Today, ${time}`;
  if (date.toDateString() === yesterday.toDateString())
    return `Yesterday, ${time}`;
  return `${date.toLocaleDateString(undefined, { month: "short", day: "numeric" })}, ${time}`;
}

interface DoneTaskCardProps {
  task: TaskDto;
  onDoAgain: () => void;
}

function DoneTaskCard({ task, onDoAgain }: DoneTaskCardProps) {
  return (
    <div className="flex items-center gap-3 rounded-3xl border border-gray-100 bg-white px-4 py-3.5 shadow-sm">
      <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />

      <div className="min-w-0 flex-1">
        <p className="truncate font-medium text-gray-800">{task.title}</p>

        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-gray-400">
          <span className="whitespace-nowrap">
            {formatFinished(task.completedAt)}
          </span>
          {task.subTasks.length > 0 && (
            <span className="flex items-center gap-1 whitespace-nowrap rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-700">
              <ListChecks className="h-3 w-3" />
              {task.subTasks.length} steps
            </span>
          )}
          <span className="flex items-center gap-1 whitespace-nowrap rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-700">
            <Sparkles className="h-3 w-3" />
            {task.totalExp} XP
          </span>
        </div>
      </div>

      <button
        onClick={onDoAgain}
        className="flex shrink-0 items-center gap-1 rounded-full border border-emerald-200 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50"
      >
        <RotateCcw className="h-3.5 w-3.5" />
        Do again
      </button>
    </div>
  );
}

export default DoneTaskCard;
