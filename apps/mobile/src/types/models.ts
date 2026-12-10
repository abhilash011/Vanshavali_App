export type Gender = 'male' | 'female' | 'other';
export type LifeStatus = 'Living' | 'Deceased';
export type PartnershipType = 'Married' | 'Partner' | 'Divorced' | 'Widowed';

export type MemberPartnership = {
  partnerId: string;
  relationshipType: PartnershipType;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
};

export type FamilyMember = {
  id: string;
  name: string;
  gender: Gender;
  status: LifeStatus;
  dob: string;
  dod: string;
  passingPlace?: string;
  restingPlace?: string;
  causeOfDeath?: string;
  tribute?: string;
  fid: string | null;
  mid: string | null;
  pids: string[];
  partnerships?: MemberPartnership[];
  occupation: string;
  bloodGroup: string;
  birthplace: string;
  city: string;
  phone: string;
  email: string;
  img: string;
  notes: string;
};

export type MemberInvitationInfo = {
  memberId: number;
  referNo: string;
  email: string;
  profileScope: 'Self' | 'Behalf';
  status: string;
  claimedByUserId: number | null;
  sentAtUtc: string | null;
  validatedAtUtc: string | null;
};

export type MemberLocationInfo = {
  memberId: number;
  residenceLat: number | null;
  residenceLng: number | null;
  residenceLabel: string | null;
  currentLat: number | null;
  currentLng: number | null;
  currentLabel: string | null;
  updatedAtUtc: string;
};

export type MemberPlaceInfo = {
  placeId: number;
  memberId?: number;
  placeLabel: string;
  latitude: number;
  longitude: number;
  notes: string | null;
};

export type MemberAttachmentInfo = {
  attachmentId: number;
  memberId: number;
  treeId: number;
  title: string;
  category: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  uploadedByUserId: number;
  uploadedAtUtc: string;
};

export type MemberApprovalInfo = {
  approvalId: number;
  memberId: number;
  approvedByUserId: number;
  approverUsername?: string;
  approverName?: string;
  approvedByUsername?: string;
  approvedByName?: string;
  validationNote?: string | null;
  approvedAtUtc?: string;
  createdAtUtc?: string;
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

export type DeletedMemberItem = FamilyMember & {
  deletedAtUtc: string;
  deletedByUserId: number | null;
};

export type DashboardTree = {
  treeId: number;
  treeName: string;
  description: string | null;
  role?: string;
  memberCount: number;
  memorialCount?: number;
  defaultRootMemberId: number | null;
  canEdit?: boolean;
  canContribute?: boolean;
  whatsappGroupUrl?: string | null;
  telegramGroupUrl?: string | null;
};

export type MobileSession = {
  accessToken: string;
  userId: number;
  username: string;
  fullName: string;
  role: string;
  linkedMemberId: number | null;
};

export type UserProfile = {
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
  places: MemberPlaceInfo[];
};

export type NotificationItem = {
  notificationId: number;
  kind: string;
  title: string;
  body: string;
  relatedTreeId: number | null;
  relatedMemberId: number | null;
  isRead: boolean;
  createdAtUtc: string;
};

export type TreeSearchHit = {
  treeId: number;
  treeName: string;
  memberId: string;
  name: string;
  city: string;
  occupation: string;
  status: LifeStatus;
  dob: string;
  dod: string;
};

export type ServerVersionStatus = {
  platform: 'android' | 'ios';
  latestVersion: string;
  minSupportedVersion: string;
  runtimeVersion: string;
  androidVersionCode: number;
  iosBuildNumber: number;
  otaUpdateId: string | null;
  otaUpdateAvailable: boolean;
  nativeUpdateAvailable: boolean;
  updateAvailable: boolean;
  forceUpdate: boolean;
  releaseNotes: string;
  publishedAtUtc: string;
  otaManifestUrl: string;
  androidDownloadUrl: string;
  iosInstallUrl: string;
};

export type TreeUnit = {
  primary: FamilyMember;
  spouses: FamilyMember[];
  members: FamilyMember[];
  children: TreeUnit[];
  selfWidth: number;
  childrenTotalWidth: number;
  subtreeWidth: number;
};

export type NodePosition = {
  x: number;
  y: number;
};

export type TreeLink = {
  id: string;
  kind: 'spouse' | 'parent-child';
  ids: string[];
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  mx?: number;
  my?: number;
  endX?: number;
  endY?: number;
  d?: string;
  gold: boolean;
  relationshipType?: PartnershipType;
  startDate?: string;
  endDate?: string;
  isCurrent?: boolean;
};
