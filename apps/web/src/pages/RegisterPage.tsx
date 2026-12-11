import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { AuthInputField, AuthLayout } from '../components/AuthLayout';
import type { AppRoute } from '../components/AuthLayout';
import { Icon } from '../components/Icons';

type RegisterPageProps = {
  onNavigate: (route: AppRoute | string) => void;
};

type RegisterErrors = {
  fullName?: string;
  username?: string;
  email?: string;
  mobile?: string;
  password?: string;
  confirmPassword?: string;
  referNo?: string;
  agreedToTerms?: string;
};

type InvitePreview = {
  referNo: string;
  treeId: number;
  treeName: string;
  memberId: number;
  memberName: string;
  gender: string;
  dob: string;
  bloodGroup: string;
  occupation: string;
  birthplace: string;
  city: string;
  phone: string;
  email: string;
  notes: string;
  status: string;
};

function suggestUsername(email: string, fullName: string): string {
  const emailPrefix = email.split('@')[0]?.replace(/[^a-zA-Z0-9_.-]/g, '') ?? '';
  if (emailPrefix.length >= 3) return emailPrefix.slice(0, 50);
  const nameSlug = fullName.trim().toLowerCase().replace(/\s+/g, '.').replace(/[^a-z0-9_.-]/g, '');
  return nameSlug.length >= 3 ? nameSlug.slice(0, 50) : '';
}

export default function RegisterPage({ onNavigate }: RegisterPageProps) {
  const initialParams = new URLSearchParams(window.location.search);
  const initialReferNo = (initialParams.get('referno') || initialParams.get('referNo') || '').trim().toUpperCase();
  const initialEmail = (initialParams.get('email') || '').trim();

  const [referNo, setReferNo] = useState(initialReferNo);
  const [invitePreview, setInvitePreview] = useState<InvitePreview | null>(null);
  const [lookupStatus, setLookupStatus] = useState<string | null>(null);
  const [loadingInvite, setLoadingInvite] = useState(false);

  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState(initialEmail);
  const [mobile, setMobile] = useState('');
  const [gender, setGender] = useState<'male' | 'female' | 'other'>('male');
  const [dob, setDob] = useState('');
  const [bloodGroup, setBloodGroup] = useState('');
  const [occupation, setOccupation] = useState('');
  const [birthplace, setBirthplace] = useState('');
  const [city, setCity] = useState('');
  const [notes, setNotes] = useState('');

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [agreedToTerms, setAgreedToTerms] = useState(true);
  const [wantsUpdates, setWantsUpdates] = useState(false);
  const [errors, setErrors] = useState<RegisterErrors>({});
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [registrationReceipt, setRegistrationReceipt] = useState<{
    username: string;
    email: string;
    referNo: string;
    emailSent: boolean;
    emailStatusMessage: string;
  } | null>(null);
  const [copiedReceipt, setCopiedReceipt] = useState(false);
  const [failureMessage, setFailureMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const usernameEdited = useRef(false);
  const requestRef = useRef<AbortController | null>(null);

  useEffect(() => () => requestRef.current?.abort(), []);

  const loadInviteByCode = useCallback(async (rawCode: string, signal?: AbortSignal) => {
    const code = rawCode.trim().toUpperCase();
    if (code.length < 4) {
      setInvitePreview(null);
      setLookupStatus(null);
      return;
    }

    setLoadingInvite(true);
    setLookupStatus(null);
    try {
      const response = await fetch(`/api/v1/auth/invite/${encodeURIComponent(code)}`, {
        credentials: 'same-origin',
        cache: 'no-store',
        signal,
      });
      if (signal?.aborted) return;

      if (!response.ok) {
        setInvitePreview(null);
        setLookupStatus(response.status === 404 ? `No invitation found for ReferNo "${code}".` : null);
        return;
      }

      const data = await response.json() as InvitePreview;
      setInvitePreview(data);

      if (data.status === 'Validated') {
        setLookupStatus(`ReferNo ${data.referNo} is already validated. Sign in with your username, email, or ReferNo.`);
        return;
      }

      setFullName(data.memberName || '');
      setEmail(data.email || '');
      setMobile(data.phone || '');
      setGender(data.gender === 'female' ? 'female' : data.gender === 'other' ? 'other' : 'male');
      setDob(data.dob || '');
      setBloodGroup(data.bloodGroup || '');
      setOccupation(data.occupation || '');
      setBirthplace(data.birthplace || '');
      setCity(data.city || '');
      setNotes(data.notes || '');

      if (!usernameEdited.current) {
        const suggested = suggestUsername(data.email, data.memberName);
        if (suggested) setUsername(suggested);
      }
      setLookupStatus(`Loaded details for ${data.memberName} (${data.treeName}). Review or edit your profile and set your username & password.`);
    } catch {
      if (!signal?.aborted) setInvitePreview(null);
    } finally {
      if (!signal?.aborted) setLoadingInvite(false);
    }
  }, []);

  useEffect(() => {
    const code = referNo.trim().toUpperCase();
    if (code.length < 4) {
      setInvitePreview(null);
      setLookupStatus(null);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void loadInviteByCode(code, controller.signal);
    }, 250);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [referNo, loadInviteByCode]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (requestRef.current) return;

    const nextErrors: RegisterErrors = {};
    const resolvedUsername = (username.trim() || suggestUsername(email, fullName)).trim();

    if (fullName.trim().length < 2) {
      nextErrors.fullName = 'Enter your full name.';
    }
    if (resolvedUsername.length < 3 || !/^[a-zA-Z0-9_.-]+$/.test(resolvedUsername)) {
      nextErrors.username = 'Username must be at least 3 characters (letters, numbers, _, ., -).';
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      nextErrors.email = 'Enter a valid email address.';
    }
    if (mobile.trim() && !/^[+\d][\d\s()-]{6,18}$/.test(mobile.trim())) {
      nextErrors.mobile = 'Enter a valid mobile number.';
    }
    if (password.length < 12) {
      nextErrors.password = 'Use at least 12 characters for your account password.';
    }
    if (confirmPassword !== password || !confirmPassword) {
      nextErrors.confirmPassword = 'Passwords must match.';
    }
    if (referNo.trim() && !/^[A-Za-z0-9-]+$/.test(referNo.trim())) {
      nextErrors.referNo = 'Referral number can only contain letters, numbers, and hyphens.';
    }
    if (!agreedToTerms) {
      nextErrors.agreedToTerms = 'Please accept the Terms of Service and Privacy Policy.';
    }

    setErrors(nextErrors);
    setFailureMessage(null);
    if (Object.keys(nextErrors).length > 0) {
      setStatusMessage(null);
      return;
    }

    const controller = new AbortController();
    requestRef.current = controller;
    setSubmitting(true);
    setStatusMessage(null);
    setRegistrationReceipt(null);
    setCopiedReceipt(false);

    try {
      const response = await fetch('/api/v1/auth/register', {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json', 'X-Vanshavali-Web': '1' },
        body: JSON.stringify({
          username: resolvedUsername,
          email: email.trim(),
          fullName: fullName.trim(),
          password,
          phone: mobile.trim() || null,
          referNo: referNo.trim() || null,
          gender: invitePreview ? gender : null,
          dob: invitePreview && dob ? dob : null,
          bloodGroup: invitePreview ? (bloodGroup.trim() || null) : null,
          occupation: invitePreview ? (occupation.trim() || null) : null,
          birthplace: invitePreview ? (birthplace.trim() || null) : null,
          city: invitePreview ? (city.trim() || null) : null,
          notes: invitePreview ? (notes.trim() || null) : null,
        }),
        signal: controller.signal,
      });

      if (controller.signal.aborted) return;

      if (!response.ok) {
        let message = 'Registration could not be completed. Check your details and try again.';
        try {
          const body = await response.json() as { title?: unknown };
          if (typeof body?.title === 'string' && body.title.trim()) message = body.title;
        } catch {
          // ignore non-JSON body
        }
        setFailureMessage(message);
        return;
      }

      const body = await response.json() as { emailSent?: boolean; emailStatusMessage?: string };
      const normalizedReferNo = referNo.trim().toUpperCase();

      setPassword('');
      setConfirmPassword('');
      setRegistrationReceipt({
        username: resolvedUsername,
        email: email.trim(),
        referNo: normalizedReferNo,
        emailSent: Boolean(body.emailSent),
        emailStatusMessage: body.emailStatusMessage ?? '',
      });
      setStatusMessage(
        normalizedReferNo
          ? `Account created and referral ${normalizedReferNo} validated for "${resolvedUsername}"!`
          : `Account created for "${resolvedUsername}"!`,
      );
    } catch {
      if (!controller.signal.aborted) {
        setFailureMessage('Registration service is temporarily unavailable. Please try again shortly.');
      }
    } finally {
      requestRef.current = null;
      if (!controller.signal.aborted) setSubmitting(false);
    }
  }

  return (
    <AuthLayout
      mode="register"
      heroTitle={
        <>
          Begin your
          <br />
          family journey.
        </>
      }
      heroSubtitle="Create a trusted family space, preserve your roots, and build meaningful connections with the people who truly belong."
      cardTitle="Create account"
      cardSubtitle="Enter a Reference No (ReferNo) to load an invited profile, or create a new account."
      onNavigate={onNavigate}
      switchPrompt="Already have an account?"
      switchLabel="Sign in"
      switchRoute="/login"
    >
      <form className="auth-form auth-form--register" onSubmit={handleSubmit} noValidate aria-busy={submitting}>
        <div className="auth-refer-box">
          <div className="auth-refer-row">
            <div style={{ flex: 1 }}>
              <AuthInputField
                id="register-referno"
                label="Reference / Invite No (referno)"
                optionalTag="(Load invited profile)"
                icon="users"
                type="text"
                placeholder="e.g., VSH-4005-8F2K"
                value={referNo}
                error={errors.referNo}
                disabled={submitting}
                onChange={(event) => {
                  setReferNo(event.target.value.toUpperCase());
                  if (errors.referNo) setErrors((prev) => ({ ...prev, referNo: undefined }));
                }}
              />
            </div>
            <button
              type="button"
              className="auth-load-refer-btn"
              disabled={loadingInvite || referNo.trim().length < 4}
              onClick={() => void loadInviteByCode(referNo)}
            >
              {loadingInvite ? 'Loading…' : 'Load'}
            </button>
          </div>
          {lookupStatus && (
            <p className="auth-hint" style={{ marginTop: 6, color: invitePreview ? '#345747' : '#862f1d' }}>
              {lookupStatus}
            </p>
          )}
        </div>

        <div className="auth-row">
          <AuthInputField
            id="register-fullname"
            label="Full Name"
            icon="user"
            type="text"
            autoComplete="name"
            placeholder="Enter your full name"
            value={fullName}
            error={errors.fullName}
            disabled={submitting}
            onChange={(event) => {
              const nextName = event.target.value;
              setFullName(nextName);
              if (!usernameEdited.current && !username.trim()) {
                const suggested = suggestUsername(email, nextName);
                if (suggested) setUsername(suggested);
              }
              if (errors.fullName) setErrors((prev) => ({ ...prev, fullName: undefined }));
            }}
          />

          <AuthInputField
            id="register-username"
            label="Username"
            icon="user"
            type="text"
            autoComplete="username"
            placeholder="Choose a username"
            value={username}
            error={errors.username}
            disabled={submitting}
            onChange={(event) => {
              usernameEdited.current = true;
              setUsername(event.target.value);
              if (errors.username) setErrors((prev) => ({ ...prev, username: undefined }));
            }}
          />
        </div>

        <div className="auth-row">
          <AuthInputField
            id="register-email"
            label="Email Address"
            icon="mail"
            type="email"
            autoComplete="email"
            placeholder="Enter your email address"
            value={email}
            error={errors.email}
            disabled={submitting}
            onChange={(event) => {
              const nextEmail = event.target.value;
              setEmail(nextEmail);
              if (!usernameEdited.current) {
                const suggested = suggestUsername(nextEmail, fullName);
                if (suggested) setUsername(suggested);
              }
              if (errors.email) setErrors((prev) => ({ ...prev, email: undefined }));
            }}
          />

          <AuthInputField
            id="register-mobile"
            label="Mobile Number"
            optionalTag="(Optional)"
            icon="phone"
            type="tel"
            autoComplete="tel"
            placeholder="Enter mobile number"
            value={mobile}
            error={errors.mobile}
            disabled={submitting}
            onChange={(event) => {
              setMobile(event.target.value);
              if (errors.mobile) setErrors((prev) => ({ ...prev, mobile: undefined }));
            }}
          />
        </div>

        {invitePreview && invitePreview.status === 'Pending' && (
          <div className="auth-profile-edit-box">
            <strong className="auth-profile-edit-title">Review or Edit Your Family Details</strong>
            <div className="auth-row">
              <div className="auth-field">
                <label htmlFor="register-gender" className="auth-label">Gender</label>
                <div className="auth-input-wrap">
                  <select
                    id="register-gender"
                    className="auth-select"
                    value={gender}
                    onChange={(e) => setGender(e.target.value as 'male' | 'female' | 'other')}
                  >
                    <option value="male">Male</option>
                    <option value="female">Female</option>
                    <option value="other">Other</option>
                  </select>
                </div>
              </div>

              <AuthInputField
                id="register-dob"
                label="Date of Birth"
                icon="user"
                type="date"
                value={dob}
                onChange={(e) => setDob(e.target.value)}
              />
            </div>

            <div className="auth-row">
              <AuthInputField
                id="register-occupation"
                label="Occupation"
                icon="user"
                type="text"
                placeholder="e.g., Engineer"
                value={occupation}
                onChange={(e) => setOccupation(e.target.value)}
              />

              <AuthInputField
                id="register-blood"
                label="Blood Group"
                icon="user"
                type="text"
                placeholder="e.g., B+"
                value={bloodGroup}
                onChange={(e) => setBloodGroup(e.target.value)}
              />
            </div>

            <div className="auth-row">
              <AuthInputField
                id="register-birthplace"
                label="Birthplace"
                icon="user"
                type="text"
                placeholder="City, State"
                value={birthplace}
                onChange={(e) => setBirthplace(e.target.value)}
              />

              <AuthInputField
                id="register-city"
                label="Current City"
                icon="user"
                type="text"
                placeholder="City, State"
                value={city}
                onChange={(e) => setCity(e.target.value)}
              />
            </div>

            <AuthInputField
              id="register-notes"
              label="Notes / Bio"
              optionalTag="(Optional)"
              icon="user"
              type="text"
              placeholder="Short family note"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        )}

        <div className="auth-row">
          <AuthInputField
            id="register-password"
            label="Password"
            icon="lock"
            isPassword
            autoComplete="new-password"
            placeholder="At least 12 characters"
            value={password}
            error={errors.password}
            disabled={submitting}
            onChange={(event) => {
              setPassword(event.target.value);
              if (errors.password) setErrors((prev) => ({ ...prev, password: undefined }));
            }}
          />

          <AuthInputField
            id="register-confirm-password"
            label="Confirm Password"
            icon="lock"
            isPassword
            autoComplete="new-password"
            placeholder="Re-enter your password"
            value={confirmPassword}
            error={errors.confirmPassword}
            disabled={submitting}
            onChange={(event) => {
              setConfirmPassword(event.target.value);
              if (errors.confirmPassword) setErrors((prev) => ({ ...prev, confirmPassword: undefined }));
            }}
          />
        </div>

        <div className="auth-agreements">
          <div className="auth-agreement-group">
            <label className="auth-checkbox">
              <input
                type="checkbox"
                checked={agreedToTerms}
                onChange={(event) => {
                  setAgreedToTerms(event.target.checked);
                  if (errors.agreedToTerms) setErrors((prev) => ({ ...prev, agreedToTerms: undefined }));
                }}
              />
              <span className="auth-checkbox-box" aria-hidden="true" />
              <span>
                I agree to the{' '}
                <button
                  className="auth-inline-link"
                  type="button"
                  onClick={() =>
                    setStatusMessage(
                      'Terms of Service: Vanshavali is invite-only, human-reviewed, and prohibits unauthorized sharing of family members’ details.',
                    )
                  }
                >
                  Terms of Service
                </button>{' '}
                and{' '}
                <button
                  className="auth-inline-link"
                  type="button"
                  onClick={() =>
                    setStatusMessage(
                      'Privacy Policy: Living people and contact details remain private by default, and Match is strictly separate and opt-in for verified adults.',
                    )
                  }
                >
                  Privacy Policy
                </button>
                .
              </span>
            </label>
            {errors.agreedToTerms ? (
              <p className="auth-error" role="alert">
                {errors.agreedToTerms}
              </p>
            ) : null}
          </div>

          <label className="auth-checkbox">
            <input
              type="checkbox"
              checked={wantsUpdates}
              onChange={(event) => setWantsUpdates(event.target.checked)}
            />
            <span className="auth-checkbox-box" aria-hidden="true" />
            <span>I want updates about family features, new tools and tips.</span>
          </label>
        </div>

        {failureMessage ? (
          <p className="auth-status auth-status--error" role="alert">
            {failureMessage}
          </p>
        ) : statusMessage ? (
          <div className="auth-status" role="status">
            <div>
              <strong>{statusMessage}</strong>{' '}
              <a
                className="auth-inline-link"
                href="/login"
                onClick={(event) => {
                  event.preventDefault();
                  onNavigate('/login');
                }}
              >
                Go to Sign in
              </a>
            </div>
            {registrationReceipt && (
              <>
                <p className="auth-receipt-email-note">
                  {registrationReceipt.emailSent ? (
                    <><Icon name="check" size={14} className="auth-receipt-status-icon" />Confirmation email sent to {registrationReceipt.email}.</>
                  ) : (
                    <>
                      {registrationReceipt.emailStatusMessage || 'Confirmation email could not be sent automatically.'}{' '}
                      {registrationReceipt.emailStatusMessage.includes('Dashboard') && (
                        <a
                          className="auth-inline-link"
                          href="/dashboard#dashboard-email"
                          onClick={(event) => {
                            event.preventDefault();
                            onNavigate('/dashboard#dashboard-email');
                          }}
                        >
                          Configure Gmail Sender
                        </a>
                      )}
                    </>
                  )}
                </p>
                <div className="auth-receipt-actions">
                  <button
                    type="button"
                    className="auth-receipt-btn"
                    onClick={() => {
                      const loginUrl = `${window.location.origin}/login`;
                      const details = [
                        `Username: ${registrationReceipt.username}`,
                        ...(registrationReceipt.referNo ? [`ReferNo: ${registrationReceipt.referNo}`] : []),
                        `Email: ${registrationReceipt.email}`,
                        `Sign in: ${loginUrl}`,
                      ].join('\n');
                      void navigator.clipboard?.writeText(details).then(() => {
                        setCopiedReceipt(true);
                        window.setTimeout(() => setCopiedReceipt(false), 2000);
                      });
                    }}
                  >
                    {copiedReceipt && <Icon name="check" size={14} />}
                    {copiedReceipt ? 'Details Copied' : 'Copy Details'}
                  </button>
                  <a
                    className="auth-receipt-btn auth-receipt-btn--whatsapp"
                    target="_blank"
                    rel="noopener noreferrer"
                    href={`https://wa.me/?text=${encodeURIComponent(
                      [
                        `My Vanshavali account is activated!`,
                        `Username: ${registrationReceipt.username}`,
                        ...(registrationReceipt.referNo ? [`ReferNo: ${registrationReceipt.referNo}`] : []),
                        `Sign in link: ${window.location.origin}/login`,
                      ].join('\n'),
                    )}`}
                  >
                    Send via WhatsApp
                  </a>
                </div>
              </>
            )}
          </div>
        ) : null}

        <button className="button primary auth-submit" type="submit" disabled={submitting}>
          {submitting ? 'Creating Account…' : 'Create Account'}
        </button>
      </form>
    </AuthLayout>
  );
}
