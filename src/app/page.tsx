import { redirect } from 'next/navigation';
import { requireProfile, type Profile } from '@/lib/auth';

export const dynamic = 'force-dynamic';

const HOME: Record<Profile['role'], string> = {
  admin: '/dean',
  dean: '/dean',
  faculty: '/faculty',
  student: '/student',
};

export default async function Home() {
  const profile = await requireProfile();
  redirect(HOME[profile.role]);
}
