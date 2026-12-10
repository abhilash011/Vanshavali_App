import { DEFAULT_SERVER_URL } from '../config/env';
import type {
  DashboardTree,
  DeletedMemberItem,
  FamilyMember,
  MemberApprovalInfo,
  MemberAttachmentInfo,
  MemberInvitationInfo,
  MemberLocationInfo,
  MemberPlaceInfo,
  MobileSession,
  NotificationItem,
  TreeMemorialItem,
  TreeSearchHit,
  UserProfile,
} from '../types/models';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

let activeServerUrl = DEFAULT_SERVER_URL;
let activeToken: string | null = null;
let onUnauthorizedHandler: (() => void) | null = null;

export function configureApiClient(opts: {
  serverUrl?: string;
  token?: string | null;
  onUnauthorized?: () => void;
}) {
  if (opts.serverUrl !== undefined) activeServerUrl = opts.serverUrl.replace(/\/+$/, '') || DEFAULT_SERVER_URL;
  if (opts.token !== undefined) activeToken = opts.token;
  if (opts.onUnauthorized !== undefined) onUnauthorizedHandler = opts.onUnauthorized;
}

export function getApiBaseUrl(): string {
  return activeServerUrl;
}

export function getAuthHeaders(): Record<string, string> {
  return activeToken ? { Authorization: `Bearer ${activeToken}` } : {};
}

export function resolveServerMediaUrl(url: string | null | undefined): string {
  const raw = (url ?? '').trim();
  if (!raw) return '';
  if (raw.startsWith('data:') || raw.startsWith('file:') || raw.startsWith('http://') || raw.startsWith('https://')) {
    return raw;
  }
  return raw.startsWith('/') ? `${activeServerUrl}${raw}` : `${activeServerUrl}/${raw}`;
}

async function parseError(res: Response): Promise<string> {
  try {
    const text = await res.text();
    if (!text) return `Request failed (${res.status}).`;
    const body = JSON.parse(text) as { title?: unknown; message?: unknown; detail?: unknown; errors?: unknown };
    if (typeof body.title === 'string' && body.title.trim()) return body.title;
    if (typeof body.message === 'string' && body.message.trim()) return body.message;
    if (typeof body.detail === 'string' && body.detail.trim()) return body.detail;
    if (body.errors && typeof body.errors === 'object') {
      const first = Object.values(body.errors).flat()[0];
      if (typeof first === 'string') return first;
    }
  } catch {
    // ignore parse failure
  }
  return `Request failed (${res.status}).`;
}

async function apiFetch<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: unknown;
    isFormData?: boolean;
    skipAuthError?: boolean;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...getAuthHeaders(),
  };

  let rawBody: BodyInit | undefined;
  if (options.isFormData && options.body instanceof FormData) {
    rawBody = options.body;
  } else if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    rawBody = JSON.stringify(options.body);
  }

  const res = await fetch(`${activeServerUrl}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: rawBody,
  });

  if (res.status === 401) {
    if (!options.skipAuthError && onUnauthorizedHandler) {
      onUnauthorizedHandler();
    }
    throw new ApiError(401, await parseError(res));
  }

  if (!res.ok) {
    throw new ApiError(res.status, await parseError(res));
  }

  if (res.status === 204) return undefined as T;
  const text = await res.text();
  if (!text) return undefined as T;
  return JSON.parse(text) as T;
}

// ── Authentication & Invitations ──────────────────────────────────────────────

export async function loginMobile(usernameOrEmail: string, password: string): Promise<MobileSession> {
  const res = await apiFetch<{
    accessToken: string;
    user: { userId: number; username: string; fullName: string; role: string; linkedMemberId: number | null };
  }>('/api/v1/auth/login', {
    method: 'POST',
    body: { usernameOrEmail, password },
    skipAuthError: true,
  });
  return {
    accessToken: res.accessToken,
    userId: res.user.userId,
    username: res.user.username,
    fullName: res.user.fullName,
    role: res.user.role,
    linkedMemberId: res.user.linkedMemberId,
  };
}

export async function logoutMobile(): Promise<void> {
  await apiFetch<void>('/api/v1/auth/logout', { method: 'POST', skipAuthError: true }).catch(() => undefined);
}

export async function lookupInviteByCode(code: string) {
  return apiFetch<{
    referNo: string;
    status: string;
    memberId: number;
    memberName: string;
    treeId: number;
    treeName: string;
    email?: string | null;
    gender?: string | null;
    dob?: string | null;
    bloodGroup?: string | null;
    occupation?: string | null;
    birthplace?: string | null;
    city?: string | null;
    notes?: string | null;
  }>(`/api/v1/auth/invite/${encodeURIComponent(code.trim().toUpperCase())}`, { skipAuthError: true });
}

export async function registerAccount(payload: {
  username: string;
  email: string;
  fullName: string;
  password: string;
  phone?: string | null;
  referNo?: string | null;
  gender?: string | null;
  dob?: string | null;
  bloodGroup?: string | null;
  occupation?: string | null;
  birthplace?: string | null;
  city?: string | null;
  notes?: string | null;
}) {
  return apiFetch<{
    success: boolean;
    message: string;
    userId: number | null;
    username: string;
    role: string;
    emailSent: boolean;
    emailStatusMessage?: string;
    invitation?: { referNo?: string };
  }>('/api/v1/auth/register', { method: 'POST', body: payload, skipAuthError: true });
}

// ── Profile & Notifications ───────────────────────────────────────────────────

export const getProfile = () => apiFetch<UserProfile>('/api/v1/profile');

export const updateProfile = (payload: {
  fullName: string;
  email: string;
  nickname: string | null;
  city: string | null;
  bio: string | null;
  gender: string | null;
  dob: string | null;
  bloodGroup: string | null;
  occupation: string | null;
  birthplace: string | null;
  phone: string | null;
  notes: string | null;
  places: Array<{ placeLabel: string; latitude: number; longitude: number; notes: string | null }>;
}) => apiFetch<UserProfile>('/api/v1/profile', { method: 'PUT', body: payload });

export const changePassword = (currentPassword: string, newPassword: string, confirmPassword: string) =>
  apiFetch<{ message: string }>('/api/v1/profile/password', {
    method: 'PUT',
    body: { currentPassword, newPassword, confirmPassword },
  });

export const claimProfileInvite = (referNo: string) =>
  apiFetch<UserProfile>('/api/v1/profile/claim-invite', {
    method: 'POST',
    body: { referNo },
  });

export const deactivateAccount = (currentPassword: string) =>
  apiFetch<void>('/api/v1/profile', {
    method: 'DELETE',
    body: { currentPassword },
  });

export const deleteProfilePhoto = () => apiFetch<void>('/api/v1/profile/photo', { method: 'DELETE' });

export async function uploadProfilePhotoFile(uri: string, fileName: string, mimeType: string): Promise<void> {
  const form = new FormData();
  form.append('photo', { uri, name: fileName, type: mimeType } as unknown as Blob);
  await apiFetch<void>('/api/v1/profile/photo', { method: 'PUT', body: form, isFormData: true });
}

export async function getNotifications(): Promise<{ unreadCount: number; items: NotificationItem[] }> {
  const raw = await apiFetch<{ unreadCount?: number; items?: NotificationItem[] } | NotificationItem[]>(
    '/api/v1/notifications',
  );
  if (Array.isArray(raw)) {
    return { unreadCount: raw.filter((n) => !n.isRead).length, items: raw };
  }
  return {
    unreadCount: raw.unreadCount ?? 0,
    items: Array.isArray(raw.items) ? raw.items : [],
  };
}

export const markNotificationRead = (notificationId: number) =>
  apiFetch<void>(`/api/v1/notifications/${notificationId}/read`, { method: 'POST' });

export const markAllNotificationsRead = () =>
  apiFetch<void>('/api/v1/notifications/read-all', { method: 'POST' });

// ── Family Trees & Members ────────────────────────────────────────────────────

export const listTrees = () => apiFetch<DashboardTree[]>('/api/v1/family-trees');

export const createTree = (treeName: string, description: string | null) =>
  apiFetch<{ data?: { treeId?: number } }>('/api/v1/family-trees', {
    method: 'POST',
    body: { treeName, description, isPublic: false },
  });

export const updateTree = (
  treeId: number,
  treeName: string,
  description: string | null,
  defaultRootMemberId?: number | null,
) =>
  apiFetch<unknown>(`/api/v1/family-trees/${treeId}`, {
    method: 'PUT',
    body: { treeName, description, defaultRootMemberId, isPublic: false },
  });

export const deleteTree = (treeId: number, force = false) =>
  apiFetch<unknown>(`/api/v1/family-trees/${treeId}?force=${force ? 'true' : 'false'}`, { method: 'DELETE' });

export const updateTreeCommunityLinks = (
  treeId: number,
  payload: { whatsappGroupUrl: string | null; telegramGroupUrl: string | null },
) =>
  apiFetch<{ treeId: number; whatsappGroupUrl: string | null; telegramGroupUrl: string | null }>(
    `/api/v1/family-trees/${treeId}/community-links`,
    { method: 'PUT', body: payload },
  );

function normalizeMembers(raw: unknown): FamilyMember[] {
  const arr = Array.isArray(raw)
    ? raw
    : (raw && typeof raw === 'object' && Array.isArray((raw as { data?: unknown }).data)
        ? (raw as { data: unknown[] }).data
        : []);
  return arr.map((item) => {
    const m = item as Record<string, unknown>;
    return {
      id: String(m.id ?? ''),
      name: String(m.name ?? 'Unnamed Member'),
      gender: (m.gender === 'female' || m.gender === 'other' ? m.gender : 'male'),
      status: m.status === 'Deceased' ? 'Deceased' : 'Living',
      dob: m.dob ? String(m.dob).slice(0, 10) : '',
      dod: m.dod ? String(m.dod).slice(0, 10) : '',
      passingPlace: m.passingPlace ? String(m.passingPlace) : undefined,
      restingPlace: m.restingPlace ? String(m.restingPlace) : undefined,
      causeOfDeath: m.causeOfDeath ? String(m.causeOfDeath) : undefined,
      tribute: m.tribute ? String(m.tribute) : undefined,
      fid: m.fid ? String(m.fid) : null,
      mid: m.mid ? String(m.mid) : null,
      pids: Array.isArray(m.pids) ? m.pids.map(String) : [],
      partnerships: Array.isArray(m.partnerships) ? (m.partnerships as FamilyMember['partnerships']) : [],
      occupation: m.occupation ? String(m.occupation) : '',
      bloodGroup: m.bloodGroup ? String(m.bloodGroup) : '',
      birthplace: m.birthplace ? String(m.birthplace) : '',
      city: m.city ? String(m.city) : '',
      phone: m.phone ? String(m.phone) : '',
      email: m.email ? String(m.email) : '',
      img: resolveServerMediaUrl(m.img ? String(m.img) : ''),
      notes: m.notes ? String(m.notes) : '',
    };
  });
}

export async function listTreeMembers(treeId: number): Promise<FamilyMember[]> {
  const raw = await apiFetch<unknown>(`/api/v1/family-trees/${treeId}/members`);
  return normalizeMembers(raw);
}

export async function getTreeMetadata(treeId: number): Promise<{
  invitations: MemberInvitationInfo[];
  locations: MemberLocationInfo[];
  places: MemberPlaceInfo[];
  createdMemberIds: number[];
  approvals: MemberApprovalInfo[];
}> {
  const raw = await apiFetch<{
    invitations?: MemberInvitationInfo[];
    locations?: MemberLocationInfo[];
    places?: MemberPlaceInfo[];
    createdMemberIds?: number[];
    approvals?: MemberApprovalInfo[];
  }>(`/api/v1/family-trees/${treeId}/members-metadata`);
  return {
    invitations: raw.invitations ?? [],
    locations: raw.locations ?? [],
    places: raw.places ?? [],
    createdMemberIds: raw.createdMemberIds ?? [],
    approvals: raw.approvals ?? [],
  };
}

export const createMember = (treeId: number, member: Partial<FamilyMember>) =>
  apiFetch<{ data?: { id?: string } }>(`/api/v1/family-trees/${treeId}/members`, {
    method: 'POST',
    body: member,
  });

export const updateMember = (treeId: number, memberId: string, member: Partial<FamilyMember>) =>
  apiFetch<unknown>(`/api/v1/family-trees/${treeId}/members/${memberId}`, {
    method: 'PUT',
    body: member,
  });

export const deleteMember = (treeId: number, memberId: string, permanent = false) =>
  apiFetch<unknown>(`/api/v1/family-trees/${treeId}/members/${memberId}?permanent=${permanent ? 'true' : 'false'}`, {
    method: 'DELETE',
  });

export const restoreMember = (treeId: number, memberId: string) =>
  apiFetch<unknown>(`/api/v1/family-trees/${treeId}/members/${memberId}/restore`, { method: 'POST' });

export async function listDeletedMembers(treeId: number): Promise<DeletedMemberItem[]> {
  const raw = await apiFetch<unknown>(`/api/v1/family-trees/${treeId}/members/deleted`);
  const arr = Array.isArray(raw) ? raw : [];
  return arr.map((item) => {
    const obj = item as Record<string, unknown>;
    return {
      ...normalizeMembers([obj])[0],
      deletedAtUtc: String(obj.deletedAtUtc ?? ''),
      deletedByUserId: typeof obj.deletedByUserId === 'number' ? obj.deletedByUserId : null,
    };
  });
}

export const saveMemberInvite = (
  treeId: number,
  memberId: string,
  payload: { profileScope: 'Self' | 'Behalf'; email?: string; referNo?: string },
) =>
  apiFetch<MemberInvitationInfo & { emailSent?: boolean; emailStatusMessage?: string }>(
    `/api/v1/family-trees/${treeId}/members/${memberId}/invite`,
    { method: 'POST', body: payload },
  );

export const saveMemberPlaces = (
  treeId: number,
  memberId: string,
  places: Array<{ placeLabel: string; latitude: number; longitude: number; notes: string | null }>,
) =>
  apiFetch<MemberPlaceInfo[]>(`/api/v1/family-trees/${treeId}/members/${memberId}/places`, {
    method: 'PUT',
    body: { places },
  });

export const uploadMemberPhotoDataUrl = (treeId: number, memberId: string, dataUrl: string) =>
  apiFetch<{ photoUrl: string }>(`/api/v1/family-trees/${treeId}/members/${memberId}/photo`, {
    method: 'PUT',
    body: { dataUrl },
  });

export const approveMember = (treeId: number, memberId: string, validationNote?: string) =>
  apiFetch<MemberApprovalInfo>(`/api/v1/family-trees/${treeId}/members/${memberId}/approve`, {
    method: 'POST',
    body: { validationNote },
  });

export const revokeMemberApproval = (treeId: number, memberId: string) =>
  apiFetch<unknown>(`/api/v1/family-trees/${treeId}/members/${memberId}/approve`, { method: 'DELETE' });

export const setDefaultTreeRoot = (treeId: number, memberId: string) =>
  apiFetch<DashboardTree>(`/api/v1/family-trees/${treeId}/default-root/${encodeURIComponent(memberId)}`, {
    method: 'PUT',
  });

export const sendMemberInviteEmail = (
  treeId: number,
  memberId: string,
  payload?: { email?: string | null; referNo?: string | null },
) =>
  apiFetch<MemberInvitationInfo & { emailSent?: boolean; emailStatusMessage?: string }>(
    `/api/v1/family-trees/${treeId}/members/${encodeURIComponent(memberId)}/invite/send-email`,
    { method: 'POST', body: payload ?? {} },
  );

export async function getTreeMemorials(treeId: number): Promise<TreeMemorialItem[]> {
  const raw = await apiFetch<unknown[]>(`/api/v1/family-trees/${treeId}/memorials`);
  return (Array.isArray(raw) ? raw : []).map((item) => {
    const r = item as Record<string, unknown>;
    return {
      id: String(r.id ?? ''),
      name: String(r.name ?? 'Memorial Member'),
      gender: r.gender === 'female' || r.gender === 'other' ? r.gender : 'male',
      dob: r.dob ? String(r.dob).slice(0, 10) : '',
      dod: r.dod ? String(r.dod).slice(0, 10) : '',
      passingPlace: r.passingPlace ? String(r.passingPlace) : '',
      restingPlace: r.restingPlace ? String(r.restingPlace) : '',
      causeOfDeath: r.causeOfDeath ? String(r.causeOfDeath) : '',
      tribute: r.tribute ? String(r.tribute) : '',
      img: resolveServerMediaUrl(r.img ? String(r.img) : ''),
    };
  });
}

export function getAttachmentUrl(treeId: number, memberId: string, attachmentId: number): string {
  return `${activeServerUrl}/api/v1/family-trees/${treeId}/members/${encodeURIComponent(memberId)}/attachments/${attachmentId}`;
}

export const listAttachments = (treeId: number, memberId: string) =>
  apiFetch<MemberAttachmentInfo[]>(`/api/v1/family-trees/${treeId}/members/${memberId}/attachments`);

export async function uploadMemberAttachment(
  treeId: number,
  memberId: string,
  file: { uri: string; name: string; mimeType: string; title?: string; category?: string },
): Promise<MemberAttachmentInfo> {
  const form = new FormData();
  form.append('file', { uri: file.uri, name: file.name, type: file.mimeType } as unknown as Blob);
  if (file.title) form.append('title', file.title);
  if (file.category) form.append('category', file.category);
  return apiFetch<MemberAttachmentInfo>(`/api/v1/family-trees/${treeId}/members/${memberId}/attachments`, {
    method: 'POST',
    body: form,
    isFormData: true,
  });
}

export const deleteMemberAttachment = (treeId: number, memberId: string, attachmentId: number) =>
  apiFetch<void>(`/api/v1/family-trees/${treeId}/members/${memberId}/attachments/${attachmentId}`, {
    method: 'DELETE',
  });

export const importMembers = (treeId: number, members: Record<string, unknown>[]) =>
  apiFetch<unknown>(`/api/v1/family-trees/${treeId}/members/import`, { method: 'POST', body: members });

export async function searchTreeMembers(treeId: number, q: string): Promise<TreeSearchHit[]> {
  const raw = await apiFetch<unknown[]>(`/api/v1/family-trees/${treeId}/members/search?q=${encodeURIComponent(q)}`);
  return raw.map((r) => {
    const obj = r as Record<string, unknown>;
    return {
      treeId,
      treeName: '',
      memberId: String(obj.id ?? obj.memberId ?? ''),
      name: String(obj.name ?? ''),
      city: obj.city ? String(obj.city) : '',
      occupation: obj.occupation ? String(obj.occupation) : '',
      status: obj.status === 'Deceased' ? 'Deceased' : 'Living',
      dob: obj.dob ? String(obj.dob) : '',
      dod: obj.dod ? String(obj.dod) : '',
    };
  });
}
