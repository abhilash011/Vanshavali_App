import type { FamilyMember, Gender, NodePosition, TreeLink, TreeUnit } from '../types/models';

export const CARD_W = 216;
export const CARD_H = 104;
export const SPOUSE_GAP = 34;
export const SIBLING_GAP = 36;
export const LEVEL_GAP = 158;

export function getById(members: readonly FamilyMember[], id: string | null | undefined): FamilyMember | undefined {
  if (!id) return undefined;
  return members.find((m) => m.id === id);
}

export function isDeceased(member: FamilyMember | null | undefined): boolean {
  return Boolean(member && (member.status === 'Deceased' || (member.dod && member.dod.trim() !== '')));
}

export function calcAgeYears(startIso: string | undefined, endIso: string | null | undefined): number | null {
  if (!startIso) return null;
  const birth = new Date(`${startIso}T00:00:00`);
  if (Number.isNaN(birth.getTime())) return null;
  const end = endIso ? new Date(`${endIso}T00:00:00`) : new Date();
  if (Number.isNaN(end.getTime())) return null;
  let age = end.getFullYear() - birth.getFullYear();
  const m = end.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && end.getDate() < birth.getDate())) age -= 1;
  return age >= 0 ? age : null;
}

export function formatDate(iso: string | undefined): string {
  if (!iso) return '—';
  const dt = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function getInitials(name: string): string {
  const parts = String(name || 'M').trim().split(/\s+/);
  return parts.length >= 2 ? (parts[0][0] + parts[parts.length - 1][0]).toUpperCase() : parts[0].slice(0, 2).toUpperCase();
}

export function getChildren(members: readonly FamilyMember[], parentId: string): FamilyMember[] {
  return members.filter((m) => m.fid === parentId || m.mid === parentId);
}

export function getSiblings(members: readonly FamilyMember[], person: FamilyMember | null): FamilyMember[] {
  if (!person || (!person.fid && !person.mid)) return [];
  return members.filter(
    (m) =>
      m.id !== person.id &&
      ((person.fid && m.fid === person.fid) || (person.mid && m.mid === person.mid)),
  );
}

export function hasHiddenParents(
  members: readonly FamilyMember[],
  positions: Record<string, NodePosition>,
  member: FamilyMember,
): boolean {
  const hasFid = Boolean(member.fid && getById(members, member.fid) && !positions[member.fid]);
  const hasMid = Boolean(member.mid && getById(members, member.mid) && !positions[member.mid]);
  return hasFid || hasMid;
}

export function formatLifespanCompact(member: FamilyMember): string {
  const bYear = member.dob ? member.dob.slice(0, 4) : '?';
  if (isDeceased(member)) {
    const dYear = member.dod ? member.dod.slice(0, 4) : '—';
    const lived = calcAgeYears(member.dob, member.dod);
    return `${bYear} – ${dYear}${lived !== null ? ` (Lived ${lived}y)` : ''}`;
  }
  const age = calcAgeYears(member.dob, null);
  return member.dob ? `Born ${bYear}${age !== null ? ` • ${age} yrs` : ''}` : `ID: ${member.id}`;
}

export function yearsSince(iso: string | undefined): string {
  const yrs = calcAgeYears(iso, null);
  if (yrs === null) return '—';
  if (yrs === 0) return 'Less than a year ago';
  return yrs === 1 ? '1 year ago' : `${yrs} years ago`;
}

export function findTopAncestor(members: readonly FamilyMember[], memberId: string): string {
  let curr = getById(members, memberId);
  const visited = new Set<string>();
  while (curr && !visited.has(curr.id)) {
    visited.add(curr.id);
    if (curr.fid && getById(members, curr.fid)) curr = getById(members, curr.fid);
    else if (curr.mid && getById(members, curr.mid)) curr = getById(members, curr.mid);
    else break;
  }
  return curr ? curr.id : memberId;
}

export function buildVisualTree(members: readonly FamilyMember[], rootId: string): TreeUnit | null {
  const placed = new Set<string>();

  function buildUnit(primaryId: string): TreeUnit | null {
    if (placed.has(primaryId)) return null;
    const primary = getById(members, primaryId);
    if (!primary) return null;
    placed.add(primary.id);

    const spouses: FamilyMember[] = [];
    for (const pid of primary.pids) {
      if (!placed.has(pid)) {
        const sp = getById(members, pid);
        if (sp) {
          placed.add(sp.id);
          spouses.push(sp);
        }
      }
    }

    const spouseIds = new Set(spouses.map((s) => s.id));
    const childCandidates = members.filter((m) => {
      if (placed.has(m.id)) return false;
      return m.fid === primary.id || m.mid === primary.id || spouseIds.has(m.fid ?? '') || spouseIds.has(m.mid ?? '');
    });

    const childrenUnits: TreeUnit[] = [];
    for (const c of childCandidates) {
      if (placed.has(c.id)) continue;
      const unit = buildUnit(c.id);
      if (unit) childrenUnits.push(unit);
    }

    const unitMembers = [primary, ...spouses];
    const selfWidth = unitMembers.length * CARD_W + Math.max(0, unitMembers.length - 1) * SPOUSE_GAP;
    const childrenTotalWidth = childrenUnits.length
      ? childrenUnits.reduce((acc, ch) => acc + ch.subtreeWidth, 0) + (childrenUnits.length - 1) * SIBLING_GAP
      : 0;
    const subtreeWidth = Math.max(selfWidth, childrenTotalWidth);

    return { primary, spouses, members: unitMembers, children: childrenUnits, selfWidth, childrenTotalWidth, subtreeWidth };
  }

  return buildUnit(rootId);
}

export function assignCoordinates(root: TreeUnit | null): Record<string, NodePosition> {
  const positions: Record<string, NodePosition> = {};
  if (!root) return positions;

  function place(unit: TreeUnit, leftX: number, depth: number) {
    const centerX = leftX + unit.subtreeWidth / 2;
    const selfStartX = centerX - unit.selfWidth / 2;
    const y = depth * LEVEL_GAP;

    unit.members.forEach((m, i) => {
      positions[m.id] = { x: selfStartX + i * (CARD_W + SPOUSE_GAP), y };
    });

    if (unit.children.length) {
      let childCursor = centerX - unit.childrenTotalWidth / 2;
      for (const childUnit of unit.children) {
        place(childUnit, childCursor, depth + 1);
        childCursor += childUnit.subtreeWidth + SIBLING_GAP;
      }
    }
  }

  place(root, 0, 0);
  return positions;
}

export function collectLinks(treeRoot: TreeUnit | null, positions: Record<string, NodePosition>): TreeLink[] {
  const links: TreeLink[] = [];
  if (!treeRoot) return links;

  function walk(unit: TreeUnit) {
    const pPos = positions[unit.primary.id];
    if (!pPos) return;

    unit.spouses.forEach((sp, idx) => {
      const prevMember = idx === 0 ? unit.primary : unit.spouses[idx - 1];
      const leftPos = positions[prevMember.id];
      const rightPos = positions[sp.id];
      if (!leftPos || !rightPos) return;

      const x1 = leftPos.x + CARD_W;
      const y1 = leftPos.y + CARD_H / 2;
      const x2 = rightPos.x;
      const y2 = rightPos.y + CARD_H / 2;
      const relInfo =
        prevMember.partnerships?.find((p) => p.partnerId === sp.id) ??
        sp.partnerships?.find((p) => p.partnerId === prevMember.id);

      links.push({
        id: `sp-${prevMember.id}-${sp.id}`,
        kind: 'spouse',
        ids: [prevMember.id, sp.id],
        x1,
        y1,
        x2,
        y2,
        mx: (x1 + x2) / 2,
        my: (y1 + y2) / 2,
        gold: isDeceased(prevMember) || isDeceased(sp) || relInfo?.relationshipType === 'Widowed',
        relationshipType: relInfo?.relationshipType ?? 'Married',
        startDate: relInfo?.startDate,
        endDate: relInfo?.endDate,
        isCurrent: relInfo?.isCurrent ?? true,
      });
    });

    if (unit.children.length) {
      let startX = pPos.x + CARD_W / 2;
      let startY = pPos.y + CARD_H;
      if (unit.spouses.length > 0) {
        const sPos = positions[unit.spouses[0].id];
        if (sPos) {
          startX = (pPos.x + CARD_W + sPos.x) / 2;
          startY = pPos.y + CARD_H / 2 + 10;
        }
      }
      const firstChild = positions[unit.children[0].primary.id];
      const midY = (firstChild?.y ?? startY + 60) - 28;
      const parentDeceased = isDeceased(unit.primary) || unit.spouses.some(isDeceased);

      for (const childUnit of unit.children) {
        const cPos = positions[childUnit.primary.id];
        if (!cPos) continue;
        const endX = cPos.x + CARD_W / 2;
        const endY = cPos.y;
        const d = `M ${startX} ${startY} V ${midY} H ${endX} V ${endY}`;
        links.push({
          id: `pc-${unit.primary.id}-${childUnit.primary.id}`,
          kind: 'parent-child',
          ids: [unit.primary.id, childUnit.primary.id],
          endX,
          endY,
          d,
          gold: parentDeceased || isDeceased(childUnit.primary),
        });
        walk(childUnit);
      }
    }
  }

  walk(treeRoot);
  return links;
}

export type RelationshipStep = {
  fromName: string;
  toName: string;
  relation: string;
};

export type RelationshipResult = {
  label: string;
  steps: RelationshipStep[];
  unconnectedReason?: string;
};

export function getRelationship(members: readonly FamilyMember[], fromId: string, toId: string): RelationshipResult {
  if (!fromId || !toId) return { label: '—', steps: [] };
  if (fromId === toId) return { label: 'Me', steps: [] };

  const target = getById(members, toId);
  if (!target) return { label: 'Unconnected', steps: [] };

  const queue: Array<{ id: string; codes: string[]; nodeIds: string[]; pathSteps: RelationshipStep[] }> = [
    { id: fromId, codes: [], nodeIds: [fromId], pathSteps: [] },
  ];
  const visited = new Set([fromId]);

  while (queue.length > 0) {
    const curr = queue.shift()!;
    const currMember = getById(members, curr.id);
    if (!currMember) continue;

    const neighbors: Array<{ id: string; code: string; desc: string }> = [];
    if (currMember.fid && getById(members, currMember.fid)) neighbors.push({ id: currMember.fid, code: 'P', desc: 'father' });
    if (currMember.mid && getById(members, currMember.mid)) neighbors.push({ id: currMember.mid, code: 'P', desc: 'mother' });
    for (const c of getChildren(members, curr.id)) {
      neighbors.push({ id: c.id, code: 'C', desc: c.gender === 'female' ? 'daughter' : c.gender === 'male' ? 'son' : 'child' });
    }
    for (const pid of currMember.pids) {
      const sp = getById(members, pid);
      if (sp) neighbors.push({ id: pid, code: 'S', desc: sp.gender === 'female' ? 'wife' : sp.gender === 'male' ? 'husband' : 'spouse' });
    }

    for (const n of neighbors) {
      if (visited.has(n.id)) continue;
      visited.add(n.id);
      const nextMember = getById(members, n.id)!;
      const nextCodes = [...curr.codes, n.code];
      const nextNodeIds = [...curr.nodeIds, n.id];
      const nextSteps = [...curr.pathSteps, { fromName: currMember.name, toName: nextMember.name, relation: n.desc }];
      if (n.id === toId) {
        return {
          label: interpretSteps(members, nextCodes, nextNodeIds),
          steps: nextSteps,
        };
      }
      queue.push({ id: n.id, codes: nextCodes, nodeIds: nextNodeIds, pathSteps: nextSteps });
    }
  }

  return { label: 'Unconnected', steps: [], unconnectedReason: 'No parent, child, or spouse path connects these members.' };
}

function interpretSteps(members: readonly FamilyMember[], steps: string[], nodeIds: string[]): string {
  const sig = steps.join('');
  const target = getById(members, nodeIds[nodeIds.length - 1]);
  const g: Gender = target?.gender ?? 'other';
  const pick = (m: string, f: string, o?: string) => (g === 'male' ? m : g === 'female' ? f : o ?? m);
  const side = (idx: number) => {
    const n = getById(members, nodeIds[idx]);
    return n ? (n.gender === 'male' ? 'Paternal ' : n.gender === 'female' ? 'Maternal ' : '') : '';
  };

  switch (sig) {
    case 'P': return pick('Father', 'Mother', 'Parent');
    case 'C': return pick('Son', 'Daughter', 'Child');
    case 'S': return pick('Husband', 'Wife', 'Spouse');
    case 'PP': return side(1) + pick('Grandfather', 'Grandmother', 'Grandparent');
    case 'PPP': return side(1) + pick('Great-Grandfather', 'Great-Grandmother', 'Great-Grandparent');
    case 'CC': return pick('Grandson', 'Granddaughter', 'Grandchild');
    case 'PC': return pick('Brother', 'Sister', 'Sibling');
    case 'PCS': return pick('Brother-in-law', 'Sister-in-law', 'Sibling-in-law');
    case 'PCC': return pick('Nephew', 'Niece', 'Nibling');
    case 'PPC': return side(1) + pick('Uncle', 'Aunt', 'Pibling');
    case 'PPCC': return 'First Cousin';
    case 'SP': return pick('Father-in-law', 'Mother-in-law', 'Parent-in-law');
    case 'SPC': return pick('Brother-in-law', 'Sister-in-law', 'Sibling-in-law');
    case 'CS': return pick('Son-in-law', 'Daughter-in-law', 'Child-in-law');
    default: return `Extended Relative (${steps.length} steps)`;
  }
}
