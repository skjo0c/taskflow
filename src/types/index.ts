export type TaskStatus = 'active' | 'completed';
export type TaskPriority = 'low' | 'medium' | 'high';
export type TaskSort = 'created_at' | 'due_date' | 'priority';
export type DueFilter = 'all' | 'today' | 'overdue' | 'upcoming';

export interface User {
  id: string;
  email: string;
  name: string;
  createdAt: string;
}

export interface Task {
  id: string;
  userId: string;
  title: string;
  notes: string;
  status: TaskStatus;
  priority: TaskPriority;
  category: string;
  dueDate: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TaskFilterState {
  status: 'all' | TaskStatus;
  priority: 'all' | TaskPriority;
  category: string;
  due: DueFilter;
  search: string;
  sort: TaskSort;
}

export interface TaskStats {
  total: number;
  active: number;
  completed: number;
  dueToday: number;
  highPriority: number;
  byCategory: Record<string, number>;
}

export interface LastFetchMeta {
  cache: 'HIT' | 'MISS';
  durationMs: number;
  rateLimitRemaining: number | null;
}

export interface HealthInfo {
  status: string;
  storage: 'postgres' | 'memory';
  cache: 'redis' | 'memory';
  stats: {
    mode: 'redis' | 'memory';
    hits: number;
    misses: number;
    invalidations: number;
    rateLimitBlocks: number;
  };
  timestamp: string;
}

export interface BenchmarkResult {
  totalRequests: number;
  durationSec: number;
  throughputRps: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  cacheHits: number;
  cacheMisses: number;
  statusCounts: Record<number, number>;
}
