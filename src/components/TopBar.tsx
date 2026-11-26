import { CheckSquare, LogOut } from 'lucide-react';
import type { User } from '../types/index.ts';

interface TopBarProps {
  user: User;
  onSignOut: () => void;
}

export function TopBar({ user, onSignOut }: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-zinc-200 bg-white">
      <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-8 px-4 sm:px-6">
        <div className="flex shrink-0 items-center gap-2 text-base font-semibold tracking-tight text-zinc-950 whitespace-nowrap">
          <CheckSquare className="h-4 w-4 text-blue-600" aria-hidden="true" />
          <span>Taskflow</span>
        </div>

        <div className="flex shrink-0 items-center gap-4">
          <span className="hidden max-w-[200px] truncate text-sm text-zinc-500 sm:inline">
            {user.name}
          </span>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-1.5 rounded-md border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 whitespace-nowrap shrink-0 transition-colors duration-150 hover:bg-zinc-50 hover:text-zinc-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sign out</span>
          </button>
        </div>
      </div>
    </header>
  );
}
