'use client';

import React, { useMemo, useState } from 'react';
import { AdminForm, AdminSubmitButton } from '@/components/AdminForm';
import { SoftSelect } from '@/components/SoftSelect';
import { formatNameLive } from '@/lib/format-name';
import { createStaffAccount } from '@/lib/actions/admin';

type ProgramItem = { id: string; code: string; name: string };
type SectionItem = { id: string; program_id: string; year_level: number; name: string; program?: { code: string } | null };
type SubjectItem = { id: string; code: string; name: string; program_id?: string | null; year_level?: number | null };
type ExistingLoadItem = {
  semester_id: string;
  section_id: string;
  subject_id: string;
  faculty?: { full_name: string } | null;
};

export function StaffProvisionCard({
  programs,
  sections,
  subjects,
  currentSemester,
  existingLoads,
}: {
  programs: ProgramItem[];
  sections: SectionItem[];
  subjects: SubjectItem[];
  currentSemester: { id: string; academic_year: string; term: string } | null;
  existingLoads: ExistingLoadItem[];
}) {
  const [role, setRole] = useState<'faculty' | 'dean'>('faculty');
  const [programId, setProgramId] = useState('');

  const takenMap = useMemo(() => {
    const map = new Map<string, string>();
    if (!currentSemester) return map;
    for (const l of existingLoads) {
      if (l.semester_id === currentSemester.id) {
        map.set(`${l.section_id}:${l.subject_id}`, l.faculty?.full_name ?? 'Assigned');
      }
    }
    return map;
  }, [existingLoads, currentSemester]);

  const checklistItems = useMemo(() => {
    if (!currentSemester || role !== 'faculty') return [];
    const secs = programId ? sections.filter((s) => s.program_id === programId) : sections;
    const subs = programId ? subjects.filter((s) => s.program_id === programId) : subjects;

    const items: { key: string; sectionId: string; subjectId: string; label: string; takenBy?: string }[] = [];
    for (const sec of secs) {
      for (const sub of subs) {
        if (sub.year_level != null && sub.year_level !== sec.year_level) continue;
        const key = `${sec.id}:${sub.id}`;
        const secLabel = `${sec.program?.code ?? ''} ${sec.year_level}-${sec.name}`.trim();
        items.push({
          key,
          sectionId: sec.id,
          subjectId: sub.id,
          label: `${secLabel} · ${sub.code} — ${sub.name}`,
          takenBy: takenMap.get(key),
        });
      }
    }
    return items.sort((a, b) => a.label.localeCompare(b.label));
  }, [currentSemester, role, programId, sections, subjects, takenMap]);

  return (
    <div className="card space-y-4">
      <div>
        <h2 className="text-sm font-semibold text-foreground">Provision staff account</h2>
        <p className="text-xs text-muted-foreground mt-0.5">
          Create faculty or dean accounts. Staff sign in under the Faculty &amp; Staff tab with their email and password.
        </p>
      </div>
      <AdminForm
        action={createStaffAccount}
        className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5 items-end"
      >
        <div>
          <label htmlFor="staff-name" className="label">Full name</label>
          <input
            id="staff-name"
            name="full_name"
            type="text"
            required
            maxLength={120}
            placeholder="e.g. Dr. Elena Reyes"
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
          <label htmlFor="staff-email" className="label">Email</label>
          <input
            id="staff-email"
            name="email"
            type="email"
            required
            placeholder="faculty@gmail.com"
            className="input min-h-11"
          />
        </div>
        <div>
          <label htmlFor="staff-role" className="label">Role</label>
          <SoftSelect
            id="staff-role"
            name="role"
            value={role}
            onValueChange={(v) => setRole(v as 'faculty' | 'dean')}
            options={[
              { value: 'faculty', label: 'Faculty' },
              { value: 'dean', label: 'Dean' },
            ]}
          />
        </div>
        <div>
          <label htmlFor="staff-program" className="label">Designated program / course</label>
          <SoftSelect
            id="staff-program"
            name="program_id"
            value={programId}
            onValueChange={setProgramId}
            options={[
              { value: '', label: 'None / College-wide' },
              ...programs.map((p) => ({ value: p.id, label: `${p.code} — ${p.name}` })),
            ]}
          />
        </div>
        <div>
          <label htmlFor="staff-password" className="label">Temporary password</label>
          <input
            id="staff-password"
            name="password"
            type="password"
            required
            minLength={8}
            placeholder="At least 8 characters"
            className="input min-h-11"
          />
        </div>

        {role === 'faculty' && currentSemester && (
          <div className="sm:col-span-2 lg:col-span-5 space-y-2 rounded-xl border border-border bg-muted/40 p-3.5">
            <input type="hidden" name="semester_id" value={currentSemester.id} />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-foreground">
                Teaching load checklist (optional · {currentSemester.academic_year} {currentSemester.term})
              </span>
              <span className="text-[11px] text-muted-foreground">
                {programId ? 'Filtered by selected program' : 'Select a program to narrow classes'}
              </span>
            </div>
            {checklistItems.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No matching set-subject combinations found. Add sets or subjects under Curriculum &amp; Setup.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3 max-h-52 overflow-y-auto pr-1">
                {checklistItems.map((item) => (
                  <label
                    key={item.key}
                    className={`flex min-h-11 items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs ${
                      item.takenBy
                        ? 'border-border/60 bg-muted/60 text-muted-foreground cursor-not-allowed'
                        : 'border-border bg-card text-foreground cursor-pointer hover:border-primary/40'
                    }`}
                  >
                    <input
                      type="checkbox"
                      name="assignment_targets"
                      value={item.key}
                      disabled={Boolean(item.takenBy)}
                      className="h-4 w-4 shrink-0 accent-primary"
                    />
                    <span className="min-w-0 flex-1 truncate">{item.label}</span>
                    {item.takenBy && (
                      <span className="shrink-0 text-[10px] text-muted-foreground truncate max-w-[90px]">
                        {item.takenBy}
                      </span>
                    )}
                  </label>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="sm:col-span-2 lg:col-span-5 flex flex-wrap items-center justify-between gap-2 pt-1">
          <span className="text-xs text-muted-foreground">
            Check exact classes from the instructor&apos;s teaching load, or leave unchecked and assign later under Assignments.
          </span>
          <AdminSubmitButton pendingLabel="Creating…" className="btn min-h-11 px-4 py-2 text-xs">
            Create staff account
          </AdminSubmitButton>
        </div>
      </AdminForm>
    </div>
  );
}
