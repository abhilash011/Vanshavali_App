import { useCallback, useEffect, useState } from 'react';
import { getSession } from './auth/webSession';
import type { WebSession } from './auth/webSession';
import type { AppRoute } from './components/AuthLayout';
import ProfileRoute from './pages/AccountPage';
import DashboardPage from './pages/DashboardPage';
import FamilyTreePage from './pages/FamilyTreePage';
import LandingPage from './pages/LandingPage';
import LoginPage from './pages/LoginPage';
import MatchMakerPage from './pages/MatchMakerPage';
import RegisterPage from './pages/RegisterPage';
import { invalidateDashboardTreesCache } from './pages/dashboardData';
import { invalidateTreeMembersCache } from './pages/family-tree/familyTreeApi';

function resolveRoute({ pathname, hash }: Pick<Location, 'pathname' | 'hash'>): AppRoute {
  const normalized = pathname.replace(/\/+$/, '').toLowerCase() || '/';
  if (normalized === '/login' || normalized === '/signin') return '/login';
  if (normalized === '/register' || normalized === '/signup') return '/register';
  if (normalized === '/profile' || normalized === '/account') return '/profile';
  if (normalized === '/dashboard') {
    return hash === '#dashboard-profile' || hash === '#dashboard-account' ? '/profile' : '/dashboard';
  }
  if (normalized === '/family-tree' || normalized === '/family-trees') return '/family-tree';
  if (normalized === '/match-maker' || normalized === '/matchmaker') return '/match-maker';
  return '/';
}

function getSignInDestination(): AppRoute {
  const next = new URLSearchParams(window.location.search).get('next');
  if (next === '/profile' || next === '/match-maker' || next === '/family-tree' || next === '/dashboard') {
    return next;
  }
  return '/dashboard';
}

const routeTitles: Record<AppRoute, string> = {
  '/': 'Vanshavali · Every branch has a story',
  '/login': 'Sign in · Vanshavali',
  '/register': 'Create account · Vanshavali',
  '/profile': 'Profile · Vanshavali',
  '/dashboard': 'Dashboard · Vanshavali',
  '/family-tree': 'Family Tree Explorer · Vanshavali',
  '/match-maker': 'Match Maker · Vanshavali',
};

type SessionState =
  | { status: 'checking' | 'unavailable' | 'signed-out' }
  | { status: 'signed-in'; session: WebSession };

export default function App() {
  const [route, setRoute] = useState<AppRoute>(() => resolveRoute(window.location));
  const [auth, setAuth] = useState<SessionState>({ status: 'checking' });
  const [passwordChanged, setPasswordChanged] = useState(false);

  const navigate = useCallback((nextTarget: AppRoute | string, replace = false) => {
    const url = new URL(nextTarget, window.location.origin);
    const nextRoute = resolveRoute(url);
    if (nextRoute === '/profile') {
      url.pathname = '/profile';
      url.hash = '';
    }
    const nextPath = `${url.pathname}${url.search}${url.hash}`;
    const { pathname, search, hash } = window.location;
    if (nextPath !== `${pathname}${search}${hash}`) {
      if (replace) window.history.replaceState({}, '', nextPath);
      else window.history.pushState({}, '', nextPath);
      setRoute(nextRoute);
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const clearSession = useCallback(() => {
    invalidateDashboardTreesCache();
    invalidateTreeMembersCache();
    setAuth({ status: 'signed-out' });
  }, []);

  const handleSignedOut = useCallback(() => {
    clearSession();
    navigate('/login', true);
  }, [clearSession, navigate]);

  const handlePasswordChanged = useCallback(() => {
    clearSession();
    setPasswordChanged(true);
    navigate('/login?next=%2Fprofile', true);
  }, [clearSession, navigate]);

  useEffect(() => {
    function syncLocation() {
      const location = window.location;
      const currentRoute = resolveRoute(location);
      if (currentRoute === '/profile' && location.pathname !== '/profile') {
        window.history.replaceState(window.history.state, '', `/profile${location.search}`);
      }
      setRoute(currentRoute);
    }
    syncLocation();
    window.addEventListener('popstate', syncLocation);
    window.addEventListener('hashchange', syncLocation);
    return () => {
      window.removeEventListener('popstate', syncLocation);
      window.removeEventListener('hashchange', syncLocation);
    };
  }, []);

  useEffect(() => {
    document.title = routeTitles[route];
  }, [route]);

  useEffect(() => {
    if (
      (route !== '/profile' &&
        route !== '/dashboard' &&
        route !== '/family-tree' &&
        route !== '/match-maker' &&
        route !== '/login') ||
      auth.status !== 'checking'
    ) {
      return;
    }

    const controller = new AbortController();
    async function check() {
      try {
        const session = await getSession(controller.signal);
        if (!controller.signal.aborted) {
          setAuth(session ? { status: 'signed-in', session } : { status: 'signed-out' });
        }
      } catch {
        if (!controller.signal.aborted) setAuth({ status: 'unavailable' });
      }
    }
    void check();
    return () => controller.abort();
  }, [route, auth.status]);

  useEffect(() => {
    if (auth.status === 'signed-out') {
      if (route === '/profile') navigate('/login?next=%2Fprofile', true);
      if (route === '/dashboard' || route === '/family-tree') navigate('/login', true);
    }
    if (route === '/login' && auth.status === 'signed-in') navigate(getSignInDestination(), true);
  }, [route, auth.status, navigate]);

  if (route === '/login') {
    return (
      <LoginPage
        onNavigate={navigate}
        checkingSession={auth.status === 'checking' || auth.status === 'signed-in'}
        initialStatusMessage={passwordChanged ? 'Password changed. Sign in with your new password.' : undefined}
        onAuthenticated={(session) => {
          invalidateDashboardTreesCache();
          invalidateTreeMembersCache();
          setPasswordChanged(false);
          setAuth({ status: 'signed-in', session });
          navigate(getSignInDestination(), true);
        }}
      />
    );
  }
  if (route === '/dashboard') {
    return (
      <DashboardPage
        session={auth.status === 'signed-in' ? auth.session : null}
        unavailable={auth.status === 'unavailable'}
        onNavigate={navigate}
        onRetry={() => setAuth({ status: 'checking' })}
        onSignedOut={handleSignedOut}
      />
    );
  }

  if (route === '/family-tree') {
    return (
      <FamilyTreePage
        key={auth.status === 'signed-in' ? auth.session.userId : 'signed-out'}
        session={auth.status === 'signed-in' ? auth.session : null}
        unavailable={auth.status === 'unavailable'}
        onNavigate={navigate}
        onRetry={() => setAuth({ status: 'checking' })}
        onSignedOut={handleSignedOut}
      />
    );
  }

  if (route === '/match-maker') {
    return (
      <MatchMakerPage
        session={auth.status === 'signed-in' ? auth.session : null}
        onNavigate={navigate}
        onSignedOut={handleSignedOut}
      />
    );
  }

  if (route === '/profile') {
    return (
      <ProfileRoute
        onNavigate={navigate}
        onPasswordChanged={handlePasswordChanged}
        session={auth.status === 'signed-in' ? auth.session : null}
        unavailable={auth.status === 'unavailable'}
        onRetry={() => setAuth({ status: 'checking' })}
        onSignedOut={handleSignedOut}
      />
    );
  }

  if (route === '/register') return <RegisterPage onNavigate={navigate} />;
  return <LandingPage onNavigate={navigate} />;
}
