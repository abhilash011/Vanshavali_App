import { useState } from 'react';
import type { InputHTMLAttributes, ReactNode } from 'react';
import { ArtworkMasks, art, commitments, logo, staticLogo } from './ArtworkMasks';
import { Icon } from './Icons';
import type { IconName } from './Icons';

export type AppRoute = '/' | '/login' | '/register' | '/profile' | '/dashboard' | '/family-tree' | '/match-maker';

type AuthLayoutProps = {
  heroTitle: ReactNode;
  heroSubtitle: string;
  cardTitle: string;
  cardSubtitle: string;
  onNavigate: (route: AppRoute) => void;
  children: ReactNode;
} & ({
  mode: 'login' | 'register';
  switchPrompt: string;
  switchLabel: string;
  switchRoute: AppRoute;
} | { mode: 'profile' });

export function AuthLayout(props: AuthLayoutProps) {
  const { mode, heroTitle, heroSubtitle, cardTitle, cardSubtitle, onNavigate, children } = props;
  return (
    <div className="page auth-page" id="top">
      <ArtworkMasks />
      <img className="leaf-art leaf-left auth-leaf-left" src={art('leaf-branch')} alt="" />
      <img className="leaf-art leaf-right auth-leaf-right" src={art('leaf-vine')} alt="" />
      <img className="hero-landscape auth-landscape" src={art('landscape')} alt="" />

      <header className="site-header auth-header">
        <nav className="site-nav auth-nav" aria-label="Authentication navigation">
          <a
            className="brand"
            href="/"
            onClick={(event) => {
              event.preventDefault();
              onNavigate('/');
            }}
          >
            <picture>
              <source media="(prefers-reduced-motion: reduce)" srcSet={staticLogo} />
              <img src={logo} alt="" width="112" height="112" />
            </picture>
            <span>Vanshavali</span>
          </a>

          {mode !== 'profile' && <div className="nav-actions">
            <div className="auth-mode-tabs" role="tablist" aria-label="Authentication pages">
              <a
                className={`auth-mode-tab${mode === 'login' ? ' is-active' : ''}`}
                href="/login"
                role="tab"
                aria-selected={mode === 'login'}
                aria-current={mode === 'login' ? 'page' : undefined}
                onClick={(event) => {
                  event.preventDefault();
                  onNavigate('/login');
                }}
              >
                Sign In
              </a>
              <a
                className={`auth-mode-tab${mode === 'register' ? ' is-active' : ''}`}
                href="/register"
                role="tab"
                aria-selected={mode === 'register'}
                aria-current={mode === 'register' ? 'page' : undefined}
                onClick={(event) => {
                  event.preventDefault();
                  onNavigate('/register');
                }}
              >
                Register
              </a>
            </div>
          </div>}
        </nav>
      </header>

      <main className="auth-main">
        <div className="auth-shell">
          <section className="auth-hero" aria-labelledby="auth-hero-title">
            <div className="auth-hero-copy">
              <h1 id="auth-hero-title">{heroTitle}</h1>
              <p>{heroSubtitle}</p>
            </div>
            <div className="hero-art auth-tree-art">
              <img
                className="family-tree"
                src={art('family-tree')}
                alt="Portraits of three generations arranged on a golden-leaf family tree"
                width="1440"
                height="1075"
                fetchPriority="high"
              />
              <img className="family-portraits" src={art('family-tree')} alt="" width="1440" height="1075" />
            </div>
          </section>

          <section className="auth-card" aria-labelledby="auth-card-title">
            <div className="auth-card-header">
              <h2 id="auth-card-title">{cardTitle}</h2>
              <p>{cardSubtitle}</p>
            </div>

            {children}

            {props.mode !== 'profile' && <p className="auth-switch">
              {props.switchPrompt}{' '}
              <a
                href={props.switchRoute}
                onClick={(event) => {
                  event.preventDefault();
                  onNavigate(props.switchRoute);
                }}
              >
                {props.switchLabel}
              </a>
            </p>}

            <ul className="auth-trust-bar" aria-label="Privacy commitments">
              {commitments.map(({ icon, label }) => (
                <li key={label}>
                  <Icon name={icon} />
                  <span>{label}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </main>
    </div>
  );
}

type AuthInputFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> & {
  id: string;
  label: string;
  optionalTag?: string;
  hint?: string;
  icon: IconName;
  error?: string;
  isPassword?: boolean;
};

export function AuthInputField({
  id,
  label,
  optionalTag,
  hint,
  icon,
  error,
  isPassword = false,
  type = 'text',
  ...inputProps
}: AuthInputFieldProps) {
  const [visible, setVisible] = useState(false);
  const inputType = isPassword ? (visible ? 'text' : 'password') : type;
  const describedBy = [hint ? `${id}-hint` : '', error ? `${id}-error` : ''].filter(Boolean).join(' ') || undefined;

  return (
    <div className={`auth-field${error ? ' has-error' : ''}`}>
      <label htmlFor={id} className="auth-label">
        <span>{label}</span>
        {optionalTag ? <span className="auth-optional">{optionalTag}</span> : null}
      </label>
      <div className="auth-input-wrap">
        <span className="auth-input-icon" aria-hidden="true">
          <Icon name={icon} />
        </span>
        <input
          id={id}
          type={inputType}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          {...inputProps}
        />
        {isPassword ? (
          <button
            className="auth-visibility-btn"
            type="button"
            onClick={() => setVisible((prev) => !prev)}
            aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
            aria-pressed={visible}
          >
            <Icon name={visible ? 'eyeOff' : 'eye'} />
          </button>
        ) : null}
      </div>
      {hint ? (
        <p id={`${id}-hint`} className="auth-hint">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className="auth-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
