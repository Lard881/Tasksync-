import { useState } from 'react';
import { Check, Search, Users } from 'lucide-react';
import type { WorkspaceMemberWithProfile } from '../../context/WorkspaceContext';
import { getInitials } from './TaskBadges';

interface AssigneePickerProps {
  members: WorkspaceMemberWithProfile[];
  selectedIds: string[];
  onChange: (nextIds: string[]) => void;
  currentUserId?: string;
}

export function AssigneePicker({
  members,
  selectedIds,
  onChange,
  currentUserId,
}: AssigneePickerProps) {
  const [query, setQuery] = useState('');

  const filtered = members.filter((member) => {
    const name = member.profile?.full_name ?? 'TaskSync User';
    return name.toLowerCase().includes(query.trim().toLowerCase());
  });

  const toggleMember = (userId: string) => {
    if (selectedIds.includes(userId)) {
      onChange(selectedIds.filter((id) => id !== userId));
    } else {
      onChange([...selectedIds, userId]);
    }
  };

  const modeLabel =
    selectedIds.length === 0
      ? 'Unassigned (Open in group pool)'
      : selectedIds.length === 1
      ? 'Single owner'
      : `Shared responsibility (${selectedIds.length} members)`;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs text-text-muted">
          <Users className="h-3.5 w-3.5" />
          {modeLabel}
        </span>
        {selectedIds.length > 0 && (
          <button
            type="button"
            onClick={() => onChange([])}
            className="text-xs font-medium text-accent-primary hover:underline cursor-pointer"
          >
            Clear all (make Open)
          </button>
        )}
      </div>

      {members.length > 5 && (
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-muted" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter members..."
            className="w-full rounded-lg border border-border-subtle bg-bg-canvas py-2 pl-8 pr-3 text-xs text-text-primary placeholder:text-text-muted focus:border-accent-primary focus:outline-none"
          />
        </div>
      )}

      <div className="max-h-60 divide-y divide-border-subtle overflow-y-auto rounded-xl border border-border-subtle bg-bg-canvas">
        {filtered.length === 0 ? (
          <p className="px-3.5 py-4 text-center text-xs text-text-muted">
            No matching workspace members.
          </p>
        ) : (
          filtered.map((member) => {
            const name = member.profile?.full_name || 'TaskSync User';
            const isSelected = selectedIds.includes(member.user_id);
            const isSelf = member.user_id === currentUserId;

            return (
              <button
                key={member.user_id}
                type="button"
                onClick={() => toggleMember(member.user_id)}
                className={`flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                  isSelected ? 'bg-accent-soft/50' : 'hover:bg-bg-subtle/70'
                }`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent-soft text-[11px] font-semibold text-accent-soft-text">
                    {getInitials(name)}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-text-primary">
                      {name} {isSelf && <span className="text-xs text-text-muted">(You)</span>}
                    </p>
                    <p className="text-[11px] capitalize text-text-muted">{member.role}</p>
                  </div>
                </div>

                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                    isSelected
                      ? 'border-accent-primary bg-accent-primary text-white'
                      : 'border-border-strong bg-bg-surface'
                  }`}
                >
                  {isSelected && <Check className="h-3.5 w-3.5" />}
                </span>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
