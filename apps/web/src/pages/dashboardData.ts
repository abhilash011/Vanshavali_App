import { AuthRequestError } from '../auth/webSession';

export type DashboardTree = {
  treeId: number;
  treeName: string;
  description: string | null;
  defaultRootMemberId: number | null;
  memberCount: number;
  memorialCount: number;
  canEdit?: boolean;
  canContribute?: boolean;
};

let cachedTrees: DashboardTree[] | null = null;

async function readDashboardResource(path: string, signal: AbortSignal): Promise<unknown> {
  const response = await fetch(path, { credentials: 'same-origin', cache: 'no-store', signal });
  if (!response.ok) throw new AuthRequestError(response.status);
  return response.json();
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isDashboardTree(value: unknown): value is DashboardTree {
  if (typeof value !== 'object' || value === null) return false;

  const tree = value as Partial<DashboardTree>;
  const validRoot =
    tree.defaultRootMemberId === undefined ||
    tree.defaultRootMemberId === null ||
    (isCount(tree.defaultRootMemberId) && tree.defaultRootMemberId > 0);
  return isCount(tree.treeId) && tree.treeId > 0 && typeof tree.treeName === 'string' &&
    (tree.description === null || typeof tree.description === 'string') &&
    validRoot && (tree.canContribute === undefined || typeof tree.canContribute === 'boolean') &&
    isCount(tree.memberCount) && isCount(tree.memorialCount) && tree.memorialCount <= tree.memberCount;
}

export function getCachedDashboardTrees(): DashboardTree[] | null {
  return cachedTrees;
}

export function invalidateDashboardTreesCache(): void {
  cachedTrees = null;
}

export async function getDashboardTrees(signal: AbortSignal): Promise<DashboardTree[]> {
  const trees = await readDashboardResource('/api/v1/family-trees', signal);
  if (!Array.isArray(trees) || !trees.every(isDashboardTree)) throw new Error('Invalid family tree response.');
  const normalized = trees.map((tree) => ({
    ...tree,
    defaultRootMemberId: tree.defaultRootMemberId ?? null,
  }));
  if (!signal.aborted) cachedTrees = normalized;
  return normalized;
}

export type GmailSenderDetails = {
  configured: boolean;
  senderEmail: string | null;
  senderName: string | null;
};

export async function getGmailSenderDetails(signal: AbortSignal): Promise<GmailSenderDetails> {
  const status = await readDashboardResource('/api/v1/admin/email-settings/gmail', signal) as Partial<GmailSenderDetails> | null;
  if (typeof status !== 'object' || status === null || typeof status.configured !== 'boolean') {
    throw new Error('Invalid Gmail sender status response.');
  }
  return {
    configured: status.configured,
    senderEmail: typeof status.senderEmail === 'string' ? status.senderEmail : null,
    senderName: typeof status.senderName === 'string' ? status.senderName : null,
  };
}

export async function getGmailSenderStatus(signal: AbortSignal): Promise<boolean> {
  const details = await getGmailSenderDetails(signal);
  return details.configured;
}

export async function saveGmailSenderSettings(input: {
  senderEmail: string;
  senderName: string;
  appPassword: string;
}): Promise<GmailSenderDetails> {
  const response = await fetch('/api/v1/admin/email-settings/gmail', {
    method: 'PUT',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json', 'X-Vanshavali-Web': '1' },
    body: JSON.stringify(input),
  });
  if (!response.ok) {
    let msg = `Could not save Gmail settings (${response.status}).`;
    try {
      const body = await response.json() as { title?: unknown; errors?: Record<string, string[]> };
      const firstErr = body?.errors ? Object.values(body.errors).flat()[0] : null;
      if (firstErr) msg = firstErr;
      else if (typeof body?.title === 'string' && body.title.trim()) msg = body.title;
    } catch {
      // ignore non-JSON
    }
    throw new Error(msg);
  }
  const saved = await response.json() as Partial<GmailSenderDetails>;
  return {
    configured: Boolean(saved.configured),
    senderEmail: typeof saved.senderEmail === 'string' ? saved.senderEmail : input.senderEmail,
    senderName: typeof saved.senderName === 'string' ? saved.senderName : input.senderName,
  };
}

export async function deleteGmailSenderSettings(): Promise<void> {
  const response = await fetch('/api/v1/admin/email-settings/gmail', {
    method: 'DELETE',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'X-Vanshavali-Web': '1' },
  });
  if (!response.ok && response.status !== 204) {
    throw new AuthRequestError(response.status);
  }
}

export async function sendTestGmailEmail(toEmail?: string): Promise<{ sent: boolean; message: string }> {
  const response = await fetch('/api/v1/admin/email-settings/gmail/test', {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json', 'X-Vanshavali-Web': '1' },
    body: JSON.stringify(toEmail?.trim() ? { toEmail: toEmail.trim() } : {}),
  });
  if (response.status === 401) throw new AuthRequestError(401);
  if (!response.ok) {
    let msg = `Test email request failed (${response.status}).`;
    try {
      const body = await response.json() as { title?: string };
      if (body?.title) msg = body.title;
    } catch {
      // ignore non-JSON
    }
    throw new Error(msg);
  }
  return response.json() as Promise<{ sent: boolean; message: string }>;
}
