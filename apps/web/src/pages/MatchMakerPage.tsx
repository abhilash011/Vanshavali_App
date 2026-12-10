import { useState } from 'react';
import type { WebSession } from '../auth/webSession';
import { staticLogo } from '../components/ArtworkMasks';
import type { AppRoute } from '../components/AuthLayout';
import './match-maker.css';

type MatchMakerProfile = {
  id: string;
  name: string;
  age: number;
  location: string;
  ageVerified: boolean;
  aboutMe: string;
  work: string;
  education: string;
  languages: string;
  lookingFor: string;
  mainPhoto: string;
  photos: readonly { src: string; displaySrc?: string; alt: string }[];
};

const MATCH_PROFILES: readonly MatchMakerProfile[] = [
  {
    id: 'ananya-joshi',
    name: 'Ananya Joshi',
    age: 28,
    location: 'Pune, Maharashtra',
    ageVerified: true,
    aboutMe: 'I’m a product designer who enjoys weekend hikes, books and cooking for friends.',
    work: 'Product designer',
    education: 'M.Des',
    languages: 'Marathi, English',
    lookingFor: 'A long-term relationship',
    mainPhoto: '/match-maker/ananya-main.jpg',
    photos: [
      {
        src: '/match-maker/ananya-thumb-1.jpg',
        displaySrc: '/match-maker/ananya-main.jpg',
        alt: 'Ananya Joshi smiling in a sage green blouse in a sunlit Pune courtyard',
      },
      {
        src: '/match-maker/ananya-thumb-2.jpg',
        alt: 'Ananya Joshi laughing naturally in the sunlit Pune courtyard',
      },
      {
        src: '/match-maker/ananya-thumb-3.jpg',
        alt: 'Ananya Joshi resting her chin on her hand smiling outdoors',
      },
    ],
  },
];

type MatchMakerPageProps = {
  session?: WebSession | null;
  onNavigate: (route: AppRoute | string) => void;
};

export default function MatchMakerPage({ session, onNavigate }: MatchMakerPageProps) {
  const [view, setView] = useState<'profile' | 'list'>('profile');
  const [activeProfileId, setActiveProfileId] = useState<string>(MATCH_PROFILES[0].id);
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);
  const [expressedIds, setExpressedIds] = useState<Record<string, boolean>>({});
  const [savedIds, setSavedIds] = useState<Record<string, boolean>>({});
  const [menuOpen, setMenuOpen] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const profile = MATCH_PROFILES.find((p) => p.id === activeProfileId) ?? MATCH_PROFILES[0];
  const activePhotoObj = profile.photos[activePhotoIndex] ?? profile.photos[0];
  const heroSrc = activePhotoObj.displaySrc ?? activePhotoObj.src ?? profile.mainPhoto;
  const expressed = Boolean(expressedIds[profile.id]);
  const saved = Boolean(savedIds[profile.id]);

  function handleNavClick(event: React.MouseEvent<HTMLAnchorElement>, route: AppRoute | string) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onNavigate(route);
  }

  return (
    <div className="mm-page">
      <header className="mm-topbar">
        <div className="mm-topbar-inner">
          <a className="mm-brand" href="/" onClick={(e) => handleNavClick(e, '/')}>
            <img src={staticLogo} alt="" width="40" height="40" />
            <span>Vanshavali</span>
          </a>

          <nav className="mm-nav" aria-label="Primary navigation">
            <a
              className="mm-nav-link"
              href="/dashboard"
              onClick={(e) => handleNavClick(e, '/dashboard')}
            >
              Overview
            </a>
            <a
              className="mm-nav-link"
              href="/family-tree"
              onClick={(e) => handleNavClick(e, '/family-tree')}
            >
              Family Tree
            </a>
            <a
              className="mm-nav-link"
              href="/dashboard"
              onClick={(e) => {
                e.preventDefault();
                setStatusNotice('Community circle updates open from Overview and Family Tree.');
                onNavigate('/dashboard');
              }}
            >
              Community
            </a>
            <a
              className="mm-nav-link is-active"
              href="/match-maker"
              aria-current="page"
              onClick={(e) => {
                e.preventDefault();
                setView('profile');
              }}
            >
              Match Maker
            </a>
          </nav>

          <a
            className="mm-profile-link"
            href={session ? '/profile' : '/login?next=%2Fprofile'}
            onClick={(e) => handleNavClick(e, session ? '/profile' : '/login?next=%2Fprofile')}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <circle cx="12" cy="8" r="4" />
              <path d="M5 20c0-3.5 3.1-6 7-6s7 2.5 7 6" strokeLinecap="round" />
            </svg>
            <span>My profile</span>
          </a>
        </div>
      </header>

      <main className="mm-main">
        {view === 'list' ? (
          <>
            <div className="mm-subbar">
              <h1 className="mm-name" style={{ fontSize: 30 }}>Suggested Matches</h1>
            </div>
            <div className="mm-matches-grid">
              {MATCH_PROFILES.map((item) => (
                <article key={item.id} className="mm-match-tile">
                  <img src={item.mainPhoto} alt={item.photos[0].alt} />
                  <div className="mm-match-tile-body">
                    <h3>{item.name}, {item.age}</h3>
                    <div className="mm-location">{item.location}</div>
                    <p className="mm-bio" style={{ fontSize: 14.5 }}>{item.aboutMe}</p>
                    <button
                      type="button"
                      className="mm-btn mm-btn-primary"
                      style={{ marginTop: 'auto', minHeight: 44, fontSize: 15 }}
                      onClick={() => {
                        setActiveProfileId(item.id);
                        setActivePhotoIndex(0);
                        setView('profile');
                      }}
                    >
                      View profile
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </>
        ) : (
          <>
            <div className="mm-subbar">
              <button
                type="button"
                className="mm-back-btn"
                onClick={() => setView('list')}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
                  <path d="M19 12H5m6 6l-6-6 6-6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <span>Back to matches</span>
              </button>
            </div>

            <div className="mm-layout">
              <section className="mm-gallery" aria-label={`${profile.name} photos`}>
                <div
                  className="mm-hero-frame"
                  onClick={() => setActivePhotoIndex((prev) => (prev + 1) % profile.photos.length)}
                >
                  <img
                    className="mm-hero-photo"
                    src={heroSrc}
                    alt={activePhotoObj.alt}
                  />
                  <span className="mm-photo-counter" aria-hidden="true">
                    {activePhotoIndex + 1} / {profile.photos.length}
                  </span>
                </div>

                <div className="mm-thumbs" role="group" aria-label="Select profile photo">
                  {profile.photos.map((photo, idx) => (
                    <button
                      key={photo.src}
                      type="button"
                      className={`mm-thumb-btn${activePhotoIndex === idx ? ' is-active' : ''}`}
                      aria-label={`View photo ${idx + 1}`}
                      aria-pressed={activePhotoIndex === idx}
                      onClick={() => setActivePhotoIndex(idx)}
                    >
                      <img src={photo.src} alt={photo.alt} />
                    </button>
                  ))}
                </div>
              </section>

              <article className="mm-card" aria-label="Matrimonial profile details">
                <div>
                  <div className="mm-card-head">
                    <h1 className="mm-name">
                      {profile.name}, {profile.age}
                    </h1>

                    <div className="mm-more-wrap">
                      <button
                        type="button"
                        className="mm-more-btn"
                        aria-label="Profile options"
                        aria-expanded={menuOpen}
                        onClick={() => setMenuOpen((prev) => !prev)}
                      >
                        <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                          <circle cx="5" cy="12" r="2" />
                          <circle cx="12" cy="12" r="2" />
                          <circle cx="19" cy="12" r="2" />
                        </svg>
                      </button>

                      {menuOpen && (
                        <div className="mm-more-menu" role="menu">
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setMenuOpen(false);
                              setStatusNotice('Contact sharing stays private until both members express interest.');
                            }}
                          >
                            Privacy controls
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setMenuOpen(false);
                              setStatusNotice(`${profile.name} will be hidden from future suggestions.`);
                            }}
                          >
                            Hide profile
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setMenuOpen(false);
                              setStatusNotice('Profile concern recorded for family steward review.');
                            }}
                          >
                            Report concern
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="mm-meta-strip">
                    <span className="mm-location">
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                        <path d="M12 21s-7-6.2-7-11.5a7 7 0 1114 0C19 14.8 12 21 12 21z" />
                        <circle cx="12" cy="9.5" r="2.5" />
                      </svg>
                      <span>{profile.location}</span>
                    </span>

                    <span className="mm-meta-sep" aria-hidden="true" />

                    {profile.ageVerified && (
                      <span className="mm-verified-badge">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                          <circle cx="12" cy="12" r="9.5" />
                          <path d="M8.5 12.2l2.4 2.4 4.8-5" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                        <span>Age verified</span>
                      </span>
                    )}
                  </div>
                </div>

                <hr className="mm-divider" />

                <section className="mm-section">
                  <h2 className="mm-section-title">About me</h2>
                  <p className="mm-bio">{profile.aboutMe}</p>
                </section>

                <hr className="mm-divider" />

                <section className="mm-section">
                  <h2 className="mm-section-title">At a glance</h2>
                  <div className="mm-glance-grid">
                    <div className="mm-glance-item">
                      <span className="mm-glance-label">Work</span>
                      <strong className="mm-glance-value">{profile.work}</strong>
                    </div>
                    <div className="mm-glance-item">
                      <span className="mm-glance-label">Education</span>
                      <strong className="mm-glance-value">{profile.education}</strong>
                    </div>
                    <div className="mm-glance-item">
                      <span className="mm-glance-label">Languages</span>
                      <strong className="mm-glance-value">{profile.languages}</strong>
                    </div>
                  </div>
                </section>

                <hr className="mm-divider" />

                <section className="mm-section">
                  <h2 className="mm-section-title">Looking for</h2>
                  <p className="mm-bio">{profile.lookingFor}</p>
                </section>

                {statusNotice && (
                  <div className="mm-status-toast" role="status">
                    {statusNotice}
                  </div>
                )}

                <div className="mm-actions">
                  <button
                    type="button"
                    className={`mm-btn mm-btn-primary${expressed ? ' is-expressed' : ''}`}
                    aria-pressed={expressed}
                    onClick={() => {
                      const next = !expressed;
                      setExpressedIds((prev) => ({ ...prev, [profile.id]: next }));
                      setStatusNotice(
                        next
                          ? `Interest expressed to ${profile.name}. Chat opens when interest is mutual.`
                          : null,
                      );
                    }}
                  >
                    <svg
                      width="20"
                      height="20"
                      viewBox="0 0 24 24"
                      fill={expressed ? 'currentColor' : 'none'}
                      stroke="currentColor"
                      strokeWidth="1.9"
                      aria-hidden="true"
                    >
                      <path
                        d="M12 20.5s-7.5-4.7-9.4-9.2C1.2 8 3.2 4.5 6.8 4.5c2 0 3.7 1.1 4.7 2.6h1c1-1.5 2.7-2.6 4.7-2.6 3.6 0 5.6 3.5 4.2 6.8-1.9 4.5-9.4 9.2-9.4 9.2z"
                        strokeLinejoin="round"
                      />
                    </svg>
                    <span>{expressed ? 'Interest expressed' : 'Express interest'}</span>
                  </button>

                  <button
                    type="button"
                    className={`mm-btn mm-btn-secondary${saved ? ' is-saved' : ''}`}
                    aria-pressed={saved}
                    onClick={() => {
                      const next = !saved;
                      setSavedIds((prev) => ({ ...prev, [profile.id]: next }));
                      setStatusNotice(next ? `${profile.name} saved to your short list.` : null);
                    }}
                  >
                    <svg
                      width="19"
                      height="19"
                      viewBox="0 0 24 24"
                      fill={saved ? 'currentColor' : 'none'}
                      stroke="currentColor"
                      strokeWidth="1.9"
                      aria-hidden="true"
                    >
                      <path
                        d="M6 4.5A1.5 1.5 0 017.5 3h9A1.5 1.5 0 0118 4.5v16.2l-6-4-6 4V4.5z"
                        strokeLinejoin="round"
                      />
                    </svg>
                    <span>{saved ? 'Saved profile' : 'Save profile'}</span>
                  </button>
                </div>

                <div className="mm-privacy-note">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                    <rect x="4" y="11" width="16" height="10" rx="2" />
                    <path d="M8 11V7a4 4 0 018 0v4" />
                  </svg>
                  <span>Chat opens when interest is mutual. You decide what to share.</span>
                </div>
              </article>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
