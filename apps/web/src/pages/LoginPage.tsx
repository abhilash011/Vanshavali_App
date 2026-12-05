import { useState } from 'react';
import type { FormEvent } from 'react';
import { AuthInputField, AuthLayout } from '../components/AuthLayout';
import type { AppRoute } from '../components/AuthLayout';

type LoginPageProps = {
  onNavigate: (route: AppRoute) => void;
};

type LoginErrors = {
  identifier?: string;
  password?: string;
};

function isValidIdentifier(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return false;
  const emailLike = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const phoneLike = /^[+\d][\d\s()-]{6,18}$/;
  return emailLike.test(trimmed) || phoneLike.test(trimmed);
}

export default function LoginPage({ onNavigate }: LoginPageProps) {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [errors, setErrors] = useState<LoginErrors>({});
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextErrors: LoginErrors = {};

    if (!isValidIdentifier(identifier)) {
      nextErrors.identifier = 'Enter a valid email address or mobile number.';
    }
    if (!password) {
      nextErrors.password = 'Enter your password to continue.';
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      setStatusMessage(null);
      return;
    }

    setStatusMessage(
      `Ready to sign in as ${identifier.trim()}${rememberMe ? ' (staying signed in on this device)' : ''}. Backend authentication endpoint connection is pending.`,
    );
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
      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        <AuthInputField
          id="login-identifier"
          label="Email or Mobile Number"
          icon="mail"
          type="text"
          autoComplete="username"
          placeholder="Enter your email or mobile number"
          value={identifier}
          error={errors.identifier}
          onChange={(event) => {
            setIdentifier(event.target.value);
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
          onChange={(event) => {
            setPassword(event.target.value);
            if (errors.password) setErrors((prev) => ({ ...prev, password: undefined }));
          }}
        />

        <div className="auth-options-row">
          <label className="auth-checkbox">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(event) => setRememberMe(event.target.checked)}
            />
            <span className="auth-checkbox-box" aria-hidden="true" />
            <span>Remember me</span>
          </label>

          <button
            className="auth-inline-link"
            type="button"
            onClick={() =>
              setStatusMessage(
                identifier.trim()
                  ? `Password recovery instructions will be sent to ${identifier.trim()} once email/SMS delivery is enabled.`
                  : 'Enter your email or mobile number above, then select Forgot password? to request a reset.',
              )
            }
          >
            Forgot password?
          </button>
        </div>

        {statusMessage ? (
          <p className="auth-status" role="status">
            {statusMessage}
          </p>
        ) : null}

        <button className="button primary auth-submit" type="submit">
          Sign In
        </button>
      </form>
    </AuthLayout>
  );
}
