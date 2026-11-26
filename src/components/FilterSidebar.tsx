import type { TaskFilterState, TaskPriority, TaskStats } from '../types/index.ts';

interface FilterSidebarProps {
  filter: TaskFilterState;
  stats: TaskStats;
  onChangeFilter: (patch: Partial<TaskFilterState>) => void;
  onResetFilters: () => void;
}

const DEFAULT_CATEGORIES = ['Work', 'Engineering', 'Personal', 'Errands'];

export function FilterSidebar({
  filter,
  stats,
  onChangeFilter,
  onResetFilters,
}: FilterSidebarProps) {
  const categories = Array.from(
    new Set([...DEFAULT_CATEGORIES, ...Object.keys(stats.byCategory)])
  ).sort((a, b) => a.localeCompare(b));

  const hasActiveFilters =
    filter.status !== 'all' ||
    filter.priority !== 'all' ||
    filter.category !== 'all' ||
    filter.due !== 'all' ||
    filter.search.trim() !== '';

  const viewItems: Array<{
    id: string;
    label: string;
    count: number;
    active: boolean;
    onSelect: () => void;
  }> = [
    {
      id: 'all',
      label: 'All tasks',
      count: stats.total,
      active: filter.status === 'all' && filter.due === 'all',
      onSelect: () => onChangeFilter({ status: 'all', due: 'all' }),
    },
    {
      id: 'active',
      label: 'Active',
      count: stats.active,
      active: filter.status === 'active' && filter.due === 'all',
      onSelect: () => onChangeFilter({ status: 'active', due: 'all' }),
    },
    {
      id: 'today',
      label: 'Due today',
      count: stats.dueToday,
      active: filter.due === 'today',
      onSelect: () => onChangeFilter({ status: 'active', due: 'today' }),
    },
    {
      id: 'completed',
      label: 'Completed',
      count: stats.completed,
      active: filter.status === 'completed' && filter.due === 'all',
      onSelect: () => onChangeFilter({ status: 'completed', due: 'all' }),
    },
  ];

  const priorityOptions: Array<{ value: 'all' | TaskPriority; label: string }> = [
    { value: 'all', label: 'Any priority' },
    { value: 'high', label: 'High' },
    { value: 'medium', label: 'Medium' },
    { value: 'low', label: 'Low' },
  ];

  return (
    <aside className="w-full shrink-0 space-y-6 lg:w-[240px]" aria-label="Task filters">
      <div>
        <div className="mb-2 flex items-center justify-between px-2">
          <h2 className="text-xs font-semibold text-zinc-500">Views</h2>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={onResetFilters}
              className="text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap"
            >
              Reset
            </button>
          )}
        </div>
        <div className="space-y-0.5">
          {viewItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={item.onSelect}
              className={`flex h-9 w-full items-center justify-between rounded-lg px-2.5 text-sm transition-colors duration-150 ${
                item.active
                  ? 'bg-zinc-900 font-medium text-white'
                  : 'text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950'
              }`}
            >
              <span className="truncate">{item.label}</span>
              <span
                className={`font-mono text-xs tabular-nums ${
                  item.active ? 'text-zinc-300' : 'text-zinc-400'
                }`}
              >
                {item.count}
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className="border-t border-zinc-200 pt-5">
        <h2 className="mb-2 px-2 text-xs font-semibold text-zinc-500">Priority</h2>
        <div className="space-y-0.5">
          {priorityOptions.map((opt) => {
            const active = filter.priority === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => onChangeFilter({ priority: opt.value })}
                className={`flex h-8 w-full items-center justify-between rounded-lg px-2.5 text-sm transition-colors duration-150 ${
                  active
                    ? 'bg-blue-50 font-medium text-blue-700'
                    : 'text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950'
                }`}
              >
                <span className="truncate">{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="border-t border-zinc-200 pt-5">
        <h2 className="mb-2 px-2 text-xs font-semibold text-zinc-500">Categories</h2>
        <div className="space-y-0.5">
          <button
            type="button"
            onClick={() => onChangeFilter({ category: 'all' })}
            className={`flex h-8 w-full items-center justify-between rounded-lg px-2.5 text-sm transition-colors duration-150 ${
              filter.category === 'all'
                ? 'bg-blue-50 font-medium text-blue-700'
                : 'text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950'
            }`}
          >
            <span className="truncate">All categories</span>
            <span className="font-mono text-xs tabular-nums text-zinc-400">{stats.total}</span>
          </button>
          {categories.map((category) => {
            const active = filter.category === category;
            const count = stats.byCategory[category] ?? 0;
            return (
              <button
                key={category}
                type="button"
                onClick={() => onChangeFilter({ category })}
                className={`flex h-8 w-full items-center justify-between rounded-lg px-2.5 text-sm transition-colors duration-150 ${
                  active
                    ? 'bg-blue-50 font-medium text-blue-700'
                    : 'text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950'
                }`}
              >
                <span className="truncate">{category}</span>
                <span className="font-mono text-xs tabular-nums text-zinc-400">{count}</span>
              </button>
            );
          })}
        </div>
      </div>
    </aside>
  );
}
