import {
  createContext,
  useContext,
  useEffect,
  useCallback,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { TaskDto } from "../types/TaskCardData";
import { TaskStatus } from "../types/TaskStatus";
import {
  createTask,
  deleteTask,
  getTasks,
  updateSubTaskStatus,
  updateTask,
  updateTaskStatus,
} from "../services/taskServices";
import { useUserProfileContext } from "./UserProfileContext";
import type { UpdateTaskRequest } from "../types/UpdateTaskRequest";
import type { CreateTaskRequest } from "../types/CreateTaskRequest";
import { usePet } from "./PetContext";
import { toDateKey } from "../utils/calendar";

export interface TaskCompletion {
  id: string;
  title: string;
  expGained: number; // what the server actually granted (after any late adjustment)
  coinsGained: number;
  bonusPets: number;
  rewardPercent: number; // 100 when finished on time
  lateMinutes: number; // 0 when finished on time
}

interface TaskContextValue {
  tasks: TaskDto[];
  visibleTasks: TaskDto[];
  activeTask: TaskDto | null;
  isLoading: boolean;
  error: string | null;
  isAnyTaskActive: boolean;
  hasEarnedStartXp: (taskId: string) => boolean;
  getStartedAt: (taskId: string) => number | undefined;
  handleStart: (task: TaskDto) => Promise<void>;
  handlePause: (task: TaskDto) => Promise<void>;
  handleFinish: (task: TaskDto) => Promise<void>;
  toggleSubtask: (taskId: string, subtaskIndex: number) => Promise<void>;
  handleDelete: (taskId: string) => void;
  handleCreate: (payload: CreateTaskRequest) => Promise<TaskDto>;
  handleUpdate: (
    taskId: string,
    payload: UpdateTaskRequest,
  ) => Promise<TaskDto>;
  completion: TaskCompletion | null;
  dismissCompletion: () => void;
  isCelebrationPending: boolean; // a finish is in progress or its overlay is open
  refreshTasks: () => Promise<void>;
}

// Subtasks always live in state sorted by position, so every consumer
// (cards, focus mode, editor, toggleSubtask's index) sees the same order.
function withSortedSubtasks(task: TaskDto): TaskDto {
  return {
    ...task,
    subTasks: [...task.subTasks].sort((a, b) => a.position - b.position),
  };
}

const TaskContext = createContext<TaskContextValue | null>(null);

export function TaskProvider({ children }: { children: ReactNode }) {
  const [tasks, setTasks] = useState<TaskDto[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [taskStartTimes, setTaskStartTimes] = useState<Record<string, number>>(
    {},
  );
  const [completion, setCompletion] = useState<TaskCompletion | null>(null);
  const [isFinishing, setIsFinishing] = useState(false);

  const { applyRewardProfile, claimStartTaskReward } = useUserProfileContext();
  const { refreshPet } = usePet();

  // Subtask saves still in flight, per task. Pause/finish wait for these so a
  // status response can't overwrite a toggle the server hasn't committed yet.
  const pendingSubtaskSaves = useRef(new Map<string, Set<Promise<unknown>>>());

  // Reload every task from the server (used on mount and by pull-to-refresh)
  const refreshTasks = useCallback(async () => {
    // Let in-flight subtask saves land first, so the reload doesn't show an old tick
    const pending = [...pendingSubtaskSaves.current.values()].flatMap((set) => [
      ...set,
    ]);
    if (pending.length > 0) await Promise.allSettled(pending);

    try {
      const list = await getTasks();
      setTasks(list.map(withSortedSubtasks));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load tasks.");
    }
  }, []);

  useEffect(() => {
    refreshTasks().finally(() => setIsLoading(false));
  }, [refreshTasks]);

  // Backfill a start time for any task that's already IN_PROGRESS when we
  // first see it (e.g. a page refresh mid-task) but only ONCE per task —
  // this must never overwrite an existing timestamp on a later tasks update,
  // or every unrelated state change (like toggling a subtask) would reset it.
  useEffect(() => {
    setTaskStartTimes((prev) => {
      let changed = false;
      const next = { ...prev };
      tasks.forEach((t) => {
        if (t.status === TaskStatus.IN_PROGRESS && !(t.taskId in next)) {
          next[t.taskId] = Date.now();
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  }, [tasks]);

  const isAnyTaskActive = tasks.some(
    (t) => t.status === TaskStatus.IN_PROGRESS,
  );
  // Finished tasks leave the list. A daily task finished today does too: its
  // next copy is already due tomorrow, so it returns on its own day.
  const todayKey = toDateKey(new Date());
  const visibleTasks = tasks.filter(
    (t) =>
      t.status !== TaskStatus.COMPLETE &&
      !(t.repeatDaily && t.dueDate > todayKey),
  );
  const activeTask =
    tasks.find((t) => t.status === TaskStatus.IN_PROGRESS) ?? null;

  /* ---------- helpers ---------- */

  function trackSubtaskSave(taskId: string, promise: Promise<unknown>) {
    const set = pendingSubtaskSaves.current.get(taskId) ?? new Set();
    set.add(promise);
    pendingSubtaskSaves.current.set(taskId, set);
    promise.finally(() => set.delete(promise));
  }

  async function waitForSubtaskSaves(taskId: string) {
    const set = pendingSubtaskSaves.current.get(taskId);
    if (set && set.size > 0) await Promise.allSettled([...set]);
  }

  async function updateStatus(
    taskId: string,
    status: TaskStatus,
  ): Promise<TaskDto | null> {
    if (!taskId) {
      console.error("updateStatus called with an empty taskId — aborting.");
      return null;
    }
    const updatedTask = withSortedSubtasks(
      await updateTaskStatus(taskId, status),
    );
    setTasks((prev) =>
      prev.map((t) => (t.taskId === taskId ? updatedTask : t)),
    );
    return updatedTask;
  }

  /* ---------- status actions ---------- */

  async function handleStart(task: TaskDto) {
    try {
      const updated = await updateStatus(task.taskId, TaskStatus.IN_PROGRESS);
      if (!updated) return;

      // Fresh timer every time a task is (re)started — consistent with pause
      // fully releasing the active slot rather than truly "resuming."
      setTaskStartTimes((prev) => ({ ...prev, [task.taskId]: Date.now() }));

      if (updated.startExpClaimed === false) {
        await claimStartTaskReward(task.taskId);
      }
    } catch (err) {
      console.error("Failed to start task:", err);
    }
  }

  async function handleFinish(task: TaskDto) {
    setIsFinishing(true);
    try {
      await waitForSubtaskSaves(task.taskId);

      let updated: TaskDto | null = null;
      try {
        updated = await updateStatus(task.taskId, TaskStatus.COMPLETE);
      } catch (err) {
        console.error("Failed to finish task:", err);
        return;
      }
      if (!updated) return;

      // Everything below comes from the server: the amounts already include
      // any late adjustment, so the frontend never calculates rewards itself.
      const expGained = updated.expGranted ?? 0;
      const coinsGained = updated.coinsGranted ?? 0;
      const rewardPercent = updated.rewardPercent ?? 100;
      const lateMinutes = updated.lateMinutes ?? 0;
      const bonusPets = updated.bonusPetsGranted ?? 0;

      // Update the header (EXP bar, level, Citrus) BEFORE opening the overlay,
      // so the overlay's level bar reads the new values.
      if (updated.profile) {
        applyRewardProfile(updated.profile, {
          exp: expGained,
          coins: coinsGained,
        });
      }

      // The pet changed on the server after EVERY finish: decay settled,
      // activity clock restarted, and maybe bonus pets granted.
      try {
        await refreshPet();
      } catch (err) {
        console.error("Failed to refresh pet:", err);
      }

      setCompletion({
        id: crypto.randomUUID(),
        title: task.title,
        expGained,
        coinsGained,
        bonusPets,
        rewardPercent,
        lateMinutes,
      });
    } finally {
      setIsFinishing(false);
    }
  }

  async function handlePause(task: TaskDto) {
    try {
      await waitForSubtaskSaves(task.taskId);
      await updateStatus(task.taskId, TaskStatus.INCOMPLETE);
    } catch (err) {
      console.error("Failed to pause task:", err);
    }
  }

  /* ---------- subtasks ---------- */

  async function toggleSubtask(
    taskId: string,
    subtaskIndex: number,
  ): Promise<void> {
    const task = tasks.find((t) => t.taskId === taskId);
    const target = task?.subTasks[subtaskIndex];
    if (!task || !target) return;

    const subTaskId = target.id;
    const nextValue = !target.isComplete;

    // Optimistic: flip it immediately (by id, so concurrent toggles don't clash)
    const setSubtask = (value: boolean) =>
      setTasks((prev) =>
        prev.map((t) =>
          t.taskId !== taskId
            ? t
            : {
                ...t,
                subTasks: t.subTasks.map((s) =>
                  s.id === subTaskId ? { ...s, isComplete: value } : s,
                ),
              },
        ),
      );

    setSubtask(nextValue);

    const request = updateSubTaskStatus(taskId, subTaskId, nextValue);
    trackSubtaskSave(taskId, request);

    try {
      await request;
    } catch (err) {
      console.error("Failed to update subtask:", err);
      setSubtask(!nextValue); // roll back
    }
  }

  /* ---------- CRUD ---------- */

  async function handleDelete(taskId: string) {
    setTasks((prev) => prev.filter((t) => t.taskId !== taskId));

    try {
      await deleteTask(taskId);
    } catch (err) {
      console.error("Failed to delete task: ", err);
    }
  }

  async function handleUpdate(
    taskId: string,
    payload: UpdateTaskRequest,
  ): Promise<TaskDto> {
    const updated = withSortedSubtasks(await updateTask(taskId, payload)); // throws ApiError on failure
    setTasks((prev) => prev.map((t) => (t.taskId === taskId ? updated : t)));
    return updated;
  }

  async function handleCreate(payload: CreateTaskRequest): Promise<TaskDto> {
    const created = withSortedSubtasks(await createTask(payload)); // throws ApiError on failure
    setTasks((prev) => [...prev, created]);
    return created;
  }

  return (
    <TaskContext.Provider
      value={{
        tasks,
        visibleTasks,
        activeTask,
        isLoading,
        error,
        isAnyTaskActive,
        hasEarnedStartXp: (taskId) => {
          const task = tasks.find((t) => t.taskId === taskId);
          return task?.startExpClaimed ?? false;
        },
        getStartedAt: (taskId) => taskStartTimes[taskId],
        handleCreate,
        handleStart,
        handleUpdate,
        handlePause,
        handleFinish,
        toggleSubtask,
        handleDelete,
        completion,
        dismissCompletion: () => setCompletion(null),
        isCelebrationPending: isFinishing || completion !== null,
        refreshTasks,
      }}
    >
      {children}
    </TaskContext.Provider>
  );
}

export function useTasks() {
  const ctx = useContext(TaskContext);
  if (!ctx) throw new Error("useTasks must be used within a TaskProvider");
  return ctx;
}
