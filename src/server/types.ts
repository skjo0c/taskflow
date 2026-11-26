export type TaskStatus = 'active' | 'completed';
export type TaskPriority = 'low' | 'medium' | 'high';
export type TaskSort = 'due_date' | 'priority' | 'created_at';
export type DueFilter = 'all' | 'today' | 'overdue' | 'upcoming';

export interface UserRecord {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  createdAt: string;
}

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  createdAt: string;
}

export interface TaskRecord {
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

export interface TaskFilterQuery {
  status?: 'all' | TaskStatus;
  priority?: 'all' | TaskPriority;
  category?: string;
  due?: DueFilter;
  search?: string;
  sort?: TaskSort;
}

export interface TaskStats {
  total: number;
  active: number;
  completed: number;
  dueToday: number;
  highPriority: number;
  byCategory: Record<string, number>;
}

export interface CreateTaskInput {
  title: string;
  notes?: string;
  priority?: TaskPriority;
  category?: string;
  dueDate?: string | null;
}

export interface UpdateTaskInput {
  title?: string;
  notes?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  category?: string;
  dueDate?: string | null;
}

export interface TaskRepository {
  readonly mode: 'postgres' | 'memory';
  findUserByEmail(email: string): Promise<UserRecord | null>;
  findUserById(id: string): Promise<UserRecord | null>;
  createUser(email: string, name: string, passwordHash: string): Promise<UserRecord>;
  listTasks(userId: string, filter: TaskFilterQuery): Promise<{ tasks: TaskRecord[]; stats: TaskStats }>;
  createTask(userId: string, input: CreateTaskInput): Promise<TaskRecord>;
  updateTask(userId: string, taskId: string, input: UpdateTaskInput): Promise<TaskRecord | null>;
  deleteTask(userId: string, taskId: string): Promise<boolean>;
  clearCompletedTasks(userId: string): Promise<number>;
}

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetEpochSec: number;
}

export interface CacheStats {
  mode: 'redis' | 'memory';
  hits: number;
  misses: number;
  invalidations: number;
  rateLimitBlocks: number;
}

export interface CacheProvider {
  readonly mode: 'redis' | 'memory';
  getJson<T>(key: string): Promise<T | null>;
  setJson<T>(key: string, value: T, ttlSeconds: number): Promise<void>;
  getUserCacheVersion(userId: string): Promise<number>;
  bumpUserCacheVersion(userId: string): Promise<number>;
  checkRateLimit(bucketKey: string, limit: number, windowSeconds: number): Promise<RateLimitResult>;
  recordHit(): void;
  recordMiss(): void;
  recordRateLimitBlock(): void;
  getStats(): CacheStats;
}
