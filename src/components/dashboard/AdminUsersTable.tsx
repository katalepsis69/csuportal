'use client';

import React, { useActionState, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { IconSearchLine } from '@/components/dashboard/StaffScaffold';
import { IconX } from '@/components/icons';
import { SoftSelect } from '@/components/SoftSelect';
import { formatNameLive } from '@/lib/format-name';
import { UserAvatar } from '@/components/UserAvatar';
import { ButtonContent } from '@/components/LoadingSkeletons';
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

export type SectionOption = {
  id: string;
  program_id: string;
  year_level: number;
  name: string;
  program?: { code: string } | null;
};

export type SubjectOption = {
  id: string;
  code: string;
  name: string;
  program_id?: string | null;
  year_level?: number | null;
};

export type CurrentLoadOption = {
  semester_id: string;
  section_id: string;
  subject_id: string;
  faculty_id: string;
  faculty?: { full_name: string } | null;
};

export type UserRow = {
  id: string;
  full_name: string;
  role: 'student' | 'faculty' | 'dean' | 'admin';
  student_no?: string | null;
  program_id?: string | null;
  year_level?: number | null;
  section_id?: string | null;
  avatar_url?: string | null;
  created_at?: string | null;
  program?: { code: string } | { code: string }[] | null;
  section?: { year_level: number; name: string } | { year_level: number; name: string }[] | null;
};

function getProgramCode(u: UserRow): string | null {
  const prog = Array.isArray(u.program) ? u.program[0] : u.program;
  return prog?.code ?? null;
}

function getSectionLabel(u: UserRow): string | null {
  const sec = Array.isArray(u.section) ? u.section[0] : u.section;
  if (!sec) return u.year_level ? `Year ${u.year_level}` : null;
  return `${sec.year_level}-${sec.name}`;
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
    <form action={formAction} className="flex min-w-[196px] flex-wrap items-center gap-2">
      <input type="hidden" name="id" value={userId} />
      <SoftSelect
        name="role"
        value={selected}
        disabled={isSelf || pending}
        aria-label={`Change role for ${fullName}`}
        onValueChange={(v) => setSelected(v as UserRow['role'])}
        options={[
          { value: 'student', label: 'Student' },
          { value: 'faculty', label: 'Faculty' },
          { value: 'dean', label: 'Dean' },
        ]}
        className="w-28 text-xs"
      />
      {dirty && !isSelf && (
        <button type="submit" disabled={pending} className="btn-outline min-h-11 px-3 py-1.5 text-xs inline-flex items-center justify-center gap-1.5">
          <ButtonContent busy={pending} busyLabel="Saving…">Save</ButtonContent>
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
      <button type="submit" disabled={pending} className="btn-danger min-h-11 px-3 py-1.5 text-xs inline-flex items-center justify-center gap-1.5">
        <ButtonContent busy={pending} busyLabel="Deleting…">Confirm</ButtonContent>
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
  sections,
  subjects,
  currentSemesterId,
  currentLoads,
  isSelf,
  onClose,
}: {
  user: UserRow;
  programs: ProgramOption[];
  sections: SectionOption[];
  subjects: SubjectOption[];
  currentSemesterId: string | null;
  currentLoads: CurrentLoadOption[];
  isSelf: boolean;
  onClose: () => void;
}) {
  const initialRole: UserRow['role'] = user.role === 'admin' ? 'dean' : user.role;
  const [roleValue, setRoleValue] = useState<UserRow['role']>(initialRole);
  const [programValue, setProgramValue] = useState<string>(user.program_id ?? '');
  const [yearValue, setYearValue] = useState<string>(user.year_level ? String(user.year_level) : '');
  const [sectionValue, setSectionValue] = useState<string>(user.section_id ?? '');
  const [state, formAction, pending] = useActionState(
    async (prev: AdminActionResult, fd: FormData) => {
      const res = await updateUserAccount(prev, fd);
      if (res?.ok) onClose();
      return res;
    },
    {} as AdminActionResult,
  );

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const filteredSections = sections.filter(
    (s) =>
      (!programValue || s.program_id === programValue) &&
      (!yearValue || String(s.year_level) === yearValue),
  );

  const facultyChecklist = useMemo(() => {
    if (roleValue !== 'faculty' || !currentSemesterId) return [];
    const semLoads = currentLoads.filter((l) => l.semester_id === currentSemesterId);
    const loadMap = new Map(semLoads.map((l) => [`${l.section_id}:${l.subject_id}`, l]));
    const secs = programValue ? sections.filter((s) => s.program_id === programValue) : sections;
    const subs = programValue ? subjects.filter((s) => s.program_id === programValue) : subjects;

    const items: {
      key: string;
      label: string;
      owned: boolean;
      takenBy: string | null;
    }[] = [];
    const added = new Set<string>();

    // Always include classes this faculty currently owns even if cross-program
    for (const l of semLoads) {
      if (l.faculty_id !== user.id) continue;
      const sec = sections.find((s) => s.id === l.section_id);
      const sub = subjects.find((s) => s.id === l.subject_id);
      if (!sec || !sub) continue;
      const key = `${sec.id}:${sub.id}`;
      added.add(key);
      items.push({
        key,
        label: `${sec.program?.code ?? ''} ${sec.year_level}-${sec.name} · ${sub.code} — ${sub.name}`.trim(),
        owned: true,
        takenBy: null,
      });
    }

    for (const sec of secs) {
      for (const sub of subs) {
        if (sub.year_level != null && sub.year_level !== sec.year_level) continue;
        const key = `${sec.id}:${sub.id}`;
        if (added.has(key)) continue;
        const existing = loadMap.get(key);
        items.push({
          key,
          label: `${sec.program?.code ?? ''} ${sec.year_level}-${sec.name} · ${sub.code} — ${sub.name}`.trim(),
          owned: false,
          takenBy: existing ? (existing.faculty?.full_name ?? 'Assigned') : null,
        });
      }
    }
    return items.sort((a, b) => a.label.localeCompare(b.label));
  }, [roleValue, currentSemesterId, currentLoads, programValue, sections, subjects, user.id]);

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
            <UserAvatar
              name={user.full_name}
              avatarUrl={user.avatar_url}
              size={44}
              className="h-11 w-11 rounded-xl bg-primary text-primary-foreground text-sm font-bold"
            />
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
                onChange={(e) => {
                  e.currentTarget.value = formatNameLive(e.currentTarget.value);
                }}
                onBlur={(e) => {
                  e.currentTarget.value = formatNameLive(e.currentTarget.value, true);
                }}
                className="input min-h-11"
              />
            </div>

            <div>
              <label htmlFor="edit-role" className="label">Role</label>
              <SoftSelect
                id="edit-role"
                name={isSelf ? undefined : 'role'}
                value={roleValue}
                disabled={isSelf || pending}
                onValueChange={(v) => setRoleValue(v as UserRow['role'])}
                options={[
                  { value: 'student', label: 'Student' },
                  { value: 'faculty', label: 'Faculty' },
                  { value: 'dean', label: 'Dean' },
                ]}
              />
              {isSelf && (
                <p className="mt-1 text-[11px] text-muted-foreground">
                  You cannot change your own dean role while signed in.
                </p>
              )}
            </div>

            <div>
              <label htmlFor="edit-program" className="label">Designated program / course</label>
              <SoftSelect
                id="edit-program"
                name="program_id"
                value={programValue}
                onValueChange={(v) => {
                  setProgramValue(v);
                  setSectionValue('');
                }}
                options={[
                  { value: '', label: 'None / College-wide' },
                  ...programs.map((p) => ({ value: p.id, label: `${p.code} — ${p.name}` })),
                ]}
              />
            </div>

            {roleValue === 'student' && (
              <>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="edit-student-no" className="label">Student ID</label>
                    <input
                      id="edit-student-no"
                      name="student_no"
                      type="text"
                      defaultValue={user.student_no ?? ''}
                      placeholder="e.g. 2312345"
                      className="input min-h-11"
                    />
                  </div>
                  <div>
                    <label htmlFor="edit-year-level" className="label">Year level</label>
                    <SoftSelect
                      id="edit-year-level"
                      name="year_level"
                      value={yearValue}
                      onValueChange={(v) => {
                        setYearValue(v);
                        setSectionValue('');
                      }}
                      options={[
                        { value: '', label: 'Not set' },
                        { value: '1', label: '1st Year' },
                        { value: '2', label: '2nd Year' },
                        { value: '3', label: '3rd Year' },
                        { value: '4', label: '4th Year' },
                        { value: '5', label: '5th Year' },
                      ]}
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="edit-section" className="label">Set (auto-enrolls current classes)</label>
                  <SoftSelect
                    id="edit-section"
                    name="section_id"
                    value={sectionValue}
                    onValueChange={setSectionValue}
                    options={[
                      { value: '', label: 'Auto-match default set' },
                      ...filteredSections.map((s) => ({
                        value: s.id,
                        label: `${s.program?.code ? `${s.program.code} ` : ''}${s.year_level}-${s.name}`,
                      })),
                    ]}
                  />
                </div>
              </>
            )}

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
              <div className="space-y-2 rounded-xl border border-border bg-muted/40 p-3">
                <input type="hidden" name="sync_assignments" value="1" />
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground">Teaching load checklist</span>
                  <Link
                    href="/admin?tab=assignments"
                    onClick={onClose}
                    className="text-[11px] font-semibold text-primary hover:underline"
                  >
                    Open Assignments
                  </Link>
                </div>
                {facultyChecklist.length === 0 ? (
                  <p className="text-[11px] text-muted-foreground">
                    No matching classes for the current semester. Manage loads in Assignments.
                  </p>
                ) : (
                  <div className="space-y-1 max-h-48 overflow-y-auto pr-1">
                    {facultyChecklist.map((item) => (
                      <label
                        key={item.key}
                        className={`flex min-h-11 items-center gap-2 rounded-lg border px-2.5 py-1 text-xs ${
                          item.takenBy
                            ? 'border-border/60 bg-muted/60 text-muted-foreground cursor-not-allowed'
                            : 'border-border bg-card text-foreground cursor-pointer hover:border-primary/40'
                        }`}
                      >
                        <input
                          type="checkbox"
                          name="assignment_targets"
                          value={item.key}
                          defaultChecked={item.owned}
                          disabled={Boolean(item.takenBy)}
                          className="h-4 w-4 shrink-0 accent-primary"
                        />
                        <span className="min-w-0 flex-1 truncate">{item.label}</span>
                        {item.takenBy && (
                          <span className="shrink-0 text-[10px] text-muted-foreground truncate max-w-[80px]">
                            {item.takenBy}
                          </span>
                        )}
                      </label>
                    ))}
                  </div>
                )}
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
            <button type="submit" disabled={pending} className="btn min-h-11 px-4 py-2 text-xs inline-flex items-center justify-center gap-1.5">
              <ButtonContent busy={pending} busyLabel="Saving…">Save changes</ButtonContent>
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
  sections = [],
  subjects = [],
  currentSemesterId = null,
  currentLoads = [],
  currentUserId,
}: {
  users: UserRow[];
  programs?: ProgramOption[];
  sections?: SectionOption[];
  subjects?: SubjectOption[];
  currentSemesterId?: string | null;
  currentLoads?: CurrentLoadOption[];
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

          <SoftSelect
            value={roleFilter}
            onValueChange={setRoleFilter}
            aria-label="Filter by role"
            options={[
              { value: 'all', label: 'All roles' },
              { value: 'student', label: 'Students' },
              { value: 'faculty', label: 'Faculty' },
              { value: 'dean', label: 'Deans' },
            ]}
            className="w-32 text-xs"
          />
        </div>
      </div>

      <div className={`${users.length > 8 ? 'max-h-[540px]' : ''} overflow-auto`}>
        <table className="w-full text-left text-xs">
          <thead className="sticky top-0 z-10 bg-card">
            <tr className="border-b border-border bg-muted/40 text-muted-foreground uppercase tracking-wider text-[10px]">
              <th className="py-3 px-5 font-semibold">Member</th>
              <th className="py-3 px-4 font-semibold">Identifier</th>
              <th className="py-3 px-4 font-semibold w-24">Role</th>
              <th className="py-3 px-4 font-semibold min-w-[210px]">Change role</th>
              <th className="py-3 px-4 font-semibold w-28">Created</th>
              <th className="py-3 px-5 font-semibold text-right min-w-[176px]">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {filtered.map((u) => (
              <tr key={u.id} className="hover:bg-muted transition-colors">
                <td className="py-3.5 px-5 whitespace-nowrap">
                  <div className="flex items-center gap-3">
                    <UserAvatar
                      name={u.full_name}
                      avatarUrl={u.avatar_url}
                      size={32}
                      className="h-8 w-8 rounded-lg bg-card border border-border text-xs font-bold text-primary"
                    />
                    <span className="font-semibold text-foreground text-sm">{u.full_name}</span>
                  </div>
                </td>

                <td className="py-3.5 px-4 text-muted-foreground whitespace-nowrap tabular-nums">
                  {[u.student_no, getProgramCode(u), getSectionLabel(u)].filter(Boolean).join(' · ') || '—'}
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
          sections={sections}
          subjects={subjects}
          currentSemesterId={currentSemesterId}
          currentLoads={currentLoads}
          isSelf={editingUser.id === currentUserId}
          onClose={() => setEditingUser(null)}
        />
      )}
    </div>
  );
}
