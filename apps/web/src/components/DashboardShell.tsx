import { useState, type ReactNode } from 'react';
import { NavLink, Link, useLocation, useSearchParams } from 'react-router-dom';
import {
  ArrowLeftRight,
  BriefcaseBusiness,
  Coins,
  FileClock,
  FileSearch,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Sparkles,
  UserRound,
  X,
  type LucideIcon,
} from 'lucide-react';

import { formatCredits } from '@aseb/shared';

import { useAuth } from '../lib/auth.js';
import { useWalletQuery } from '../lib/credits.js';
import { BrandMark } from './PublicHeader.js';
import { ThemeToggle } from './ThemeToggle.js';

function resolvePageTitle(pathname: string, fallback: string): string {
  if (pathname === '/dashboard/job-seeker' || pathname === '/dashboard/hrd') return 'Ringkasan';
  if (pathname === '/audit') return 'Audit CV';
  if (pathname.startsWith('/audit/history/')) return 'Detail Audit CV';
  if (pathname === '/audit/history') return 'Riwayat Audit';
  if (pathname === '/enhance') return 'Peningkatan CV';
  if (pathname.startsWith('/enhance/history/')) return 'Detail Peningkatan CV';
  if (pathname === '/enhance/history') return 'Riwayat Peningkatan';
  if (pathname === '/screening') return 'Sesi Screening';
  if (pathname.startsWith('/screening/')) return 'Detail Sesi Screening';
  if (pathname === '/credits') return 'Kredit & Harga';
  if (pathname === '/profile') return 'Profil Akun';
  return fallback;
}

export type DashboardRole = 'job-seeker' | 'hrd';

interface NavItem {
  label: string;
  to: string;
  icon: LucideIcon;
  end?: boolean;
}

const WORKSPACES: Record<
  DashboardRole,
  {
    label: string;
    shortLabel: string;
    description: string;
    home: string;
    otherRole: DashboardRole;
    accent: string;
    avatarAccent: string;
    nav: NavItem[];
  }
> = {
  'job-seeker': {
    label: 'Workspace Pencari Kerja',
    shortLabel: 'Job Seeker',
    description: 'Audit, perbaiki, dan kelola dokumen karier Anda.',
    home: '/dashboard/job-seeker',
    otherRole: 'hrd',
    accent: 'bg-[var(--color-brand)] text-[var(--color-brand-contrast)]',
    avatarAccent: 'bg-[var(--color-brand-soft)] text-[var(--color-brand-ink)]',
    nav: [
      { label: 'Ringkasan', to: '/dashboard/job-seeker', icon: LayoutDashboard, end: true },
      // `end` keeps these items inactive on their history routes, which have their own entries.
      { label: 'Audit CV', to: '/audit', icon: FileSearch, end: true },
      { label: 'Riwayat Audit', to: '/audit/history', icon: History },
      { label: 'Peningkatan CV', to: '/enhance', icon: Sparkles, end: true },
      { label: 'Riwayat Peningkatan', to: '/enhance/history', icon: FileClock },
    ],
  },
  hrd: {
    label: 'Workspace HRD',
    shortLabel: 'HRD / Recruiter',
    description: 'Kelola lowongan dan screening kandidat berbasis bukti.',
    home: '/dashboard/hrd',
    otherRole: 'job-seeker',
    accent: 'bg-[var(--color-success)] text-[var(--color-brand-contrast)]',
    avatarAccent: 'bg-[var(--color-success-soft)] text-[var(--color-success-ink)]',
    nav: [
      { label: 'Ringkasan', to: '/dashboard/hrd', icon: LayoutDashboard, end: true },
      { label: 'Sesi screening', to: '/screening', icon: BriefcaseBusiness },
    ],
  },
};

/** `/credits` and `/profile` are shared by both workspaces, so links say which one to stay in. */
function accountPath(path: '/credits' | '/profile', role: DashboardRole): string {
  return role === 'hrd' ? `${path}?workspace=hrd` : path;
}

function navClass(isActive: boolean): string {
  return isActive
    ? 'bg-[var(--color-content)] text-[var(--color-surface)] shadow-sm'
    : 'text-[var(--color-content-muted)] hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-content)]';
}

function Navigation({ role, onNavigate }: { role: DashboardRole; onNavigate?: () => void }) {
  const workspace = WORKSPACES[role];

  return (
    <nav aria-label={`Navigasi ${workspace.shortLabel}`} className="flex flex-col gap-1">
      {workspace.nav.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={onNavigate}
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${navClass(isActive)}`
            }
          >
            <Icon aria-hidden className="h-4 w-4" />
            {item.label}
          </NavLink>
        );
      })}
    </nav>
  );
}

function AccountNavigation({ role, onNavigate }: { role: DashboardRole; onNavigate?: () => void }) {
  return (
    <div className="flex flex-col gap-1 border-t border-[var(--color-border-subtle)] pt-3">
      <NavLink
        to={accountPath('/credits', role)}
        onClick={onNavigate}
        className={({ isActive }) =>
          `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${navClass(isActive)}`
        }
      >
        <Coins aria-hidden className="h-4 w-4" />
        Kredit &amp; harga
      </NavLink>
      <NavLink
        to={accountPath('/profile', role)}
        onClick={onNavigate}
        className={({ isActive }) =>
          `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${navClass(isActive)}`
        }
      >
        <UserRound aria-hidden className="h-4 w-4" />
        Profil akun
      </NavLink>
    </div>
  );
}

function WorkspaceSwitcher({ role }: { role: DashboardRole }) {
  const otherRole = WORKSPACES[role].otherRole;
  const target = WORKSPACES[otherRole];

  return (
    <Link
      to={target.home}
      className="flex min-w-0 items-center justify-between gap-3 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] px-3 py-2.5 text-sm transition hover:border-[var(--color-brand)]"
    >
      <span className="flex min-w-0 items-center gap-2">
        <ArrowLeftRight
          aria-hidden
          className="h-4 w-4 shrink-0 text-[var(--color-content-muted)]"
        />
        <span className="min-w-0">
          <span className="block font-medium">Beralih workspace</span>
          <span className="block truncate text-xs text-[var(--color-content-muted)]">
            {target.shortLabel}
          </span>
        </span>
      </span>
    </Link>
  );
}

/**
 * Shared dashboard chrome for both non-admin workspaces.
 *
 * Role choice is a workspace preference, not an account role: every signed-in account can
 * open either dashboard and spend from the same wallet. Admin navigation is intentionally
 * absent; `/admin` remains reachable only by typing the path and is enforced server-side.
 */
export function DashboardShell({ role, children }: { role: DashboardRole; children: ReactNode }) {
  const workspace = WORKSPACES[role];
  const { pathname } = useLocation();
  const pageTitle = resolvePageTitle(pathname, workspace.label);
  const { profile, signOut } = useAuth();
  const wallet = useWalletQuery();
  const [mobileOpen, setMobileOpen] = useState(false);

  const initials =
    profile?.fullName
      ?.split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0])
      .join('')
      .toUpperCase() || 'AK';

  const sidebar = (
    <div className="flex h-full w-full min-w-0 flex-col gap-5 overflow-x-hidden overflow-y-auto pr-0.5">
      <Link to="/" className="shrink-0 min-w-0" onClick={() => setMobileOpen(false)}>
        <BrandMark subtitle={workspace.shortLabel} />
      </Link>

      <div className={`shrink-0 min-w-0 rounded-xl px-3.5 py-3 ${workspace.avatarAccent}`}>
        <p className="font-mono-tabular text-[11px] font-semibold tracking-wide uppercase">
          {workspace.shortLabel}
        </p>
        <p className="mt-1 text-xs leading-5 break-words">{workspace.description}</p>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto pr-0.5">
        <Navigation role={role} onNavigate={() => setMobileOpen(false)} />
      </div>
      <div className="mt-auto flex shrink-0 min-w-0 flex-col gap-2.5">
        <AccountNavigation role={role} onNavigate={() => setMobileOpen(false)} />
        <WorkspaceSwitcher role={role} />
        <div className="flex min-w-0 items-center justify-between gap-2 rounded-xl border border-[var(--color-border-subtle)] p-3">
          <div className="flex min-w-0 items-center gap-2">
            <span
              className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-xs font-semibold ${workspace.avatarAccent}`}
            >
              {initials}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium">
                {profile?.fullName ?? 'Akun saya'}
              </span>
              <span className="block truncate text-xs text-[var(--color-content-muted)]">
                {profile?.email}
              </span>
            </span>
          </div>
          <button
            type="button"
            aria-label="Keluar"
            onClick={() => void signOut()}
            className="shrink-0 rounded-lg p-2 text-[var(--color-content-muted)] hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-content)]"
          >
            <LogOut aria-hidden className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh bg-[var(--color-surface-muted)]">
      <aside className="fixed inset-y-0 left-0 hidden w-72 min-w-0 overflow-hidden border-r border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-5 lg:flex">
        {sidebar}
      </aside>

      {mobileOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            aria-label="Tutup menu"
            className="absolute inset-0 bg-black/40"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative h-full w-[min(20rem,88vw)] min-w-0 overflow-hidden border-r border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-5 shadow-2xl">
            <button
              type="button"
              aria-label="Tutup menu"
              onClick={() => setMobileOpen(false)}
              className="absolute top-4 right-4 rounded-lg p-2 text-[var(--color-content-muted)]"
            >
              <X aria-hidden className="h-5 w-5" />
            </button>
            {sidebar}
          </aside>
        </div>
      ) : null}

      <div className="lg:pl-72">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-[var(--color-border-subtle)] bg-[var(--color-surface)]/90 px-4 backdrop-blur sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Buka menu"
              onClick={() => setMobileOpen(true)}
              className="rounded-xl border border-[var(--color-border-subtle)] p-2 lg:hidden"
            >
              <Menu aria-hidden className="h-5 w-5" />
            </button>
            <div>
              <p className="font-mono-tabular text-[11px] font-medium tracking-wide text-[var(--color-content-muted)] uppercase">
                {workspace.label}
              </p>
              <p className="text-sm font-semibold">{pageTitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Link
              to={accountPath('/credits', role)}
              className="flex items-center gap-2 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-raised)] px-3 py-2 text-sm transition-colors hover:border-[var(--color-border-strong)]"
            >
              <Coins aria-hidden className="h-4 w-4 text-[var(--color-warning-ink)]" />
              <span className="hidden text-[var(--color-content-muted)] sm:inline">Kredit</span>
              <strong className="tabular-nums">
                {wallet.data ? formatCredits(wallet.data.available) : '—'}
              </strong>
            </Link>
            <Link
              to={accountPath('/profile', role)}
              className={`grid h-10 w-10 place-items-center rounded-full text-xs font-semibold ${workspace.avatarAccent}`}
              aria-label="Buka profil"
            >
              {initials}
            </Link>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}

/**
 * The shell for a page both workspaces share: `?workspace=hrd` keeps the HRD workspace, and
 * any other entry, such as the landing page, is the Job Seeker workspace.
 */
export function WorkspaceShell({ children }: { children: ReactNode }) {
  const [searchParams] = useSearchParams();

  return (
    <DashboardShell role={searchParams.get('workspace') === 'hrd' ? 'hrd' : 'job-seeker'}>
      {children}
    </DashboardShell>
  );
}
