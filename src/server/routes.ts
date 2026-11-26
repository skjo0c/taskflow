import crypto from 'node:crypto';
import { Router, type Request, type Response, type NextFunction } from 'express';
import {
  hashPassword,
  requireAuth,
  signAuthToken,
  toPublicUser,
  verifyPassword,
  type AuthenticatedRequest,
} from './auth.ts';
import type {
  CacheProvider,
  DueFilter,
  TaskFilterQuery,
  TaskPriority,
  TaskRecord,
  TaskRepository,
  TaskSort,
  TaskStats,
} from './types.ts';

const VALID_PRIORITIES = new Set<TaskPriority>(['low', 'medium', 'high']);
const VALID_DUE = new Set<DueFilter>(['all', 'today', 'overdue', 'upcoming']);
const VALID_SORT = new Set<TaskSort>(['due_date', 'priority', 'created_at']);

function parseRateLimitEnv(envVar: string, fallback: number): number {
  const raw = Number(process.env[envVar]);
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : fallback;
}

function buildRateLimitMiddleware(
  cache: CacheProvider,
  scope: 'auth' | 'api',
  maxRequests: number,
  windowSeconds: number
) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    const identifier = req.user?.sub || req.ip || 'anonymous';
    const result = await cache.checkRateLimit(`${scope}:${identifier}`, maxRequests, windowSeconds);

    res.setHeader('X-RateLimit-Limit', String(result.limit));
    res.setHeader('X-RateLimit-Remaining', String(result.remaining));
    res.setHeader('X-RateLimit-Reset', String(result.resetEpochSec));

    if (!result.allowed) {
      cache.recordRateLimitBlock();
      const retryAfter = Math.max(1, result.resetEpochSec - Math.floor(Date.now() / 1000));
      res.setHeader('Retry-After', String(retryAfter));
      res.status(429).json({
        error: `Rate limit exceeded for ${scope} requests. Try again in ${retryAfter}s.`,
        retryAfter,
      });
      return;
    }

    next();
  };
}

function buildFilterSignature(filter: TaskFilterQuery): string {
  const canonical = JSON.stringify({
    status: filter.status || 'all',
    priority: filter.priority || 'all',
    category: filter.category || 'all',
    due: filter.due || 'all',
    search: (filter.search || '').trim().toLowerCase(),
    sort: filter.sort || 'created_at',
  });
  return crypto.createHash('sha1').update(canonical).digest('hex').slice(0, 12);
}

export function createApiRouter(repo: TaskRepository, cache: CacheProvider): Router {
  const router = Router();
  const authLimit = buildRateLimitMiddleware(
    cache,
    'auth',
    parseRateLimitEnv('RATE_LIMIT_AUTH_MAX', 60),
    60
  );
  const apiLimit = buildRateLimitMiddleware(
    cache,
    'api',
    parseRateLimitEnv('RATE_LIMIT_API_MAX', 600),
    60
  );

  router.get('/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      storage: repo.mode,
      cache: cache.mode,
      stats: cache.getStats(),
      timestamp: new Date().toISOString(),
    });
  });

  // Auth routes
  router.post('/auth/register', authLimit, async (req: Request, res: Response) => {
    try {
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';

      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }
      if (password.length < 6 || password.length > 128) {
        res.status(400).json({ error: 'Password must be between 6 and 128 characters.' });
        return;
      }

      const displayName = name || email.split('@')[0] || 'User';
      const existing = await repo.findUserByEmail(email);
      if (existing) {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }

      const user = await repo.createUser(email, displayName.slice(0, 80), hashPassword(password));
      const publicUser = toPublicUser(user);
      const token = signAuthToken(publicUser);
      res.status(201).json({ token, user: publicUser });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : '';
      if (message === 'DUPLICATE_EMAIL' || (err as { code?: string })?.code === '23505') {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }
      console.error('Register error:', err);
      res.status(500).json({ error: 'Unable to complete registration right now.' });
    }
  });

  router.post('/auth/login', authLimit, async (req: Request, res: Response) => {
    try {
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';

      if (!email || !password) {
        res.status(400).json({ error: 'Email and password are required.' });
        return;
      }

      const user = await repo.findUserByEmail(email);
      if (!user || !verifyPassword(password, user.passwordHash)) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      const publicUser = toPublicUser(user);
      const token = signAuthToken(publicUser);
      res.json({ token, user: publicUser });
    } catch (err) {
      console.error('Login error:', err);
      res.status(500).json({ error: 'Unable to sign in right now.' });
    }
  });

  router.get('/auth/me', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = await repo.findUserById(req.user!.sub);
      if (!user) {
        res.status(401).json({ error: 'Account no longer exists.' });
        return;
      }
      res.json({ user: toPublicUser(user) });
    } catch (err) {
      console.error('Auth me error:', err);
      res.status(500).json({ error: 'Failed to load profile.' });
    }
  });

  // Task routes (protected + rate-limited)
  router.get('/tasks', requireAuth, apiLimit, async (req: AuthenticatedRequest, res: Response) => {
    const startMs = performance.now();
    try {
      const userId = req.user!.sub;
      const statusParam = typeof req.query.status === 'string' ? req.query.status : 'all';
      const priorityParam = typeof req.query.priority === 'string' ? req.query.priority : 'all';
      const categoryParam = typeof req.query.category === 'string' ? req.query.category : 'all';
      const dueParam = typeof req.query.due === 'string' ? req.query.due : 'all';
      const searchParam = typeof req.query.search === 'string' ? req.query.search : '';
      const sortParam = typeof req.query.sort === 'string' ? req.query.sort : 'created_at';

      const filter: TaskFilterQuery = {
        status: statusParam === 'active' || statusParam === 'completed' ? statusParam : 'all',
        priority: VALID_PRIORITIES.has(priorityParam as TaskPriority)
          ? (priorityParam as TaskPriority)
          : 'all',
        category: categoryParam.trim() || 'all',
        due: VALID_DUE.has(dueParam as DueFilter) ? (dueParam as DueFilter) : 'all',
        search: searchParam.slice(0, 120),
        sort: VALID_SORT.has(sortParam as TaskSort) ? (sortParam as TaskSort) : 'created_at',
      };

      const version = await cache.getUserCacheVersion(userId);
      const sig = buildFilterSignature(filter);
      const cacheKey = `tasks:data:${userId}:v${version}:${sig}`;

      const cached = await cache.getJson<{ tasks: TaskRecord[]; stats: TaskStats }>(cacheKey);
      if (cached) {
        cache.recordHit();
        const durationMs = Number((performance.now() - startMs).toFixed(2));
        res.setHeader('X-Cache', 'HIT');
        res.setHeader('X-Cache-Key', cacheKey);
        res.json({
          tasks: cached.tasks,
          stats: cached.stats,
          cache: 'HIT',
          durationMs,
        });
        return;
      }

      cache.recordMiss();
      const result = await repo.listTasks(userId, filter);
      await cache.setJson(cacheKey, result, 60);

      const durationMs = Number((performance.now() - startMs).toFixed(2));
      res.setHeader('X-Cache', 'MISS');
      res.setHeader('X-Cache-Key', cacheKey);
      res.json({
        tasks: result.tasks,
        stats: result.stats,
        cache: 'MISS',
        durationMs,
      });
    } catch (err) {
      console.error('List tasks error:', err);
      res.status(500).json({ error: 'Failed to fetch tasks.' });
    }
  });

  router.post('/tasks', requireAuth, apiLimit, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const userId = req.user!.sub;
      const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
      const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, 1000) : '';
      const priorityRaw = typeof req.body?.priority === 'string' ? req.body.priority : 'medium';
      const categoryRaw = typeof req.body?.category === 'string' ? req.body.category.trim() : 'Work';
      const dueDateRaw = typeof req.body?.dueDate === 'string' ? req.body.dueDate.trim() : '';

      if (!title || title.length > 200) {
        res.status(400).json({ error: 'Task title is required (max 200 characters).' });
        return;
      }

      const priority: TaskPriority = VALID_PRIORITIES.has(priorityRaw as TaskPriority)
        ? (priorityRaw as TaskPriority)
        : 'medium';
      const category = (categoryRaw || 'Work').slice(0, 40);
      const dueDate = /^\d{4}-\d{2}-\d{2}$/.test(dueDateRaw) ? dueDateRaw : null;

      const task = await repo.createTask(userId, { title, notes, priority, category, dueDate });
      await cache.bumpUserCacheVersion(userId);
      res.status(201).json({ task });
    } catch (err) {
      console.error('Create task error:', err);
      res.status(500).json({ error: 'Failed to create task.' });
    }
  });

  // Register static /tasks/completed BEFORE /tasks/:id so "completed" is never treated as an ID
  router.delete('/tasks/completed', requireAuth, apiLimit, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const userId = req.user!.sub;
      const deletedCount = await repo.clearCompletedTasks(userId);
      if (deletedCount > 0) {
        await cache.bumpUserCacheVersion(userId);
      }
      res.json({ deletedCount });
    } catch (err) {
      console.error('Clear completed tasks error:', err);
      res.status(500).json({ error: 'Failed to clear completed tasks.' });
    }
  });

  router.patch('/tasks/:id', requireAuth, apiLimit, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const userId = req.user!.sub;
      const taskId = String(req.params.id || '').trim();
      if (!taskId) {
        res.status(400).json({ error: 'Task ID is required.' });
        return;
      }

      const update: Record<string, unknown> = {};
      if (req.body?.title !== undefined) {
        if (typeof req.body.title !== 'string' || !req.body.title.trim() || req.body.title.trim().length > 200) {
          res.status(400).json({ error: 'Task title must be 1–200 characters.' });
          return;
        }
        update.title = req.body.title.trim();
      }
      if (req.body?.notes !== undefined) {
        update.notes = typeof req.body.notes === 'string' ? req.body.notes.trim().slice(0, 1000) : '';
      }
      if (req.body?.status !== undefined) {
        if (req.body.status !== 'active' && req.body.status !== 'completed') {
          res.status(400).json({ error: 'Invalid status value.' });
          return;
        }
        update.status = req.body.status;
      }
      if (req.body?.priority !== undefined) {
        if (!VALID_PRIORITIES.has(req.body.priority)) {
          res.status(400).json({ error: 'Invalid priority value.' });
          return;
        }
        update.priority = req.body.priority;
      }
      if (req.body?.category !== undefined) {
        update.category =
          typeof req.body.category === 'string' && req.body.category.trim()
            ? req.body.category.trim().slice(0, 40)
            : 'Work';
      }
      if (req.body?.dueDate !== undefined) {
        if (req.body.dueDate === null || req.body.dueDate === '') {
          update.dueDate = null;
        } else if (typeof req.body.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.dueDate)) {
          update.dueDate = req.body.dueDate;
        } else {
          res.status(400).json({ error: 'Due date must be YYYY-MM-DD or null.' });
          return;
        }
      }

      const updated = await repo.updateTask(userId, taskId, update);
      if (!updated) {
        res.status(404).json({ error: 'Task not found.' });
        return;
      }

      await cache.bumpUserCacheVersion(userId);
      res.json({ task: updated });
    } catch (err) {
      console.error('Update task error:', err);
      res.status(500).json({ error: 'Failed to update task.' });
    }
  });

  router.delete('/tasks/:id', requireAuth, apiLimit, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const userId = req.user!.sub;
      const taskId = String(req.params.id || '').trim();
      if (!taskId) {
        res.status(400).json({ error: 'Task ID is required.' });
        return;
      }

      const deleted = await repo.deleteTask(userId, taskId);
      if (!deleted) {
        res.status(404).json({ error: 'Task not found.' });
        return;
      }

      await cache.bumpUserCacheVersion(userId);
      res.json({ deleted: true });
    } catch (err) {
      console.error('Delete task error:', err);
      res.status(500).json({ error: 'Failed to delete task.' });
    }
  });

  return router;
}
