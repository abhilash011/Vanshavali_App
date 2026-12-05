import { useEffect, useState } from 'react';
import type { AppRoute } from './components/AuthLayout';
import LandingPage from './pages/LandingPage';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';

function resolveRoute(pathname: string): AppRoute {
  const normalized = pathname.replace(/\/+$/, '').toLowerCase() || '/';
  if (normalized === '/login' || normalized === '/signin') return '/login';
  if (normalized === '/register' || normalized === '/signup') return '/register';
  return '/';
}

const routeTitles: Record<AppRoute, string> = {
  '/': 'Vanshavali · Every branch has a story',
  '/login': 'Sign in · Vanshavali',
  '/register': 'Create account · Vanshavali',
};

export default function App() {
  const [route, setRoute] = useState<AppRoute>(() => resolveRoute(window.location.pathname));

  useEffect(() => {
    function onPopState() {
      setRoute(resolveRoute(window.location.pathname));
    }
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    document.title = routeTitles[route];
  }, [route]);

  function navigate(nextRoute: AppRoute) {
    if (nextRoute !== route) {
      window.history.pushState({}, '', nextRoute);
      setRoute(nextRoute);
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  if (route === '/login') return <LoginPage onNavigate={navigate} />;
  if (route === '/register') return <RegisterPage onNavigate={navigate} />;
  return <LandingPage onNavigate={navigate} />;
}
