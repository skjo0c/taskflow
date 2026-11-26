import { useEffect, useState, type FormEvent } from 'react';
import { Check, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import {
  ApiError,
  clearCompletedTasksRequest,
  createTaskRequest,
  deleteTaskRequest,
  fetchTasksRequest,
  updateTaskRequest,
} from '../lib/api.ts';
import type {
  Task,
  TaskFilterState,
  TaskPriority,
  TaskSort,
  TaskStats,
} from '../types/index.ts';
import { FilterSidebar } from './FilterSidebar.tsx';

const INITIAL_FILTER: TaskFilterState = {
  status: 'all',
  priority: 'all',
  category: 'all',
  due: 'all',
  search: '',
  sort: 'created_at',
};

const EMPTY_STATS: TaskStats = {
  total: 0,
  active: 0,
  completed: 0,
  dueToday: 0,
  highPriority: 0,
  byCategory: {},
};

const CATEGORY_OPTIONS = ['Work', 'Engineering', 'Personal', 'Errands'];

function formatDueDate(iso: string | null): string | null {
  if (!iso) return null;
  const today = new Date().toISOString().slice(0, 10);
  if (iso === today) return 'Due today';
  if (iso < today) return `Overdue (${iso})`;
  return `Due ${iso}`;
}

function priorityTextClass(priority: TaskPriority): string {
  if (priority === 'high') return 'text-red-600 font-medium';
  if (priority === 'medium') return 'text-amber-700';
  return 'text-zinc-500';
}

function priorityLabel(priority: TaskPriority): string {
  if (priority === 'high') return 'High priority';
  if (priority === 'medium') return 'Medium priority';
  return 'Low priority';
}

export function TaskWorkspace() {
  const [filter, setFilter] = useState<TaskFilterState>(INITIAL_FILTER);
  const [searchInput, setSearchInput] = useState('');
  const [tasks, setTasks] = useState<Task[]>([]);
  const [stats, setStats] = useState<TaskStats>(EMPTY_STATS);
  const [loading, setLoading] = useState(true);
  const [refreshTick, setRefreshTick] = useState(0);
  const [error, setError] = useState<string | null>(null);

  // Composer state
  const [newTitle, setNewTitle] = useState('');
  const [newPriority, setNewPriority] = useState<TaskPriority>('medium');
  const [newCategory, setNewCategory] = useState('Work');
  const [newDueDate, setNewDueDate] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editPriority, setEditPriority] = useState<TaskPriority>('medium');
  const [editCategory, setEditCategory] = useState('Work');
  const [editDueDate, setEditDueDate] = useState('');

  // Debounce search input into filter.search
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setFilter((prev) => (prev.search === searchInput ? prev : { ...prev, search: searchInput }));
    }, 180);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    fetchTasksRequest(filter)
      .then((res) => {
        if (cancelled) return;
        setTasks(res.tasks);
        setStats(res.stats);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof ApiError ? err.message : 'Unable to load tasks.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [filter, refreshTick]);

  function reloadTasks() {
    setRefreshTick((n) => n + 1);
  }

  function handlePatchFilter(patch: Partial<TaskFilterState>) {
    setFilter((prev) => ({ ...prev, ...patch }));
  }

  function handleResetFilters() {
    setSearchInput('');
    setFilter(INITIAL_FILTER);
  }

  async function handleCreateTask(e: FormEvent) {
    e.preventDefault();
    const title = newTitle.trim();
    if (!title) return;

    setSubmitting(true);
    setError(null);
    try {
      await createTaskRequest({
        title,
        priority: newPriority,
        category: newCategory,
        dueDate: newDueDate || null,
      });
      setNewTitle('');
      setNewDueDate('');
      reloadTasks();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create task.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleTask(task: Task) {
    const nextStatus = task.status === 'completed' ? 'active' : 'completed';
    const previousTasks = tasks;
    setTasks((curr) => curr.map((t) => (t.id === task.id ? { ...t, status: nextStatus } : t)));
    setError(null);

    try {
      await updateTaskRequest(task.id, { status: nextStatus });
      reloadTasks();
    } catch (err) {
      setTasks(previousTasks);
      setError(err instanceof ApiError ? err.message : 'Failed to update task.');
    }
  }

  function startEditing(task: Task) {
    setEditingId(task.id);
    setEditTitle(task.title);
    setEditNotes(task.notes);
    setEditPriority(task.priority);
    setEditCategory(task.category);
    setEditDueDate(task.dueDate || '');
  }

  async function handleSaveEdit(taskId: string) {
    const trimmed = editTitle.trim();
    if (!trimmed) {
      setError('Task title cannot be empty.');
      return;
    }

    setError(null);
    try {
      await updateTaskRequest(taskId, {
        title: trimmed,
        notes: editNotes.trim(),
        priority: editPriority,
        category: editCategory,
        dueDate: editDueDate || null,
      });
      setEditingId(null);
      reloadTasks();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save task changes.');
    }
  }

  async function handleDeleteTask(taskId: string) {
    const previousTasks = tasks;
    setTasks((curr) => curr.filter((t) => t.id !== taskId));
    setError(null);

    try {
      await deleteTaskRequest(taskId);
      reloadTasks();
    } catch (err) {
      setTasks(previousTasks);
      setError(err instanceof ApiError ? err.message : 'Failed to delete task.');
    }
  }

  async function handleClearCompleted() {
    setError(null);
    try {
      await clearCompletedTasksRequest();
      reloadTasks();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to clear completed tasks.');
    }
  }

  const activeHeading =
    filter.due === 'today'
      ? 'Due today'
      : filter.status === 'active'
      ? 'Active tasks'
      : filter.status === 'completed'
      ? 'Completed tasks'
      : 'All tasks';

  return (
    <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-8 px-4 py-6 sm:px-6 lg:flex-row">
      <FilterSidebar
        filter={filter}
        stats={stats}
        onChangeFilter={handlePatchFilter}
        onResetFilters={handleResetFilters}
      />

      <section className="min-w-0 flex-1 space-y-5">
        {/* Workspace Header */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-200 pb-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-zinc-950">{activeHeading}</h1>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
              <span className="tabular-nums">{tasks.length} shown</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{stats.active} active</span>
            </p>
          </div>

          <div className="flex items-center gap-2">
            {stats.completed > 0 && (
              <button
                type="button"
                onClick={handleClearCompleted}
                className="inline-flex h-9 items-center rounded-lg border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-700 whitespace-nowrap shrink-0 transition-colors duration-150 hover:border-red-200 hover:bg-red-50 hover:text-red-700"
              >
                Clear completed ({stats.completed})
              </button>
            )}
          </div>
        </div>

        {/* Dismissible Error Alert */}
        {error && (
          <div
            role="alert"
            className="flex items-center justify-between gap-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError(null)}
              aria-label="Dismiss error"
              className="rounded p-1 hover:bg-red-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Quick-Add Composer */}
        <form
          onSubmit={handleCreateTask}
          className="rounded-xl border border-zinc-200 bg-white p-3 sm:p-4"
        >
          <div className="flex flex-col gap-3 md:flex-row md:items-center">
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Add a new task..."
              aria-label="New task title"
              className="h-10 min-w-0 flex-1 rounded-lg border border-zinc-200 bg-zinc-50/50 px-3 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-blue-600 focus:bg-white focus:outline-none"
            />

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={newPriority}
                onChange={(e) => setNewPriority(e.target.value as TaskPriority)}
                aria-label="New task priority"
                className="h-10 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-medium text-zinc-700 focus:border-blue-600 focus:outline-none"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>

              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                aria-label="New task category"
                className="h-10 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-medium text-zinc-700 focus:border-blue-600 focus:outline-none"
              >
                {CATEGORY_OPTIONS.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>

              <input
                type="date"
                value={newDueDate}
                onChange={(e) => setNewDueDate(e.target.value)}
                aria-label="New task due date"
                className="h-10 rounded-lg border border-zinc-200 bg-white px-2.5 font-mono text-xs text-zinc-700 focus:border-blue-600 focus:outline-none"
              />

              <button
                type="submit"
                disabled={submitting || !newTitle.trim()}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-xs font-medium text-white whitespace-nowrap shrink-0 transition-colors duration-150 hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Add task</span>
              </button>
            </div>
          </div>
        </form>

        {/* Search & Sort Toolbar */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 sm:max-w-sm">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search title, notes, or category..."
              aria-label="Search tasks"
              className="h-9 w-full rounded-lg border border-zinc-200 bg-white pr-3 pl-9 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="sort-select" className="text-xs text-zinc-500 whitespace-nowrap">
              Sort by
            </label>
            <select
              id="sort-select"
              value={filter.sort}
              onChange={(e) => handlePatchFilter({ sort: e.target.value as TaskSort })}
              className="h-9 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-medium text-zinc-700 focus:border-blue-600 focus:outline-none"
            >
              <option value="created_at">Newest first</option>
              <option value="due_date">Due date</option>
              <option value="priority">Priority (High–Low)</option>
            </select>
          </div>
        </div>

        {/* Task List Surface */}
        <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
          {loading ? (
            <div className="divide-y divide-zinc-200" aria-busy="true" aria-label="Loading tasks">
              {[0, 1, 2, 3].map((idx) => (
                <div key={idx} className="flex items-center gap-3 px-4 py-3.5">
                  <div className="h-4 w-4 rounded bg-zinc-200" />
                  <div className="flex-1 space-y-2">
                    <div className="h-4 w-2/3 rounded bg-zinc-200" />
                    <div className="h-3 w-1/3 rounded bg-zinc-100" />
                  </div>
                </div>
              ))}
            </div>
          ) : tasks.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <p className="text-sm font-medium text-zinc-900">No tasks match the current filters</p>
              <p className="mt-1 text-xs text-zinc-500">
                Create a new task above or reset your active filters to see all items.
              </p>
              {(filter.status !== 'all' ||
                filter.priority !== 'all' ||
                filter.category !== 'all' ||
                filter.due !== 'all' ||
                filter.search.trim() !== '') && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="mt-4 inline-flex h-9 items-center rounded-lg border border-zinc-200 bg-white px-4 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                >
                  Reset filters
                </button>
              )}
            </div>
          ) : (
            <ul className="divide-y divide-zinc-200">
              {tasks.map((task) => {
                const isEditing = editingId === task.id;
                const dueLabel = formatDueDate(task.dueDate);
                const isCompleted = task.status === 'completed';
                const isOverdue =
                  Boolean(task.dueDate) &&
                  !isCompleted &&
                  task.dueDate! < new Date().toISOString().slice(0, 10);

                return (
                  <li
                    key={task.id}
                    className="px-4 py-3 transition-colors duration-150 hover:bg-zinc-50/70"
                  >
                    {isEditing ? (
                      <div className="space-y-3 py-1">
                        <input
                          type="text"
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          aria-label="Edit task title"
                          className="h-9 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm font-medium text-zinc-950 focus:border-blue-600 focus:outline-none"
                        />
                        <textarea
                          rows={2}
                          value={editNotes}
                          onChange={(e) => setEditNotes(e.target.value)}
                          placeholder="Optional notes..."
                          aria-label="Edit task notes"
                          className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-700 placeholder:text-zinc-400 focus:border-blue-600 focus:outline-none"
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <select
                              value={editPriority}
                              onChange={(e) => setEditPriority(e.target.value as TaskPriority)}
                              aria-label="Edit task priority"
                              className="h-8 rounded-md border border-zinc-200 bg-white px-2 text-xs text-zinc-700"
                            >
                              <option value="low">Low</option>
                              <option value="medium">Medium</option>
                              <option value="high">High</option>
                            </select>

                            <select
                              value={editCategory}
                              onChange={(e) => setEditCategory(e.target.value)}
                              aria-label="Edit task category"
                              className="h-8 rounded-md border border-zinc-200 bg-white px-2 text-xs text-zinc-700"
                            >
                              {CATEGORY_OPTIONS.map((cat) => (
                                <option key={cat} value={cat}>
                                  {cat}
                                </option>
                              ))}
                            </select>

                            <input
                              type="date"
                              value={editDueDate}
                              onChange={(e) => setEditDueDate(e.target.value)}
                              aria-label="Edit task due date"
                              className="h-8 rounded-md border border-zinc-200 bg-white px-2 font-mono text-xs text-zinc-700"
                            />
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="h-8 rounded-md border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-600 hover:bg-zinc-50"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSaveEdit(task.id)}
                              className="h-8 rounded-md bg-blue-600 px-3 text-xs font-medium text-white hover:bg-blue-700"
                            >
                              Save
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex min-w-0 flex-1 items-start gap-3">
                          <button
                            type="button"
                            onClick={() => handleToggleTask(task)}
                            aria-label={
                              isCompleted ? `Mark "${task.title}" active` : `Complete "${task.title}"`
                            }
                            className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors duration-150 ${
                              isCompleted
                                ? 'border-emerald-600 bg-emerald-600 text-white'
                                : 'border-zinc-300 bg-white hover:border-blue-600'
                            }`}
                          >
                            {isCompleted && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                          </button>

                          <div className="min-w-0 flex-1">
                            <p
                              className={`text-sm leading-snug ${
                                isCompleted ? 'text-zinc-400 line-through' : 'font-medium text-zinc-950'
                              }`}
                            >
                              {task.title}
                            </p>

                            {task.notes && (
                              <p className="mt-0.5 text-xs text-zinc-500">{task.notes}</p>
                            )}

                            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-zinc-500">
                              <span>{task.category}</span>
                              <span aria-hidden="true">·</span>
                              <span className={priorityTextClass(task.priority)}>
                                {priorityLabel(task.priority)}
                              </span>
                              {dueLabel && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span
                                    className={`font-mono tabular-nums ${
                                      isOverdue ? 'font-medium text-red-600' : 'text-zinc-500'
                                    }`}
                                  >
                                    {dueLabel}
                                  </span>
                                </>
                              )}
                              {isCompleted && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-emerald-700">Completed</span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => startEditing(task)}
                            aria-label={`Edit "${task.title}"`}
                            className="flex h-8 w-8 items-center justify-center rounded-md text-zinc-400 transition-colors duration-150 hover:bg-zinc-100 hover:text-zinc-900"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteTask(task.id)}
                            aria-label={`Delete "${task.title}"`}
                            className="flex h-8 w-8 items-center justify-center rounded-md text-zinc-400 transition-colors duration-150 hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
