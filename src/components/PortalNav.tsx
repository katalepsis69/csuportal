'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { signOut } from '@/lib/actions/auth';
import { isPlainPrimaryClick, isStudentTabHref } from '@/components/StudentPortalTabs';
import { UserAvatar } from '@/components/UserAvatar';
import type { Role } from '@/lib/auth';
import {
  IconBookLine,
  IconChartLine,
  IconClipboardLine,
  IconClockHistory,
  IconFileText,
  IconGaugeLine,
  IconGearLine,
  IconList,
  IconSignOutLine,
  IconSquaresFour,
  IconUsersLine,
  IconX,
} from '@/components/icons';

type NavItem = {
  href: string;
  label: string;
  icon: React.ReactNode;
};

const DEAN_NAV: { sectionTitle: string; roleTag: string; items: NavItem[] } = {
  sectionTitle: 'Dean & College Setup',
  roleTag: 'DEAN',
  items: [
    {
      href: '/dean',
      label: 'Overview Dashboard',
      icon: <IconSquaresFour className="w-4 h-4" />,
    },
    {
      href: '/dean?view=roster',
      label: 'Faculty Appraisal',
      icon: <IconUsersLine className="w-4 h-4" />,
    },
    {
      href: '/dean/history',
      label: 'Semester History',
      icon: <IconClockHistory className="w-4 h-4" />,
    },
    {
      href: '/reports',
      label: 'Reports',
      icon: <IconFileText className="w-4 h-4" />,
    },
    {
      href: '/admin',
      label: 'Users & Accounts',
      icon: <IconUsersLine className="w-4 h-4" />,
    },
    {
      href: '/admin?tab=semesters',
      label: 'Semesters & Periods',
      icon: <IconGearLine className="w-4 h-4" />,
    },
    {
      href: '/admin?tab=programs',
      label: 'Curriculum & Setup',
      icon: <IconClipboardLine className="w-4 h-4" />,
    },
  ],
};

const NAV_CONFIG: Record<
  Role,
  { sectionTitle: string; roleTag: string; items: NavItem[] }
> = {
  dean: DEAN_NAV,
  admin: DEAN_NAV,
  student: {
    sectionTitle: 'Academic Navigation',
    roleTag: 'STUDENT',
    items: [
      {
        href: '/student',
        label: 'Dashboard',
        icon: <IconGaugeLine className="w-4 h-4" />,
      },
      {
        href: '/student?view=pending',
        label: 'Evaluate Faculty',
        icon: <IconClipboardLine className="w-4 h-4" />,
      },
      {
        href: '/student?view=completed',
        label: 'My Evaluations',
        icon: <IconBookLine className="w-4 h-4" />,
      },
    ],
  },
  faculty: {
    sectionTitle: 'Faculty Navigation',
    roleTag: 'FACULTY',
    items: [
      {
        href: '/faculty',
        label: 'Appraisal Results',
        icon: <IconChartLine className="w-4 h-4" />,
      },
    ],
  },
};

const CURRICULUM_TABS = new Set([
  'programs',
  'sections',
  'subjects',
  'assignments',
  'questions',
  'enrollments',
  'sentiment',
]);

function useActiveCheck() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const currentTab = searchParams.get('tab');
  const currentView = searchParams.get('view');

  return (href: string) => {
    if (href === '/student?view=pending' && pathname.startsWith('/student/eval/')) {
      return true;
    }
    if (href === '/student' && (pathname.startsWith('/student/eval/') || (pathname === '/student' && currentView))) {
      return false;
    }
    if (href === '/dean') {
      return pathname === '/dean' && !currentView;
    }
    if (pathname === '/admin' && href.startsWith('/admin')) {
      if (href === '/admin') return !currentTab || currentTab === 'users';
      if (href === '/admin?tab=semesters') return currentTab === 'semesters';
      if (href === '/admin?tab=programs') return Boolean(currentTab && CURRICULUM_TABS.has(currentTab));
    }
    if (href.includes('?')) {
      const [base, query] = href.split('?');
      const params = new URLSearchParams(query);
      const targetTab = params.get('tab');
      const targetView = params.get('view');
      if (targetTab) return pathname === base && currentTab === targetTab;
      if (targetView) return pathname === base && currentView === targetView;
    }
    return pathname === href || (href !== '/' && pathname.startsWith(href + '/'));
  };
}

function NavList({
  items,
  variant,
  onNavigate,
}: {
  items: NavItem[];
  variant: 'mobile' | 'desktop';
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const isActive = useActiveCheck();
  return (
    <>
      {items.map((item) => {
        const active = isActive(item.href);
        const handleClick = (e: React.MouseEvent) => {
          if (pathname === '/student' && isStudentTabHref(item.href) && isPlainPrimaryClick(e)) {
            e.preventDefault();
            window.history.pushState(null, '', item.href);
          }
          onNavigate?.();
        };
        if (variant === 'mobile') {
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={handleClick}
              className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                active
                  ? 'bg-tint-maroon border border-tint-maroon-border text-primary font-semibold'
                  : 'border border-transparent text-muted-foreground hover:text-foreground hover:bg-muted'
              }`}
            >
              <div className="flex items-center gap-3">
                <span className={active ? 'text-primary' : 'text-muted-foreground'}>{item.icon}</span>
                <span>{item.label}</span>
              </div>
            </Link>
          );
        }
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={handleClick}
            className={`group flex items-center justify-between px-3.5 py-2.5 rounded-xl font-medium text-xs sm:text-[13px] transition-colors relative ${
              active
                ? 'bg-tint-maroon border border-tint-maroon-border text-primary font-semibold'
                : 'text-muted-foreground hover:text-foreground hover:bg-muted border border-transparent'
            }`}
          >
            <div className="flex items-center gap-3">
              <span className={active ? 'text-primary' : 'text-muted-foreground group-hover:text-primary transition-colors'}>
                {item.icon}
              </span>
              <span className="tracking-tight">{item.label}</span>
            </div>
          </Link>
        );
      })}
    </>
  );
}

const ROLE_BADGE_TONE: Record<Role, string> = {
  student: 'bg-tint-maroon text-primary border-tint-maroon-border',
  faculty: 'bg-tint-slate text-slate-text border-tint-slate-border',
  dean: 'bg-tint-gold text-gold-text border-tint-gold-border',
  admin: 'bg-tint-gold text-gold-text border-tint-gold-border',
};

const ROLE_SURFACE_TONE: Record<Role, string> = {
  student: 'bg-tint-maroon border-tint-maroon-border',
  faculty: 'bg-tint-slate border-tint-slate-border',
  dean: 'bg-tint-gold border-tint-gold-border',
  admin: 'bg-tint-gold border-tint-gold-border',
};

export function RailNav({
  role,
  fullName,
  avatarUrl,
}: {
  role: Role;
  fullName: string;
  avatarUrl?: string | null;
}) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const onSettings = pathname === '/settings';

  useEffect(() => {
    if (!mobileOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setMobileOpen(false);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen]);

  const config = NAV_CONFIG[role] || NAV_CONFIG.student;
  const roleTone = ROLE_BADGE_TONE[role] ?? ROLE_BADGE_TONE.student;
  const surfaceTone = ROLE_SURFACE_TONE[role] ?? ROLE_SURFACE_TONE.student;

  const roleSubtitle = {
    dean: 'Dean',
    student: 'Student',
    faculty: 'Faculty',
    admin: 'Dean',
  }[role];

  const displayName = fullName || 'Unnamed account';

  return (
    <>
      {/* ========================================================================= */}
      {/* 1. MOBILE TOP APP BAR (< md) */}
      <header className="sticky top-0 z-40 flex items-center justify-between border-b border-border bg-card px-4 py-2.5 md:hidden">
        <div className="flex items-center gap-2.5">
          <div className={`w-9 h-9 rounded-lg border flex items-center justify-center p-1 shadow-xs ${surfaceTone}`}>
            <Image
              src="/csu-cetc-logo-96.png"
              alt="CSU CETC"
              width={28}
              height={28}
              className="h-7 w-7 object-contain"
              priority
            />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="font-display font-extrabold text-xs text-foreground">CSU <span className="text-primary">CETC</span></span>
              <span className={`px-1.5 py-0.5 rounded text-[9px] font-semibold border ${roleTone}`}>
                {config.roleTag}
              </span>
            </div>
            <p className="text-[10px] text-muted-foreground leading-tight">Cotabato State University</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Open menu"
            className="flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-border bg-card text-foreground hover:text-primary"
          >
            <IconList className="h-5 w-5" />
          </button>
        </div>
      </header>

      {/* 2. MOBILE SLIDE-OVER DRAWER OVERLAY (< md) */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true">
          <div
            onClick={() => setMobileOpen(false)}
            className="fixed inset-0 bg-black/50"
            aria-hidden="true"
          />
          <aside className="fixed inset-y-0 left-0 w-72 max-w-[85vw] bg-card border-r border-border p-5 flex flex-col justify-between shadow-xs overflow-y-auto">
            <div>
              <div className="flex items-center justify-between pb-5 border-b border-border">
                <div className="flex items-center gap-3">
                  <div className={`w-10 h-10 rounded-xl border flex items-center justify-center p-1 shadow-xs ${surfaceTone}`}>
                    <Image
                      src="/csu-cetc-logo-96.png"
                      alt="CSU CETC"
                      width={32}
                      height={32}
                      className="h-8 w-8 object-contain"
                    />
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="font-display font-extrabold text-xs text-foreground">CSU <span className="text-primary">CETC</span></span>
                      <span className={`px-1.5 py-0.5 rounded text-[9px] font-semibold border ${roleTone}`}>
                        {config.roleTag}
                      </span>
                    </div>
                    <p className="text-[11px] text-muted-foreground">Cotabato State University</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  aria-label="Close menu"
                  className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground"
                >
                  <IconX className="h-5 w-5" />
                </button>
              </div>

              <div className="mt-6 space-y-1.5">
                <div className="px-3 pb-2 text-[10px] tracking-wider text-muted-foreground uppercase font-semibold">
                  {config.sectionTitle}
                </div>
                <Suspense fallback={null}>
                  <NavList items={config.items} variant="mobile" onNavigate={() => setMobileOpen(false)} />
                </Suspense>
              </div>
            </div>

            <div className="pt-4 border-t border-border space-y-2.5">
              <Link
                href="/settings"
                onClick={() => setMobileOpen(false)}
                aria-label="Account settings and profile"
                className={`group flex items-center justify-between gap-3 rounded-xl border p-2.5 transition-colors ${
                  onSettings
                    ? 'border-tint-maroon-border bg-tint-maroon'
                    : 'border-border bg-background/70 hover:border-primary/40 hover:bg-tint-maroon'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <UserAvatar
                    name={displayName}
                    avatarUrl={avatarUrl}
                    size={36}
                    className="w-9 h-9 rounded-lg bg-tint-maroon border border-tint-maroon-border font-bold text-xs text-primary"
                  />
                  <div className="min-w-0">
                    <h4 className="text-xs font-semibold text-foreground truncate">{displayName}</h4>
                    <span className={`text-[9px] tracking-wider font-semibold px-1.5 py-0.5 rounded border inline-block mt-0.5 ${roleTone}`}>
                      {roleSubtitle}
                    </span>
                  </div>
                </div>
                <IconGearLine className={`h-4 w-4 shrink-0 ${onSettings ? 'text-primary' : 'text-zinc-500 group-hover:text-primary'}`} />
              </Link>
              <form action={signOut} className="w-full">
                <button
                  type="submit"
                  className="w-full min-h-11 flex items-center gap-2.5 px-3 py-2 rounded-xl border border-border bg-card text-xs font-medium text-zinc-700 hover:bg-tint-maroon hover:border-tint-maroon-border hover:text-primary transition-colors"
                >
                  <IconSignOutLine className="w-4 h-4 shrink-0" />
                  <span>Sign out</span>
                </button>
              </form>
            </div>
          </aside>
        </div>
      )}

      {/* 3. DESKTOP PERMANENT W-64 SIDEBAR */}
      <aside className="hidden md:flex w-64 flex-shrink-0 bg-card border-r border-border flex-col justify-between fixed top-0 left-0 bottom-0 z-30">
        {/* Top Brand Area */}
        <div className="p-5">
          {/* Logo & College Heading */}
          <Link href="/" className={`flex items-center gap-3 rounded-xl border p-3 mb-5 transition-colors group ${surfaceTone}`}>
            <div className="w-10 h-10 rounded-lg bg-card border border-border flex items-center justify-center p-1 shrink-0 shadow-xs">
              <Image
                src="/csu-cetc-logo-96.png"
                alt="CSU CETC"
                width={32}
                height={32}
                className="h-8 w-8 object-contain"
                priority
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="font-display font-extrabold text-sm tracking-tight text-foreground">CSU <span className="text-primary">CETC</span></span>
                <span className={`px-1.5 py-0.5 rounded text-[9px] font-semibold border ${roleTone}`}>
                  {config.roleTag}
                </span>
              </div>
              <p className="text-[11px] text-zinc-600 leading-tight mt-0.5 font-medium truncate">Cotabato State University</p>
            </div>
          </Link>

          {/* Navigation Links Group */}
          <div className="space-y-1.5">
            <div className="px-3 pb-2 text-[10px] tracking-wider text-muted-foreground uppercase font-semibold">
              {config.sectionTitle}
            </div>

            <Suspense fallback={null}>
              <NavList items={config.items} variant="desktop" />
            </Suspense>
          </div>
        </div>

        {/* Bottom Profile & Settings Card */}
        <div className="p-4 border-t border-border bg-background/70 space-y-2.5">
          <Link
            href="/settings"
            aria-label="Account settings and profile"
            className={`group flex items-center justify-between gap-2.5 rounded-xl border p-2.5 transition-colors ${
              onSettings
                ? 'border-tint-maroon-border bg-tint-maroon'
                : 'border-border bg-card hover:border-primary/40 hover:bg-tint-maroon'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <UserAvatar
                name={displayName}
                avatarUrl={avatarUrl}
                size={36}
                className="w-9 h-9 rounded-lg bg-tint-maroon border border-tint-maroon-border font-bold text-xs text-primary tracking-wider"
              />
              <div className="min-w-0">
                <h4 className="text-xs font-semibold text-foreground truncate">{displayName}</h4>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <span className={`text-[9px] tracking-wider font-semibold px-1.5 py-0.5 rounded border ${roleTone}`}>
                    {roleSubtitle}
                  </span>
                </div>
              </div>
            </div>
            <IconGearLine className={`h-4 w-4 shrink-0 transition-colors ${onSettings ? 'text-primary' : 'text-zinc-500 group-hover:text-primary'}`} />
          </Link>

          <form action={signOut} className="w-full">
            <button
              type="submit"
              className="w-full min-h-11 flex items-center gap-2.5 px-3 py-2 rounded-xl border border-border bg-card text-xs font-medium text-zinc-700 hover:bg-tint-maroon hover:border-tint-maroon-border hover:text-primary transition-colors"
            >
              <IconSignOutLine className="w-4 h-4 shrink-0" />
              <span>Sign out</span>
            </button>
          </form>
        </div>
      </aside>
    </>
  );
}
