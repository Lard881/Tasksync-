import { NavLink, useLocation } from 'react-router-dom';
import { CheckSquare, FolderOpen, Users, Settings } from 'lucide-react';

export function MobileBottomNav() {
  const location = useLocation();
  const isTasksActive = location.pathname === '/' || location.pathname.startsWith('/tasks');

  const tabClass = (isActive: boolean) =>
    `flex flex-1 flex-col items-center justify-center gap-1 py-2 text-[11px] font-medium transition-colors ${
      isActive ? 'text-accent-primary' : 'text-text-muted hover:text-text-primary'
    }`;

  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed bottom-0 left-0 right-0 z-30 flex h-16 items-center border-t border-border-subtle bg-bg-surface px-2 pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <NavLink to="/tasks" className={() => tabClass(isTasksActive)}>
        <CheckSquare className="h-5 w-5" />
        <span>Tasks</span>
      </NavLink>

      <NavLink to="/documents" className={({ isActive }) => tabClass(isActive)}>
        <FolderOpen className="h-5 w-5" />
        <span>Documents</span>
      </NavLink>

      <NavLink to="/members" className={({ isActive }) => tabClass(isActive)}>
        <Users className="h-5 w-5" />
        <span>Members</span>
      </NavLink>

      <NavLink to="/settings" className={({ isActive }) => tabClass(isActive)}>
        <Settings className="h-5 w-5" />
        <span>Settings</span>
      </NavLink>
    </nav>
  );
}
