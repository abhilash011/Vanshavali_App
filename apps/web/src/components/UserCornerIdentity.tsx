import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { WebSession } from '../auth/webSession';
import { LANGUAGE_OPTIONS, useLanguage } from '../i18n/translations';
import type { AppLanguage } from '../i18n/translations';
import type { AppRoute } from './AuthLayout';
import './UserCornerIdentity.css';

type NotificationItem = {
  notificationId: number;
  treeId: number | null;
  memberId: number | null;
  kind: string;
  title: string;
  message: string;
  isRead: boolean;
  createdAtUtc: string;
};

type UserCornerIdentityProps = {
  session: WebSession;
  /** Pass explicitly from ProfilePage so uploads/removals reflect immediately in the corner. */
  photoUrl?: string | null;
  onNavigate?: (route: AppRoute | string) => void;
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
  const { lang, setLang, t } = useLanguage();
  const [fetchedPhotoUrl, setFetchedPhotoUrl] = useState<string | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const notifWrapRef = useRef<HTMLDivElement | null>(null);
  const menuWrapRef = useRef<HTMLDivElement | null>(null);
  const menuId = useId();
  const langSelectId = useId();
  const shouldFetchPhoto = photoUrl === undefined;

  const refreshNotifications = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetch('/api/v1/notifications', {
        credentials: 'same-origin',
        cache: 'no-store',
        signal,
      });
      if (!response.ok || signal?.aborted) return;
      const body = (await response.json()) as { unreadCount?: number; items?: NotificationItem[] };
      if (!signal?.aborted) {
        setUnreadCount(typeof body.unreadCount === 'number' ? body.unreadCount : 0);
        setNotifications(Array.isArray(body.items) ? body.items : []);
      }
    } catch {
      // ignore transient errors
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void refreshNotifications(controller.signal);
    return () => controller.abort();
  }, [refreshNotifications, session.userId]);

  useEffect(() => {
    if (!notifOpen && !menuOpen) return;
    function onDocClick(event: MouseEvent) {
      const target = event.target as Node | null;
      if (notifOpen && notifWrapRef.current && !notifWrapRef.current.contains(target)) {
        setNotifOpen(false);
      }
      if (menuOpen && menuWrapRef.current && !menuWrapRef.current.contains(target)) {
        setMenuOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      setNotifOpen(false);
      setMenuOpen(false);
    }
    document.addEventListener('click', onDocClick);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('click', onDocClick);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [notifOpen, menuOpen]);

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

  async function handleMarkAllRead() {
    try {
      await fetch('/api/v1/notifications/read-all', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'X-Vanshavali-Web': '1' },
      });
      setUnreadCount(0);
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    } catch {
      // ignore
    }
  }

  async function handleClickNotification(item: NotificationItem) {
    if (!item.isRead) {
      setUnreadCount((prev) => Math.max(0, prev - 1));
      setNotifications((prev) =>
        prev.map((n) => (n.notificationId === item.notificationId ? { ...n, isRead: true } : n)),
      );
      void fetch(`/api/v1/notifications/${item.notificationId}/read`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'X-Vanshavali-Web': '1' },
      });
    }
    setNotifOpen(false);
    if (onNavigate && item.treeId) {
      onNavigate(`/family-tree?treeId=${item.treeId}`);
    }
  }

  const activePhoto = photoUrl !== undefined ? photoUrl : fetchedPhotoUrl;
  const initial = session.username.slice(0, 1).toUpperCase() || 'U';
  const roleLabel = session.role === 'Viewer' ? 'Member' : session.role;

  return (
    <div className={compact ? 'dashboard-identity dashboard-identity--compact' : 'dashboard-identity'}>
      <div className="dashboard-notif-wrap" ref={notifWrapRef}>
        <button
          type="button"
          className="dashboard-notif-btn"
          aria-label={t('notifications')}
          aria-expanded={notifOpen}
          onClick={() => {
            const next = !notifOpen;
            setMenuOpen(false);
            setNotifOpen(next);
            if (next) void refreshNotifications();
          }}
        >
          <span aria-hidden="true">🔔</span>
          {unreadCount > 0 && <span className="dashboard-notif-badge">{unreadCount > 9 ? '9+' : unreadCount}</span>}
        </button>

        {notifOpen && (
          <div className="dashboard-notif-popover" role="region" aria-label={t('notifications')}>
            <div className="dashboard-notif-header">
              <strong>{t('notifications')}</strong>
              {unreadCount > 0 && (
                <button type="button" className="dashboard-notif-clear" onClick={handleMarkAllRead}>
                  {t('markAllRead')}
                </button>
              )}
            </div>
            {notifications.length === 0 ? (
              <p className="dashboard-notif-empty">{t('noNotifications')}</p>
            ) : (
              <ul className="dashboard-notif-list">
                {notifications.map((n) => (
                  <li key={n.notificationId}>
                    <button
                      type="button"
                      className={`dashboard-notif-item${n.isRead ? '' : ' is-unread'}`}
                      onClick={() => handleClickNotification(n)}
                    >
                      <strong>{n.title}</strong>
                      <span>{n.message}</span>
                      <small>{n.createdAtUtc.slice(0, 10)}</small>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      <div className="dashboard-avatar-wrap" ref={menuWrapRef}>
        <button
          type="button"
          className={`dashboard-avatar-trigger${menuOpen ? ' is-open' : ''}`}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          aria-controls={menuId}
          aria-label={`${session.username} account menu`}
          onClick={() => {
            setNotifOpen(false);
            setMenuOpen((prev) => !prev);
          }}
        >
          <span className="dashboard-avatar" aria-hidden={activePhoto ? undefined : 'true'}>
            {activePhoto ? (
              <img className="dashboard-avatar-img" src={activePhoto} alt={`${session.username} profile`} />
            ) : (
              initial
            )}
          </span>
          <svg
            className="dashboard-avatar-arrow"
            viewBox="0 0 12 12"
            width="12"
            height="12"
            aria-hidden="true"
          >
            <path
              d="M2.5 4.25L6 7.75L9.5 4.25"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>

        {menuOpen && (
          <div id={menuId} className="dashboard-avatar-ddl" role="menu" aria-label="Account details">
            <div className="dashboard-avatar-ddl-header">
              <span className="dashboard-username">{session.username}</span>
              <span className="dashboard-role">{roleLabel}</span>
            </div>

            <div className="dashboard-avatar-ddl-row">
              <label className="dashboard-avatar-ddl-label" htmlFor={langSelectId}>
                Language
              </label>
              <select
                id={langSelectId}
                className="dashboard-lang-select"
                aria-label="Language"
                value={lang}
                onChange={(e) => setLang(e.target.value as AppLanguage)}
              >
                {LANGUAGE_OPTIONS.map((opt) => (
                  <option key={opt.code} value={opt.code}>
                    {opt.short} · {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {onNavigate && (
              <a
                className="dashboard-avatar-ddl-item"
                role="menuitem"
                href="/profile"
                onClick={(event) => {
                  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                  event.preventDefault();
                  setMenuOpen(false);
                  onNavigate('/profile');
                }}
              >
                {t('profile')}
              </a>
            )}

            {onSignOut && (
              <button
                className="dashboard-avatar-ddl-item dashboard-avatar-ddl-signout"
                role="menuitem"
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onSignOut();
                }}
                disabled={signingOut}
              >
                {signingOut ? t('signingOut') : t('signOut')}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
