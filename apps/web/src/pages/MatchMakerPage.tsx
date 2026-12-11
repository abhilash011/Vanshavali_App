import { useCallback, useEffect, useMemo, useState } from 'react';
import { signOut } from '../auth/webSession';
import type { WebSession } from '../auth/webSession';
import { AppShell } from '../components/AppShell';
import type { AppRoute } from '../components/AuthLayout';
import { Icon } from '../components/Icons';
import type { IconName } from '../components/Icons';
import { useLanguage } from '../i18n/translations';
import { avatarDataUri } from './family-tree/treeEngine';
import type { Gender } from './family-tree/types';
import './match-maker.css';

export type MaritalStatus = 'Unmarried' | 'Divorced' | 'Widowed';

export type MatchMakerPhoto = {
  url: string;
  alt: string;
};

export type MatchMakerMember = {
  memberId: number;
  treeId: number;
  treeName: string;
  name: string;
  gender: Gender | string;
  age: number | null;
  ageVerified: boolean;
  dob: string;
  maritalStatus: MaritalStatus;
  intentToMarry: boolean | null;
  isSelf: boolean;
  canManage: boolean;
  occupation: string;
  education: string;
  languages: string;
  lookingFor: string;
  aboutMe: string;
  city: string;
  birthplace: string;
  bloodGroup: string;
  phone: string | null;
  email: string | null;
  isSaved: boolean;
  isInterested: boolean;
  isMutualMatch: boolean;
  photos: MatchMakerPhoto[];
};

type MatchMakerCounts = {
  all: number;
  unmarried: number;
  divorced: number;
  widowed: number;
  saved: number;
  interested: number;
  mutual: number;
  confirmedIntent: number;
};

type MatchMakerFeedResponse = {
  currentUserLinkedMemberId: number | null;
  counts: MatchMakerCounts;
  items: MatchMakerMember[];
  hiddenItems: MatchMakerMember[];
};

type SectionKey = 'all' | 'Unmarried' | 'Divorced' | 'Widowed' | 'saved' | 'interested';
type IntentFilter = 'all' | 'confirmed';
type GenderFilter = 'all' | 'female' | 'male';

type MatchMakerPageProps = {
  session?: WebSession | null;
  onNavigate: (route: AppRoute | string) => void;
  onSignedOut?: () => void;
};

const SECTION_META: Record<
  MaritalStatus,
  { title: string; subtitle: string; badgeClass: string; icon: IconName }
> = {
  Unmarried: {
    title: 'Unmarried',
    subtitle: 'Single adults from your family trees open to matrimonial matches',
    badgeClass: 'is-unmarried',
    icon: 'user',
  },
  Divorced: {
    title: 'Divorced',
    subtitle: 'Members ready for a thoughtful new chapter together',
    badgeClass: 'is-divorced',
    icon: 'sparkles',
  },
  Widowed: {
    title: 'Widowed',
    subtitle: 'Members seeking companionship, warmth, and family support',
    badgeClass: 'is-widowed',
    icon: 'heart',
  },
};

function normalizeGender(gender: string): Gender {
  if (gender === 'female' || gender === 'male' || gender === 'other') return gender;
  return 'other';
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'V';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function MatchCard({
  member,
  busyAction,
  onNavigate,
  onToggleSave,
  onToggleInterest,
  onOpenEditor,
  onQuickHide,
}: {
  member: MatchMakerMember;
  busyAction: string | null;
  onNavigate: (route: string) => void;
  onToggleSave: (member: MatchMakerMember) => void;
  onToggleInterest: (member: MatchMakerMember) => void;
  onOpenEditor: (member: MatchMakerMember) => void;
  onQuickHide: (member: MatchMakerMember) => void;
}) {
  const [photoIdx, setPhotoIdx] = useState(0);
  const [brokenUrls, setBrokenUrls] = useState<Record<string, boolean>>({});
  const [menuOpen, setMenuOpen] = useState(false);

  const validPhotos = member.photos.filter((p) => !brokenUrls[p.url]);
  const safeIdx = validPhotos.length > 0 ? photoIdx % validPhotos.length : 0;
  const activePhoto = validPhotos[safeIdx] ?? null;
  const fallbackAvatar = avatarDataUri(normalizeGender(member.gender), false);
  const locationText = [member.city, member.birthplace && member.birthplace !== member.city ? `Born in ${member.birthplace}` : '']
    .filter(Boolean)
    .join(' · ');

  const statusMeta = SECTION_META[member.maritalStatus];
  const isBusySave = busyAction === `save:${member.memberId}`;
  const isBusyInterest = busyAction === `interest:${member.memberId}`;

  return (
    <article
      className={`mm-feed-card${member.isMutualMatch ? ' is-mutual' : ''}`}
      aria-label={`${member.name} matrimonial profile`}
    >
      <header className="mm-feed-head">
        <div className="mm-feed-identity">
          <div className="mm-feed-avatar-ring">
            <img
              src={activePhoto?.url || fallbackAvatar}
              alt=""
              className="mm-feed-avatar"
              onError={(e) => {
                if (activePhoto && !brokenUrls[activePhoto.url]) {
                  setBrokenUrls((prev) => ({ ...prev, [activePhoto.url]: true }));
                }
                if (e.currentTarget.src !== fallbackAvatar) {
                  e.currentTarget.src = fallbackAvatar;
                }
              }}
            />
          </div>

          <div className="mm-feed-identity-copy">
            <div className="mm-feed-name-row">
              <h3 className="mm-feed-name">
                {member.name}
                {member.age !== null ? `, ${member.age}` : ''}
              </h3>
              {member.ageVerified && (
                <span className="mm-verified-pill" title="Age derived from family tree birth date">
                  <Icon name="check" size={13} className="mm-inline-icon" />Age verified
                </span>
              )}
              {member.isSelf && <span className="mm-self-pill">You</span>}
            </div>

            <div className="mm-feed-subline">
              <span>{locationText || 'Location not listed'}</span>
              <span aria-hidden="true">•</span>
              <button
                type="button"
                className="mm-tree-link-inline"
                onClick={() => onNavigate(`/family-tree?treeId=${member.treeId}`)}
              >
                <Icon name="sprout" size={14} className="mm-inline-icon" />{member.treeName}
              </button>
            </div>
          </div>
        </div>

        <div className="mm-feed-head-right">
          <span className={`mm-status-pill ${statusMeta.badgeClass}`}>
            <Icon name={statusMeta.icon} size={14} className="mm-inline-icon" />{member.maritalStatus}
          </span>
          {member.intentToMarry === true && (
            <span className="mm-intent-pill is-confirmed"><Icon name="heart" size={14} className="mm-inline-icon" />Intending to marry</span>
          )}

          <div className="mm-more-wrap">
            <button
              type="button"
              className="mm-more-btn"
              aria-label={`Options for ${member.name}`}
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((prev) => !prev)}
            >
              <Icon name="more" size={20} />
            </button>
            {menuOpen && (
              <div className="mm-more-menu" role="menu">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onNavigate(`/family-tree?treeId=${member.treeId}`);
                  }}
                >
                  View in Family Tree
                </button>
                {member.canManage && (
                  <>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenEditor(member);
                      }}
                    >
                      Edit Marriage Intent &amp; Bio
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onQuickHide(member);
                      }}
                    >
                      Not seeking marriage (Hide)
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      <div className="mm-feed-media">
        {activePhoto ? (
          <div className="mm-feed-photo-stage">
            <img
              src={activePhoto.url}
              alt={activePhoto.alt || `${member.name} portrait`}
              className="mm-feed-photo"
              onError={() => {
                setBrokenUrls((prev) => ({ ...prev, [activePhoto.url]: true }));
              }}
            />
            {validPhotos.length > 1 && (
              <>
                <span className="mm-photo-counter">
                  {safeIdx + 1} / {validPhotos.length}
                </span>
                <button
                  type="button"
                  className="mm-photo-nav prev"
                  aria-label="Previous photo"
                  onClick={() => setPhotoIdx((prev) => (prev - 1 + validPhotos.length) % validPhotos.length)}
                >
                  <Icon name="chevronLeft" size={18} />
                </button>
                <button
                  type="button"
                  className="mm-photo-nav next"
                  aria-label="Next photo"
                  onClick={() => setPhotoIdx((prev) => (prev + 1) % validPhotos.length)}
                >
                  <Icon name="next" size={18} />
                </button>
                <div className="mm-photo-dots" aria-hidden="true">
                  {validPhotos.map((p, idx) => (
                    <span key={p.url} className={idx === safeIdx ? 'is-active' : undefined} />
                  ))}
                </div>
              </>
            )}
          </div>
        ) : (
          <div className="mm-feed-monogram-stage">
            <div className="mm-monogram-crest">{getInitials(member.name)}</div>
            <div className="mm-monogram-copy">
              <strong>
                {member.name}
                {member.age !== null ? `, ${member.age}` : ''}
              </strong>
              <span>
                {[member.occupation, member.city].filter(Boolean).join(' · ') || member.treeName}
              </span>
              {member.canManage && (
                <button
                  type="button"
                  className="mm-monogram-upload-btn"
                  onClick={() => onNavigate(`/family-tree?treeId=${member.treeId}`)}
                >
                  <Icon name="plus" size={15} className="mm-inline-icon" />Add portrait in Family Tree
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="mm-feed-body">
        {member.isMutualMatch && (
          <div className="mm-mutual-banner" role="status">
            <strong><Icon name="sparkles" size={16} className="mm-inline-icon" />Mutual Interest Confirmed!</strong>
            <span>
              Both families expressed interest.
              {member.phone || member.email ? ' Contact details unlocked below:' : ' Coordinate via your tree steward.'}
            </span>
            {(member.phone || member.email) && (
              <div className="mm-mutual-contacts">
                {member.phone && <a href={`tel:${member.phone}`}><Icon name="phone" size={14} className="mm-inline-icon" />{member.phone}</a>}
                {member.email && <a href={`mailto:${member.email}`}><Icon name="mail" size={14} className="mm-inline-icon" />{member.email}</a>}
              </div>
            )}
          </div>
        )}

        <div className="mm-detail-chips">
          {member.occupation && (
            <span className="mm-chip">
              <strong>Work:</strong> {member.occupation}
            </span>
          )}
          {member.education && (
            <span className="mm-chip">
              <strong>Education:</strong> {member.education}
            </span>
          )}
          {member.languages && (
            <span className="mm-chip">
              <strong>Languages:</strong> {member.languages}
            </span>
          )}
          {member.city && (
            <span className="mm-chip">
              <strong>City:</strong> {member.city}
            </span>
          )}
          {member.bloodGroup && (
            <span className="mm-chip">
              <strong>Blood group:</strong> {member.bloodGroup}
            </span>
          )}
        </div>

        {member.aboutMe && (
          <section className="mm-prompt-block">
            <h4>About {member.name.split(' ')[0]}</h4>
            <p>{member.aboutMe}</p>
          </section>
        )}

        <section className="mm-looking-block">
          <h4>Looking for</h4>
          <p>{member.lookingFor}</p>
        </section>

        <div className="mm-feed-actions">
          <button
            type="button"
            className={`mm-btn mm-btn-save${member.isSaved ? ' is-saved' : ''}`}
            aria-pressed={member.isSaved}
            disabled={isBusySave}
            onClick={() => onToggleSave(member)}
          >
            <Icon name="bookmark" size={17} />
            <span>{member.isSaved ? 'Saved' : 'Save'}</span>
          </button>

          <button
            type="button"
            className={`mm-btn mm-btn-interest${member.isInterested ? ' is-expressed' : ''}`}
            aria-pressed={member.isInterested}
            disabled={isBusyInterest || member.isSelf}
            title={member.isSelf ? 'This is your own linked family profile' : undefined}
            onClick={() => onToggleInterest(member)}
          >
            {!member.isSelf && (
              <Icon name={member.isMutualMatch ? 'star' : member.isInterested ? 'check' : 'heart'} size={17} />
            )}
            <span>
              {member.isSelf
                ? 'Your Family Profile'
                : member.isMutualMatch
                  ? 'Mutual Match'
                  : member.isInterested
                    ? 'Interest expressed'
                    : 'Express interest'}
            </span>
          </button>
        </div>

        <p className="mm-privacy-caption">
          <Icon name="lock" size={15} className="mm-inline-icon" />Chat opens when interest is mutual. Family details remain private within connected trees.
        </p>
      </div>
    </article>
  );
}

export default function MatchMakerPage({ session = null, onNavigate, onSignedOut }: MatchMakerPageProps) {
  const { t } = useLanguage();
  const [feed, setFeed] = useState<MatchMakerFeedResponse | null>(null);
  const [loading, setLoading] = useState(Boolean(session));
  const [loadError, setLoadError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  const [section, setSection] = useState<SectionKey>('all');
  const [intentFilter, setIntentFilter] = useState<IntentFilter>('all');
  const [genderFilter, setGenderFilter] = useState<GenderFilter>('all');
  const [treeFilter, setTreeFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [manageOpen, setManageOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<MatchMakerMember | null>(null);
  const [editForm, setEditForm] = useState({
    intentMode: 'true' as 'true' | 'auto' | 'false',
    education: '',
    languages: '',
    lookingFor: '',
    aboutMe: '',
  });
  const [savingEdit, setSavingEdit] = useState(false);

  const loadFeed = useCallback(async () => {
    if (!session) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const response = await fetch('/api/v1/match-maker', {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (response.status === 401) {
        onSignedOut?.();
        return;
      }
      if (!response.ok) {
        throw new Error('Could not load family Match Maker members.');
      }
      const data = (await response.json()) as MatchMakerFeedResponse;
      setFeed(data);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Could not load Match Maker.');
    } finally {
      setLoading(false);
    }
  }, [onSignedOut, session]);

  useEffect(() => {
    void loadFeed();
  }, [loadFeed]);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await signOut();
      if (onSignedOut) onSignedOut();
      else onNavigate('/login');
    } catch {
      setSigningOut(false);
    }
  }

  function openEditor(member: MatchMakerMember) {
    setEditingMember(member);
    setEditForm({
      intentMode:
        member.intentToMarry === true ? 'true' : member.intentToMarry === false ? 'false' : 'auto',
      education: member.education,
      languages: member.languages,
      lookingFor: member.lookingFor,
      aboutMe: member.aboutMe,
    });
  }

  async function handleSaveEditor(event: React.FormEvent) {
    event.preventDefault();
    if (!editingMember) return;
    setSavingEdit(true);
    try {
      const intentVal =
        editForm.intentMode === 'true' ? true : editForm.intentMode === 'false' ? false : null;
      const response = await fetch(`/api/v1/match-maker/members/${editingMember.memberId}`, {
        method: 'PUT',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Vanshavali-Web': '1',
        },
        body: JSON.stringify({
          intentToMarry: intentVal,
          education: editForm.education.trim(),
          languages: editForm.languages.trim(),
          lookingFor: editForm.lookingFor.trim(),
          aboutMe: editForm.aboutMe.trim(),
        }),
      });
      if (!response.ok) throw new Error('Could not update profile preferences.');
      setEditingMember(null);
      setToastMessage(`Updated Match Maker profile for ${editingMember.name}.`);
      await loadFeed();
    } catch (error) {
      setToastMessage(error instanceof Error ? error.message : 'Update failed.');
    } finally {
      setSavingEdit(false);
    }
  }

  async function updateIntentQuick(member: MatchMakerMember, nextIntent: boolean | null) {
    setBusyAction(`intent:${member.memberId}`);
    try {
      const response = await fetch(`/api/v1/match-maker/members/${member.memberId}`, {
        method: 'PUT',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Vanshavali-Web': '1',
        },
        body: JSON.stringify({
          intentToMarry: nextIntent,
          education: member.education,
          languages: member.languages,
          lookingFor: member.lookingFor,
          aboutMe: member.aboutMe,
        }),
      });
      if (!response.ok) throw new Error('Could not update intent status.');
      setToastMessage(
        nextIntent === false
          ? `${member.name} removed from Match Maker discovery.`
          : `${member.name} marked as intending to marry.`,
      );
      await loadFeed();
    } catch (error) {
      setToastMessage(error instanceof Error ? error.message : 'Failed to update intent.');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleToggleSave(member: MatchMakerMember) {
    const nextSaved = !member.isSaved;
    setBusyAction(`save:${member.memberId}`);
    try {
      const response = await fetch(`/api/v1/match-maker/members/${member.memberId}/save`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Vanshavali-Web': '1',
        },
        body: JSON.stringify({ saved: nextSaved }),
      });
      if (!response.ok) throw new Error('Could not save profile.');
      setFeed((prev) => {
        if (!prev) return prev;
        const nextItems = prev.items.map((item) =>
          item.memberId === member.memberId ? { ...item, isSaved: nextSaved } : item,
        );
        return {
          ...prev,
          counts: { ...prev.counts, saved: nextItems.filter((i) => i.isSaved).length },
          items: nextItems,
        };
      });
      setToastMessage(nextSaved ? `Saved ${member.name} to your shortlist.` : `Removed ${member.name} from saved.`);
    } catch (error) {
      setToastMessage(error instanceof Error ? error.message : 'Could not update saved state.');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleToggleInterest(member: MatchMakerMember) {
    const nextInterest = !member.isInterested;
    setBusyAction(`interest:${member.memberId}`);
    try {
      const response = await fetch(`/api/v1/match-maker/members/${member.memberId}/interest`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Vanshavali-Web': '1',
        },
        body: JSON.stringify({ interested: nextInterest }),
      });
      if (!response.ok) throw new Error('Could not express interest.');
      const resBody = (await response.json()) as {
        isInterested: boolean;
        isMutualMatch: boolean;
        phone: string | null;
        email: string | null;
      };
      setFeed((prev) => {
        if (!prev) return prev;
        const nextItems = prev.items.map((item) =>
          item.memberId === member.memberId
            ? {
                ...item,
                isInterested: resBody.isInterested,
                isMutualMatch: resBody.isMutualMatch,
                phone: resBody.phone ?? item.phone,
                email: resBody.email ?? item.email,
              }
            : item,
        );
        return {
          ...prev,
          counts: {
            ...prev.counts,
            interested: nextItems.filter((i) => i.isInterested).length,
            mutual: nextItems.filter((i) => i.isMutualMatch).length,
          },
          items: nextItems,
        };
      });
      setToastMessage(
        resBody.isMutualMatch
          ? `Mutual match with ${member.name}! Contact details unlocked.`
          : resBody.isInterested
            ? `Interest expressed to ${member.name}. Family notified.`
            : `Withdrew interest for ${member.name}.`,
      );
    } catch (error) {
      setToastMessage(error instanceof Error ? error.message : 'Failed to update interest.');
    } finally {
      setBusyAction(null);
    }
  }

  const availableTrees = useMemo(() => {
    if (!feed) return [];
    const map = new Map<number, string>();
    for (const item of feed.items) map.set(item.treeId, item.treeName);
    return Array.from(map.entries()).map(([treeId, treeName]) => ({ treeId, treeName }));
  }, [feed]);

  const filteredItems = useMemo(() => {
    const items = feed?.items ?? [];
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (section === 'Unmarried' && item.maritalStatus !== 'Unmarried') return false;
      if (section === 'Divorced' && item.maritalStatus !== 'Divorced') return false;
      if (section === 'Widowed' && item.maritalStatus !== 'Widowed') return false;
      if (section === 'saved' && !item.isSaved) return false;
      if (section === 'interested' && !item.isInterested && !item.isMutualMatch) return false;
      if (intentFilter === 'confirmed' && item.intentToMarry !== true) return false;
      if (genderFilter !== 'all' && item.gender !== genderFilter) return false;
      if (treeFilter !== 'all' && String(item.treeId) !== treeFilter) return false;
      if (q) {
        const hay = `${item.name} ${item.city} ${item.birthplace} ${item.occupation} ${item.education} ${item.treeName} ${item.maritalStatus}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [feed, genderFilter, intentFilter, searchQuery, section, treeFilter]);

  const groupedSections = useMemo(() => {
    const statuses: MaritalStatus[] = ['Unmarried', 'Divorced', 'Widowed'];
    return statuses
      .map((status) => ({
        status,
        meta: SECTION_META[status],
        members: filteredItems.filter((item) => item.maritalStatus === status),
      }))
      .filter((group) => group.members.length > 0);
  }, [filteredItems]);

  const manageableMembers = useMemo(() => {
    if (!feed) return [];
    return [...feed.items.filter((i) => i.canManage), ...feed.hiddenItems];
  }, [feed]);

  const counts = feed?.counts ?? {
    all: 0,
    unmarried: 0,
    divorced: 0,
    widowed: 0,
    saved: 0,
    interested: 0,
    mutual: 0,
    confirmedIntent: 0,
  };

  return (
    <AppShell
      activeRoute="/match-maker"
      title={t('matchMaker')}
      session={session}
      onNavigate={onNavigate}
      onSignOut={handleSignOut}
      signingOut={signingOut}
    >
      <div className="mm-workspace">
        <div className="mm-sticky-bar">
          <div className="mm-section-tabs" role="tablist" aria-label="Match Maker sections">
            {(
              [
                { key: 'all', label: 'All Sections', count: counts.all },
                { key: 'Unmarried', label: 'Unmarried', count: counts.unmarried },
                { key: 'Divorced', label: 'Divorced', count: counts.divorced },
                { key: 'Widowed', label: 'Widowed', count: counts.widowed },
                { key: 'saved', label: 'Saved', count: counts.saved },
                { key: 'interested', label: 'Interests', count: counts.interested },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={section === tab.key}
                className={`mm-tab-btn${section === tab.key ? ' is-active' : ''}`}
                onClick={() => setSection(tab.key)}
              >
                <span>{tab.label}</span>
                <span className="mm-tab-count">{tab.count}</span>
              </button>
            ))}
          </div>

          <div className="mm-filter-row">
            <input
              type="search"
              className="mm-search-input"
              placeholder="Search name, city, work, tree…"
              aria-label="Search Match Maker profiles"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />

            <select
              className="mm-select"
              aria-label="Filter by gender"
              value={genderFilter}
              onChange={(e) => setGenderFilter(e.target.value as GenderFilter)}
            >
              <option value="all">All genders</option>
              <option value="female">Women</option>
              <option value="male">Men</option>
            </select>

            {availableTrees.length > 1 && (
              <select
                className="mm-select"
                aria-label="Filter by family tree"
                value={treeFilter}
                onChange={(e) => setTreeFilter(e.target.value)}
              >
                <option value="all">All family trees</option>
                {availableTrees.map((tItem) => (
                  <option key={tItem.treeId} value={String(tItem.treeId)}>
                    {tItem.treeName}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              className={`mm-intent-filter-btn${intentFilter === 'confirmed' ? ' is-active' : ''}`}
              aria-pressed={intentFilter === 'confirmed'}
              onClick={() => setIntentFilter((prev) => (prev === 'all' ? 'confirmed' : 'all'))}
            >
              {intentFilter === 'confirmed' && <Icon name="check" size={14} className="mm-inline-icon" />}
              {intentFilter === 'confirmed' ? 'Confirmed intent only' : `Confirmed intent (${counts.confirmedIntent})`}
            </button>

            {session && (
              <button
                type="button"
                className="mm-manage-btn"
                onClick={() => setManageOpen(true)}
              >
                <Icon name="settings" size={15} className="mm-inline-icon" />Manage Intent ({manageableMembers.length})
              </button>
            )}
          </div>
        </div>

        {toastMessage && (
          <div className="mm-toast" role="status">
            <span>{toastMessage}</span>
            <button type="button" onClick={() => setToastMessage(null)} aria-label="Dismiss message">
              <Icon name="close" size={18} />
            </button>
          </div>
        )}

        {!session ? (
          <section className="mm-empty-card">
            <h2>Sign in to view family Match Maker profiles</h2>
            <p>
              Sign in with your Vanshavali account to discover unmarried, divorced, and widowed members from your family trees.
            </p>
            <a
              href="/login?next=%2Fmatch-maker"
              className="mm-btn mm-btn-interest"
              style={{ maxWidth: 220, textDecoration: 'none' }}
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/login?next=%2Fmatch-maker');
              }}
            >
              Sign in to Match Maker
            </a>
          </section>
        ) : loading ? (
          <div className="mm-feed-column" aria-busy="true">
            <div className="mm-skeleton-card" />
            <div className="mm-skeleton-card" />
          </div>
        ) : loadError ? (
          <section className="mm-empty-card" role="alert">
            <h2>Could not load Match Maker</h2>
            <p>{loadError}</p>
            <button type="button" className="mm-btn mm-btn-interest" style={{ maxWidth: 200 }} onClick={() => void loadFeed()}>
              Try again
            </button>
          </section>
        ) : (
          <div className="mm-discovery-grid">
            <div className="mm-feed-column">
              {filteredItems.length === 0 ? (
                <section className="mm-empty-card">
                  <h2>No matching members in this section yet</h2>
                  <p>
                    Living adult members marked as Unmarried, Divorced, or Widowed in your family trees appear automatically here unless opted out.
                  </p>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'center' }}>
                    {manageableMembers.length > 0 && (
                      <button
                        type="button"
                        className="mm-btn mm-btn-save"
                        onClick={() => setManageOpen(true)}
                      >
                        Manage Marriage Intent
                      </button>
                    )}
                    <button
                      type="button"
                      className="mm-btn mm-btn-interest"
                      onClick={() => onNavigate('/family-tree')}
                    >
                      Open Family Tree Explorer <Icon name="arrowRight" size={17} />
                    </button>
                  </div>
                </section>
              ) : section === 'all' ? (
                groupedSections.map((group) => (
                  <section
                    key={group.status}
                    id={`mm-section-${group.status.toLowerCase()}`}
                    className="mm-section-group"
                    aria-labelledby={`mm-heading-${group.status.toLowerCase()}`}
                  >
                    <header className="mm-section-header">
                      <div>
                        <h2 id={`mm-heading-${group.status.toLowerCase()}`}>
                          <Icon name={group.meta.icon} size={22} className="mm-inline-icon" />{group.meta.title}
                        </h2>
                        <p>{group.meta.subtitle}</p>
                      </div>
                      <span className="mm-section-pill">{group.members.length}</span>
                    </header>
                    <div className="mm-vertical-stream">
                      {group.members.map((member) => (
                        <MatchCard
                          key={member.memberId}
                          member={member}
                          busyAction={busyAction}
                          onNavigate={onNavigate}
                          onToggleSave={(m) => void handleToggleSave(m)}
                          onToggleInterest={(m) => void handleToggleInterest(m)}
                          onOpenEditor={openEditor}
                          onQuickHide={(m) => void updateIntentQuick(m, false)}
                        />
                      ))}
                    </div>
                  </section>
                ))
              ) : (
                <div className="mm-vertical-stream">
                  {filteredItems.map((member) => (
                    <MatchCard
                      key={member.memberId}
                      member={member}
                      busyAction={busyAction}
                      onNavigate={onNavigate}
                      onToggleSave={(m) => void handleToggleSave(m)}
                      onToggleInterest={(m) => void handleToggleInterest(m)}
                      onOpenEditor={openEditor}
                      onQuickHide={(m) => void updateIntentQuick(m, false)}
                    />
                  ))}
                </div>
              )}
            </div>

            <aside className="mm-side-rail" aria-label="Match Maker summary">
              <div className="mm-rail-card">
                <h3>Sections overview</h3>
                <ul className="mm-rail-counts">
                  <li>
                    <button type="button" onClick={() => setSection('Unmarried')}>
                      <span><Icon name={SECTION_META.Unmarried.icon} size={15} className="mm-inline-icon" />Unmarried</span>
                      <strong>{counts.unmarried}</strong>
                    </button>
                  </li>
                  <li>
                    <button type="button" onClick={() => setSection('Divorced')}>
                      <span><Icon name={SECTION_META.Divorced.icon} size={15} className="mm-inline-icon" />Divorced</span>
                      <strong>{counts.divorced}</strong>
                    </button>
                  </li>
                  <li>
                    <button type="button" onClick={() => setSection('Widowed')}>
                      <span><Icon name={SECTION_META.Widowed.icon} size={15} className="mm-inline-icon" />Widowed</span>
                      <strong>{counts.widowed}</strong>
                    </button>
                  </li>
                </ul>
              </div>

              <div className="mm-rail-card">
                <h3>Your activity</h3>
                <div className="mm-rail-metrics">
                  <div>
                    <strong>{counts.saved}</strong>
                    <span>Saved</span>
                  </div>
                  <div>
                    <strong>{counts.interested}</strong>
                    <span>Interests sent</span>
                  </div>
                  <div>
                    <strong>{counts.mutual}</strong>
                    <span>Mutual</span>
                  </div>
                </div>
              </div>

              <div className="mm-rail-card mm-rail-note">
                <h3>How it works</h3>
                <p>
                  Living adult members who are <strong>Unmarried</strong>, <strong>Divorced</strong>, or <strong>Widowed</strong> in your trees are listed vertically for natural scrolling. Use <strong>Manage Intent</strong> to mark who is intending to get married or hide profiles.
                </p>
              </div>
            </aside>
          </div>
        )}
      </div>

      {manageOpen && (
        <div className="mm-modal-backdrop" role="presentation" onClick={() => setManageOpen(false)}>
          <div
            className="mm-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Manage marriage intent and member profiles"
            onClick={(e) => e.stopPropagation()}
          >
            <header className="mm-modal-header">
              <div>
                <h2>Manage Marriage Intent</h2>
                <p>Toggle who is intending to get married and visible in Match Maker.</p>
              </div>
              <button type="button" className="mm-modal-close" onClick={() => setManageOpen(false)} aria-label="Close">
                <Icon name="close" size={18} />
              </button>
            </header>

            <div className="mm-modal-body">
              {manageableMembers.length === 0 ? (
                <p className="mm-modal-empty">
                  You do not have editor access to any eligible unmarried, divorced, or widowed family members yet.
                </p>
              ) : (
                <ul className="mm-manage-list">
                  {manageableMembers.map((member) => {
                    const isHidden = member.intentToMarry === false;
                    const isConfirmed = member.intentToMarry === true;
                    return (
                      <li key={member.memberId} className="mm-manage-row">
                        <div>
                          <strong>
                            {member.name}
                            {member.age !== null ? `, ${member.age}` : ''}
                          </strong>
                          <small>
                            {member.maritalStatus} · {member.treeName}
                          </small>
                        </div>
                        <div className="mm-manage-controls">
                          <button
                            type="button"
                            className={`mm-mini-pill${isConfirmed ? ' is-active' : ''}`}
                            disabled={busyAction === `intent:${member.memberId}`}
                            onClick={() => void updateIntentQuick(member, true)}
                          >
                            <Icon name="heart" size={14} className="mm-inline-icon" />Intending
                          </button>
                          <button
                            type="button"
                            className={`mm-mini-pill${isHidden ? ' is-hidden' : ''}`}
                            disabled={busyAction === `intent:${member.memberId}`}
                            onClick={() => void updateIntentQuick(member, isHidden ? null : false)}
                          >
                            {isHidden ? 'Show again' : 'Hide'}
                          </button>
                          <button
                            type="button"
                            className="mm-mini-pill"
                            onClick={() => {
                              setManageOpen(false);
                              openEditor(member);
                            }}
                          >
                            Edit bio
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {editingMember && (
        <div className="mm-modal-backdrop" role="presentation" onClick={() => setEditingMember(null)}>
          <div
            className="mm-modal"
            role="dialog"
            aria-modal="true"
            aria-label={`Edit Match Maker profile for ${editingMember.name}`}
            onClick={(e) => e.stopPropagation()}
          >
            <header className="mm-modal-header">
              <div>
                <h2>Edit Match Maker Profile</h2>
                <p>{editingMember.name} · {editingMember.maritalStatus}</p>
              </div>
              <button type="button" className="mm-modal-close" onClick={() => setEditingMember(null)} aria-label="Close">
                <Icon name="close" size={18} />
              </button>
            </header>

            <form className="mm-modal-form" onSubmit={handleSaveEditor}>
              <label>
                Marriage Intent &amp; Visibility
                <select
                  value={editForm.intentMode}
                  onChange={(e) => setEditForm((prev) => ({ ...prev, intentMode: e.target.value as 'true' | 'auto' | 'false' }))}
                >
                  <option value="true">Intending to get married (Featured)</option>
                  <option value="auto">Eligible adult (Auto-included)</option>
                  <option value="false">Not seeking marriage (Hidden from feed)</option>
                </select>
              </label>

              <label>
                Education
                <input
                  type="text"
                  maxLength={120}
                  placeholder="e.g., M.Des, B.E. Computer Science"
                  value={editForm.education}
                  onChange={(e) => setEditForm((prev) => ({ ...prev, education: e.target.value }))}
                />
              </label>

              <label>
                Languages
                <input
                  type="text"
                  maxLength={150}
                  placeholder="e.g., Marathi, Hindi, English"
                  value={editForm.languages}
                  onChange={(e) => setEditForm((prev) => ({ ...prev, languages: e.target.value }))}
                />
              </label>

              <label>
                Looking for
                <input
                  type="text"
                  maxLength={250}
                  placeholder="e.g., A kind, family-oriented life partner"
                  value={editForm.lookingFor}
                  onChange={(e) => setEditForm((prev) => ({ ...prev, lookingFor: e.target.value }))}
                />
              </label>

              <label>
                About me
                <textarea
                  rows={3}
                  maxLength={1000}
                  placeholder="Interests, hobbies, family background…"
                  value={editForm.aboutMe}
                  onChange={(e) => setEditForm((prev) => ({ ...prev, aboutMe: e.target.value }))}
                />
              </label>

              <div className="mm-modal-actions">
                <button type="button" className="mm-btn mm-btn-save" onClick={() => setEditingMember(null)}>
                  Cancel
                </button>
                <button type="submit" className="mm-btn mm-btn-interest" disabled={savingEdit}>
                  {savingEdit ? 'Saving…' : 'Save changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
