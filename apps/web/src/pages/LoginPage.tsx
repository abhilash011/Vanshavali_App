import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { AuthRequestError, signIn } from '../auth/webSession';
import type { WebSession } from '../auth/webSession';
import { AuthInputField, AuthLayout } from '../components/AuthLayout';
import type { AppRoute } from '../components/AuthLayout';

type LoginPageProps = {
  onNavigate: (route: AppRoute | string) => void;
  onAuthenticated: (session: WebSession) => void;
  checkingSession: boolean;
  initialStatusMessage?: string;
};

type LoginErrors = {
  identifier?: string;
  password?: string;
};

function isValidIdentifier(value: string) {
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= 150;
}

function signInMessage(error: unknown) {
  if (error instanceof AuthRequestError) {
    if (error.status === 401) return 'Sign-in failed. Check your username, email, or ReferNo and password, then try again.';
    if (error.status === 429) return 'Too many sign-in attempts. Wait a moment before trying again.';
    if (error.status === 400) return 'Check your sign-in details and try again.';
  }

  return 'Sign-in is temporarily unavailable. Please try again shortly.';
}

export default function LoginPage({ onNavigate, onAuthenticated, checkingSession, initialStatusMessage }: LoginPageProps) {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [referLookupCode, setReferLookupCode] = useState('');
  const [referLookupMsg, setReferLookupMsg] = useState<string | null>(null);
  const [referLookupError, setReferLookupError] = useState(false);
  const [checkingRefer, setCheckingRefer] = useState(false);
  const [errors, setErrors] = useState<LoginErrors>({});
  const [statusMessage, setStatusMessage] = useState<string | null>(initialStatusMessage ?? null);
  const [failureMessage, setFailureMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const request = useRef<AbortController | null>(null);

  useEffect(() => () => request.current?.abort(), []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (request.current || checkingSession) return;

    const nextErrors: LoginErrors = {};

    if (!isValidIdentifier(identifier)) {
      nextErrors.identifier = 'Enter a valid username, email address, or ReferNo.';
    }
    if (!password) {
      nextErrors.password = 'Enter your password to continue.';
    } else if (password.length > 128) {
      nextErrors.password = 'Enter a password of 128 characters or fewer.';
    }

    setErrors(nextErrors);
    setStatusMessage(null);
    setFailureMessage(null);
    if (Object.keys(nextErrors).length > 0) return;

    const controller = new AbortController();
    request.current = controller;
    setSubmitting(true);

    try {
      const session = await signIn({ usernameOrEmail: identifier.trim(), password, rememberMe }, controller.signal);
      if (controller.signal.aborted) return;
      setPassword('');
      onAuthenticated(session);
    } catch (error) {
      if (!controller.signal.aborted) setFailureMessage(signInMessage(error));
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setSubmitting(false);
    }
  }

  async function handleReferLookup() {
    const code = referLookupCode.trim().toUpperCase();
    if (code.length < 4) {
      setReferLookupError(true);
      setReferLookupMsg('Enter a valid Reference No (e.g., VSH-4005-8F2K).');
      return;
    }

    setCheckingRefer(true);
    setReferLookupMsg(null);
    setReferLookupError(false);

    try {
      const response = await fetch(`/api/v1/auth/invite/${encodeURIComponent(code)}`, {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { message?: string } | null;
        setReferLookupError(true);
        setReferLookupMsg(body?.message ?? 'Reference No not found or expired.');
        return;
      }

      const invite = (await response.json()) as {
        referNo: string;
        memberName: string;
        treeName: string;
        status: string;
      };

      if (invite.status === 'Pending') {
        onNavigate(`/register?referno=${encodeURIComponent(invite.referNo)}`);
        return;
      }

      setIdentifier(invite.referNo);
      setErrors((prev) => ({ ...prev, identifier: undefined }));
      setFailureMessage(null);
      setReferLookupError(false);
      setReferLookupMsg(
        `Reference No ${invite.referNo} is validated for ${invite.memberName} (${invite.treeName}). Enter your password above to sign in.`,
      );
    } catch {
      setReferLookupError(true);
      setReferLookupMsg('Could not verify Reference No right now.');
    } finally {
      setCheckingRefer(false);
    }
  }

  return (
    <AuthLayout
      mode="login"
      heroTitle={
        <>
          Welcome back to
          <br />
          your family space.
        </>
      }
      heroSubtitle="Preserve your roots, grow your family tree and stay connected with the people who truly belong."
      cardTitle="Sign in"
      cardSubtitle="Access your family tree, community and match space."
      onNavigate={onNavigate}
      switchPrompt="New here?"
      switchLabel="Create an account"
      switchRoute="/register"
    >
      <form className="auth-form" onSubmit={handleSubmit} noValidate aria-busy={submitting || checkingSession}>
        <AuthInputField
          id="login-identifier"
          label="Username, email, or ReferNo"
          icon="mail"
          type="text"
          autoComplete="username"
          placeholder="Username, email, or validated ReferNo"
          value={identifier}
          error={errors.identifier}
          autoCapitalize="none"
          spellCheck={false}
          disabled={submitting}
          onChange={(event) => {
            setIdentifier(event.target.value);
            setFailureMessage(null);
            if (errors.identifier) setErrors((prev) => ({ ...prev, identifier: undefined }));
          }}
        />

        <AuthInputField
          id="login-password"
          label="Password"
          icon="lock"
          isPassword
          autoComplete="current-password"
          placeholder="Enter your password"
          value={password}
          error={errors.password}
          disabled={submitting}
          onChange={(event) => {
            setPassword(event.target.value);
            setFailureMessage(null);
            if (errors.password) setErrors((prev) => ({ ...prev, password: undefined }));
          }}
        />

        <div className="auth-options-row">
          <label className="auth-checkbox">
            <input
              type="checkbox"
              checked={rememberMe}
              disabled={submitting}
              onChange={(event) => setRememberMe(event.target.checked)}
            />
            <span className="auth-checkbox-box" aria-hidden="true" />
            <span>Remember me</span>
          </label>

          <button
            className="auth-inline-link"
            type="button"
            onClick={() => {
              setFailureMessage(null);
              setStatusMessage('Password reset is unavailable. Contact your administrator for help accessing your account.');
            }}
          >
            Forgot password?
          </button>
        </div>

        {failureMessage && <p className="auth-status" role="alert">{failureMessage}</p>}
        {statusMessage ? (
          <p className="auth-status" role="status">
            {statusMessage}
          </p>
        ) : null}

        <button className="button primary auth-submit" type="submit" disabled={submitting || checkingSession}>
          {submitting ? 'Signing in…' : checkingSession ? 'Checking session…' : 'Sign In'}
        </button>

        <div className="auth-refer-box auth-refer-box--login">
          <div className="auth-refer-row">
            <div style={{ flex: 1 }}>
              <AuthInputField
                id="login-referno"
                label="Have a Reference No (referno)?"
                optionalTag="(Activate invite)"
                icon="users"
                type="text"
                placeholder="e.g., VSH-4005-8F2K"
                value={referLookupCode}
                disabled={submitting || checkingRefer}
                onChange={(event) => {
                  setReferLookupCode(event.target.value.toUpperCase());
                  setReferLookupMsg(null);
                }}
              />
            </div>
            <button
              type="button"
              className="auth-load-refer-btn"
              disabled={checkingRefer || referLookupCode.trim().length < 4}
              onClick={() => void handleReferLookup()}
            >
              {checkingRefer ? 'Checking…' : 'Use ReferNo'}
            </button>
          </div>
          {referLookupMsg ? (
            <p className="auth-hint" style={{ marginTop: 6, color: referLookupError ? '#862f1d' : '#345747' }}>
              {referLookupMsg}
            </p>
          ) : null}
        </div>
      </form>
    </AuthLayout>
  );
}
