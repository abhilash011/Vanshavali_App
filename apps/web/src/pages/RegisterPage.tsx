import { useState } from 'react';
import type { FormEvent } from 'react';
import { AuthInputField, AuthLayout } from '../components/AuthLayout';
import type { AppRoute } from '../components/AuthLayout';

type RegisterPageProps = {
  onNavigate: (route: AppRoute) => void;
};

type RegisterErrors = {
  fullName?: string;
  email?: string;
  mobile?: string;
  password?: string;
  confirmPassword?: string;
  agreedToTerms?: string;
};

export default function RegisterPage({ onNavigate }: RegisterPageProps) {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [familyName, setFamilyName] = useState('');
  const [agreedToTerms, setAgreedToTerms] = useState(true);
  const [wantsUpdates, setWantsUpdates] = useState(false);
  const [errors, setErrors] = useState<RegisterErrors>({});
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextErrors: RegisterErrors = {};

    if (fullName.trim().length < 2) {
      nextErrors.fullName = 'Enter your full name.';
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      nextErrors.email = 'Enter a valid email address.';
    }
    if (!/^[+\d][\d\s()-]{6,18}$/.test(mobile.trim())) {
      nextErrors.mobile = 'Enter a valid mobile number.';
    }
    if (password.length < 8) {
      nextErrors.password = 'Use at least 8 characters.';
    }
    if (confirmPassword !== password || !confirmPassword) {
      nextErrors.confirmPassword = 'Passwords must match.';
    }
    if (!agreedToTerms) {
      nextErrors.agreedToTerms = 'Please accept the Terms of Service and Privacy Policy.';
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      setStatusMessage(null);
      return;
    }

    const spaceLabel = familyName.trim() ? ` for "${familyName.trim()}"` : '';
    setStatusMessage(
      `Account details validated for ${fullName.trim()}${spaceLabel}. Backend registration API connection is pending.`,
    );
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
      cardSubtitle="Set up your family space in a few simple steps."
      onNavigate={onNavigate}
      switchPrompt="Already have an account?"
      switchLabel="Sign in"
      switchRoute="/login"
    >
      <form className="auth-form auth-form--register" onSubmit={handleSubmit} noValidate>
        <AuthInputField
          id="register-fullname"
          label="Full Name"
          icon="user"
          type="text"
          autoComplete="name"
          placeholder="Enter your full name"
          value={fullName}
          error={errors.fullName}
          onChange={(event) => {
            setFullName(event.target.value);
            if (errors.fullName) setErrors((prev) => ({ ...prev, fullName: undefined }));
          }}
        />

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
            onChange={(event) => {
              setEmail(event.target.value);
              if (errors.email) setErrors((prev) => ({ ...prev, email: undefined }));
            }}
          />

          <AuthInputField
            id="register-mobile"
            label="Mobile Number"
            icon="phone"
            type="tel"
            autoComplete="tel"
            placeholder="Enter mobile number"
            value={mobile}
            error={errors.mobile}
            onChange={(event) => {
              setMobile(event.target.value);
              if (errors.mobile) setErrors((prev) => ({ ...prev, mobile: undefined }));
            }}
          />
        </div>

        <div className="auth-row">
          <AuthInputField
            id="register-password"
            label="Password"
            icon="lock"
            isPassword
            autoComplete="new-password"
            placeholder="Create a password"
            value={password}
            error={errors.password}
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
            onChange={(event) => {
              setConfirmPassword(event.target.value);
              if (errors.confirmPassword) setErrors((prev) => ({ ...prev, confirmPassword: undefined }));
            }}
          />
        </div>

        <AuthInputField
          id="register-family-name"
          label="Family / Community Name"
          optionalTag="(Optional)"
          hint="Give your family space a name to keep everyone connected."
          icon="users"
          type="text"
          placeholder="E.g., Rao Family, Sen Community"
          value={familyName}
          onChange={(event) => setFamilyName(event.target.value)}
        />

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

        {statusMessage ? (
          <p className="auth-status" role="status">
            {statusMessage}
          </p>
        ) : null}

        <button className="button primary auth-submit" type="submit">
          Create Account
        </button>
      </form>
    </AuthLayout>
  );
}
