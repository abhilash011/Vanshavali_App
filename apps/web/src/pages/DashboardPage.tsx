import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import type { WebSession } from '../auth/webSession';
import { AuthRequestError, signOut } from '../auth/webSession';
import { art, ArtworkMasks, staticLogo } from '../components/ArtworkMasks';
import type { AppRoute } from '../components/AuthLayout';
import { useLanguage } from '../i18n/translations';
import { Icon } from '../components/Icons';
import type { IconName } from '../components/Icons';
import { UserCornerIdentity } from '../components/UserCornerIdentity';
import {
  deleteGmailSenderSettings,
  getDashboardTrees,
  getGmailSenderDetails,
  saveGmailSenderSettings,
  sendTestGmailEmail,
} from './dashboardData';
import type { DashboardTree, GmailSenderDetails } from './dashboardData';
import './dashboard.css';

type DashboardPageProps = {
  session: WebSession | null;
  unavailable: boolean;
  onNavigate: (route: AppRoute | string) => void;
  onRetry: () => void;
  onSignedOut: () => void;
};

type Resource<T> =
  | { state: 'loading' | 'error' }
  | { state: 'ready'; value: T };

const numberFormat = new Intl.NumberFormat();

function Stat({ icon, tone, label, count }: { icon: IconName; tone: string; label: string; count: number | undefined }) {
  return (
    <div className="dashboard-stat">
      <span className="dashboard-stat-icon" data-tone={tone}><Icon name={icon} /></span>
      <div className="dashboard-stat-copy">
        <span>{label}</span>
        <strong>{count === undefined ? '–' : numberFormat.format(count)}</strong>
      </div>
    </div>
  );
}

function FamilyTreesPanel({
  isAdmin,
  trees,
  onRefresh,
  onNavigate,
}: {
  isAdmin: boolean;
  trees: Resource<DashboardTree[]>;
  onRefresh: () => void;
  onNavigate: (route: AppRoute | string) => void;
}) {
  return (
    <section className="dashboard-panel" id="dashboard-family-trees" aria-labelledby="dashboard-trees-title"
      aria-busy={trees.state === 'loading'}>
      <header className="dashboard-panel-heading">
        <div>
          <h2 id="dashboard-trees-title">{isAdmin ? 'All family trees' : 'Your family trees'}</h2>
          <p>{isAdmin ? 'Browse all trees. Editing depends on your permissions.' : 'Trees you own or have been linked to.'}</p>
        </div>
        <div className="dashboard-panel-actions">
          <a
            className="dashboard-text-button"
            href="/family-tree"
            onClick={(event) => {
              event.preventDefault();
              onNavigate('/family-tree');
            }}
          >
            Open explorer <Icon name="next" />
          </a>
          <button className="dashboard-text-button" type="button" onClick={onRefresh} disabled={trees.state === 'loading'}>
            Refresh
          </button>
        </div>
      </header>

      {trees.state === 'ready' && trees.value.length > 0 && (
        <ul className="dashboard-tree-list">
          {trees.value.map((tree) => (
            <li className="dashboard-tree-row" key={tree.treeId}>
              <span className="dashboard-tree-icon"><Icon name="sprout" /></span>
              <div className="dashboard-tree-copy">
                <strong>{tree.treeName}</strong>
                {tree.description && <p>{tree.description}</p>}
              </div>
              <span className="dashboard-tree-count">
                {numberFormat.format(tree.memberCount)} {tree.memberCount === 1 ? 'member' : 'members'}
              </span>
              <a
                className="dashboard-text-button"
                href={`/family-tree?treeId=${tree.treeId}`}
                onClick={(event) => {
                  event.preventDefault();
                  onNavigate(`/family-tree?treeId=${tree.treeId}`);
                }}
              >
                View tree <Icon name="next" />
              </a>
            </li>
          ))}
        </ul>
      )}

      {trees.state === 'loading' && <p className="dashboard-status" role="status">Loading your family trees…</p>}
      {trees.state === 'error' && <p className="dashboard-status" role="alert">Could not load family trees. Try Refresh.</p>}
      {trees.state === 'ready' && trees.value.length === 0 && (
        <div className="dashboard-status">
          <span className="dashboard-tree-icon"><Icon name="sprout" /></span>
          <h3>No family trees yet</h3>
          <p>Create your own private tree or join a relative’s tree if they invite you.</p>
          <a
            className="dashboard-text-button"
            href="/family-tree"
            onClick={(event) => {
              event.preventDefault();
              onNavigate('/family-tree');
            }}
          >
            Start a family tree <Icon name="next" />
          </a>
        </div>
      )}
    </section>
  );
}

function DashboardContent({
  session, onNavigate, onSignedOut,
}: Pick<DashboardPageProps, 'onNavigate' | 'onSignedOut'> & { session: WebSession }) {
  const { t } = useLanguage();
  const [trees, setTrees] = useState<Resource<DashboardTree[]>>({ state: 'loading' });
  const [gmail, setGmail] = useState<Resource<GmailSenderDetails>>({ state: 'loading' });
  const [gmailFormOpen, setGmailFormOpen] = useState(false);
  const [senderEmail, setSenderEmail] = useState('');
  const [senderName, setSenderName] = useState('Vanshavali');
  const [appPassword, setAppPassword] = useState('');
  const [gmailSaving, setGmailSaving] = useState(false);
  const [gmailMessage, setGmailMessage] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState(false);
  const isAdmin = session.role === 'Admin';
  const visibleTrees = trees.state === 'ready' ? trees.value : undefined;

  useEffect(() => {
    const controller = new AbortController();

    function hasActiveSession(error: unknown) {
      if (controller.signal.aborted) return false;
      if (error instanceof AuthRequestError && error.status === 401) {
        onSignedOut();
        return false;
      }
      return true;
    }

    void getDashboardTrees(controller.signal).then(
      (value) => { if (!controller.signal.aborted) setTrees({ state: 'ready', value }); },
      (error: unknown) => { if (hasActiveSession(error)) setTrees({ state: 'error' }); },
    );

    if (isAdmin) {
      void getGmailSenderDetails(controller.signal).then(
        (value) => {
          if (!controller.signal.aborted) {
            setGmail({ state: 'ready', value });
            if (value.senderEmail) setSenderEmail(value.senderEmail);
            if (value.senderName) setSenderName(value.senderName);
          }
        },
        (error: unknown) => { if (hasActiveSession(error)) setGmail({ state: 'error' }); },
      );
    }
    return () => controller.abort();
  }, [isAdmin, onSignedOut, refresh]);

  function refreshDashboard() {
    setTrees({ state: 'loading' });
    setGmail({ state: 'loading' });
    setRefresh((previous) => previous + 1);
  }

  async function handleSaveGmail(event: FormEvent) {
    event.preventDefault();
    setGmailSaving(true);
    setGmailMessage(null);
    try {
      const saved = await saveGmailSenderSettings({
        senderEmail: senderEmail.trim(),
        senderName: senderName.trim() || 'Vanshavali',
        appPassword: appPassword.trim(),
      });
      setGmail({ state: 'ready', value: saved });
      setAppPassword('');
      setGmailFormOpen(false);
      setGmailMessage('Gmail SMTP sender saved. Referral invite emails will now be delivered.');
    } catch (error) {
      setGmailMessage(error instanceof Error ? error.message : 'Could not save Gmail settings.');
    } finally {
      setGmailSaving(false);
    }
  }

  async function handleClearGmail() {
    setGmailSaving(true);
    setGmailMessage(null);
    try {
      await deleteGmailSenderSettings();
      setGmail({ state: 'ready', value: { configured: false, senderEmail: null, senderName: null } });
      setGmailMessage('Gmail sender settings cleared.');
    } catch {
      setGmailMessage('Could not clear Gmail settings.');
    } finally {
      setGmailSaving(false);
    }
  }

  async function handleSendTestGmail() {
    setGmailSaving(true);
    setGmailMessage(null);
    try {
      const res = await sendTestGmailEmail();
      setGmailMessage(res.message);
    } catch (error) {
      setGmailMessage(error instanceof Error ? error.message : 'Test email failed.');
    } finally {
      setGmailSaving(false);
    }
  }

  async function handleSignOut() {
    setSigningOut(true);
    setSignOutError(false);
    try {
      await signOut();
      onSignedOut();
    } catch {
      setSigningOut(false);
      setSignOutError(true);
    }
  }

  return (
    <div className="dashboard-shell">
      <ArtworkMasks />
      <aside className="dashboard-sidebar">
        <a className="dashboard-brand" href="/dashboard">
          <img src={staticLogo} width="48" height="48" alt="" />
          <span>Vanshavali</span>
        </a>
        <nav className="dashboard-nav" aria-label="Dashboard navigation">
          <a href="/dashboard" aria-current="page"><Icon name="shield" />{t('overview')}</a>
          <a
            href="/family-tree"
            onClick={(event) => {
              event.preventDefault();
              onNavigate('/family-tree');
            }}
          >
            <Icon name="sprout" />{t('familyTrees')}
          </a>
          <a
            href="/match-maker"
            onClick={(event) => {
              event.preventDefault();
              onNavigate('/match-maker');
            }}
          >
            <Icon name="users" />Match Maker
          </a>
          <a
            href="/profile"
            onClick={(event) => {
              if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
              event.preventDefault();
              onNavigate('/profile');
            }}
          >
            <Icon name="user" />{t('profile')}
          </a>
          {isAdmin && <a href="#dashboard-email"><Icon name="mail" />{t('emailStatus')}</a>}
        </nav>
        <div className="dashboard-sidebar-footer">
          <a href="/"><Icon name="next" />{t('visitWebsite')}</a>
        </div>
      </aside>

      <div className="dashboard-main">
        <header className="dashboard-topbar">
          <span className="dashboard-topbar-title">{t('dashboard')}</span>
          <UserCornerIdentity
            session={session}
            onNavigate={onNavigate}
            onSignOut={handleSignOut}
            signingOut={signingOut}
          />
        </header>

        <main className="dashboard-body">
          {signOutError && <p className="dashboard-action-error" role="alert">Could not sign out. Try again.</p>}
          <section className="dashboard-welcome" aria-labelledby="dashboard-title">
            <div className="dashboard-welcome-copy">
              <p className="dashboard-eyebrow"><Icon name="sprout" />Your family space</p>
              <h1 id="dashboard-title">Welcome back.</h1>
              <p>See the family trees you can access and the people and memories they hold.</p>
              <a className="button primary" href="#dashboard-family-trees">View family trees <Icon name="next" /></a>
            </div>
            <div className="dashboard-welcome-art" aria-hidden="true">
              <img className="family-tree" src={art('family-tree')} alt="" width="1440" height="1075" />
              <img className="family-portraits" src={art('family-tree')} alt="" width="1440" height="1075" />
            </div>
          </section>

          <section className="dashboard-stats" aria-label="Visible family tree totals" aria-busy={trees.state === 'loading'}>
            <Stat icon="sprout" tone="gold" label="Family trees" count={visibleTrees?.length} />
            <Stat icon="people" tone="green" label="Members" count={visibleTrees?.reduce((total, tree) => total + tree.memberCount, 0)} />
            <Stat icon="book" tone="rose" label="Memorials" count={visibleTrees?.reduce((total, tree) => total + tree.memorialCount, 0)} />
          </section>

          <div className={isAdmin ? 'dashboard-grid dashboard-grid--with-email' : 'dashboard-grid'}>
            <FamilyTreesPanel isAdmin={isAdmin} trees={trees} onRefresh={refreshDashboard} onNavigate={onNavigate} />
            {isAdmin && (
              <section className="dashboard-panel" id="dashboard-email" aria-labelledby="dashboard-email-title"
                aria-busy={gmail.state === 'loading'}>
                <header className="dashboard-panel-heading">
                  <div><h2 id="dashboard-email-title">Gmail sender</h2><p>Admin email settings</p></div>
                  <Icon name="mail" />
                </header>
                {gmail.state === 'loading' && <p className="dashboard-indicator" data-kind="pending" role="status">Checking settings…</p>}
                {gmail.state === 'error' && <p className="dashboard-indicator" data-kind="unavailable" role="status">Status unavailable</p>}
                {gmail.state === 'ready' && (
                  <div className="dashboard-gmail-box">
                    <p className="dashboard-indicator" data-kind={gmail.value.configured ? 'ready' : 'unconfigured'}>
                      {gmail.value.configured
                        ? `Sender active (${gmail.value.senderEmail})`
                        : 'Setup required'}
                    </p>
                    <div className="dashboard-panel-actions" style={{ marginTop: 10 }}>
                      <button
                        className="dashboard-text-button"
                        type="button"
                        onClick={() => setGmailFormOpen((prev) => !prev)}
                      >
                        {gmailFormOpen ? 'Hide form' : gmail.value.configured ? 'Update Gmail' : 'Configure Gmail'}
                      </button>
                      {gmail.value.configured && (
                        <>
                          <button
                            className="dashboard-text-button"
                            type="button"
                            disabled={gmailSaving}
                            onClick={handleSendTestGmail}
                          >
                            {gmailSaving ? 'Testing…' : 'Send Test Email'}
                          </button>
                          <button
                            className="dashboard-text-button"
                            type="button"
                            disabled={gmailSaving}
                            onClick={handleClearGmail}
                          >
                            Remove
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )}

                {gmailMessage && <p className="dashboard-gmail-note" role="status">{gmailMessage}</p>}

                {gmailFormOpen && (
                  <form className="dashboard-gmail-form" onSubmit={handleSaveGmail}>
                    <label>
                      Gmail Address *
                      <input
                        type="email"
                        required
                        placeholder="you@gmail.com"
                        value={senderEmail}
                        onChange={(e) => setSenderEmail(e.target.value)}
                      />
                    </label>
                    <label>
                      Sender Name *
                      <input
                        type="text"
                        required
                        placeholder="Vanshavali"
                        value={senderName}
                        onChange={(e) => setSenderName(e.target.value)}
                      />
                    </label>
                    <label>
                      16-char Google App Password *
                      <input
                        type="password"
                        required
                        placeholder="xxxx xxxx xxxx xxxx"
                        value={appPassword}
                        onChange={(e) => setAppPassword(e.target.value)}
                      />
                    </label>
                    <button className="button primary" type="submit" disabled={gmailSaving}>
                      {gmailSaving ? 'Saving…' : 'Save Gmail Sender'}
                    </button>
                  </form>
                )}
              </section>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}

export default function DashboardPage({ session, unavailable, onNavigate, onRetry, onSignedOut }: DashboardPageProps) {
  if (session) {
    return <DashboardContent key={session.userId} session={session} onNavigate={onNavigate} onSignedOut={onSignedOut} />;
  }

  return (
    <main className="dashboard-auth-feedback">
      <div className="dashboard-panel">
        <img src={staticLogo} width="60" height="60" alt="" />
        <h1>Dashboard</h1>
        {unavailable ? (
          <>
            <p role="alert">Could not check your session.</p>
            <button className="button primary" type="button" onClick={onRetry}>Try again</button>
          </>
        ) : <p role="status">Checking your session…</p>}
      </div>
    </main>
  );
}
