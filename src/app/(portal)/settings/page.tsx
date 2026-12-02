import { createClient } from '@/lib/supabase/server';
import { requireProfile } from '@/lib/auth';
import { SettingsClient } from '@/components/SettingsClient';

export const dynamic = 'force-dynamic';

type ProfileDetailRow = {
  full_name: string;
  student_no: string | null;
  year_level: number | null;
  avatar_url: string | null;
  program: { code: string; name: string } | { code: string; name: string }[] | null;
  section:
    | { year_level: number; name: string; program: { code: string } | { code: string }[] | null }
    | { year_level: number; name: string; program: { code: string } | { code: string }[] | null }[]
    | null;
};

export default async function SettingsPage() {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub ?? null;

  const [profile, { data: detailData }] = await Promise.all([
    requireProfile(),
    userId
      ? supabase
          .from('profiles')
          .select(
            'full_name, student_no, year_level, avatar_url, program:programs(code, name), section:sections(year_level, name, program:programs(code))',
          )
          .eq('id', userId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const detail = detailData as ProfileDetailRow | null;
  const prog = Array.isArray(detail?.program) ? detail?.program[0] : detail?.program;
  const programLabel = prog ? `${prog.name} (${prog.code})` : null;
  const sec = Array.isArray(detail?.section) ? detail?.section[0] : detail?.section;
  const secProg = sec ? (Array.isArray(sec.program) ? sec.program[0] : sec.program) : null;
  const sectionLabel = sec
    ? secProg?.code
      ? `${secProg.code} ${sec.year_level}-${sec.name}`
      : `${sec.year_level}-${sec.name}`
    : null;

  return (
    <div className="space-y-6">
      <div className="border-b border-border pb-4">
        <span className="inline-flex items-center rounded-md border border-tint-maroon-border bg-tint-maroon px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-primary mb-1.5">
          Account
        </span>
        <h1 className="text-2xl sm:text-3xl font-bold font-display tracking-tight text-foreground">
          Settings
        </h1>
        <p className="mt-1 text-xs sm:text-sm text-zinc-600">
          Manage your profile photo, display name, device notifications, and portal password.
        </p>
      </div>

      <SettingsClient
        profile={{
          id: profile.id,
          fullName: detail?.full_name ?? profile.full_name,
          email: profile.email ?? '',
          role: profile.role,
          studentNo: detail?.student_no ?? profile.student_no,
          avatarUrl: detail?.avatar_url ?? profile.avatar_url,
          programLabel,
          yearLevel: detail?.year_level ?? null,
          sectionLabel,
        }}
      />
    </div>
  );
}
