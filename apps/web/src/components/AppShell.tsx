import { useId, useState } from 'react';
import type { ReactNode } from 'react';
import type { WebSession } from '../auth/webSession';
import { useLanguage } from '../i18n/translations';
import { ArtworkMasks, staticLogo } from './ArtworkMasks';
import type { AppRoute } from './AuthLayout';
import { Icon } from './Icons';
import { UserCornerIdentity } from './UserCornerIdentity';
import '../pages/dashboard.css';

export type WorkspaceRoute = '/dashboard' | '/family-tree' | '/match-maker' | '/profile';

const SIDEBAR_STORAGE_KEY = 'vanshavali.sidebarHidden';

function readInitialSidebarHidden(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

type AppShellProps = {
  activeRoute: WorkspaceRoute;
  title: ReactNode;
  session: WebSession | null;
  photoUrl?: string | null;
  onNavigate: (route: AppRoute | string) => void;
  onSignOut?: () => void;
  signingOut?: boolean;
  canvasLayout?: boolean;
  shellClassName?: string;
  bodyClassName?: string;
  renderMainRaw?: boolean;
  children: ReactNode;
};

/** Shared workspace shell with collapsible sidebar navigation, hamburger toggle, topbar header, notifications, and user avatar menu. */
export function AppShell({
  activeRoute,
  title,
  session,
  photoUrl,
  onNavigate,
  onSignOut,
  signingOut = false,
  canvasLayout = false,
  shellClassName,
  bodyClassName,
  renderMainRaw = false,
  children,
}: AppShellProps) {
  const { t } = useLanguage();
  const sidebarId = useId();
  const [sidebarHidden, setSidebarHidden] = useState<boolean>(readInitialSidebarHidden);

  function toggleSidebar() {
    setSidebarHidden((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // ignore storage restrictions
      }
      return next;
    });
  }

  function navigateLink(event: React.MouseEvent<HTMLAnchorElement>, route: AppRoute | string) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onNavigate(route);
  }

  const navItems: readonly { route: WorkspaceRoute; label: string; icon: 'shield' | 'sprout' | 'users' | 'user' }[] = [
    { route: '/dashboard', label: t('overview'), icon: 'shield' },
    { route: '/family-tree', label: t('familyTrees'), icon: 'sprout' },
    { route: '/match-maker', label: t('matchMaker'), icon: 'users' },
    { route: '/profile', label: t('profile'), icon: 'user' },
  ];

  const shellClasses = [
    'dashboard-shell',
    canvasLayout ? 'dashboard-shell--canvas' : '',
    sidebarHidden ? 'is-sidebar-hidden' : '',
    shellClassName ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  const mainClasses = ['dashboard-main', canvasLayout ? 'dashboard-main--canvas' : '']
    .filter(Boolean)
    .join(' ');

  const bodyClasses = ['dashboard-body', bodyClassName ?? ''].filter(Boolean).join(' ');

  return (
    <div className={shellClasses}>
      <ArtworkMasks />
      <aside id={sidebarId} className="dashboard-sidebar" aria-label="Workspace sidebar">
        <a
          className="dashboard-brand"
          href="/dashboard"
          aria-label="Vanshavali"
          title="Vanshavali"
          onClick={(event) => navigateLink(event, '/dashboard')}
        >
          <img src={staticLogo} width="48" height="48" alt="" />
          {!sidebarHidden && <span>Vanshavali</span>}
        </a>
        <nav className="dashboard-nav" aria-label="Workspace navigation">
          {navItems.map((item) => {
            const active = activeRoute === item.route;
            return (
              <a
                key={item.route}
                href={item.route}
                aria-label={item.label}
                title={item.label}
                aria-current={active ? 'page' : undefined}
                className={active ? 'is-active' : undefined}
                onClick={(event) => navigateLink(event, item.route)}
              >
                <Icon name={item.icon} />
                {!sidebarHidden && <span className="dashboard-nav-label">{item.label}</span>}
              </a>
            );
          })}
        </nav>
        <div className="dashboard-sidebar-footer">
          <a
            href="/"
            aria-label={t('visitWebsite')}
            title={t('visitWebsite')}
            onClick={(event) => navigateLink(event, '/')}
          >
            <Icon name="next" />
            {!sidebarHidden && <span className="dashboard-nav-label">{t('visitWebsite')}</span>}
          </a>
        </div>
      </aside>

      <div className={mainClasses}>
        <header className="dashboard-topbar">
          <div className="dashboard-topbar-left">
            <button
              type="button"
              className={`dashboard-menu-toggle${sidebarHidden ? ' is-collapsed' : ''}`}
              aria-label={sidebarHidden ? 'Show menu' : 'Hide menu'}
              aria-expanded={!sidebarHidden}
              aria-controls={sidebarId}
              title={sidebarHidden ? 'Show menu' : 'Hide menu'}
              onClick={toggleSidebar}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" aria-hidden="true">
                <line x1="4" y1="6.5" x2="20" y2="6.5" />
                <line x1="4" y1="12" x2="20" y2="12" />
                <line x1="4" y1="17.5" x2="20" y2="17.5" />
              </svg>
            </button>
            <span className="dashboard-topbar-title">{title}</span>
          </div>
          {session ? (
            <UserCornerIdentity
              session={session}
              photoUrl={photoUrl}
              onNavigate={onNavigate}
              onSignOut={onSignOut}
              signingOut={signingOut}
            />
          ) : (
            <a
              className="dashboard-text-button"
              href={`/login?next=${encodeURIComponent(activeRoute)}`}
              onClick={(event) => navigateLink(event, `/login?next=${encodeURIComponent(activeRoute)}`)}
            >
              Sign in
            </a>
          )}
        </header>

        {renderMainRaw ? children : <main className={bodyClasses}>{children}</main>}
      </div>
    </div>
  );
}
