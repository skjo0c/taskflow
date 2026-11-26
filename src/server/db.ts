import crypto from 'node:crypto';
import { Pool } from 'pg';
import { hashPassword } from './auth.ts';
import type {
  CreateTaskInput,
  TaskFilterQuery,
  TaskPriority,
  TaskRecord,
  TaskRepository,
  TaskStats,
  UpdateTaskInput,
  UserRecord,
} from './types.ts';

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function addDaysIso(days: number): string {
  return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
}

const PRIORITY_RANK: Record<TaskPriority, number> = {
  high: 3,
  medium: 2,
  low: 1,
};

function computeStats(allTasks: TaskRecord[]): TaskStats {
  const today = todayIsoDate();
  const byCategory: Record<string, number> = {};
  let active = 0;
  let completed = 0;
  let dueToday = 0;
  let highPriority = 0;

  for (const t of allTasks) {
    if (t.status === 'active') active += 1;
    else completed += 1;

    if (t.dueDate === today && t.status === 'active') dueToday += 1;
    if (t.priority === 'high' && t.status === 'active') highPriority += 1;

    const cat = t.category || 'General';
    byCategory[cat] = (byCategory[cat] ?? 0) + 1;
  }

  return {
    total: allTasks.length,
    active,
    completed,
    dueToday,
    highPriority,
    byCategory,
  };
}

function applyFilterAndSort(allTasks: TaskRecord[], filter: TaskFilterQuery): TaskRecord[] {
  const today = todayIsoDate();
  const searchTerm = filter.search?.trim().toLowerCase() || '';

  const filtered = allTasks.filter((task) => {
    if (filter.status && filter.status !== 'all' && task.status !== filter.status) {
      return false;
    }
    if (filter.priority && filter.priority !== 'all' && task.priority !== filter.priority) {
      return false;
    }
    if (filter.category && filter.category !== 'all' && task.category !== filter.category) {
      return false;
    }
    if (filter.due && filter.due !== 'all') {
      if (!task.dueDate) return false;
      if (filter.due === 'today' && task.dueDate !== today) return false;
      if (filter.due === 'overdue' && !(task.dueDate < today && task.status === 'active')) return false;
      if (filter.due === 'upcoming' && !(task.dueDate >= today && task.status === 'active')) return false;
    }
    if (searchTerm) {
      const hay = `${task.title} ${task.notes} ${task.category}`.toLowerCase();
      if (!hay.includes(searchTerm)) return false;
    }
    return true;
  });

  const sortMode = filter.sort || 'created_at';
  filtered.sort((a, b) => {
    if (sortMode === 'priority') {
      const diff = PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority];
      if (diff !== 0) return diff;
    } else if (sortMode === 'due_date') {
      if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) {
        return a.dueDate.localeCompare(b.dueDate);
      }
      if (a.dueDate && !b.dueDate) return -1;
      if (!a.dueDate && b.dueDate) return 1;
    }
    return b.createdAt.localeCompare(a.createdAt);
  });

  return filtered;
}

class PostgresRepository implements TaskRepository {
  public readonly mode = 'postgres' as const;
  private pool: Pool;
  private schemaReadyPromise: Promise<void> | null = null;

  constructor(databaseUrl: string) {
    this.pool = new Pool({
      connectionString: databaseUrl,
      max: 20,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000,
    });

    this.pool.on('error', (err) => {
      console.error('Unexpected PostgreSQL pool error:', err.message);
    });
  }

  private async ensureSchema(): Promise<void> {
    if (!this.schemaReadyPromise) {
      this.schemaReadyPromise = (async () => {
        await this.pool.query(`
          CREATE TABLE IF NOT EXISTS users (
            id TEXT PRIMARY KEY,
            email TEXT NOT NULL UNIQUE,
            name TEXT NOT NULL,
            password_hash TEXT NOT NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          );

          CREATE TABLE IF NOT EXISTS tasks (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            title TEXT NOT NULL,
            notes TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL DEFAULT 'active',
            priority TEXT NOT NULL DEFAULT 'medium',
            category TEXT NOT NULL DEFAULT 'Work',
            due_date TEXT,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          );

          CREATE INDEX IF NOT EXISTS idx_tasks_user_status ON tasks(user_id, status);
          CREATE INDEX IF NOT EXISTS idx_tasks_user_priority ON tasks(user_id, priority);
          CREATE INDEX IF NOT EXISTS idx_tasks_user_due ON tasks(user_id, due_date);
        `);

        // Seed demo account if no demo account exists
        const demoEmail = 'demo@taskflow.dev';
        const existing = await this.pool.query('SELECT id FROM users WHERE email = $1', [demoEmail]);
        if (existing.rowCount === 0) {
          const demoId = crypto.randomUUID();
          await this.pool.query(
            'INSERT INTO users (id, email, name, password_hash) VALUES ($1, $2, $3, $4) ON CONFLICT (email) DO NOTHING',
            [demoId, demoEmail, 'Alex Rivera', hashPassword('demo1234')]
          );

          const seedTasks: Array<[string, string, string, string, string, string | null]> = [
            ['Configure Redis read-through cache keys', 'Verify versioned key invalidation on PATCH and DELETE mutations.', 'active', 'high', 'Engineering', todayIsoDate()],
            ['Run k6 25-VU baseline load test', 'Confirm p95 filtered read latency stays below 120ms.', 'active', 'high', 'Engineering', addDaysIso(1)],
            ['Review PostgreSQL composite indexes', 'Check EXPLAIN ANALYZE on (user_id, status, due_date) filters.', 'active', 'medium', 'Work', addDaysIso(2)],
            ['Document Docker Compose profiles', 'Add --profile loadtest instructions to project README.', 'completed', 'low', 'Work', todayIsoDate()],
            ['Pick up coffee beans on the way home', 'Medium roast single origin.', 'active', 'low', 'Errands', addDaysIso(1)],
          ];

          for (const [title, notes, status, priority, category, dueDate] of seedTasks) {
            await this.pool.query(
              `INSERT INTO tasks (id, user_id, title, notes, status, priority, category, due_date)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
              [crypto.randomUUID(), demoId, title, notes, status, priority, category, dueDate]
            );
          }
        }
      })().catch((err) => {
        this.schemaReadyPromise = null;
        throw err;
      });
    }
    return this.schemaReadyPromise;
  }

  private mapUser(row: Record<string, unknown>): UserRecord {
    return {
      id: String(row.id),
      email: String(row.email),
      name: String(row.name),
      passwordHash: String(row.password_hash),
      createdAt: new Date(String(row.created_at)).toISOString(),
    };
  }

  private mapTask(row: Record<string, unknown>): TaskRecord {
    return {
      id: String(row.id),
      userId: String(row.user_id),
      title: String(row.title),
      notes: String(row.notes ?? ''),
      status: row.status === 'completed' ? 'completed' : 'active',
      priority: row.priority === 'high' || row.priority === 'low' ? row.priority : 'medium',
      category: String(row.category ?? 'Work'),
      dueDate: row.due_date ? String(row.due_date) : null,
      createdAt: new Date(String(row.created_at)).toISOString(),
      updatedAt: new Date(String(row.updated_at)).toISOString(),
    };
  }

  async findUserByEmail(email: string): Promise<UserRecord | null> {
    await this.ensureSchema();
    const res = await this.pool.query('SELECT * FROM users WHERE email = $1 LIMIT 1', [email.toLowerCase()]);
    if (!res.rows[0]) return null;
    return this.mapUser(res.rows[0]);
  }

  async findUserById(id: string): Promise<UserRecord | null> {
    await this.ensureSchema();
    const res = await this.pool.query('SELECT * FROM users WHERE id = $1 LIMIT 1', [id]);
    if (!res.rows[0]) return null;
    return this.mapUser(res.rows[0]);
  }

  async createUser(email: string, name: string, passwordHash: string): Promise<UserRecord> {
    await this.ensureSchema();
    const id = crypto.randomUUID();
    const res = await this.pool.query(
      `INSERT INTO users (id, email, name, password_hash)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [id, email.toLowerCase(), name, passwordHash]
    );
    return this.mapUser(res.rows[0]);
  }

  async listTasks(userId: string, filter: TaskFilterQuery): Promise<{ tasks: TaskRecord[]; stats: TaskStats }> {
    await this.ensureSchema();
    const allRes = await this.pool.query(
      'SELECT * FROM tasks WHERE user_id = $1 ORDER BY created_at DESC',
      [userId]
    );
    const allTasks = allRes.rows.map((r) => this.mapTask(r));
    return {
      tasks: applyFilterAndSort(allTasks, filter),
      stats: computeStats(allTasks),
    };
  }

  async createTask(userId: string, input: CreateTaskInput): Promise<TaskRecord> {
    await this.ensureSchema();
    const id = crypto.randomUUID();
    const res = await this.pool.query(
      `INSERT INTO tasks (id, user_id, title, notes, status, priority, category, due_date)
       VALUES ($1, $2, $3, $4, 'active', $5, $6, $7)
       RETURNING *`,
      [
        id,
        userId,
        input.title,
        input.notes ?? '',
        input.priority ?? 'medium',
        input.category ?? 'Work',
        input.dueDate ?? null,
      ]
    );
    return this.mapTask(res.rows[0]);
  }

  async updateTask(userId: string, taskId: string, input: UpdateTaskInput): Promise<TaskRecord | null> {
    await this.ensureSchema();
    const currentRes = await this.pool.query(
      'SELECT * FROM tasks WHERE id = $1 AND user_id = $2 LIMIT 1',
      [taskId, userId]
    );
    if (!currentRes.rows[0]) return null;
    const current = this.mapTask(currentRes.rows[0]);

    const res = await this.pool.query(
      `UPDATE tasks
       SET title = $1,
           notes = $2,
           status = $3,
           priority = $4,
           category = $5,
           due_date = $6,
           updated_at = NOW()
       WHERE id = $7 AND user_id = $8
       RETURNING *`,
      [
        input.title !== undefined ? input.title : current.title,
        input.notes !== undefined ? input.notes : current.notes,
        input.status !== undefined ? input.status : current.status,
        input.priority !== undefined ? input.priority : current.priority,
        input.category !== undefined ? input.category : current.category,
        input.dueDate !== undefined ? input.dueDate : current.dueDate,
        taskId,
        userId,
      ]
    );
    return res.rows[0] ? this.mapTask(res.rows[0]) : null;
  }

  async deleteTask(userId: string, taskId: string): Promise<boolean> {
    await this.ensureSchema();
    const res = await this.pool.query('DELETE FROM tasks WHERE id = $1 AND user_id = $2', [taskId, userId]);
    return (res.rowCount ?? 0) > 0;
  }

  async clearCompletedTasks(userId: string): Promise<number> {
    await this.ensureSchema();
    const res = await this.pool.query(
      "DELETE FROM tasks WHERE user_id = $1 AND status = 'completed'",
      [userId]
    );
    return res.rowCount ?? 0;
  }
}

class InMemoryRepository implements TaskRepository {
  public readonly mode = 'memory' as const;
  private usersById = new Map<string, UserRecord>();
  private usersByEmail = new Map<string, UserRecord>();
  private tasksByUser = new Map<string, TaskRecord[]>();

  constructor() {
    this.seedDemoAccount();
  }

  private seedDemoAccount(): void {
    const demoId = 'demo-user-001';
    const now = new Date().toISOString();
    const demoUser: UserRecord = {
      id: demoId,
      email: 'demo@taskflow.dev',
      name: 'Alex Rivera',
      passwordHash: hashPassword('demo1234'),
      createdAt: now,
    };

    this.usersById.set(demoId, demoUser);
    this.usersByEmail.set(demoUser.email, demoUser);

    const seed: Array<Omit<TaskRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>> = [
      {
        title: 'Configure Redis read-through cache keys',
        notes: 'Verify versioned key invalidation on PATCH and DELETE mutations.',
        status: 'active',
        priority: 'high',
        category: 'Engineering',
        dueDate: todayIsoDate(),
      },
      {
        title: 'Run k6 25-VU baseline load test',
        notes: 'Confirm p95 filtered read latency stays below 120ms.',
        status: 'active',
        priority: 'high',
        category: 'Engineering',
        dueDate: addDaysIso(1),
      },
      {
        title: 'Review PostgreSQL composite indexes',
        notes: 'Check EXPLAIN ANALYZE on (user_id, status, due_date) filters.',
        status: 'active',
        priority: 'medium',
        category: 'Work',
        dueDate: addDaysIso(2),
      },
      {
        title: 'Document Docker Compose loadtest profile',
        notes: 'Include K6_VUS and K6_DURATION overrides in README.',
        status: 'completed',
        priority: 'low',
        category: 'Work',
        dueDate: todayIsoDate(),
      },
      {
        title: 'Pick up coffee beans on the way home',
        notes: 'Medium roast single origin.',
        status: 'active',
        priority: 'low',
        category: 'Errands',
        dueDate: addDaysIso(1),
      },
    ];

    const list: TaskRecord[] = seed.map((item, idx) => ({
      ...item,
      id: `demo-task-${idx + 1}`,
      userId: demoId,
      createdAt: new Date(Date.now() - idx * 3600000).toISOString(),
      updatedAt: new Date(Date.now() - idx * 3600000).toISOString(),
    }));

    this.tasksByUser.set(demoId, list);
  }

  async findUserByEmail(email: string): Promise<UserRecord | null> {
    return this.usersByEmail.get(email.toLowerCase()) ?? null;
  }

  async findUserById(id: string): Promise<UserRecord | null> {
    return this.usersById.get(id) ?? null;
  }

  async createUser(email: string, name: string, passwordHash: string): Promise<UserRecord> {
    const normalized = email.toLowerCase();
    if (this.usersByEmail.has(normalized)) {
      throw new Error('DUPLICATE_EMAIL');
    }
    const user: UserRecord = {
      id: crypto.randomUUID(),
      email: normalized,
      name,
      passwordHash,
      createdAt: new Date().toISOString(),
    };
    this.usersById.set(user.id, user);
    this.usersByEmail.set(normalized, user);
    this.tasksByUser.set(user.id, []);
    return user;
  }

  async listTasks(userId: string, filter: TaskFilterQuery): Promise<{ tasks: TaskRecord[]; stats: TaskStats }> {
    const allTasks = this.tasksByUser.get(userId) ?? [];
    return {
      tasks: applyFilterAndSort(allTasks, filter),
      stats: computeStats(allTasks),
    };
  }

  async createTask(userId: string, input: CreateTaskInput): Promise<TaskRecord> {
    const now = new Date().toISOString();
    const task: TaskRecord = {
      id: crypto.randomUUID(),
      userId,
      title: input.title,
      notes: input.notes ?? '',
      status: 'active',
      priority: input.priority ?? 'medium',
      category: input.category ?? 'Work',
      dueDate: input.dueDate ?? null,
      createdAt: now,
      updatedAt: now,
    };
    const existing = this.tasksByUser.get(userId) ?? [];
    existing.unshift(task);
    this.tasksByUser.set(userId, existing);
    return task;
  }

  async updateTask(userId: string, taskId: string, input: UpdateTaskInput): Promise<TaskRecord | null> {
    const existing = this.tasksByUser.get(userId) ?? [];
    const idx = existing.findIndex((t) => t.id === taskId);
    if (idx === -1) return null;

    const current = existing[idx];
    const updated: TaskRecord = {
      ...current,
      title: input.title !== undefined ? input.title : current.title,
      notes: input.notes !== undefined ? input.notes : current.notes,
      status: input.status !== undefined ? input.status : current.status,
      priority: input.priority !== undefined ? input.priority : current.priority,
      category: input.category !== undefined ? input.category : current.category,
      dueDate: input.dueDate !== undefined ? input.dueDate : current.dueDate,
      updatedAt: new Date().toISOString(),
    };
    existing[idx] = updated;
    return updated;
  }

  async deleteTask(userId: string, taskId: string): Promise<boolean> {
    const existing = this.tasksByUser.get(userId) ?? [];
    const next = existing.filter((t) => t.id !== taskId);
    if (next.length === existing.length) return false;
    this.tasksByUser.set(userId, next);
    return true;
  }

  async clearCompletedTasks(userId: string): Promise<number> {
    const existing = this.tasksByUser.get(userId) ?? [];
    const next = existing.filter((t) => t.status !== 'completed');
    const removed = existing.length - next.length;
    this.tasksByUser.set(userId, next);
    return removed;
  }
}

export function createRepository(): TaskRepository {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (databaseUrl) {
    return new PostgresRepository(databaseUrl);
  }
  return new InMemoryRepository();
}
