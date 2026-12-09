import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { WebSession } from '../auth/webSession';
import { UserCornerIdentity } from '../components/UserCornerIdentity';
import { LanguageProvider } from '../i18n/translations';
import LoginPage from '../pages/LoginPage';
import ProfilePage from '../pages/ProfilePage';
import RegisterPage from '../pages/RegisterPage';

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('LoginPage validation & ReferNo lookup', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('validates required identifier and password before calling login API and handles Forgot password', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const user = userEvent.setup();

    render(
      <LanguageProvider>
        <LoginPage onNavigate={vi.fn()} onAuthenticated={vi.fn()} checkingSession={false} />
      </LanguageProvider>,
    );

    await user.click(screen.getByRole('button', { name: 'Sign In' }));

    expect(screen.getByText('Enter a valid username, email address, or ReferNo.')).toBeInTheDocument();
    expect(screen.getByText('Enter your password to continue.')).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Forgot password?' }));
    expect(screen.getByRole('status')).toHaveTextContent(
      'Password reset is unavailable. Contact your administrator for help accessing your account.',
    );
  });

  it('activates Pending ReferNo via /register navigation and authenticates Activated ReferNo login', async () => {
    const onNavigate = vi.fn();
    const onAuthenticated = vi.fn();
    const user = userEvent.setup();

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/api/v1/auth/invite/VSH-1001-PEND')) {
        return jsonResponse({ referNo: 'VSH-1001-PEND', status: 'Pending', memberName: 'Asha Rao', treeName: 'Rao Tree' });
      }
      if (url.endsWith('/api/v1/auth/invite/VSH-1001-ACTV')) {
        return jsonResponse({ referNo: 'VSH-1001-ACTV', status: 'Activated', memberName: 'Dev Rao', treeName: 'Rao Tree' });
      }
      if (url.endsWith('/api/v1/auth/web/login')) {
        return jsonResponse({ userId: 12, username: 'dev_rao', role: 'User', linkedMemberId: 44 });
      }
      return jsonResponse({}, 404);
    });

    render(
      <LanguageProvider>
        <LoginPage onNavigate={onNavigate} onAuthenticated={onAuthenticated} checkingSession={false} />
      </LanguageProvider>,
    );

    const referInput = screen.getByLabelText(/Have a Reference No/i);
    await user.type(referInput, 'VSH-1001-PEND');
    await user.click(screen.getByRole('button', { name: 'Use ReferNo' }));

    await waitFor(() => {
      expect(onNavigate).toHaveBeenCalledWith('/register?referno=VSH-1001-PEND');
    });

    await user.clear(referInput);
    await user.type(referInput, 'VSH-1001-ACTV');
    await user.click(screen.getByRole('button', { name: 'Use ReferNo' }));

    await waitFor(() => {
      expect(screen.getByLabelText(/Username, email, or ReferNo/i)).toHaveValue('VSH-1001-ACTV');
    });

    await user.type(screen.getByLabelText('Password', { selector: 'input' }), 'SecurePass123!');
    await user.click(screen.getByRole('button', { name: 'Sign In' }));

    await waitFor(() => {
      expect(onAuthenticated).toHaveBeenCalledWith({
        userId: 12,
        username: 'dev_rao',
        role: 'User',
        linkedMemberId: 44,
      });
    });

    const loginCall = fetchSpy.mock.calls.find(([url]) => String(url).endsWith('/api/v1/auth/web/login'));
    expect(loginCall).toBeDefined();
  });
});

describe('RegisterPage client validation & invite registration', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.history.replaceState({}, '', '/register');
  });

  it('shows field validation errors for invalid inputs without calling API', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const user = userEvent.setup();

    render(<RegisterPage onNavigate={vi.fn()} />);

    // Terms defaults to true; uncheck to exercise the terms-acceptance validation rule
    await user.click(screen.getByRole('checkbox', { name: /Terms of Service/i }));
    await user.click(screen.getByRole('button', { name: /Create Account/i }));

    expect(screen.getByText('Enter your full name.')).toBeInTheDocument();
    expect(screen.getByText(/Username must be at least 3 characters/)).toBeInTheDocument();
    expect(screen.getByText('Enter a valid email address.')).toBeInTheDocument();
    expect(screen.getByText('Use at least 12 characters for your account password.')).toBeInTheDocument();
    expect(screen.getByText('Passwords must match.')).toBeInTheDocument();
    expect(screen.getByText('Please accept the Terms of Service and Privacy Policy.')).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('submits valid registration and displays created account confirmation', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/api/v1/auth/register')) {
        return jsonResponse(
          {
            userId: 77,
            username: 'ananya.rao',
            email: 'ananya@example.com',
            fullName: 'Ananya Rao',
            role: 'User',
            linkedMemberId: null,
          },
          201,
        );
      }
      return jsonResponse({}, 404);
    });

    const user = userEvent.setup();
    render(<RegisterPage onNavigate={vi.fn()} />);

    await user.type(screen.getByLabelText(/Full Name/i), 'Ananya Rao');
    await user.clear(screen.getByLabelText(/^Username/i));
    await user.type(screen.getByLabelText(/^Username/i), 'ananya.rao');
    await user.type(screen.getByLabelText(/Email Address/i), 'ananya@example.com');
    await user.type(screen.getByLabelText(/^Password$/i, { selector: 'input' }), 'VeryStrongPass123!');
    await user.type(screen.getByLabelText(/Confirm Password/i, { selector: 'input' }), 'VeryStrongPass123!');
    await user.click(screen.getByRole('button', { name: /Create Account/i }));

    await waitFor(() => {
      expect(screen.getByText(/Account Created/i)).toBeInTheDocument();
    });

    const registerCall = fetchSpy.mock.calls.find(([url]) => String(url).endsWith('/api/v1/auth/register'));
    expect(registerCall).toBeDefined();
  });
});

describe('ProfilePage password, post-signup claim-invite, and self-deactivation validations', () => {
  const baseSession: WebSession = {
    userId: 5,
    username: 'kiran',
    role: 'User',
    linkedMemberId: null,
  };

  const unlinkedProfile: {
    userId: number;
    username: string;
    email: string;
    fullName: string;
    role: string;
    hasPhoto: boolean;
    nickname: string | null;
    city: string | null;
    bio: string | null;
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
    places: unknown[];
  } = {
    userId: 5,
    username: 'kiran',
    email: 'kiran@example.com',
    fullName: 'Kiran Deshmukh',
    role: 'User',
    hasPhoto: false,
    nickname: null,
    city: 'Pune',
    bio: null,
    linkedMemberId: null,
    linkedTreeId: null,
    linkedTreeName: null,
    referNo: null,
    gender: 'male',
    dob: null,
    bloodGroup: null,
    occupation: null,
    birthplace: null,
    phone: null,
    notes: null,
    places: [],
  };

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('validates password policy, claims invite via ReferNo, and enforces deactivation confirmation', async () => {
    const onSignedOut = vi.fn();
    let currentProfile = { ...unlinkedProfile };

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = init?.method ?? 'GET';

      if (url === '/api/v1/profile' && method === 'GET') {
        return jsonResponse(currentProfile);
      }
      if (url === '/api/v1/profile/password' && method === 'PUT') {
        return jsonResponse({ message: 'Your password has been updated.' });
      }
      if (url === '/api/v1/profile/claim-invite' && method === 'POST') {
        currentProfile = {
          ...currentProfile,
          linkedMemberId: 88,
          linkedTreeId: 3,
          linkedTreeName: 'Deshmukh Lineage',
          referNo: 'VSH-8800-LINK',
        };
        return jsonResponse(currentProfile);
      }
      if (url === '/api/v1/profile' && method === 'DELETE') {
        return new Response(null, { status: 204 });
      }
      if (url.startsWith('/api/v1/notifications')) {
        return jsonResponse({ unreadCount: 0, items: [] });
      }
      return jsonResponse({}, 404);
    });

    const user = userEvent.setup();
    render(
      <LanguageProvider>
        <ProfilePage session={baseSession} onNavigate={vi.fn()} onSignedOut={onSignedOut} />
      </LanguageProvider>,
    );

    await waitFor(() => {
      expect(screen.getByDisplayValue('Kiran Deshmukh')).toBeInTheDocument();
    });

    // 1. Password length & mismatch validation
    const updatePwButton = screen.getByRole('button', { name: 'Update password' });
    const pwForm = updatePwButton.closest('form')!;
    const currentPwInput = pwForm.querySelectorAll('input[type="password"]')[0] as HTMLInputElement;
    const newPwInput = pwForm.querySelectorAll('input[type="password"]')[1] as HTMLInputElement;
    const confirmPwInput = pwForm.querySelectorAll('input[type="password"]')[2] as HTMLInputElement;

    await user.type(currentPwInput, 'OldPassword123!');
    await user.type(newPwInput, 'short');
    await user.type(confirmPwInput, 'short');
    fireEvent.submit(pwForm);
    expect(screen.getByText('New password must be between 12 and 128 characters.')).toBeInTheDocument();

    await user.clear(newPwInput);
    await user.clear(confirmPwInput);
    await user.type(newPwInput, 'BrandNewPassword123!');
    await user.type(confirmPwInput, 'MismatchPassword123!');
    fireEvent.submit(pwForm);
    expect(screen.getByText('New password and confirmation do not match.')).toBeInTheDocument();

    await user.clear(confirmPwInput);
    await user.type(confirmPwInput, 'BrandNewPassword123!');
    fireEvent.submit(pwForm);
    await waitFor(() => {
      expect(screen.getByText('Your password has been updated.')).toBeInTheDocument();
    });

    // 2. Claim-invite via ReferNo on unlinked profile
    expect(screen.getByText(/Claim your family tree profile/i)).toBeInTheDocument();
    const claimInput = screen.getByPlaceholderText('e.g., VSH-4005-8F2K');
    await user.type(claimInput, 'bad');
    fireEvent.submit(claimInput.closest('form')!);
    expect(screen.getByText('Enter a valid Reference No (e.g., VSH-4005-8F2K).')).toBeInTheDocument();

    await user.clear(claimInput);
    await user.type(claimInput, 'vsh-8800-link');
    await user.click(screen.getByRole('button', { name: 'Link Tree Profile' }));
    await waitFor(() => {
      expect(screen.queryByText(/Claim your family tree profile/i)).not.toBeInTheDocument();
    });
    expect(screen.getByText(/Saved Locations \(0\)/i)).toBeInTheDocument();

    // 3. Deactivate account requires checkbox before calling DELETE /api/v1/profile
    const deactivateBtn = screen.getByRole('button', { name: 'Deactivate Account' });
    const deactivateForm = deactivateBtn.closest('form')!;
    const deactivatePwInput = deactivateForm.querySelector('input[type="password"]') as HTMLInputElement;
    await user.type(deactivatePwInput, 'BrandNewPassword123!');
    fireEvent.submit(deactivateForm);
    expect(screen.getByText('Check the confirmation box before deactivating.')).toBeInTheDocument();
    expect(fetchSpy.mock.calls.some(([url, init]) => String(url) === '/api/v1/profile' && init?.method === 'DELETE')).toBe(
      false,
    );

    await user.click(screen.getByRole('checkbox', { name: /I confirm I want to deactivate/i }));
    await user.click(deactivateBtn);
    await waitFor(() => {
      expect(onSignedOut).toHaveBeenCalledTimes(1);
    });
  }, 15000);
});

describe('UserCornerIdentity notification bell & language selector', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('fetches notifications, opens popover, marks all read, and changes app language', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.startsWith('/api/v1/notifications/read-all') && init?.method === 'POST') {
        return jsonResponse({ markedCount: 1 });
      }
      if (url.startsWith('/api/v1/notifications')) {
        return jsonResponse({
          unreadCount: 1,
          items: [
            {
              notificationId: 9,
              kind: 'MemberApproved',
              title: 'Profile validated',
              body: 'Meera validated your lineage node.',
              relatedTreeId: 2,
              relatedMemberId: 10,
              isRead: false,
              createdAtUtc: '2026-12-01T10:00:00Z',
            },
          ],
        });
      }
      return jsonResponse({}, 404);
    });

    const user = userEvent.setup();
    render(
      <LanguageProvider>
        <UserCornerIdentity
          session={{ userId: 5, username: 'kiran', role: 'User', linkedMemberId: 10 }}
          onNavigate={vi.fn()}
        />
      </LanguageProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('1')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'Notifications' }));
    expect(screen.getByText('Profile validated')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Mark all read' }));
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        '/api/v1/notifications/read-all',
        expect.objectContaining({ method: 'POST' }),
      );
    });

    expect(screen.queryByRole('combobox', { name: 'Language' })).not.toBeInTheDocument();
    expect(screen.queryByText('kiran')).not.toBeInTheDocument();

    const avatarTrigger = screen.getByRole('button', { name: /kiran account menu/i });
    expect(avatarTrigger.querySelector('.dashboard-avatar')).toBeInTheDocument();
    expect(avatarTrigger.querySelector('.dashboard-avatar-arrow')).toBeInTheDocument();

    await user.click(avatarTrigger);
    expect(screen.getByText('kiran')).toBeInTheDocument();
    expect(screen.getByText('User')).toBeInTheDocument();

    const langSelect = screen.getByRole('combobox', { name: 'Language' });
    await user.selectOptions(langSelect, 'hi');
    expect(localStorage.getItem('vanshavali.lang')).toBe('hi');
  });
});
