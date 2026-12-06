import { useEffect, useState } from 'react';
import type { WebSession } from '../auth/webSession';
import type { AppRoute } from './AuthLayout';

type UserCornerIdentityProps = {
  session: WebSession;
  /** Pass explicitly from ProfilePage so uploads/removals reflect immediately in the corner. */
  photoUrl?: string | null;
  onNavigate?: (route: AppRoute) => void;
  onSignOut?: () => void;
  signingOut?: boolean;
  compact?: boolean;
};

const PHOTO_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export function UserCornerIdentity({
  session,
  photoUrl,
  onNavigate,
  onSignOut,
  signingOut = false,
  compact = false,
}: UserCornerIdentityProps) {
  const [fetchedPhotoUrl, setFetchedPhotoUrl] = useState<string | null>(null);
  const shouldFetchPhoto = photoUrl === undefined;

  useEffect(() => {
    if (!shouldFetchPhoto) return;

    const controller = new AbortController();
    let activeObjectUrl: string | null = null;

    async function loadCornerPhoto() {
      try {
        const response = await fetch('/api/v1/profile/photo', {
          credentials: 'same-origin',
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!response.ok || controller.signal.aborted) {
          if (!controller.signal.aborted) setFetchedPhotoUrl(null);
          return;
        }
        const blob = await response.blob();
        if (controller.signal.aborted || !PHOTO_TYPES.has(blob.type)) return;
        activeObjectUrl = URL.createObjectURL(blob);
        setFetchedPhotoUrl(activeObjectUrl);
      } catch {
        if (!controller.signal.aborted) setFetchedPhotoUrl(null);
      }
    }

    void loadCornerPhoto();
    return () => {
      controller.abort();
      if (activeObjectUrl) URL.revokeObjectURL(activeObjectUrl);
    };
  }, [shouldFetchPhoto, session.userId]);

  const activePhoto = photoUrl !== undefined ? photoUrl : fetchedPhotoUrl;
  const initial = session.username.slice(0, 1).toUpperCase() || 'U';
  const roleLabel = session.role === 'Viewer' ? 'Member' : session.role;

  const badgeContent = (
    <>
      <span className="dashboard-avatar" aria-hidden={activePhoto ? undefined : 'true'}>
        {activePhoto ? (
          <img className="dashboard-avatar-img" src={activePhoto} alt={`${session.username} profile`} />
        ) : (
          initial
        )}
      </span>
      <span className="dashboard-username">{session.username}</span>
      <span className="dashboard-role">{roleLabel}</span>
    </>
  );

  return (
    <div className={compact ? 'dashboard-identity dashboard-identity--compact' : 'dashboard-identity'}>
      {onNavigate ? (
        <a
          className="dashboard-identity-link"
          href="/profile"
          title="Open profile"
          onClick={(event) => {
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            onNavigate('/profile');
          }}
        >
          {badgeContent}
        </a>
      ) : (
        <span className="dashboard-identity-link">{badgeContent}</span>
      )}

      {onSignOut && (
        <button className="dashboard-sign-out" type="button" onClick={onSignOut} disabled={signingOut}>
          {signingOut ? 'Signing out…' : 'Sign out'}
        </button>
      )}
    </div>
  );
}
