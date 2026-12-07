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
  d?: string;
  endX?: number;
  endY?: number;
  mx?: number;
  my?: number;
  gold: boolean;
  relationshipType?: PartnershipType;
  startDate?: string;
  endDate?: string;
  isCurrent?: boolean;
};

export const CARD_W = 250;
export const CARD_H = 112;
export const SPOUSE_GAP = 42;
export const SIBLING_GAP = 50;
export const LEVEL_GAP = 176;
