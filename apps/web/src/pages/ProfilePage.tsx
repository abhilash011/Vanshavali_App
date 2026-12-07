import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { AuthRequestError, signOut } from '../auth/webSession';
import type { WebSession } from '../auth/webSession';
import { ArtworkMasks, staticLogo } from '../components/ArtworkMasks';
import type { AppRoute } from '../components/AuthLayout';
import { Icon } from '../components/Icons';
import { MemberCard } from '../components/MemberCard';
import { UserCornerIdentity } from '../components/UserCornerIdentity';
import { useLanguage } from '../i18n/translations';
import { invalidateDashboardTreesCache } from './dashboardData';
import { invalidateTreeMembersCache } from './family-tree/familyTreeApi';
import './dashboard.css';
import './profile-page.css';

type ProfilePageProps = {
  session: WebSession;
  onNavigate: (route: AppRoute | string) => void;
  onSignedOut: () => void;
};

type ProfilePlace = {
  placeId?: number;
  placeLabel: string;
  latitude: number;
  longitude: number;
  notes: string | null;
};

type Profile = {
  userId: number;
  username: string;
  email: string;
  fullName: string;
  role: string;
  nickname: string | null;
  city: string | null;
  bio: string | null;
  hasPhoto: boolean;
  linkedMemberId: number | null;
  linkedTreeId: number | null;
  linkedTreeName: string | null;
  referNo: string | null;
  gender: string | null;
  dob: string | null;
  bloodGroup: string | null;
  occupation: string | null;
  birthplace: string | null;
  phone: string | null;
  notes: string | null;
  places: ProfilePlace[];
};

type PlaceFormRow = {
  uid: string;
  placeLabel: string;
  latitude: string;
  longitude: string;
  notes: string;
};

type ProfileFields = {
  fullName: string;
  email: string;
  nickname: string;
  gender: 'male' | 'female' | 'other' | '';
  dob: string;
  bloodGroup: string;
  occupation: string;
  birthplace: string;
  city: string;
  phone: string;
  bio: string;
  notes: string;
  places: PlaceFormRow[];
};

type Photo = { revision: number; url: string };
type Notice = { kind: 'error' | 'success'; message: string };
type Operation = 'save' | 'upload' | 'remove' | 'password' | 'claim' | 'deactivate';

const PLACE_LABEL_OPTIONS = [
  'Current Home',
  'Home Town',
  'Office',
  'Farm Land',
  'Farm House',
  'Ancestral Home',
  'School / College',
  'Other',
] as const;

const profilePath = '/api/v1/profile';
const passwordPath = `${profilePath}/password`;
const photoPath = `${profilePath}/photo`;
const claimInvitePath = `${profilePath}/claim-invite`;
const adminMembersPath = '/api/v1/admin/members';
const photoTypes = ['image/jpeg', 'image/png', 'image/webp'];
const maxPhotoBytes = 2 * 1024 * 1024;

function createEmptyPlaceRow(label = 'Current Home'): PlaceFormRow {
  return {
    uid: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    placeLabel: label,
    latitude: '',
    longitude: '',
    notes: '',
  };
}

async function readErrorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const body = await response.json() as { title?: unknown; detail?: unknown; errors?: Record<string, string[]> };
    const firstErr = body?.errors ? Object.values(body.errors).flat()[0] : null;
    if (firstErr) return firstErr;
    if (typeof body?.title === 'string' && body.title.trim()) return body.title;
    if (typeof body?.detail === 'string' && body.detail.trim()) return body.detail;
  } catch {
    // ignore non-JSON payload
  }
  return fallback;
}

async function request(
  path: string,
  signal: AbortSignal,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE' = 'GET',
  body?: string | FormData,
) {
  const headers = new Headers();
  if (method !== 'GET') headers.set('X-Vanshavali-Web', '1');
  if (typeof body === 'string') headers.set('Content-Type', 'application/json');

  const response = await fetch(path, { method, body, headers, signal, credentials: 'same-origin', cache: 'no-store' });
  if (!response.ok) {
    if (response.status === 401) throw new AuthRequestError(401);
    const msg = await readErrorMessage(response, `Request failed (${response.status}).`);
    throw new Error(msg);
  }
  return response;
}

async function readProfile(response: Response, userId: number): Promise<Profile> {
  const data: Partial<Profile> | null = await response.json();
  if (
    !data || data.userId !== userId || typeof data.username !== 'string' || !data.username ||
    typeof data.email !== 'string' || typeof data.fullName !== 'string' ||
    typeof data.role !== 'string' || typeof data.hasPhoto !== 'boolean'
  ) {
    throw new Error('Invalid profile response.');
  }
  const rawPlaces = Array.isArray(data.places) ? data.places : [];
  return {
    userId: data.userId,
    username: data.username,
    email: data.email,
    fullName: data.fullName,
    role: data.role,
    hasPhoto: data.hasPhoto,
    nickname: typeof data.nickname === 'string' ? data.nickname : null,
    city: typeof data.city === 'string' ? data.city : null,
    bio: typeof data.bio === 'string' ? data.bio : null,
    linkedMemberId: typeof data.linkedMemberId === 'number' ? data.linkedMemberId : null,
    linkedTreeId: typeof data.linkedTreeId === 'number' ? data.linkedTreeId : null,
    linkedTreeName: typeof data.linkedTreeName === 'string' ? data.linkedTreeName : null,
    referNo: typeof data.referNo === 'string' ? data.referNo : null,
    gender: typeof data.gender === 'string' ? data.gender : null,
    dob: typeof data.dob === 'string' ? data.dob : null,
    bloodGroup: typeof data.bloodGroup === 'string' ? data.bloodGroup : null,
    occupation: typeof data.occupation === 'string' ? data.occupation : null,
    birthplace: typeof data.birthplace === 'string' ? data.birthplace : null,
    phone: typeof data.phone === 'string' ? data.phone : null,
    notes: typeof data.notes === 'string' ? data.notes : null,
    places: rawPlaces.map((p) => ({
      placeId: p.placeId,
      placeLabel: p.placeLabel || 'Current Home',
      latitude: Number(p.latitude),
      longitude: Number(p.longitude),
      notes: typeof p.notes === 'string' ? p.notes : null,
    })),
  };
}

function profileFields(profile: Profile): ProfileFields {
  const normGender = profile.gender?.toLowerCase();
  return {
    fullName: profile.fullName,
    email: profile.email,
    nickname: profile.nickname ?? '',
    gender: normGender === 'male' || normGender === 'female' || normGender === 'other' ? normGender : '',
    dob: profile.dob ?? '',
    bloodGroup: profile.bloodGroup ?? '',
    occupation: profile.occupation ?? '',
    birthplace: profile.birthplace ?? '',
    city: profile.city ?? '',
    phone: profile.phone ?? '',
    bio: profile.bio ?? '',
    notes: profile.notes ?? '',
    places: profile.places.length > 0
      ? profile.places.map((p, idx) => ({
          uid: `place-${p.placeId ?? idx}`,
          placeLabel: p.placeLabel,
          latitude: String(p.latitude),
          longitude: String(p.longitude),
          notes: p.notes ?? '',
        }))
      : [],
  };
}

function reportAuthExpiry(error: unknown, onSignedOut: () => void) {
  if (error instanceof AuthRequestError && error.status === 401) {
    onSignedOut();
    return true;
  }
  return false;
}

function NoticeMessage({ notice }: { notice: Notice }) {
  return (
    <p className="profile-notice" data-kind={notice.kind} role={notice.kind === 'error' ? 'alert' : 'status'}>
      <Icon name={notice.kind === 'error' ? 'lock' : 'shield'} />{notice.message}
    </p>
  );
}

function AdminMemberForm({ onSignedOut }: { onSignedOut: () => void }) {
  const [notice, setNotice] = useState<Notice | null>(null);
  const [pending, setPending] = useState(false);
  const activeRequest = useRef<AbortController | null>(null);

  useEffect(() => () => activeRequest.current?.abort(), []);

  async function createMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (activeRequest.current) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const username = String(fields.get('username') ?? '').trim();
    const email = String(fields.get('email') ?? '').trim();
    const fullName = String(fields.get('fullName') ?? '').trim();
    const password = String(fields.get('password') ?? '');
    const role = fields.get('role') === 'Admin' ? 'Admin' : 'Viewer';

    if (!/^[A-Za-z0-9_.-]{3,50}$/.test(username) || !email || !fullName || password.length < 12 || password.length > 128) {
      setNotice({ kind: 'error', message: 'Check the name, email, username format and password length.' });
      return;
    }

    const controller = new AbortController();
    activeRequest.current = controller;
    setPending(true);
    setNotice(null);
    try {
      const response = await request(adminMembersPath, controller.signal, 'POST', JSON.stringify({
        username, email, fullName, password, role,
      }));
      if (response.status !== 201) throw new Error('Unexpected create response.');
      const created: { username?: unknown; role?: unknown } | null = await response.json();
      if (!created || typeof created.username !== 'string' || (created.role !== 'Viewer' && created.role !== 'Admin')) {
        throw new Error('Invalid create response.');
      }
      if (controller.signal.aborted) return;
      form.reset();
      setNotice({ kind: 'success', message: `Account created for ${created.username} with the ${created.role === 'Viewer' ? 'Member' : created.role} role.` });
    } catch (error) {
      if (controller.signal.aborted || reportAuthExpiry(error, onSignedOut)) return;
      setNotice({ kind: 'error', message: error instanceof Error ? error.message : 'The account could not be created.' });
    } finally {
      activeRequest.current = null;
      if (!controller.signal.aborted) setPending(false);
    }
  }

  return (
    <section className="profile-panel profile-admin" aria-labelledby="profile-admin-heading">
      <header className="profile-panel-heading">
        <span className="profile-panel-icon" data-tone="sage"><Icon name="invite" /></span>
        <div>
          <h2 id="profile-admin-heading">Create a member account</h2>
          <p>Choose the access they need and set a strong initial password.</p>
        </div>
      </header>
      <form className="profile-form" onSubmit={createMember} aria-busy={pending}>
        <fieldset className="profile-form-fields" disabled={pending}>
          <label className="profile-label">
            Full name
            <input name="fullName" autoComplete="off" maxLength={150} required />
          </label>
          <label className="profile-label">
            Username
            <input name="username" autoComplete="off" autoCapitalize="none" spellCheck={false} minLength={3}
              maxLength={50} aria-describedby="admin-username-hint" required />
            <small id="admin-username-hint">3–50 letters, numbers, periods, underscores, or hyphens.</small>
          </label>
          <label className="profile-label">
            Email
            <input name="email" type="email" autoComplete="off" maxLength={150} required />
          </label>
          <label className="profile-label">
            Role
            <select name="role" defaultValue="Viewer">
              <option value="Viewer">Member</option>
              <option value="Admin">Admin</option>
            </select>
          </label>
          <label className="profile-label profile-field-wide">
            Initial password
            <input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128}
              aria-describedby="admin-password-hint" required />
            <small id="admin-password-hint">Use 12 or more characters. Share it securely with the new member.</small>
          </label>
        </fieldset>
        {notice && <NoticeMessage notice={notice} />}
        <div className="profile-form-actions">
          <button className="button primary" type="submit" disabled={pending}>
            <Icon name="invite" />{pending ? 'Creating…' : 'Create account'}
          </button>
        </div>
      </form>
    </section>
  );
}

export default function ProfilePage({ session, onNavigate, onSignedOut }: ProfilePageProps) {
  const { t } = useLanguage();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [fields, setFields] = useState<ProfileFields>({
    fullName: '', email: '', nickname: '', gender: '', dob: '',
    bloodGroup: '', occupation: '', birthplace: '', city: '', phone: '',
    bio: '', notes: '', places: [],
  });
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [operation, setOperation] = useState<Operation | null>(null);
  const [detailsNotice, setDetailsNotice] = useState<Notice | null>(null);
  const [passwordNotice, setPasswordNotice] = useState<Notice | null>(null);
  const [photoNotice, setPhotoNotice] = useState<Notice | null>(null);
  const [claimNotice, setClaimNotice] = useState<Notice | null>(null);
  const [deactivateNotice, setDeactivateNotice] = useState<Notice | null>(null);
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [photoRevision, setPhotoRevision] = useState(0);
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [claimReferNo, setClaimReferNo] = useState('');
  const [deactivatePassword, setDeactivatePassword] = useState('');
  const [confirmDeactivate, setConfirmDeactivate] = useState(false);

  const [signingOut, setSigningOut] = useState(false);
  const [signOutFailed, setSignOutFailed] = useState(false);
  const pendingRequest = useRef<AbortController | null>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const hasPhoto = profile?.hasPhoto ?? false;

  useEffect(() => () => pendingRequest.current?.abort(), []);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const loaded = await readProfile(await request(profilePath, controller.signal), session.userId);
        if (!controller.signal.aborted) {
          setProfile(loaded);
          setFields(profileFields(loaded));
          setLoadFailed(false);
        }
      } catch (error) {
        if (!controller.signal.aborted && !reportAuthExpiry(error, onSignedOut)) setLoadFailed(true);
      }
    }
    void load();
    return () => controller.abort();
  }, [session.userId, attempt, onSignedOut]);

  useEffect(() => {
    if (!hasPhoto) return;
    const controller = new AbortController();
    let objectUrl: string | undefined;
    async function loadPhoto() {
      try {
        const response = await request(photoPath, controller.signal);
        const blob = await response.blob();
        if (controller.signal.aborted) return;
        if (!photoTypes.includes(blob.type)) throw new Error('Invalid profile photo response.');
        objectUrl = URL.createObjectURL(blob);
        setPhoto({ revision: photoRevision, url: objectUrl });
      } catch (error) {
        if (!controller.signal.aborted && !reportAuthExpiry(error, onSignedOut)) {
          setPhotoNotice({ kind: 'error', message: 'Could not display your profile photo. You can replace or remove it.' });
        }
      }
    }
    void loadPhoto();
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [hasPhoto, photoRevision, session.userId, onSignedOut]);

  async function updateActiveProfile(kind: Operation, work: (signal: AbortSignal) => Promise<void>) {
    if (pendingRequest.current) return;
    const setNotice =
      kind === 'save' ? setDetailsNotice
      : kind === 'password' ? setPasswordNotice
      : kind === 'claim' ? setClaimNotice
      : kind === 'deactivate' ? setDeactivateNotice
      : setPhotoNotice;
    const controller = new AbortController();
    pendingRequest.current = controller;
    setOperation(kind);
    setNotice(null);
    try {
      await work(controller.signal);
    } catch (error) {
      if (controller.signal.aborted || reportAuthExpiry(error, onSignedOut)) return;
      const fallback =
        kind === 'save' ? 'Could not save your profile. Check your details and try again.'
        : kind === 'password' ? 'Could not update your password. Check your entries and try again.'
        : kind === 'claim' ? 'Could not link your Reference No.'
        : kind === 'deactivate' ? 'Could not deactivate your account.'
        : kind === 'remove' ? 'Could not remove your profile photo. Please try again.'
        : 'Could not upload your profile photo. Please try again.';
      setNotice({ kind: 'error', message: error instanceof Error && error.message ? error.message : fallback });
    } finally {
      pendingRequest.current = null;
      if (!controller.signal.aborted) setOperation(null);
    }
  }

  function captureLiveGps(uid: string, placeLabel: string) {
    if (!navigator.geolocation) {
      setGpsStatus('Geolocation is not supported in this browser.');
      return;
    }
    setGpsStatus(`Reading live GPS for ${placeLabel}…`);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = position.coords.latitude.toFixed(6);
        const lng = position.coords.longitude.toFixed(6);
        setFields((prev) => ({
          ...prev,
          places: prev.places.map((row) => (row.uid === uid ? { ...row, latitude: lat, longitude: lng } : row)),
        }));
        setGpsStatus(`Captured GPS (${lat}, ${lng}) for ${placeLabel}.`);
      },
      (err) => setGpsStatus(err.message || 'Location permission denied.'),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fullName = fields.fullName.trim();
    const email = fields.email.trim();
    if (!fullName) {
      setDetailsNotice({ kind: 'error', message: 'Enter your full name before saving.' });
      return;
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setDetailsNotice({ kind: 'error', message: 'Enter a valid email address.' });
      return;
    }

    const validatedPlaces: Array<{ placeLabel: string; latitude: number; longitude: number; notes: string | null }> = [];
    for (const row of fields.places) {
      const hasAny = row.latitude.trim() !== '' || row.longitude.trim() !== '' || row.notes.trim() !== '';
      if (!hasAny) continue;
      const lat = Number(row.latitude.trim());
      const lng = Number(row.longitude.trim());
      if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
        setDetailsNotice({ kind: 'error', message: `${row.placeLabel} latitude must be between -90 and 90.` });
        return;
      }
      if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
        setDetailsNotice({ kind: 'error', message: `${row.placeLabel} longitude must be between -180 and 180.` });
        return;
      }
      validatedPlaces.push({
        placeLabel: row.placeLabel,
        latitude: Number(lat.toFixed(6)),
        longitude: Number(lng.toFixed(6)),
        notes: row.notes.trim() || null,
      });
    }

    const body = JSON.stringify({
      fullName,
      email,
      nickname: fields.nickname.trim() || null,
      gender: fields.gender || null,
      dob: fields.dob || null,
      bloodGroup: fields.bloodGroup.trim() || null,
      occupation: fields.occupation.trim() || null,
      birthplace: fields.birthplace.trim() || null,
      city: fields.city.trim() || null,
      phone: fields.phone.trim() || null,
      bio: fields.bio.trim() || null,
      notes: fields.notes.trim() || null,
      places: profile?.linkedMemberId ? validatedPlaces : null,
    });

    void updateActiveProfile('save', async (signal) => {
      const updated = await readProfile(await request(profilePath, signal, 'PUT', body), session.userId);
      if (signal.aborted) return;
      invalidateTreeMembersCache(updated.linkedTreeId ?? undefined);
      setProfile(updated);
      setFields(profileFields(updated));
      setDetailsNotice({
        kind: 'success',
        message: updated.linkedMemberId
          ? 'Your profile and family tree details were saved.'
          : 'Your profile was updated.',
      });
    });
  }

  function savePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!currentPassword) {
      setPasswordNotice({ kind: 'error', message: 'Enter your current password.' });
      return;
    }
    if (newPassword.length < 12 || newPassword.length > 128) {
      setPasswordNotice({ kind: 'error', message: 'New password must be between 12 and 128 characters.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordNotice({ kind: 'error', message: 'New password and confirmation do not match.' });
      return;
    }
    if (newPassword === currentPassword) {
      setPasswordNotice({ kind: 'error', message: 'Choose a new password different from your current password.' });
      return;
    }

    const body = JSON.stringify({ currentPassword, newPassword, confirmPassword });
    void updateActiveProfile('password', async (signal) => {
      const response = await request(passwordPath, signal, 'PUT', body);
      const result = await response.json().catch(() => null) as { message?: string } | null;
      if (signal.aborted) return;
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordNotice({ kind: 'success', message: result?.message ?? 'Your password has been updated.' });
    });
  }

  function uploadPhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    if (!photoTypes.includes(file.type) || file.size < 1 || file.size > maxPhotoBytes) {
      setPhotoNotice({ kind: 'error', message: 'Choose a JPG, PNG, or WebP image up to 2 MB.' });
      return;
    }
    const body = new FormData();
    body.append('photo', file);
    void updateActiveProfile('upload', async (signal) => {
      const response = await request(photoPath, signal, 'PUT', body);
      if (response.status !== 204) throw new Error('Unexpected upload response.');
      if (signal.aborted) return;
      invalidateTreeMembersCache(profile?.linkedTreeId ?? undefined);
      setProfile((current) => current ? { ...current, hasPhoto: true } : null);
      setPhotoRevision((revision) => revision + 1);
      setPhotoNotice({ kind: 'success', message: 'Your profile photo was updated.' });
    });
  }

  function removePhoto() {
    void updateActiveProfile('remove', async (signal) => {
      const response = await request(photoPath, signal, 'DELETE');
      if (response.status !== 204) throw new Error('Unexpected removal response.');
      if (signal.aborted) return;
      invalidateTreeMembersCache(profile?.linkedTreeId ?? undefined);
      setProfile((current) => current ? { ...current, hasPhoto: false } : null);
      setPhoto(null);
      setPhotoNotice({ kind: 'success', message: 'Your profile photo was removed.' });
    });
  }

  function handleClaimInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = claimReferNo.trim().toUpperCase();
    if (!/^[A-Za-z0-9-]{4,32}$/.test(code)) {
      setClaimNotice({ kind: 'error', message: 'Enter a valid Reference No (e.g., VSH-4005-8F2K).' });
      return;
    }
    void updateActiveProfile('claim', async (signal) => {
      const response = await request(claimInvitePath, signal, 'POST', JSON.stringify({ referNo: code }));
      const next = await readProfile(response, session.userId);
      if (signal.aborted) return;
      invalidateDashboardTreesCache();
      invalidateTreeMembersCache();
      setProfile(next);
      setFields(profileFields(next));
      setClaimReferNo('');
      setClaimNotice({
        kind: 'success',
        message: `Linked to ${next.linkedTreeName || 'your family tree'} via ReferNo ${next.referNo || code}.`,
      });
    });
  }

  function handleDeactivateAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!deactivatePassword) {
      setDeactivateNotice({ kind: 'error', message: 'Enter your current password to confirm.' });
      return;
    }
    if (!confirmDeactivate) {
      setDeactivateNotice({ kind: 'error', message: 'Check the confirmation box before deactivating.' });
      return;
    }
    void updateActiveProfile('deactivate', async (signal) => {
      await request(profilePath, signal, 'DELETE', JSON.stringify({ currentPassword: deactivatePassword }));
      if (signal.aborted) return;
      invalidateDashboardTreesCache();
      invalidateTreeMembersCache();
      onSignedOut();
    });
  }

  async function handleSignOut() {
    setSigningOut(true);
    setSignOutFailed(false);
    try {
      await signOut();
      onSignedOut();
    } catch {
      setSigningOut(false);
      setSignOutFailed(true);
    }
  }

  const photoUrl = hasPhoto && photo?.revision === photoRevision ? photo.url : null;

  return (
    <div className="dashboard-shell profile-shell">
      <ArtworkMasks />
      <aside className="dashboard-sidebar">
        <a href="/dashboard" className="dashboard-brand" onClick={(event) => { event.preventDefault(); onNavigate('/dashboard'); }}>
          <img src={staticLogo} alt="" width="48" height="48" /><span>Vanshavali</span>
        </a>
        <nav className="dashboard-nav" aria-label="Member navigation">
          <a href="/dashboard" onClick={(event) => { event.preventDefault(); onNavigate('/dashboard'); }}>
            <Icon name="shield" />{t('overview')}
          </a>
          <a href="/family-tree" onClick={(event) => { event.preventDefault(); onNavigate('/family-tree'); }}>
            <Icon name="sprout" />{t('familyTrees')}
          </a>
          <a href="/profile" aria-current="page"><Icon name="user" />{t('profile')}</a>
        </nav>
        <div className="dashboard-sidebar-footer">
          <a href="/" onClick={(event) => { event.preventDefault(); onNavigate('/'); }}>{t('visitWebsite')} <Icon name="next" /></a>
        </div>
      </aside>

      <main className="dashboard-main">
        <header className="dashboard-topbar">
          <div className="dashboard-topbar-title">My profile</div>
          <UserCornerIdentity
            session={session}
            photoUrl={photoUrl}
            onNavigate={onNavigate}
            onSignOut={handleSignOut}
            signingOut={signingOut}
          />
        </header>

        <div className="dashboard-body profile-body">
          <header className="profile-heading">
            <div>
              <h1>Your profile</h1>
              <p>Keep your personal, family tree, location and password details up to date.</p>
            </div>
            <span className="profile-heading-icon" aria-hidden="true"><Icon name="user" /></span>
          </header>
          {signOutFailed && <NoticeMessage notice={{ kind: 'error', message: 'Could not sign out. Please try again.' }} />}

          {!profile ? (
            <section className="profile-panel profile-loading" aria-busy={!loadFailed}>
              {loadFailed ? (
                <>
                  <NoticeMessage notice={{ kind: 'error', message: 'Your profile could not be loaded.' }} />
                  <button type="button" className="dashboard-text-button" onClick={() => {
                    setLoadFailed(false);
                    setAttempt((value) => value + 1);
                  }}>Try again</button>
                </>
              ) : <p role="status">Loading your profile…</p>}
            </section>
          ) : (
            <>
              <div className="profile-grid">
                <section className="profile-panel" aria-labelledby="profile-details-heading">
                  <header className="profile-panel-heading">
                    <span className="profile-panel-icon"><Icon name="user" /></span>
                    <div>
                      <h2 id="profile-details-heading">Personal &amp; Family Details</h2>
                      <p>Updates sync automatically with your account and Family Tree profile.</p>
                    </div>
                  </header>
                  <form className="profile-form" onSubmit={saveProfile} aria-busy={operation === 'save'}>
                    <fieldset className="profile-form-fields" disabled={operation !== null}>
                      <label className="profile-label profile-field-wide">
                        Full name *
                        <input name="fullName" autoComplete="name" maxLength={150} required value={fields.fullName}
                          onChange={(event) => setFields({ ...fields, fullName: event.target.value })} />
                      </label>
                      <label className="profile-label">
                        Email address *
                        <input name="email" type="email" autoComplete="email" maxLength={150} required value={fields.email}
                          onChange={(event) => setFields({ ...fields, email: event.target.value })} />
                      </label>
                      <label className="profile-label">
                        <span>Mobile / Phone <small>(optional)</small></span>
                        <input name="phone" type="tel" autoComplete="tel" maxLength={30} value={fields.phone}
                          onChange={(event) => setFields({ ...fields, phone: event.target.value })} />
                      </label>
                      <label className="profile-label">
                        <span>Nickname <small>(optional)</small></span>
                        <input name="nickname" autoComplete="nickname" maxLength={100} value={fields.nickname}
                          onChange={(event) => setFields({ ...fields, nickname: event.target.value })} />
                      </label>
                      <label className="profile-label">
                        <span>Gender</span>
                        <select name="gender" value={fields.gender}
                          onChange={(event) => setFields({ ...fields, gender: event.target.value as ProfileFields['gender'] })}>
                          <option value="">Select…</option>
                          <option value="male">Male</option>
                          <option value="female">Female</option>
                          <option value="other">Other</option>
                        </select>
                      </label>
                      <label className="profile-label">
                        <span>Date of birth <small>(optional)</small></span>
                        <input name="dob" type="date" value={fields.dob}
                          onChange={(event) => setFields({ ...fields, dob: event.target.value })} />
                      </label>
                      <label className="profile-label">
                        <span>Blood group <small>(optional)</small></span>
                        <input name="bloodGroup" placeholder="e.g. O+" maxLength={10} value={fields.bloodGroup}
                          onChange={(event) => setFields({ ...fields, bloodGroup: event.target.value })} />
                      </label>
                      <label className="profile-label">
                        <span>Occupation <small>(optional)</small></span>
                        <input name="occupation" maxLength={120} value={fields.occupation}
                          onChange={(event) => setFields({ ...fields, occupation: event.target.value })} />
                      </label>
                      <label className="profile-label">
                        <span>Birthplace <small>(optional)</small></span>
                        <input name="birthplace" maxLength={150} value={fields.birthplace}
                          onChange={(event) => setFields({ ...fields, birthplace: event.target.value })} />
                      </label>
                      <label className="profile-label profile-field-wide">
                        <span>Current city <small>(optional)</small></span>
                        <input name="city" autoComplete="address-level2" maxLength={150} value={fields.city}
                          onChange={(event) => setFields({ ...fields, city: event.target.value })} />
                      </label>
                      <label className="profile-label profile-field-wide">
                        <span>About you <small>(optional)</small></span>
                        <textarea name="bio" rows={3} maxLength={1000} value={fields.bio}
                          onChange={(event) => setFields({ ...fields, bio: event.target.value })} />
                      </label>
                      <label className="profile-label profile-field-wide">
                        <span>Family tree biography / notes <small>(optional)</small></span>
                        <textarea name="notes" rows={3} maxLength={4000} value={fields.notes}
                          onChange={(event) => setFields({ ...fields, notes: event.target.value })} />
                      </label>

                      {profile.linkedMemberId && (
                        <div className="profile-places-section profile-field-wide">
                          <div className="profile-places-header">
                            <div>
                              <strong>Saved Locations ({fields.places.length})</strong>
                              <small>Current home, home town, office, farm land, etc.</small>
                            </div>
                            <button
                              type="button"
                              className="dashboard-text-button"
                              onClick={() =>
                                setFields((prev) => ({
                                  ...prev,
                                  places: [...prev.places, createEmptyPlaceRow('Current Home')],
                                }))
                              }
                            >
                              + Add Location
                            </button>
                          </div>
                          {gpsStatus && <small className="profile-gps-status">{gpsStatus}</small>}
                          {fields.places.map((row) => (
                            <div key={row.uid} className="profile-place-card">
                              <div className="profile-place-top">
                                <label className="profile-label">
                                  Label
                                  <select
                                    value={row.placeLabel}
                                    onChange={(e) =>
                                      setFields((prev) => ({
                                        ...prev,
                                        places: prev.places.map((p) =>
                                          p.uid === row.uid ? { ...p, placeLabel: e.target.value } : p),
                                      }))
                                    }
                                  >
                                    {PLACE_LABEL_OPTIONS.map((opt) => (
                                      <option key={opt} value={opt}>{opt}</option>
                                    ))}
                                  </select>
                                </label>
                                <div className="profile-place-btns">
                                  <button
                                    type="button"
                                    className="dashboard-text-button"
                                    onClick={() => captureLiveGps(row.uid, row.placeLabel)}
                                  >
                                    Use GPS
                                  </button>
                                  <button
                                    type="button"
                                    className="profile-remove-photo"
                                    onClick={() =>
                                      setFields((prev) => ({
                                        ...prev,
                                        places: prev.places.filter((p) => p.uid !== row.uid),
                                      }))
                                    }
                                  >
                                    Remove
                                  </button>
                                </div>
                              </div>
                              <div className="profile-place-coords">
                                <label className="profile-label">
                                  Latitude
                                  <input
                                    type="number"
                                    step="0.000001"
                                    placeholder="e.g. 21.145800"
                                    value={row.latitude}
                                    onChange={(e) =>
                                      setFields((prev) => ({
                                        ...prev,
                                        places: prev.places.map((p) =>
                                          p.uid === row.uid ? { ...p, latitude: e.target.value } : p),
                                      }))
                                    }
                                  />
                                </label>
                                <label className="profile-label">
                                  Longitude
                                  <input
                                    type="number"
                                    step="0.000001"
                                    placeholder="e.g. 79.088200"
                                    value={row.longitude}
                                    onChange={(e) =>
                                      setFields((prev) => ({
                                        ...prev,
                                        places: prev.places.map((p) =>
                                          p.uid === row.uid ? { ...p, longitude: e.target.value } : p),
                                      }))
                                    }
                                  />
                                </label>
                              </div>
                              <label className="profile-label">
                                <span>Address / Note <small>(optional)</small></span>
                                <input
                                  maxLength={200}
                                  placeholder="Landmark, street, village…"
                                  value={row.notes}
                                  onChange={(e) =>
                                    setFields((prev) => ({
                                      ...prev,
                                      places: prev.places.map((p) =>
                                        p.uid === row.uid ? { ...p, notes: e.target.value } : p),
                                    }))
                                  }
                                />
                              </label>
                            </div>
                          ))}
                        </div>
                      )}
                    </fieldset>
                    {detailsNotice && <NoticeMessage notice={detailsNotice} />}
                    <div className="profile-form-actions">
                      <button className="button primary" type="submit" disabled={operation !== null}>
                        {operation === 'save' ? 'Saving…' : 'Save details'}
                      </button>
                    </div>
                  </form>
                </section>

                <div className="profile-sidebar-stack">
                  <aside className="profile-panel" aria-labelledby="profile-card-heading">
                    <header className="profile-panel-heading">
                      <span className="profile-panel-icon" data-tone="sage"><Icon name="shield" /></span>
                      <div><h2 id="profile-card-heading">Member card</h2><p>Your name, photo and member ID.</p></div>
                    </header>
                    <MemberCard id={profile.userId} displayName={profile.fullName || profile.username}
                      subtitle={profile.nickname ? `${profile.nickname} · @${profile.username}` : `@${profile.username}`}
                      location={profile.city} role={profile.role} photoUrl={photoUrl} />
                    <div className="profile-photo-actions">
                      <input ref={photoInput} type="file" name="photo" accept="image/jpeg,image/png,image/webp" hidden onChange={uploadPhoto} />
                      <button type="button" className="dashboard-text-button" disabled={operation !== null}
                        onClick={() => photoInput.current?.click()}>
                        {operation === 'upload' ? 'Uploading…' : hasPhoto ? 'Replace photo' : 'Upload photo'}
                      </button>
                      {hasPhoto && <button type="button" className="profile-remove-photo" disabled={operation !== null} onClick={removePhoto}>
                        {operation === 'remove' ? 'Removing…' : 'Remove photo'}
                      </button>}
                      <small>JPG, PNG, or WebP up to 2 MB.</small>
                    </div>
                    {photoNotice && <NoticeMessage notice={photoNotice} />}
                    <dl className="profile-account-details">
                      <div><dt>Username</dt><dd>{profile.username}</dd></div>
                      <div><dt>Email</dt><dd>{profile.email}</dd></div>
                      {profile.referNo && <div><dt>Reference No (ReferNo)</dt><dd>{profile.referNo}</dd></div>}
                      {profile.linkedTreeName && (
                        <div>
                          <dt>Family Tree</dt>
                          <dd>
                            {profile.linkedTreeName}{' '}
                            <a
                              className="auth-inline-link"
                              href="/family-tree"
                              onClick={(e) => {
                                e.preventDefault();
                                onNavigate('/family-tree');
                              }}
                            >
                              Open Explorer →
                            </a>
                          </dd>
                        </div>
                      )}
                    </dl>
                  </aside>

                  <section className="profile-panel" aria-labelledby="profile-password-heading">
                    <header className="profile-panel-heading">
                      <span className="profile-panel-icon"><Icon name="lock" /></span>
                      <div><h2 id="profile-password-heading">Update password</h2><p>Change your sign-in password anytime.</p></div>
                    </header>
                    <form className="profile-form" onSubmit={savePassword} aria-busy={operation === 'password'}>
                      <fieldset className="profile-form-fields profile-form-fields--single" disabled={operation !== null}>
                        <label className="profile-label">
                          Current password *
                          <input
                            type="password"
                            autoComplete="current-password"
                            required
                            maxLength={128}
                            value={currentPassword}
                            onChange={(e) => setCurrentPassword(e.target.value)}
                          />
                        </label>
                        <label className="profile-label">
                          New password *
                          <input
                            type="password"
                            autoComplete="new-password"
                            required
                            minLength={12}
                            maxLength={128}
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                          />
                          <small>Use 12 or more characters.</small>
                        </label>
                        <label className="profile-label">
                          Confirm new password *
                          <input
                            type="password"
                            autoComplete="new-password"
                            required
                            minLength={12}
                            maxLength={128}
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                          />
                        </label>
                      </fieldset>
                      {passwordNotice && <NoticeMessage notice={passwordNotice} />}
                      <div className="profile-form-actions">
                        <button className="button primary" type="submit" disabled={operation !== null}>
                          {operation === 'password' ? 'Updating…' : 'Update password'}
                        </button>
                      </div>
                    </form>
                  </section>

                  {!profile.linkedMemberId && (
                    <section className="profile-panel" aria-labelledby="profile-claim-heading">
                      <header className="profile-panel-heading">
                        <span className="profile-panel-icon"><Icon name="invite" /></span>
                        <div>
                          <h2 id="profile-claim-heading">{t('claimTitle')}</h2>
                          <p>{t('claimDesc')}</p>
                        </div>
                      </header>
                      <form className="profile-form" onSubmit={handleClaimInvite} aria-busy={operation === 'claim'}>
                        <fieldset className="profile-form-fields profile-form-fields--single" disabled={operation !== null}>
                          <label className="profile-label">
                            Reference No (ReferNo) *
                            <input
                              type="text"
                              required
                              maxLength={32}
                              placeholder="e.g., VSH-4005-8F2K"
                              value={claimReferNo}
                              onChange={(e) => setClaimReferNo(e.target.value.toUpperCase())}
                            />
                          </label>
                        </fieldset>
                        {claimNotice && <NoticeMessage notice={claimNotice} />}
                        <div className="profile-form-actions">
                          <button className="button primary" type="submit" disabled={operation !== null}>
                            {operation === 'claim' ? 'Linking…' : 'Link Tree Profile'}
                          </button>
                        </div>
                      </form>
                    </section>
                  )}

                  <section className="profile-panel" aria-labelledby="profile-deactivate-heading">
                    <header className="profile-panel-heading">
                      <span className="profile-panel-icon"><Icon name="lock" /></span>
                      <div>
                        <h2 id="profile-deactivate-heading">{t('deactivateTitle')}</h2>
                        <p>{t('deactivateDesc')}</p>
                      </div>
                    </header>
                    <form className="profile-form" onSubmit={handleDeactivateAccount} aria-busy={operation === 'deactivate'}>
                      <fieldset className="profile-form-fields profile-form-fields--single" disabled={operation !== null}>
                        <label className="profile-label">
                          Current password *
                          <input
                            type="password"
                            autoComplete="current-password"
                            required
                            maxLength={128}
                            value={deactivatePassword}
                            onChange={(e) => setDeactivatePassword(e.target.value)}
                          />
                        </label>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                          <input
                            type="checkbox"
                            checked={confirmDeactivate}
                            onChange={(e) => setConfirmDeactivate(e.target.checked)}
                          />
                          <span>I confirm I want to deactivate this account and sign out everywhere.</span>
                        </label>
                      </fieldset>
                      {deactivateNotice && <NoticeMessage notice={deactivateNotice} />}
                      <div className="profile-form-actions">
                        <button
                          className="button"
                          type="submit"
                          disabled={operation !== null}
                          style={{ background: '#dc2626', color: '#ffffff', borderColor: '#dc2626' }}
                        >
                          {operation === 'deactivate' ? 'Deactivating…' : 'Deactivate Account'}
                        </button>
                      </div>
                    </form>
                  </section>
                </div>
              </div>
              {session.role === 'Admin' && profile.role === 'Admin' && <AdminMemberForm onSignedOut={onSignedOut} />}
            </>
          )}
        </div>
      </main>
    </div>
  );
}
