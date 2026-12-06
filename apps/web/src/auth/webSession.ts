export type WebSession = {
  userId: number;
  username: string;
  role: string;
  linkedMemberId: number | null;
};

export class AuthRequestError extends Error {
  constructor(readonly status: number) {
    super('Authentication request failed.');
  }
}

async function readSession(response: Response): Promise<WebSession> {
  if (!response.ok) throw new AuthRequestError(response.status);

  const body: Partial<WebSession> | null = await response.json();
  if (
    !body || typeof body.userId !== 'number' || !Number.isSafeInteger(body.userId) || body.userId <= 0 ||
    typeof body.username !== 'string' || !body.username.trim() ||
    typeof body.role !== 'string' || !body.role.trim()
  ) {
    throw new Error('Invalid authentication response.');
  }

  const linkedMemberId =
    typeof body.linkedMemberId === 'number' && Number.isSafeInteger(body.linkedMemberId) && body.linkedMemberId > 0
      ? body.linkedMemberId
      : null;

  return { userId: body.userId, username: body.username, role: body.role, linkedMemberId };
}

export async function signIn(
  credentials: { usernameOrEmail: string; password: string; rememberMe: boolean },
  signal: AbortSignal,
): Promise<WebSession> {
  const response = await fetch('/api/v1/auth/web/login', {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json', 'X-Vanshavali-Web': '1' },
    body: JSON.stringify(credentials),
    signal,
  });

  return readSession(response);
}

export async function getSession(signal: AbortSignal): Promise<WebSession | null> {
  const response = await fetch('/api/v1/auth/session', {
    credentials: 'same-origin',
    cache: 'no-store',
    signal,
  });

  if (response.status === 401) return null;
  return readSession(response);
}

export async function signOut(): Promise<void> {
  const response = await fetch('/api/v1/auth/logout', {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'X-Vanshavali-Web': '1' },
  });

  if (response.status !== 204 && response.status !== 401) {
    throw new AuthRequestError(response.status);
  }
}
