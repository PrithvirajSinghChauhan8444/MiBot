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

export async function listSignalTasks(): Promise<BackendSignalTask[]> {
  const res = await apiRequest<SignalTasksResponse>('/api/signals/tasks');
  return res.tasks ?? [];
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

export function mapSignalTaskToTodo(task: BackendSignalTask): TodoTask {
  return {
    id: task.id,
    title: task.name,
    dueLabel: task.description || 'Today',
    listName: task.signal.replace(/^assistant\./, '') || 'Personal',
    completed: !task.enabled,
  };
}
