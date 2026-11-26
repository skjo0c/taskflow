/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import { AuthView } from './components/AuthView.tsx';
import { TaskWorkspace } from './components/TaskWorkspace.tsx';
import { TopBar } from './components/TopBar.tsx';
import { setApiToken } from './lib/api.ts';
import type { User } from './types/index.ts';

export default function App() {
  const [user, setUser] = useState<User | null>(null);

  function handleAuthenticated(token: string, nextUser: User) {
    setApiToken(token);
    setUser(nextUser);
  }

  function handleSignOut() {
    setApiToken(null);
    setUser(null);
  }

  if (!user) {
    return <AuthView onAuthenticated={handleAuthenticated} />;
  }

  return (
    <div className="min-h-screen bg-[#FAFAFA] text-[#09090B]">
      <TopBar user={user} onSignOut={handleSignOut} />
      <main>
        <TaskWorkspace />
      </main>
    </div>
  );
}
