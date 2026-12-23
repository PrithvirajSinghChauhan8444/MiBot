import { apiRequest } from './client';
import type { TodoTask } from '../types/memory';

export interface BackendSignalTask {
  id: string;
  name: string;
  description?: string;
  signal: string;
  task_prompt: string;
  enabled: boolean;
  last_status?: string;
}

export interface SignalTasksResponse {
  count: number;
  tasks: BackendSignalTask[];
}

export const MANUAL_TASK_SIGNAL = 'assistant.manual_task';

export async function listSignalTasks(
  signal: string = MANUAL_TASK_SIGNAL
): Promise<BackendSignalTask[]> {
  const query = signal ? `?signal=${encodeURIComponent(signal)}` : '';
  const res = await apiRequest<SignalTasksResponse>(`/api/signals/tasks${query}`);
  const tasks = res.tasks ?? [];
  return signal ? tasks.filter((t) => t.signal === signal) : tasks;
}

export async function createSignalTask(input: {
  name: string;
  description?: string;
  signal?: string;
  taskPrompt?: string;
}): Promise<BackendSignalTask> {
  return apiRequest<BackendSignalTask>('/api/signals/tasks', {
    method: 'POST',
    body: {
      name: input.name,
      description: input.description,
      signal: input.signal ?? 'assistant.manual_task',
      task_prompt: input.taskPrompt ?? input.name,
      enabled: true,
    },
  });
}

export async function updateSignalTask(
  id: string,
  patch: { enabled?: boolean; name?: string; description?: string }
): Promise<BackendSignalTask> {
  return apiRequest<BackendSignalTask>('/api/signals/tasks', {
    method: 'PATCH',
    body: { id, ...patch },
  });
}

export async function deleteSignalTask(id: string): Promise<void> {
  await apiRequest(`/api/signals/tasks?id=${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function mapSignalTaskToTodo(task: BackendSignalTask): TodoTask {
  const listName =
    task.signal === MANUAL_TASK_SIGNAL
      ? 'Personal'
      : task.signal.replace(/^assistant\./, '') || 'Personal';
  return {
    id: task.id,
    title: task.name,
    due: task.description || undefined,
    dueLabel: task.description || undefined,
    listName,
    completed: !task.enabled,
    source: 'local',
  };
}
