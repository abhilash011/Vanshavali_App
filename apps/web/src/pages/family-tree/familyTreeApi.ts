import { AuthRequestError } from '../../auth/webSession';
import type { DashboardTree } from '../dashboardData';
import { invalidateDashboardTreesCache } from '../dashboardData';
import type { FamilyMember, Gender, LifeStatus, MemberPartnership, PartnershipType } from './types';

export type TreeSearchHit = {
  id: string;
  name: string;
  gender: Gender;
  status: LifeStatus;
  city: string;
  occupation: string;
};

export type TreeMemorialItem = {
  id: string;
  name: string;
  gender: Gender;
  dob: string;
  dod: string;
  passingPlace: string;
  restingPlace: string;
  causeOfDeath: string;
  tribute: string;
  img: string;
};

export type DeletedTreeMember = {
  id: string;
  name: string;
  gender: Gender;
  status: LifeStatus;
  dob: string;
  dod: string;
  city: string;
  occupation: string;
  deletedAtUtc: string;
};

export type TreeMutationInput = {
  treeName: string;
  description?: string | null;
  defaultRootMemberId?: number | null;
  isPublic?: boolean;
};

export type ProfileScope = 'Self' | 'Behalf';

export type MemberInvitationInfo = {
  memberId: number;
  referNo: string;
  profileScope: ProfileScope;
  email: string;
  status: 'Pending' | 'Validated';
  createdAtUtc: string;
  validatedAtUtc: string | null;
  emailSent?: boolean;
  emailStatusMessage?: string | null;
};

export type MemberLocationInfo = {
  memberId: number;
  currentLat: number | null;
  currentLng: number | null;
  currentLabel: string | null;
  residenceLat: number | null;
  residenceLng: number | null;
  residenceLabel: string | null;
  updatedAtUtc?: string;
};

export type MemberPlaceInfo = {
  placeId?: number;
  memberId?: number;
  placeLabel: string;
  latitude: number;
  longitude: number;
  notes?: string | null;
  updatedAtUtc?: string;
};

export type MemberApprovalInfo = {
  approvalId: number;
  memberId: number;
  approvedByUserId: number;
  approverUsername: string;
  approverName: string;
  validationNote: string | null;
  approvedAtUtc: string;
};

export type MemberAttachmentItem = {
  attachmentId: number;
  memberId: number;
  title: string;
  category: 'Photo' | 'Document' | 'Certificate' | 'Story';
  fileName: string;
  contentType: string;
  sizeBytes: number;
  notes: string | null;
  uploadedByUserId: number | null;
  createdAtUtc: string;
};

export type TreeMemberMetadata = {
  invitationsByMemberId: Record<string, MemberInvitationInfo>;
  locationsByMemberId: Record<string, MemberLocationInfo>;
  placesByMemberId: Record<string, MemberPlaceInfo[]>;
  createdMemberIds: string[];
  approvalsByMemberId: Record<string, MemberApprovalInfo[]>;
};

const treeMembersCache = new Map<number, FamilyMember[]>();

export function getCachedTreeMembers(treeId: number): FamilyMember[] | null {
  return treeMembersCache.get(treeId) ?? null;
}

export function setCachedTreeMembers(treeId: number, members: FamilyMember[]): void {
  treeMembersCache.set(treeId, members);
}

export function invalidateTreeMembersCache(treeId?: number): void {
  if (treeId === undefined) treeMembersCache.clear();
  else treeMembersCache.delete(treeId);
}

function asString(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
}

function asNullableId(value: unknown): string | null {
  const s = asString(value).trim();
  return s ? s : null;
}

function asGender(value: unknown): Gender {
  const normalized = asString(value).trim().toLowerCase();
  if (normalized === 'female') return 'female';
  if (normalized === 'other') return 'other';
  return 'male';
}

function asStatus(value: unknown, dod: string): LifeStatus {
  const normalized = asString(value).trim().toLowerCase();
  if (normalized === 'deceased' || dod.trim() !== '') return 'Deceased';
  return 'Living';
}

function asPartnershipType(value: unknown): PartnershipType {
  const normalized = asString(value).trim();
  if (normalized === 'Partner' || normalized === 'Divorced' || normalized === 'Widowed') return normalized;
  return 'Married';
}

export function normalizeMember(raw: unknown): FamilyMember | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const id = asString(r.id ?? r.memberId).trim();
  const name = asString(r.name).trim();
  if (!id || !name) return null;

  const dod = asString(r.dod).slice(0, 10);
  const rawPids = Array.isArray(r.pids) ? r.pids : [];
  const pids = rawPids.map((pid) => asString(pid).trim()).filter(Boolean);
  const rawPartnerships = Array.isArray(r.partnerships) ? r.partnerships : [];
  const partnerships: MemberPartnership[] = rawPartnerships
    .map((item): MemberPartnership | null => {
      if (typeof item !== 'object' || item === null) return null;
      const p = item as Record<string, unknown>;
      const partnerId = asString(p.partnerId).trim();
      if (!partnerId) return null;
      const relationshipType = asPartnershipType(p.relationshipType);
      return {
        partnerId,
        relationshipType,
        startDate: asString(p.startDate).slice(0, 10),
        endDate: asString(p.endDate).slice(0, 10),
        isCurrent: typeof p.isCurrent === 'boolean'
          ? p.isCurrent
          : relationshipType === 'Married' || relationshipType === 'Partner',
      };
    })
    .filter((p): p is MemberPartnership => p !== null);

  return {
    id,
    name,
    gender: asGender(r.gender),
    status: asStatus(r.status, dod),
    dob: asString(r.dob).slice(0, 10),
    dod,
    passingPlace: asString(r.passingPlace),
    restingPlace: asString(r.restingPlace),
    causeOfDeath: asString(r.causeOfDeath),
    tribute: asString(r.tribute),
    fid: asNullableId(r.fid),
    mid: asNullableId(r.mid),
    pids,
    partnerships,
    occupation: asString(r.occupation),
    bloodGroup: asString(r.bloodGroup),
    birthplace: asString(r.birthplace),
    city: asString(r.city),
    phone: asString(r.phone),
    email: asString(r.email),
    img: asString(r.img),
    notes: asString(r.notes),
  };
}

function extractData(payload: unknown): unknown {
  if (typeof payload === 'object' && payload !== null && 'data' in payload) {
    return (payload as { data: unknown }).data;
  }
  return payload;
}

function extractMemberArray(payload: unknown): FamilyMember[] {
  const data = extractData(payload);
  if (Array.isArray(data)) {
    return data.map(normalizeMember).filter((m): m is FamilyMember => m !== null);
  }
  return [];
}

function toMemberPayload(member: Omit<FamilyMember, 'id'>) {
  return {
    name: member.name,
    gender: member.gender,
    status: member.status,
    dob: member.dob || null,
    dod: member.status === 'Deceased' ? (member.dod || null) : null,
    fid: member.fid || null,
    mid: member.mid || null,
    pids: member.pids,
    partnerships: member.partnerships?.map((p) => ({
      partnerId: p.partnerId,
      relationshipType: p.relationshipType,
      startDate: p.startDate || null,
      endDate: p.endDate || null,
      isCurrent: p.isCurrent,
    })),
    passingPlace: member.status === 'Deceased' ? (member.passingPlace || null) : null,
    restingPlace: member.status === 'Deceased' ? (member.restingPlace || null) : null,
    causeOfDeath: member.status === 'Deceased' ? (member.causeOfDeath || null) : null,
    tribute: member.status === 'Deceased' ? (member.tribute || null) : null,
    occupation: member.occupation || null,
    bloodGroup: member.bloodGroup || null,
    birthplace: member.birthplace || null,
    city: member.city || null,
    phone: member.phone || null,
    email: member.email || null,
    img: member.img || null,
    notes: member.notes || null,
  };
}

async function readErrorMessage(response: Response): Promise<string> {
  try {
    const body = await response.json() as { title?: unknown; detail?: unknown; message?: unknown };
    if (typeof body?.title === 'string' && body.title.trim()) return body.title;
    if (typeof body?.detail === 'string' && body.detail.trim()) return body.detail;
    if (typeof body?.message === 'string' && body.message.trim()) return body.message;
  } catch {
    // ignore non-JSON errors
  }
  return `Request failed (${response.status}).`;
}

function normalizeTreeSummary(raw: unknown): DashboardTree {
  const r = raw as Record<string, unknown>;
  const rootRaw = r.defaultRootMemberId;
  const parsedRoot =
    typeof rootRaw === 'number'
      ? rootRaw
      : typeof rootRaw === 'string' && rootRaw.trim()
        ? Number.parseInt(rootRaw, 10)
        : null;

  return {
    treeId: Number(r.treeId),
    treeName: asString(r.treeName),
    description: typeof r.description === 'string' && r.description.trim() ? r.description : null,
    defaultRootMemberId: parsedRoot && Number.isSafeInteger(parsedRoot) && parsedRoot > 0 ? parsedRoot : null,
    memberCount: Number(r.memberCount ?? 0),
    memorialCount: Number(r.memorialCount ?? 0),
    canEdit: r.canEdit === true,
    canContribute: typeof r.canContribute === 'boolean' ? r.canContribute : undefined,
  };
}

export async function fetchTreeMembers(treeId: number, signal: AbortSignal): Promise<FamilyMember[]> {
  const response = await fetch(`/api/v1/family-trees/${treeId}/members`, {
    credentials: 'same-origin',
    cache: 'no-store',
    signal,
  });
  if (!response.ok) throw new AuthRequestError(response.status);
  const payload: unknown = await response.json();
  const members = extractMemberArray(payload);
  if (!signal.aborted) setCachedTreeMembers(treeId, members);
  return members;
}

export async function fetchTreeMember(treeId: number, memberId: string, signal: AbortSignal): Promise<FamilyMember | null> {
  const response = await fetch(`/api/v1/family-trees/${treeId}/members/${encodeURIComponent(memberId)}`, {
    credentials: 'same-origin',
    cache: 'no-store',
    signal,
  });
  if (response.status === 401) throw new AuthRequestError(401);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(await readErrorMessage(response));
  const payload: unknown = await response.json();
  return normalizeMember(extractData(payload));
}

export async function searchTreeMembers(treeId: number, query: string, signal: AbortSignal): Promise<TreeSearchHit[]> {
  const params = new URLSearchParams({ q: query });
  const response = await fetch(`/api/v1/family-trees/${treeId}/members/search?${params.toString()}`, {
    credentials: 'same-origin',
    cache: 'no-store',
    signal,
  });
  if (response.status === 401) throw new AuthRequestError(401);
  if (!response.ok) throw new Error(await readErrorMessage(response));
  const data = extractData(await response.json());
  if (!Array.isArray(data)) return [];
  return data
    .map((item): TreeSearchHit | null => {
      if (typeof item !== 'object' || item === null) return null;
      const r = item as Record<string, unknown>;
      const id = asString(r.id).trim();
      const name = asString(r.name).trim();
      if (!id || !name) return null;
      return {
        id,
        name,
        gender: asGender(r.gender),
        status: asStatus(r.status, ''),
        city: asString(r.city),
        occupation: asString(r.occupation),
      };
    })
    .filter((item): item is TreeSearchHit => item !== null);
}

export async function fetchTreeMemorials(treeId: number, signal: AbortSignal): Promise<TreeMemorialItem[]> {
  const response = await fetch(`/api/v1/family-trees/${treeId}/members/memorials`, {
    credentials: 'same-origin',
    cache: 'no-store',
    signal,
  });
  if (response.status === 401) throw new AuthRequestError(401);
  if (!response.ok) throw new Error(await readErrorMessage(response));
  const data = extractData(await response.json());
  if (!Array.isArray(data)) return [];
  return data
    .map((item): TreeMemorialItem | null => {
      if (typeof item !== 'object' || item === null) return null;
      const r = item as Record<string, unknown>;
      const id = asString(r.id).trim();
      const name = asString(r.name).trim();
      if (!id || !name) return null;
      return {
        id,
        name,
        gender: asGender(r.gender),
        dob: asString(r.dob).slice(0, 10),
        dod: asString(r.dod).slice(0, 10),
        passingPlace: asString(r.passingPlace),
        restingPlace: asString(r.restingPlace),
        causeOfDeath: asString(r.causeOfDeath),
        tribute: asString(r.tribute),
        img: asString(r.img),
      };
    })
    .filter((item): item is TreeMemorialItem => item !== null);
}

export async function fetchDeletedTreeMembers(treeId: number, signal: AbortSignal): Promise<DeletedTreeMember[]> {
  const response = await fetch(`/api/v1/family-trees/${treeId}/members/deleted`, {
    credentials: 'same-origin',
    cache: 'no-store',
    signal,
  });
  if (response.status === 401) throw new AuthRequestError(401);
  if (!response.ok) throw new Error(await readErrorMessage(response));
  const data = extractData(await response.json());
  if (!Array.isArray(data)) return [];
  return data
    .map((item): DeletedTreeMember | null => {
      if (typeof item !== 'object' || item === null) return null;
      const r = item as Record<string, unknown>;
      const id = asString(r.id).trim();
      const name = asString(r.name).trim();
      if (!id || !name) return null;
      return {
        id,
        name,
        gender: asGender(r.gender),
        status: asStatus(r.status, ''),
        dob: asString(r.dob).slice(0, 10),
        dod: asString(r.dod).slice(0, 10),
        city: asString(r.city),
        occupation: asString(r.occupation),
        deletedAtUtc: asString(r.deletedAtUtc),
      };
    })
    .filter((item): item is DeletedTreeMember => item !== null);
}

export async function createTreeMember(treeId: number, member: Omit<FamilyMember, 'id'>): Promise<FamilyMember> {
  const response = await fetch(`/api/v1/family-trees/${treeId}/members`, {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json', 'X-Vanshavali-Web': '1' },
    body: JSON.stringify(toMemberPayload(member)),
  });
  if (response.status === 401) throw new AuthRequestError(401);
  if (!response.ok) throw new Error(await readErrorMessage(response));
  const payload: unknown = await response.json();
  const created = normalizeMember(extractData(payload));
  if (!created) throw new Error('Invalid created member response.');
  invalidateDashboardTreesCache();
  return created;
}

export async function updateTreeMember(
  treeId: number,
  memberId: string,
  member: Omit<FamilyMember, 'id'>,
): Promise<FamilyMember> {
  const response = await fetch(`/api/v1/family-trees/${treeId}/members/${encodeURIComponent(memberId)}`, {
    method: 'PUT',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json', 'X-Vanshavali-Web': '1' },
    body: JSON.stringify(toMemberPayload(member)),
  });
  if (response.status === 401) throw new AuthRequestError(401);
  if (!response.ok) throw new Error(await readErrorMessage(response));
  const payload: unknown = await response.json();
  const updated = normalizeMember(extractData(payload));
  if (!updated) throw new Error('Invalid updated member response.');
  invalidateDashboardTreesCache();
  return updated;
}

export async function deleteTreeMember(treeId: number, memberId: string, permanent = false): Promise<void> {
  const suffix = permanent ? '?permanent=true' : '';
  const response = await fetch(`/api/v1/family-trees/${treeId}/members/${encodeURIComponent(memberId)}${suffix}`, {
    method: 'DELETE',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'X-Vanshavali-Web': '1' },
  });
  if (response.status === 401) throw new AuthRequestError(401);
  if (!response.ok) throw new Error(await readErrorMessage(response));
  invalidateDashboardTreesCache();
}

export async function restoreTreeMember(treeId: number, memberId: string): Promise<void> {
  const response = await fetch(`/api/v1/family-trees/${treeId}/members/${encodeURIComponent(memberId)}/restore`, {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'X-Vanshavali-Web': '1' },
  });
  if (response.status === 401) throw new AuthRequestError(401);
  if (!response.ok) throw new Error(await readErrorMessage(response));
  invalidateDashboardTreesCache();
}

export async function importTreeMembers(treeId: number, membersPayload: unknown[]): Promise<number> {
  const response = await fetch(`/api/v1/family-trees/${treeId}/members/import`, {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json', 'X-Vanshavali-Web': '1' },
    body: JSON.stringify(membersPayload),
  });
  if (response.status === 401) throw new AuthRequestError(401);
  if (!response.ok) throw new Error(await readErrorMessage(response));
  const body = await response.json() as { importedCount?: unknown };
  invalidateDashboardTreesCache();
  invalidateTreeMembersCache(treeId);
  return typeof body?.importedCount === 'number' ? body.importedCount : membersPayload.length;
}

export async function createFamilyTree(input: TreeMutationInput): Promise<DashboardTree> {
  const response = await fetch('/api/v1/family-trees', {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json', 'X-Vanshavali-Web': '1' },
    body: JSON.stringify(input),
  });
  if (response.status === 401) throw new AuthRequestError(401);
  if (!response.ok) throw new Error(await readErrorMessage(response));
  const payload: unknown = await response.json();
  invalidateDashboardTreesCache();
  return normalizeTreeSummary(extractData(payload));
}

export async function updateFamilyTree(treeId: number, input: TreeMutationInput): Promise<DashboardTree> {
  const response = await fetch(`/api/v1/family-trees/${treeId}`, {
    method: 'PUT',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json', 'X-Vanshavali-Web': '1' },
    body: JSON.stringify(input),
  });
  if (response.status === 401) throw new AuthRequestError(401);
  if (!response.ok) throw new Error(await readErrorMessage(response));
  const payload: unknown = await response.json();
  invalidateDashboardTreesCache();
  return normalizeTreeSummary(extractData(payload));
}

export async function setTreeDefaultRoot(treeId: number, memberId: string): Promise<DashboardTree> {
  const response = await fetch(`/api/v1/family-trees/${treeId}/default-root/${encodeURIComponent(memberId)}`, {
    method: 'PUT',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'X-Vanshavali-Web': '1' },
  });
  if (response.status === 401) throw new AuthRequestError(401);
  if (!response.ok) throw new Error(await readErrorMessage(response));
  const payload: unknown = await response.json();
  invalidateDashboardTreesCache();
  return normalizeTreeSummary(extractData(payload));
}

export async function deleteFamilyTree(treeId: number, force = false): Promise<void> {
  const suffix = force ? '?force=true' : '';
  const response = await fetch(`/api/v1/family-trees/${treeId}${suffix}`, {
    method: 'DELETE',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'X-Vanshavali-Web': '1' },
  });
  if (response.status === 401) throw new AuthRequestError(401);
  if (!response.ok) throw new Error(await readErrorMessage(response));
  invalidateDashboardTreesCache();
  invalidateTreeMembersCache(treeId);
}

export async function fetchTreeMetadata(treeId: number, signal: AbortSignal): Promise<TreeMemberMetadata> {
  const response = await fetch(`/api/v1/family-trees/${treeId}/members-metadata`, {
    credentials: 'same-origin',
    cache: 'no-store',
    signal,
  });
  if (response.status === 401) throw new AuthRequestError(401);
  if (!response.ok) throw new Error(await readErrorMessage(response));
  const payload = await response.json() as {
    invitations?: MemberInvitationInfo[];
    locations?: MemberLocationInfo[];
    places?: MemberPlaceInfo[];
    createdMemberIds?: number[];
    approvals?: MemberApprovalInfo[];
  };

  const invitationsByMemberId: Record<string, MemberInvitationInfo> = {};
  for (const inv of payload.invitations ?? []) {
    invitationsByMemberId[String(inv.memberId)] = inv;
  }
  const locationsByMemberId: Record<string, MemberLocationInfo> = {};
  for (const loc of payload.locations ?? []) {
    locationsByMemberId[String(loc.memberId)] = loc;
  }
  const placesByMemberId: Record<string, MemberPlaceInfo[]> = {};
  for (const place of payload.places ?? []) {
    const key = String(place.memberId ?? '');
    if (!key) continue;
    if (!placesByMemberId[key]) placesByMemberId[key] = [];
    placesByMemberId[key].push(place);
  }
  const createdMemberIds = (payload.createdMemberIds ?? []).map((id) => String(id));
  const approvalsByMemberId: Record<string, MemberApprovalInfo[]> = {};
  for (const approval of payload.approvals ?? []) {
    const key = String(approval.memberId);
    if (!approvalsByMemberId[key]) approvalsByMemberId[key] = [];
    approvalsByMemberId[key].push(approval);
  }
  return { invitationsByMemberId, locationsByMemberId, placesByMemberId, createdMemberIds, approvalsByMemberId };
}

export async function saveMemberPlaces(
  treeId: number,
  memberId: string,
  places: Array<{ placeLabel: string; latitude: number; longitude: number; notes?: string | null }>,
): Promise<MemberPlaceInfo[]> {
  const response = await fetch(`/api/v1/family-trees/${treeId}/members/${encodeURIComponent(memberId)}/places`, {
    method: 'PUT',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json', 'X-Vanshavali-Web': '1' },
    body: JSON.stringify({ places }),
  });
  if (response.status === 401) throw new AuthRequestError(401);
  if (!response.ok) throw new Error(await readErrorMessage(response));
  return response.json() as Promise<MemberPlaceInfo[]>;
}

export async function uploadMemberPhoto(
  treeId: number,
  memberId: string,
  dataUrl: string,
): Promise<string> {
  const response = await fetch(`/api/v1/family-trees/${treeId}/members/${encodeURIComponent(memberId)}/photo`, {
    method: 'PUT',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json', 'X-Vanshavali-Web': '1' },
    body: JSON.stringify({ dataUrl }),
  });
  if (response.status === 401) throw new AuthRequestError(401);
  if (!response.ok) throw new Error(await readErrorMessage(response));
  const payload = await response.json() as { photoUrl?: string };
  if (!payload.photoUrl) throw new Error('Photo upload did not return a URL.');
  return payload.photoUrl;
}

export function buildInviteRegisterUrl(referNo: string, email?: string | null): string {
  const params = new URLSearchParams({ referno: referNo.trim().toUpperCase() });
  if (email && email.trim()) params.set('email', email.trim());
  return `${window.location.origin}/register?${params.toString()}`;
}

export function buildMemberInviteMessage(referNo: string, registerUrl: string): string {
  const cleanReferNo = referNo.trim().toUpperCase();
  return [
    'Hi! I’m inviting you to join our family tree on *Vanshavali*. Here’s how to get started.',
    '',
    '*1. Create your account*',
    `Open your invitation and fill in the registration form. Enter an email address you can access and choose a password. If the form asks for a referral code, use *${cleanReferNo}*. Verify your email if prompted.`,
    '',
    registerUrl,
    '',
    '*2. Sign in and open our tree*',
    'Sign in with the email and password you just set. Tap *Family Tree* in the menu and select our family tree if you see more than one.',
    '',
    '*3. Add relatives and link them*',
    'Search for the relative first to see if they’re already in the tree. If they’re new, tap *Add Member*, enter their name and any details you know, and use the relationship fields to connect them to the right person. For example, when adding a child, select their existing parent in the child’s record. Tap *Save Member* and check that they appear on the correct branch.',
    '',
    'If you get stuck, reply here and I’ll help. Please keep your password private.',
  ].join('\n');
}

export function buildWhatsAppInviteUrl(
  _memberName: string,
  referNo: string,
  registerUrl: string,
  phone?: string | null,
): string {
  const message = buildMemberInviteMessage(referNo, registerUrl);

  const rawPhone = (phone ?? '').trim();
  const intlDigits = rawPhone.startsWith('+') ? rawPhone.replace(/\D/g, '') : '';
  const baseUrl = intlDigits.length >= 10 ? `https://wa.me/${intlDigits}` : 'https://wa.me/';
  return `${baseUrl}?text=${encodeURIComponent(message)}`;
}

export async function saveMemberInvite(
  treeId: number,
  memberId: string,
  input: { profileScope: ProfileScope; email?: string | null; referNo?: string | null },
): Promise<MemberInvitationInfo> {
  const response = await fetch(`/api/v1/family-trees/${treeId}/members/${encodeURIComponent(memberId)}/invite`, {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json', 'X-Vanshavali-Web': '1' },
    body: JSON.stringify(input),
  });
  if (response.status === 401) throw new AuthRequestError(401);
  if (!response.ok) throw new Error(await readErrorMessage(response));
  return response.json() as Promise<MemberInvitationInfo>;
}

export async function sendMemberInviteEmail(
  treeId: number,
  memberId: string | number,
  input?: { email?: string | null; referNo?: string | null },
): Promise<MemberInvitationInfo> {
  const response = await fetch(
    `/api/v1/family-trees/${treeId}/members/${encodeURIComponent(String(memberId))}/invite/send-email`,
    {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', 'X-Vanshavali-Web': '1' },
      body: JSON.stringify(input ?? {}),
    },
  );
  if (response.status === 401) throw new AuthRequestError(401);
  if (!response.ok) throw new Error(await readErrorMessage(response));
  return response.json() as Promise<MemberInvitationInfo>;
}

export async function approveMember(
  treeId: number,
  memberId: string,
  validationNote?: string | null,
): Promise<MemberApprovalInfo[]> {
  const response = await fetch(
    `/api/v1/family-trees/${treeId}/members/${encodeURIComponent(memberId)}/approve`,
    {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', 'X-Vanshavali-Web': '1' },
      body: JSON.stringify({ validationNote: validationNote?.trim() || null }),
    },
  );
  if (response.status === 401) throw new AuthRequestError(401);
  if (!response.ok) throw new Error(await readErrorMessage(response));
  return response.json() as Promise<MemberApprovalInfo[]>;
}

export async function revokeMemberApproval(
  treeId: number,
  memberId: string,
): Promise<MemberApprovalInfo[]> {
  const response = await fetch(
    `/api/v1/family-trees/${treeId}/members/${encodeURIComponent(memberId)}/approve`,
    {
      method: 'DELETE',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'X-Vanshavali-Web': '1' },
    },
  );
  if (response.status === 401) throw new AuthRequestError(401);
  if (!response.ok) throw new Error(await readErrorMessage(response));
  return response.json() as Promise<MemberApprovalInfo[]>;
}

export async function saveMemberLocation(
  treeId: number,
  memberId: string,
  input: Omit<MemberLocationInfo, 'memberId' | 'updatedAtUtc'>,
): Promise<MemberLocationInfo> {
  const response = await fetch(`/api/v1/family-trees/${treeId}/members/${encodeURIComponent(memberId)}/location`, {
    method: 'PUT',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json', 'X-Vanshavali-Web': '1' },
    body: JSON.stringify(input),
  });
  if (response.status === 401) throw new AuthRequestError(401);
  if (!response.ok) throw new Error(await readErrorMessage(response));
  return response.json() as Promise<MemberLocationInfo>;
}

export function getAttachmentDownloadUrl(treeId: number, memberId: string, attachmentId: number): string {
  return `/api/v1/family-trees/${treeId}/members/${encodeURIComponent(memberId)}/attachments/${attachmentId}`;
}

export async function fetchMemberAttachments(
  treeId: number,
  memberId: string,
  signal: AbortSignal,
): Promise<MemberAttachmentItem[]> {
  const response = await fetch(
    `/api/v1/family-trees/${treeId}/members/${encodeURIComponent(memberId)}/attachments`,
    { credentials: 'same-origin', cache: 'no-store', signal },
  );
  if (response.status === 401) throw new AuthRequestError(401);
  if (!response.ok) throw new Error(await readErrorMessage(response));
  return response.json() as Promise<MemberAttachmentItem[]>;
}

export async function uploadMemberAttachment(
  treeId: number,
  memberId: string,
  input: { file: File; title?: string; category: string; notes?: string },
): Promise<MemberAttachmentItem> {
  const form = new FormData();
  form.append('file', input.file);
  if (input.title?.trim()) form.append('title', input.title.trim());
  form.append('category', input.category);
  if (input.notes?.trim()) form.append('notes', input.notes.trim());

  const response = await fetch(
    `/api/v1/family-trees/${treeId}/members/${encodeURIComponent(memberId)}/attachments`,
    {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'X-Vanshavali-Web': '1' },
      body: form,
    },
  );
  if (response.status === 401) throw new AuthRequestError(401);
  if (!response.ok) throw new Error(await readErrorMessage(response));
  return response.json() as Promise<MemberAttachmentItem>;
}

export async function deleteMemberAttachment(
  treeId: number,
  memberId: string,
  attachmentId: number,
): Promise<void> {
  const response = await fetch(
    `/api/v1/family-trees/${treeId}/members/${encodeURIComponent(memberId)}/attachments/${attachmentId}`,
    {
      method: 'DELETE',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'X-Vanshavali-Web': '1' },
    },
  );
  if (response.status === 401) throw new AuthRequestError(401);
  if (!response.ok) throw new Error(await readErrorMessage(response));
}
