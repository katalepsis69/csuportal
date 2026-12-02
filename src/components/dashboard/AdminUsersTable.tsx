'use client';

import React, { useActionState, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { IconSearchLine } from '@/components/dashboard/StaffScaffold';
import { IconX } from '@/components/icons';
import {
  deleteUserAccount,
  updateUserAccount,
  updateUserRole,
  type AdminActionResult,
} from '@/lib/actions/admin';

export type ProgramOption = {
  id: string;
  code: string;
  name: string;
};

export type UserRow = {
  id: string;
  full_name: string;
  role: 'student' | 'faculty' | 'dean' | 'admin';
  student_no?: string | null;
  program_id?: string | null;
  created_at?: string | null;
  program?: { code: string } | { code: string }[] | null;
};

function getProgramCode(u: UserRow): string | null {
  const prog = Array.isArray(u.program) ? u.program[0] : u.program;
  return prog?.code ?? null;
}

function getInitials(name: string) {
  return (
    name
      .split(' ')
      .map((w) => w[0])
      .filter(Boolean)
      .slice(0, 2)
      .join('')
      .toUpperCase() || 'U'
  );
}

function getRoleBadge(role: UserRow['role']) {
  switch (role) {
    case 'admin':
    case 'dean':
      return 'bg-tint-gold text-gold-text border-tint-gold-border';
    case 'faculty':
      return 'bg-tint-sage text-positive border-tint-sage-border';
    default:
      return 'bg-tint-slate text-slate-text border-tint-slate-border';
  }
}

function RoleControl({
  userId,
  fullName,
  currentRole,
  isSelf,
}: {
  userId: string;
  fullName: string;
  currentRole: UserRow['role'];
  isSelf: boolean;
}) {
  const initialSelected: UserRow['role'] = currentRole === 'admin' ? 'dean' : currentRole;
  const [selected, setSelected] = useState<UserRow['role']>(initialSelected);
  const [state, formAction, pending] = useActionState(updateUserRole, {} as AdminActionResult);
  const dirty = selected !== initialSelected;

  return (
    <form action={formAction} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="id" value={userId} />
      <select
        name="role"
        value={selected}
        disabled={isSelf || pending}
        aria-label={`Change role for ${fullName}`}
        onChange={(e) => setSelected(e.target.value as UserRow['role'])}
        className="min-h-11 rounded-xl border border-border bg-card px-2.5 py-1.5 text-xs text-foreground focus:border-primary cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
      >
        <option value="student">Student</option>
        <option value="faculty">Faculty</option>
        <option value="dean">Dean</option>
      </select>
      {dirty && !isSelf && (
        <button type="submit" disabled={pending} className="btn-outline min-h-11 px-3 py-1.5 text-xs">
          {pending ? 'Saving…' : 'Save'}
        </button>
      )}
      {isSelf && <span className="text-[11px] text-muted-foreground">Current session</span>}
      {state?.error && <span className="text-xs text-destructive">{state.error}</span>}
      {state?.ok && !dirty && !pending && (
        <span className="text-xs font-medium text-positive">Saved</span>
      )}
    </form>
  );
}

function DeleteUserButton({
  userId,
  fullName,
  isSelf,
}: {
  userId: string;
  fullName: string;
  isSelf: boolean;
}) {
  const [confirming, setConfirming] = useState(false);
  const [state, formAction, pending] = useActionState(deleteUserAccount, {} as AdminActionResult);

  if (isSelf) return null;

  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => setConfirming(true)}
        aria-label={`Delete ${fullName}`}
        className="btn-danger min-h-11 px-3 py-1.5 text-xs"
      >
        Delete
      </button>
    );
  }

  return (
    <form action={formAction} className="inline-flex flex-wrap items-center justify-end gap-1.5">
      <input type="hidden" name="id" value={userId} />
      <button type="submit" disabled={pending} className="btn-danger min-h-11 px-3 py-1.5 text-xs">
        {pending ? 'Deleting…' : 'Confirm'}
      </button>
      <button
        type="button"
        onClick={() => setConfirming(false)}
        disabled={pending}
        className="btn-outline min-h-11 px-3 py-1.5 text-xs"
      >
        Cancel
      </button>
      {state?.error && (
        <span role="alert" className="text-xs text-destructive whitespace-normal text-left max-w-xs">
          {state.error}
        </span>
      )}
    </form>
  );
}

function EditAccountDrawer({
  user,
  programs,
  isSelf,
  onClose,
}: {
  user: UserRow;
  programs: ProgramOption[];
  isSelf: boolean;
  onClose: () => void;
}) {
  const initialRole: UserRow['role'] = user.role === 'admin' ? 'dean' : user.role;
  const [roleValue, setRoleValue] = useState<UserRow['role']>(initialRole);
  const [state, formAction, pending] = useActionState(updateUserAccount, {} as AdminActionResult);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    if (state?.ok) onClose();
  }, [state?.ok, onClose]);

  return (
    <div
      className="fixed inset-0 z-50 overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-account-title"
    >
      <div onClick={onClose} className="fixed inset-0 bg-black/40" aria-hidden="true" />

      <aside className="fixed top-0 right-0 bottom-0 z-50 w-full sm:w-[440px] bg-card border-l border-border flex flex-col drawer-shadow overflow-y-auto">
        <div className="p-6 border-b border-border flex items-start justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground text-sm font-bold">
              {getInitials(user.full_name)}
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Edit account
              </p>
              <h3 id="edit-account-title" className="text-base font-semibold text-foreground truncate">
                {user.full_name}
              </h3>
              {user.student_no && (
                <p className="text-xs text-muted-foreground tabular-nums">ID {user.student_no}</p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close edit panel"
            className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
          >
            <IconX className="h-4 w-4" />
          </button>
        </div>

        <form action={formAction} className="flex-1 flex flex-col justify-between p-6 gap-5">
          <div className="space-y-4">
            <input type="hidden" name="id" value={user.id} />
            {isSelf && <input type="hidden" name="role" value="dean" />}

            <div>
              <label htmlFor="edit-full-name" className="label">Full name</label>
              <input
                id="edit-full-name"
                name="full_name"
                type="text"
                required
                maxLength={120}
                defaultValue={user.full_name}
                className="input min-h-11"
              />
            </div>

            <div>
              <label htmlFor="edit-role" className="label">Role</label>
              <select
                id="edit-role"
                name={isSelf ? undefined : 'role'}
                value={roleValue}
                disabled={isSelf || pending}
                onChange={(e) => setRoleValue(e.target.value as UserRow['role'])}
                className="input min-h-11 disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <option value="student">Student</option>
                <option value="faculty">Faculty</option>
                <option value="dean">Dean</option>
              </select>
              {isSelf && (
                <p className="mt-1 text-[11px] text-muted-foreground">
                  You cannot change your own dean role while signed in.
                </p>
              )}
            </div>

            <div>
              <label htmlFor="edit-program" className="label">Designated program / course</label>
              <select
                id="edit-program"
                name="program_id"
                defaultValue={user.program_id ?? ''}
                className="input min-h-11"
              >
                <option value="">None / College-wide</option>
                {programs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} — {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="edit-password" className="label">New temporary password (optional)</label>
              <input
                id="edit-password"
                name="password"
                type="password"
                minLength={8}
                placeholder="Leave blank to keep current password"
                className="input min-h-11"
              />
            </div>

            {roleValue === 'faculty' && (
              <div className="rounded-xl border border-border bg-muted/60 p-3 text-xs text-muted-foreground">
                Class loads and section subjects are managed in{' '}
                <Link
                  href="/admin?tab=assignments"
                  onClick={onClose}
                  className="font-semibold text-primary hover:underline"
                >
                  Curriculum &amp; Setup → Assignments
                </Link>
                .
              </div>
            )}

            {state?.error && (
              <p className="rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {state.error}
              </p>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-4 border-t border-border">
            <button
              type="button"
              onClick={onClose}
              disabled={pending}
              className="btn-outline min-h-11 px-4 py-2 text-xs"
            >
              Cancel
            </button>
            <button type="submit" disabled={pending} className="btn min-h-11 px-4 py-2 text-xs">
              {pending ? 'Saving…' : 'Save changes'}
            </button>
          </div>
        </form>
      </aside>
    </div>
  );
}

export function AdminUsersTable({
  users,
  programs = [],
  currentUserId,
}: {
  users: UserRow[];
  programs?: ProgramOption[];
  currentUserId?: string;
}) {
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [editingUser, setEditingUser] = useState<UserRow | null>(null);

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    return users.filter(
      (u) =>
        (!q ||
          u.full_name.toLowerCase().includes(q) ||
          (u.student_no?.toLowerCase().includes(q) ?? false) ||
          (getProgramCode(u)?.toLowerCase().includes(q) ?? false)) &&
        (roleFilter === 'all' || u.role === roleFilter),
    );
  }, [users, search, roleFilter]);

  return (
    <div className="rounded-2xl border border-border bg-card overflow-hidden">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 px-6 border-b border-border bg-muted/60">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold text-foreground">Accounts</span>
          <span className="rounded-full bg-card px-2.5 py-0.5 text-xs text-muted-foreground border border-border tabular-nums">
            {filtered.length} of {users.length}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-64">
            <IconSearchLine className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <input
              type="search"
              placeholder="Search name or student ID…"
              aria-label="Search accounts"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full min-h-11 rounded-xl border border-border bg-card pl-8 pr-3 py-1.5 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary"
            />
          </div>

          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            aria-label="Filter by role"
            className="min-h-11 rounded-xl border border-border bg-card px-3 py-1.5 text-xs text-foreground focus:border-primary cursor-pointer"
          >
            <option value="all">All roles</option>
            <option value="student">Students</option>
            <option value="faculty">Faculty</option>
            <option value="dean">Deans</option>
          </select>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-border bg-muted/40 text-muted-foreground uppercase tracking-wider text-[10px]">
              <th className="py-3 px-5 font-semibold">Member</th>
              <th className="py-3 px-4 font-semibold">Identifier</th>
              <th className="py-3 px-4 font-semibold">Role</th>
              <th className="py-3 px-4 font-semibold">Change role</th>
              <th className="py-3 px-4 font-semibold">Created</th>
              <th className="py-3 px-5 font-semibold text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {filtered.map((u) => (
              <tr key={u.id} className="hover:bg-muted transition-colors">
                <td className="py-3.5 px-5 whitespace-nowrap">
                  <div className="flex items-center gap-3">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-card border border-border text-xs font-bold text-primary">
                      {getInitials(u.full_name)}
                    </div>
                    <span className="font-semibold text-foreground text-sm">{u.full_name}</span>
                  </div>
                </td>

                <td className="py-3.5 px-4 text-muted-foreground whitespace-nowrap tabular-nums">
                  {[u.student_no, getProgramCode(u)].filter(Boolean).join(' · ') || '—'}
                </td>

                <td className="py-3.5 px-4 whitespace-nowrap">
                  <span
                    className={`inline-flex items-center rounded-md px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider border ${getRoleBadge(
                      u.role,
                    )}`}
                  >
                    {u.role === 'admin' ? 'dean' : u.role}
                  </span>
                </td>

                <td className="py-3.5 px-4 whitespace-nowrap">
                  <RoleControl
                    key={`${u.id}:${u.role}`}
                    userId={u.id}
                    fullName={u.full_name}
                    currentRole={u.role}
                    isSelf={u.id === currentUserId}
                  />
                </td>

                <td className="py-3.5 px-4 text-muted-foreground whitespace-nowrap tabular-nums">
                  {u.created_at
                    ? new Date(u.created_at).toLocaleDateString('en-PH', { timeZone: 'Asia/Manila' })
                    : '—'}
                </td>

                <td className="py-3.5 px-5 text-right whitespace-nowrap">
                  <div className="inline-flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingUser(u)}
                      aria-label={`Edit ${u.full_name}`}
                      className="btn-outline min-h-11 px-3 py-1.5 text-xs"
                    >
                      Edit
                    </button>
                    <DeleteUserButton
                      userId={u.id}
                      fullName={u.full_name}
                      isSelf={u.id === currentUserId}
                    />
                  </div>
                </td>
              </tr>
            ))}

            {filtered.length === 0 && (
              <tr>
                <td colSpan={6} className="py-10 text-center text-muted-foreground text-xs">
                  {users.length === 0
                    ? 'No accounts yet. Add staff above or let students sign up on the login page.'
                    : 'No accounts match this filter.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <p className="p-4 px-6 border-t border-border text-[11px] text-muted-foreground">
        Provision faculty and dean accounts above, or select Edit or Delete on any row to update
        their details or remove unused accounts.
      </p>

      {editingUser && (
        <EditAccountDrawer
          key={editingUser.id}
          user={editingUser}
          programs={programs}
          isSelf={editingUser.id === currentUserId}
          onClose={() => setEditingUser(null)}
        />
      )}
    </div>
  );
}
