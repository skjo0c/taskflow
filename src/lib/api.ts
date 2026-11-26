import type {
  HealthInfo,
  LastFetchMeta,
  Task,
  TaskFilterState,
  TaskPriority,
  TaskStats,
  TaskStatus,
  User,
} from '../types/index.ts';

let inMemoryToken: string | null = null;

export function setApiToken(token: string | null): void {
  inMemoryToken = token;
}

export function getApiToken(): string | null {
  return inMemoryToken;
}

export class ApiError extends Error {
  public readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function requestJson<T>(
  path: string,
  options: RequestInit = {}
): Promise<{ data: T; headers: Headers; durationMs: number; status: number }> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }

  const start = performance.now();
  const response = await fetch(path, { ...options, headers });
  const durationMs = Number((performance.now() - start).toFixed(1));

  let body: unknown = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    body = await response.json();
  }

  if (!response.ok) {
    const errorMsg =
      (body && typeof body === 'object' && 'error' in body && typeof (body as { error: unknown }).error === 'string'
        ? (body as { error: string }).error
        : null) || `Request failed (${response.status})`;
    throw new ApiError(errorMsg, response.status);
  }

  return { data: body as T, headers: response.headers, durationMs, status: response.status };
}

export async function loginRequest(email: string, password: string): Promise<{ token: string; user: User }> {
  const { data } = await requestJson<{ token: string; user: User }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  return data;
}

export async function registerRequest(
  email: string,
  password: string,
  name: string
): Promise<{ token: string; user: User }> {
  const { data } = await requestJson<{ token: string; user: User }>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ email, password, name }),
  });
  return data;
}

export async function fetchTasksRequest(
  filter: TaskFilterState
): Promise<{ tasks: Task[]; stats: TaskStats; meta: LastFetchMeta }> {
  const params = new URLSearchParams();
  if (filter.status !== 'all') params.set('status', filter.status);
  if (filter.priority !== 'all') params.set('priority', filter.priority);
  if (filter.category !== 'all') params.set('category', filter.category);
  if (filter.due !== 'all') params.set('due', filter.due);
  if (filter.search.trim()) params.set('search', filter.search.trim());
  if (filter.sort !== 'created_at') params.set('sort', filter.sort);

  const qs = params.toString();
  const { data, headers, durationMs } = await requestJson<{
    tasks: Task[];
    stats: TaskStats;
    cache: 'HIT' | 'MISS';
    durationMs: number;
  }>(`/api/tasks${qs ? `?${qs}` : ''}`);

  const remainingRaw = headers.get('X-RateLimit-Remaining');
  const rateLimitRemaining = remainingRaw !== null ? Number(remainingRaw) : null;
  const cacheHeader = headers.get('X-Cache');

  return {
    tasks: data.tasks,
    stats: data.stats,
    meta: {
      cache: cacheHeader === 'HIT' || data.cache === 'HIT' ? 'HIT' : 'MISS',
      durationMs,
      rateLimitRemaining: Number.isFinite(rateLimitRemaining) ? rateLimitRemaining : null,
    },
  };
}

export async function createTaskRequest(payload: {
  title: string;
  notes?: string;
  priority: TaskPriority;
  category: string;
  dueDate: string | null;
}): Promise<Task> {
  const { data } = await requestJson<{ task: Task }>('/api/tasks', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return data.task;
}

export async function updateTaskRequest(
  taskId: string,
  payload: Partial<{
    title: string;
    notes: string;
    status: TaskStatus;
    priority: TaskPriority;
    category: string;
    dueDate: string | null;
  }>
): Promise<Task> {
  const { data } = await requestJson<{ task: Task }>(`/api/tasks/${encodeURIComponent(taskId)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  return data.task;
}

export async function deleteTaskRequest(taskId: string): Promise<void> {
  await requestJson<{ deleted: boolean }>(`/api/tasks/${encodeURIComponent(taskId)}`, {
    method: 'DELETE',
  });
}

export async function clearCompletedTasksRequest(): Promise<number> {
  const { data } = await requestJson<{ deletedCount: number }>('/api/tasks/completed', {
    method: 'DELETE',
  });
  return data.deletedCount;
}

export async function fetchHealthRequest(): Promise<HealthInfo> {
  const { data } = await requestJson<HealthInfo>('/api/health');
  return data;
}

export async function rawApiCall(
  path: string,
  options: RequestInit = {}
): Promise<{ status: number; durationMs: number; cache: 'HIT' | 'MISS' | null; json: unknown }> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }

  const start = performance.now();
  const res = await fetch(path, { ...options, headers });
  const durationMs = performance.now() - start;
  const cacheHeader = res.headers.get('X-Cache');
  const cache = cacheHeader === 'HIT' || cacheHeader === 'MISS' ? cacheHeader : null;
  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }

  return { status: res.status, durationMs, cache, json };
}
