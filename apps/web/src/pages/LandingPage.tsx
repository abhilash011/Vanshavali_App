import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ArtworkMasks, art, commitments, logo, staticLogo } from '../components/ArtworkMasks';
import type { AppRoute } from '../components/AuthLayout';
import { Icon } from '../components/Icons';
import type { IconName } from '../components/Icons';
import { PublicFeaturePreview } from '../components/PublicFeaturePreview';

declare const __LOCAL_LANDING_PREVIEWS__: Partial<Record<'family-tree-explorer' | 'community-milestones' | 'match-journey', string>>;

const features = [
  { id: 'family-tree', icon: 'sprout', title: 'Build your family tree', description: 'Capture generations, relationships and family stories.' },
  { id: 'community', icon: 'people', title: 'Stay connected', description: 'Share updates, memories and milestones within your family circle.' },
  { id: 'match', icon: 'link', title: 'Discover Match', description: 'An optional space for verified adults to find a partner.' },
  { id: 'family-stories', icon: 'book', title: 'Preserve your heritage', description: 'Keep photos, documents and family history for future generations.' },
] as const;

const navLinks = [
  { id: 'top', label: 'Home' },
  { id: 'family-tree', label: 'Family Tree' },
  { id: 'community', label: 'Community' },
  { id: 'match', label: 'Match' },
] as const;

type DetailPoint = { title: string; description: string; id?: string };

type DetailSectionProps = {
  id: 'family-tree' | 'community' | 'match';
  icon: IconName;
  label: string;
  title: string;
  description: string;
  points: DetailPoint[];
  children: ReactNode;
  introAction?: ReactNode;
  action?: ReactNode;
};

function DetailSection({ id, icon, label, title, description, points, children, introAction, action }: DetailSectionProps) {
  return (
    <section className={`detail-panel detail-${id}`} id={id} tabIndex={-1} aria-labelledby={`${id}-title`}>
      <div className="detail-copy">
        <p className="detail-label"><Icon name={icon} />{label}</p>
        <h2 id={`${id}-title`}>{title}</h2>
        <p className="detail-description">{description}</p>
        {introAction}
        <ul className="detail-points">
          {points.map((point) => (
            <li id={point.id} key={point.title}>
              <span className="point-mark" aria-hidden="true" />
              <div><strong>{point.title}</strong><p>{point.description}</p></div>
            </li>
          ))}
        </ul>
        {action}
      </div>
      {children}
    </section>
  );
}

const familyTreeExtras = [
  {
    icon: 'book',
    title: 'Keep every personal detail close',
    description: 'Save birthdays, birthplaces, cities, blood groups, photos, and personal notes in one clean profile card for every relative.',
  },
  {
    icon: 'eye',
    title: 'Find any relative in seconds',
    description: 'Search across all family lineages by name, city, or memorial status, and jump straight to their place on the tree.',
  },
  {
    icon: 'invite',
    title: 'Build and preserve together',
    description: 'Invite family members to view or contribute within a private family space, with one-click backups so your history stays safe.',
  },
] as const;

const familyTreeBenefits = [
  { icon: 'sprout', label: 'Clear, readable family trees' },
  { icon: 'link', label: 'Automatic relationship finder' },
  { icon: 'book', label: 'Dedicated golden memorials' },
  { icon: 'lock', label: 'Private family spaces & backups' },
] as const;

function FamilyTreeExtras() {
  return (
    <div className="family-tree-extras" id="family-stories">
      <h3>More ways to build your tree</h3>
      <ul className="family-tree-extra-cards">
        {familyTreeExtras.map(({ icon, title, description }) => (
          <li key={title}>
            <span className="feature-icon"><Icon name={icon} /></span>
            <h4>{title}</h4>
            <p>{description}</p>
          </li>
        ))}
      </ul>
      <ul className="family-tree-benefits" aria-label="Family Tree at a glance">
        {familyTreeBenefits.map(({ icon, label }) => (
          <li key={label}><Icon name={icon} />{label}</li>
        ))}
      </ul>
    </div>
  );
}

function FamilyTreeIllustration() {
  const image = __LOCAL_LANDING_PREVIEWS__['family-tree-explorer'];
  if (!image) return <PublicFeaturePreview kind="family-tree" />;

  return (
    <figure className="family-tree-illustration" aria-labelledby="example-tree-caption">
      <figcaption id="example-tree-caption">
        <span><Icon name="sprout" />Family Tree Explorer preview</span>
        <a href={image} target="_blank" rel="noopener" aria-label="View full-size Family Tree Explorer illustration in a new tab">View full size</a>
      </figcaption>
      <div className="family-tree-art">
        <img src={image} width="2752" height="1536" loading="lazy" decoding="async"
          alt="Family Tree Explorer illustration showing four generations connected by parent and marriage links, with gold cards marking memorials." />
      </div>
    </figure>
  );
}

const communityMilestones = [
  { x: 146, y: 316, width: 790, height: 509, alt: 'A graduation celebration for a family member who finished his degree with honours.' },
  { x: 989, y: 316, width: 794, height: 509, alt: 'An invitation to celebrate the opening of a family jewellery shop.' },
  { x: 1837, y: 316, width: 770, height: 509, alt: 'A family invitation to celebrate Ganesh Chaturthi.' },
  { x: 147, y: 874, width: 789, height: 547, alt: 'A Barsa naming and cradle ceremony welcoming a baby girl.' },
  { x: 989, y: 874, width: 794, height: 547, alt: 'A Mehendi and Sangeet invitation ahead of a wedding.' },
  { x: 1837, y: 874, width: 770, height: 547, alt: 'A gathering for community members to celebrate achievements and reconnect.' },
] as const;

function CommunityIllustration() {
  const image = __LOCAL_LANDING_PREVIEWS__['community-milestones'];
  if (!image) return <PublicFeaturePreview kind="community" />;

  return (
    <figure className="community-illustration">
      <figcaption>
        <span><Icon name="people" />Community milestones</span>
        <a href={image} target="_blank" rel="noopener" aria-label="View full-size Community milestones illustration in a new tab">View full size</a>
      </figcaption>
      <div className="community-art-grid">
        {communityMilestones.map(({ x, y, width, height, alt }) => (
          // Frame each card from the same illustration so it can reflow without the checkerboard.
          <div className="community-art-tile" key={alt} style={{ aspectRatio: width / height }}>
            <img src={image} width="2752" height="1536" loading="lazy" decoding="async" alt={alt}
              style={{ width: `${(2752 / width) * 100}%`, left: `${(-x / width) * 100}%`, top: `${(-y / height) * 100}%` }} />
          </div>
        ))}
      </div>
      <p className="community-art-note"><Icon name="lock" />Illustrative posts for invited family members</p>
    </figure>
  );
}

function MatchIllustration() {
  const image = __LOCAL_LANDING_PREVIEWS__['match-journey'];
  if (!image) return <PublicFeaturePreview kind="match" />;

  return (
    <figure className="match-illustration">
      <div className="match-art">
        <img src={image} width="2200" height="1228" loading="lazy" decoding="async"
          alt="An illustrated story of two adults expressing mutual interest, connecting, and getting married." />
      </div>
      <figcaption>
        <span>Illustration of the planned Match experience</span>
        <a href={image} target="_blank" rel="noopener" aria-label="View full-size Match illustration in a new tab">View full size</a>
      </figcaption>
    </figure>
  );
}

type LandingPageProps = {
  onNavigate: (route: AppRoute) => void;
};

export default function LandingPage({ onNavigate }: LandingPageProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeSection, setActiveSection] = useState(() => window.location.hash.slice(1) || 'top');
  const [scrolled, setScrolled] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    function updateSection() { setActiveSection(window.location.hash.slice(1) || 'top'); }
    function updateHeader() { setScrolled(window.scrollY > 16); }

    window.addEventListener('hashchange', updateSection);
    window.addEventListener('scroll', updateHeader, { passive: true });
    updateHeader();
    return () => {
      window.removeEventListener('hashchange', updateSection);
      window.removeEventListener('scroll', updateHeader);
    };
  }, []);

  useEffect(() => {
    if (menuOpen) menu.current?.querySelector('a')?.focus();
  }, [menuOpen]);

  function goToAuth(route: '/login' | '/register') {
    setMenuOpen(false);
    onNavigate(route);
  }

  return (
    <div className="page" id="top">
      <ArtworkMasks />
      <header className={scrolled ? 'site-header is-scrolled' : 'site-header'}>
        <nav className="site-nav" aria-label="Main navigation"
          onKeyDown={(event) => {
            if (event.key === 'Escape' && menuOpen) {
              setMenuOpen(false);
              menuButton.current?.focus();
            }
          }}>
          <a className="brand" href="#top" onClick={() => setMenuOpen(false)}>
            <picture>
              <source media="(prefers-reduced-motion: reduce)" srcSet={staticLogo} />
              <img src={logo} alt="" width="112" height="112" />
            </picture>
            <span>Vanshavali</span>
          </a>
          <div id="main-nav" ref={menu} className={menuOpen ? 'nav-links is-open' : 'nav-links'}>
            {navLinks.map(({ id, label }) => (
              <a href={`#${id}`} key={id} aria-current={activeSection === id ? 'location' : undefined}
                onClick={() => setMenuOpen(false)}>{label}</a>
            ))}
          </div>
          <div className="nav-actions">
            <a
              className="nav-sign-in"
              href="/login"
              onClick={(event) => {
                event.preventDefault();
                goToAuth('/login');
              }}
            >
              Sign in
            </a>
            <button className="menu-button" type="button" ref={menuButton} aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={menuOpen} aria-controls="main-nav" onClick={() => setMenuOpen(!menuOpen)}>
              <span /><span /><span />
            </button>
          </div>
        </nav>
      </header>

      <main>
        <section className="hero" aria-labelledby="hero-title">
          <img className="hero-landscape" src={art('landscape')} alt="" />
          <img className="leaf-art leaf-left" src={art('leaf-branch')} alt="" />
          <img className="leaf-art leaf-right" src={art('leaf-vine')} alt="" />
          <div className="hero-inner">
            <div className="hero-copy">
              <h1 id="hero-title">Every branch<br />has a story.</h1>
              <p>Preserve your family roots and create trusted connections with the people who truly belong.</p>
              <div className="hero-actions">
                <a
                  className="button primary"
                  href="/register"
                  onClick={(event) => {
                    event.preventDefault();
                    goToAuth('/register');
                  }}
                >
                  Create your family space <Icon name="next" />
                </a>
                <a className="button secondary" href="#privacy">Explore safely <Icon name="next" /></a>
              </div>
            </div>
            <div className="hero-art">
              <img className="family-tree" src={art('family-tree')} alt="Portraits of three generations arranged on a golden-leaf family tree" width="1440" height="1075" fetchPriority="high" />
              <img className="family-portraits" src={art('family-tree')} alt="" width="1440" height="1075" />
            </div>
          </div>
        </section>

        <section className="trust-section" id="privacy" aria-label="Privacy commitments">
          <img className="leaf-art trust-leaves trust-leaves-left" src={art('leaf-cluster')} alt="" />
          <ul className="trust-strip">
            {commitments.map(({ icon, label }) => <li key={label}><Icon name={icon} />{label}</li>)}
          </ul>
          <img className="leaf-art trust-leaves trust-leaves-right" src={art('leaf-cluster')} alt="" />
        </section>

        <section className="features" aria-label="What you can do with Vanshavali">
          {features.map(({ id, icon, title, description }) => (
            <article className="feature-card" key={id}>
              <span className="feature-icon"><Icon name={icon} /></span>
              <div><h2><a className="feature-link" href={`#${id}`}>{title}</a></h2><p>{description}</p></div>
            </article>
          ))}
        </section>

        <div className="product-details">
          <DetailSection
            id="family-tree" icon="sprout" label="Family Tree" title="Give every branch a place."
            description="Start with the people you know. Map every generation, trace how relatives connect, and preserve the memories and stories your family never wants to lose."
            points={[
              { title: 'See how you’re connected', description: 'Follow your family across generations—from grandparents and uncles to cousins and in-laws—and instantly trace how any two relatives are linked.' },
              { title: 'Honor loved ones in golden memory', description: 'Celebrate elders who have passed on with highlighted golden memorial cards, lifespans, resting places, and lasting family tributes.' },
              { title: 'Explore every family branch clearly', description: 'Switch effortlessly between maternal, paternal, and in-law family trees with one click—keeping every connection clear without tangled lines.' },
            ]}
            introAction={
              <div className="family-tree-action">
                <a
                  className="button primary detail-action"
                  href="/register"
                  onClick={(event) => {
                    event.preventDefault();
                    goToAuth('/register');
                  }}
                >
                  Start your family tree <Icon name="next" />
                </a>
                <p>Preview of planned Family Tree Explorer features.</p>
              </div>
            }
          >
            <FamilyTreeIllustration />
            <FamilyTreeExtras />
          </DetailSection>
          <DetailSection
            id="community" icon="people" label="Community" title="Stay close between get-togethers."
            description="Give your family a shared place for everyday updates and the moments everyone wants to remember."
            points={[
              { title: 'Keep everyone in the loop', description: 'Share photos, milestones and news with the relatives you choose to invite.' },
              { title: 'Make time for each other', description: 'Put reunion plans and reminders in one place so family in different cities can plan ahead.' },
              { title: 'Get relatives talking', description: 'Post an old photo and ask who remembers the people, the place or the story behind it.' },
            ]}
            action={<a className="detail-text-link" href="#privacy">See the privacy commitments <Icon name="next" /></a>}
          >
            <CommunityIllustration />
          </DetailSection>
          <DetailSection
            id="match" icon="link" label="Match" title="Meet people at your own pace."
            description="Match is planned as a separate, optional space for verified adults who are looking for a partner."
            points={[
              { title: 'Choose to take part', description: 'Join Match only if you want to. Your family tree stays separate from your Match profile.' },
              { id: 'match-safety', title: 'Connect through mutual interest', description: 'Express interest in private. A conversation opens only when both people choose to connect.' },
              { title: 'Keep personal details private', description: 'A match alone doesn’t reveal your contact details. You decide what to share.' },
            ]}
          >
            <MatchIllustration />
          </DetailSection>
        </div>
      </main>

      <footer className="site-footer">
        <div className="footer-inner">
          <div className="footer-content">
            <div className="footer-brand">
              <a href="#top" className="footer-wordmark"><img src={staticLogo} width="52" height="52" alt="" />Vanshavali</a>
              <p>A place to remember where you come from and stay close to the people who share your story.</p>
            </div>
            <nav className="footer-links" aria-label="Explore Vanshavali">
              <h2>Explore</h2>
              {navLinks.map(({ id, label }) => <a href={`#${id}`} key={id}>{label}</a>)}
            </nav>
            <nav className="footer-links" aria-label="Privacy and safety">
              <h2>Privacy &amp; safety</h2>
              <a href="#privacy">Privacy commitments</a>
              <a href="#match-safety">How Match connections work</a>
            </nav>
          </div>
          <div className="footer-bottom">
            <small>© {new Date().getFullYear()} Vanshavali</small>
            <a href="#top">Back to top <span aria-hidden="true">↑</span></a>
          </div>
        </div>
      </footer>
    </div>
  );
}
