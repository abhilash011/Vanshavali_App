import type { WebSession } from '../auth/webSession';
import { AuthLayout } from '../components/AuthLayout';
import type { AppRoute } from '../components/AuthLayout';
import ProfilePage from './ProfilePage';

type ProfileRouteProps = {
  session: WebSession | null;
  unavailable: boolean;
  onNavigate: (route: AppRoute | string) => void;
  onRetry: () => void;
  onSignedOut: () => void;
  onPasswordChanged: () => void;
};

export default function ProfileRoute({ session, unavailable, onNavigate, onRetry, onSignedOut }: ProfileRouteProps) {
  if (session) {
    return (
      <ProfilePage
        key={session.userId}
        session={session}
        onNavigate={onNavigate}
        onSignedOut={onSignedOut}
      />
    );
  }

  return (
    <AuthLayout
      mode="profile"
      heroTitle={<>Your family<br />space.</>}
      heroSubtitle="Preserve your roots, grow your family tree and stay connected with your family."
      cardTitle="Your profile"
      cardSubtitle="Manage your details and profile photo."
      onNavigate={onNavigate}
    >
      {unavailable ? (
        <div className="auth-form">
          <p className="auth-status" role="alert">Your session could not be checked. Please try again.</p>
          <button className="button primary auth-submit" type="button" onClick={onRetry}>Try again</button>
        </div>
      ) : (
        <p className="auth-status" role="status">Checking your session…</p>
      )}
    </AuthLayout>
  );
}
