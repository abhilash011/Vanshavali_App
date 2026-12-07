import {
  CARD_H,
  CARD_W,
  LEVEL_GAP,
  SIBLING_GAP,
  SPOUSE_GAP,
} from './types';
import type {
  FamilyMember,
  Gender,
  NodePosition,
  TreeLink,
  TreeUnit,
} from './types';

export type RelationshipChainStep = {
  fromName: string;
  fromDeceased: boolean;
  relation: string;
  toName: string;
  toDeceased: boolean;
};

export type RelationshipResult = {
  label: string;
  steps: RelationshipChainStep[];
  unconnectedReason?: string;
};

export type TileTheme = {
  cls: 'deceased' | 'female' | 'male' | 'other';
  cardBg: string;
  headerBg: string;
  borderGrad: string;
  innerStroke: string;
  haloStroke: string;
  avatarStroke: string;
  headerText: string;
  nameColor: string;
  subColor: string;
  ringColor: string;
  switchColor: string;
};

export function isDeceased(member: FamilyMember | null | undefined): boolean {
  return Boolean(member && (member.status === 'Deceased' || (member.dod && member.dod.trim() !== '')));
}

export function getById(members: readonly FamilyMember[], id: string | null | undefined): FamilyMember | null {
  if (!id) return null;
  return members.find((m) => m.id === id) ?? null;
}

export function getChildren(members: readonly FamilyMember[], id: string): FamilyMember[] {
  return members.filter((m) => m.fid === id || m.mid === id);
}

export function getSiblings(members: readonly FamilyMember[], person: FamilyMember | null): FamilyMember[] {
  if (!person || (!person.fid && !person.mid)) return [];
  return members.filter(
    (m) =>
      m.id !== person.id &&
      ((person.fid && m.fid === person.fid) || (person.mid && m.mid === person.mid)),
  );
}

export function findTopAncestor(members: readonly FamilyMember[], id: string): string {
  let curr = getById(members, id);
  const seen = new Set<string>();
  while (curr && !seen.has(curr.id)) {
    seen.add(curr.id);
    const nextParent = getById(members, curr.fid) || getById(members, curr.mid);
    if (!nextParent) break;
    curr = nextParent;
  }
  return curr ? curr.id : id;
}

export function formatDate(iso: string | undefined): string {
  if (!iso) return '—';
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function calcAgeYears(startIso: string | undefined, endIso: string | null | undefined): number | null {
  if (!startIso) return null;
  const start = new Date(`${startIso}T00:00:00`);
  const end = endIso ? new Date(`${endIso}T00:00:00`) : new Date();
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
  let age = end.getFullYear() - start.getFullYear();
  const monthDiff = end.getMonth() - start.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && end.getDate() < start.getDate())) age -= 1;
  return age >= 0 ? age : null;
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

export function defaultAvatarSvg(gender: Gender, deceased = false): string {
  const bg = deceased ? '#fef3c7' : gender === 'female' ? '#fce7f3' : gender === 'male' ? '#e0f2fe' : '#ede9fe';
  const fg = deceased ? '#b45309' : gender === 'female' ? '#db2777' : gender === 'male' ? '#0284c7' : '#7c3aed';
  return `<svg viewBox="0 0 64 64" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg"><rect width="64" height="64" fill="${bg}"/><circle cx="32" cy="24" r="12" fill="${fg}"/><path d="M12 58 C12 43, 52 43, 52 58 Z" fill="${fg}"/></svg>`;
}

export function avatarDataUri(gender: Gender, deceased = false): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(defaultAvatarSvg(gender, deceased))}`;
}

export function getTileTheme(gender: Gender, deceased: boolean): TileTheme {
  if (deceased) {
    return {
      cls: 'deceased',
      cardBg: 'url(#goldCardBg)',
      headerBg: 'url(#goldHeaderGrad)',
      borderGrad: 'url(#goldBorderGrad)',
      innerStroke: '#fcd34d',
      haloStroke: '#fcd34d',
      avatarStroke: '#d97706',
      headerText: '#fffbeb',
      nameColor: '#78350f',
      subColor: '#b45309',
      ringColor: '#f59e0b',
      switchColor: '#d97706',
    };
  }
  if (gender === 'female') {
    return {
      cls: 'female',
      cardBg: 'url(#femaleCardBg)',
      headerBg: 'url(#femaleHeaderGrad)',
      borderGrad: 'url(#femaleBorderGrad)',
      innerStroke: '#f9a8d4',
      haloStroke: '#f9a8d4',
      avatarStroke: '#db2777',
      headerText: '#fdf2f8',
      nameColor: '#831843',
      subColor: '#be185d',
      ringColor: '#ec4899',
      switchColor: '#db2777',
    };
  }
  if (gender === 'male') {
    return {
      cls: 'male',
      cardBg: 'url(#maleCardBg)',
      headerBg: 'url(#maleHeaderGrad)',
      borderGrad: 'url(#maleBorderGrad)',
      innerStroke: '#7dd3fc',
      haloStroke: '#7dd3fc',
      avatarStroke: '#0284c7',
      headerText: '#f0f9ff',
      nameColor: '#0c4a6e',
      subColor: '#0369a1',
      ringColor: '#0ea5e9',
      switchColor: '#0284c7',
    };
  }
  return {
    cls: 'other',
    cardBg: 'url(#otherCardBg)',
    headerBg: 'url(#otherHeaderGrad)',
    borderGrad: 'url(#otherBorderGrad)',
    innerStroke: '#c4b5fd',
    haloStroke: '#c4b5fd',
    avatarStroke: '#7c3aed',
    headerText: '#f5f3ff',
    nameColor: '#4c1d95',
    subColor: '#6d28d9',
    ringColor: '#8b5cf6',
    switchColor: '#7c3aed',
  };
}

function interpretSteps(members: readonly FamilyMember[], steps: string[], nodeIds: string[]): string {
  const sig = steps.join('');
  const target = getById(members, nodeIds[nodeIds.length - 1]);
  const g: Gender = target ? target.gender : 'other';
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
    case 'PPPP': return pick('2x Great-Grandfather', '2x Great-Grandmother', 'Ancestor');

    case 'CC': return pick('Grandson', 'Granddaughter', 'Grandchild');
    case 'CCC': return pick('Great-Grandson', 'Great-Granddaughter', 'Great-Grandchild');

    case 'PC': {
      const a = getById(members, nodeIds[0]);
      const sameBoth = Boolean(a?.fid && a?.mid && a.fid === target?.fid && a.mid === target?.mid);
      const half =
        !sameBoth && (a?.fid || a?.mid) && (target?.fid || target?.mid) &&
        (a?.fid !== target?.fid || a?.mid !== target?.mid)
          ? 'Half-'
          : '';
      return half + pick('Brother', 'Sister', 'Sibling');
    }
    case 'PCS': return pick('Brother-in-law', 'Sister-in-law', 'Sibling-in-law');
    case 'PCSP': return 'Co-Parent-in-law';
    case 'PCC': return pick('Nephew', 'Niece', 'Nibling');
    case 'PCCS': return pick('Nephew-in-law', 'Niece-in-law', 'Relative');
    case 'PCCC': return pick('Grand-Nephew', 'Grand-Niece', 'Grand-Nibling');

    case 'PPC': return side(1) + pick('Uncle', 'Aunt', 'Pibling');
    case 'PPCS': return side(1) + pick('Uncle (by marriage)', 'Aunt (by marriage)', 'Aunt/Uncle');
    case 'PPCC': return 'First Cousin';
    case 'PPCCS': return 'Cousin-in-law';
    case 'PPCCC': return 'First Cousin Once Removed';

    case 'PPPC': return pick('Great-Uncle', 'Great-Aunt', 'Great-Pibling');
    case 'PPPCC': return 'First Cousin Once Removed';
    case 'PPPCCC': return 'Second Cousin';

    case 'SP': return pick('Father-in-law', 'Mother-in-law', 'Parent-in-law');
    case 'SPP': return pick('Grandfather-in-law', 'Grandmother-in-law', 'Grandparent-in-law');
    case 'SPC': return pick('Brother-in-law', 'Sister-in-law', 'Sibling-in-law');
    case 'SPCS': return pick('Co-Brother-in-law', 'Co-Sister-in-law', 'In-law');
    case 'SPCC': return pick('Nephew (by marriage)', 'Niece (by marriage)', 'Nibling-in-law');

    case 'CS': return pick('Son-in-law', 'Daughter-in-law', 'Child-in-law');
    case 'CSP': return 'Co-Parent-in-law';
    case 'CCS': return pick('Grandson-in-law', 'Granddaughter-in-law', 'Grandchild-in-law');

    default: return `Extended Relative (${steps.length} steps)`;
  }
}

function buildChain(members: readonly FamilyMember[], steps: string[], nodeIds: string[]): RelationshipChainStep[] {
  const result: RelationshipChainStep[] = [];
  for (let i = 0; i < steps.length; i += 1) {
    const a = getById(members, nodeIds[i]);
    const b = getById(members, nodeIds[i + 1]);
    if (!a || !b) continue;
    const s = steps[i];
    const relation =
      s === 'P'
        ? b.gender === 'male' ? 'father' : 'mother'
        : s === 'C'
          ? b.gender === 'male' ? 'son' : 'daughter'
          : b.gender === 'male' ? 'husband' : 'wife';
    result.push({
      fromName: a.name,
      fromDeceased: isDeceased(a),
      relation,
      toName: b.name,
      toDeceased: isDeceased(b),
    });
  }
  return result;
}

export function getRelationship(members: readonly FamilyMember[], fromId: string, toId: string): RelationshipResult {
  const from = getById(members, fromId);
  const to = getById(members, toId);
  if (!from || !to) return { label: 'Unknown', steps: [] };
  if (fromId === toId) return { label: 'Me', steps: [] };

  const queue: Array<{ id: string; steps: string[]; nodes: string[] }> = [{ id: fromId, steps: [], nodes: [fromId] }];
  const visited = new Set<string>([fromId]);

  while (queue.length > 0) {
    const curr = queue.shift()!;
    const p = getById(members, curr.id);
    if (!p) continue;

    const neighbors: Array<{ id: string; step: 'P' | 'S' | 'C' }> = [];
    if (p.fid) neighbors.push({ id: p.fid, step: 'P' });
    if (p.mid) neighbors.push({ id: p.mid, step: 'P' });
    for (const sid of p.pids) neighbors.push({ id: sid, step: 'S' });
    for (const ch of getChildren(members, p.id)) neighbors.push({ id: ch.id, step: 'C' });

    for (const nb of neighbors) {
      if (visited.has(nb.id)) continue;
      const nextSteps = [...curr.steps, nb.step];
      const nextNodes = [...curr.nodes, nb.id];
      if (nb.id === toId) {
        return {
          label: interpretSteps(members, nextSteps, nextNodes),
          steps: buildChain(members, nextSteps, nextNodes),
        };
      }
      visited.add(nb.id);
      queue.push({ id: nb.id, steps: nextSteps, nodes: nextNodes });
    }
  }

  return {
    label: 'Unconnected',
    steps: [],
    unconnectedReason: 'No family link found between these two members.',
  };
}

export function buildVisualTree(members: readonly FamilyMember[], rootId: string): TreeUnit | null {
  const visited = new Set<string>();

  function buildUnit(personId: string): TreeUnit | null {
    if (!personId || visited.has(personId)) return null;
    const person = getById(members, personId);
    if (!person) return null;
    visited.add(person.id);

    const spouses: FamilyMember[] = [];
    for (const sid of person.pids) {
      const sp = getById(members, sid);
      if (sp && !visited.has(sid)) {
        visited.add(sid);
        spouses.push(sp);
      }
    }

    const childIds = new Set<string>();
    for (const c of getChildren(members, person.id)) {
      if (!visited.has(c.id)) childIds.add(c.id);
    }
    for (const sp of spouses) {
      for (const c of getChildren(members, sp.id)) {
        if (!visited.has(c.id) && (c.fid === person.id || c.mid === person.id)) {
          childIds.add(c.id);
        }
      }
    }

    const children: TreeUnit[] = [];
    for (const cid of childIds) {
      const sub = buildUnit(cid);
      if (sub) children.push(sub);
    }

    const groupMembers = [person, ...spouses];
    const selfWidth = groupMembers.length * CARD_W + (groupMembers.length - 1) * SPOUSE_GAP;

    const childrenTotalWidth = children.length
      ? children.reduce((sum, u) => sum + u.subtreeWidth, 0) + (children.length - 1) * SIBLING_GAP
      : 0;

    return {
      primary: person,
      spouses,
      members: groupMembers,
      children,
      selfWidth,
      childrenTotalWidth,
      subtreeWidth: Math.max(selfWidth, childrenTotalWidth),
    };
  }

  return buildUnit(rootId);
}

export function assignCoordinates(treeRoot: TreeUnit | null): Record<string, NodePosition> {
  const positions: Record<string, NodePosition> = {};
  if (!treeRoot) return positions;

  function place(unit: TreeUnit, leftX: number, depth: number) {
    const y = depth * LEVEL_GAP;
    const selfStartX = leftX + (unit.subtreeWidth - unit.selfWidth) / 2;

    unit.members.forEach((m, idx) => {
      positions[m.id] = {
        x: selfStartX + idx * (CARD_W + SPOUSE_GAP),
        y,
      };
    });

    if (unit.children.length) {
      let childCursorX = leftX + (unit.subtreeWidth - unit.childrenTotalWidth) / 2;
      unit.children.forEach((childUnit) => {
        place(childUnit, childCursorX, depth + 1);
        childCursorX += childUnit.subtreeWidth + SIBLING_GAP;
      });
    }
  }

  place(treeRoot, 0, 0);
  return positions;
}

function roundedOrthogonalPath(x1: number, y1: number, midY: number, x2: number, y2: number): string {
  if (Math.abs(x1 - x2) < 2) return `M ${x1} ${y1} L ${x2} ${y2}`;
  const r = Math.min(12, Math.abs(x2 - x1) / 2, Math.abs(midY - y1) / 2, Math.abs(y2 - midY) / 2);
  const dir = x2 > x1 ? 1 : -1;
  return [
    `M ${x1} ${y1}`,
    `L ${x1} ${midY - r}`,
    `Q ${x1} ${midY} ${x1 + dir * r} ${midY}`,
    `L ${x2 - dir * r} ${midY}`,
    `Q ${x2} ${midY} ${x2} ${midY + r}`,
    `L ${x2} ${y2}`,
  ].join(' ');
}

export function collectLinks(treeRoot: TreeUnit | null, positions: Record<string, NodePosition>): TreeLink[] {
  const links: TreeLink[] = [];

  function walk(unit: TreeUnit | null) {
    if (!unit) return;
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
      const eitherDeceased = isDeceased(prevMember) || isDeceased(sp);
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
        gold: eitherDeceased || relInfo?.relationshipType === 'Widowed',
        relationshipType: relInfo?.relationshipType ?? 'Married',
        startDate: relInfo?.startDate,
        endDate: relInfo?.endDate,
        isCurrent: relInfo?.isCurrent ?? true,
      });
    });

    if (unit.children.length) {
      let startX: number;
      let startY: number;
      if (unit.spouses.length > 0) {
        const sPos = positions[unit.spouses[0].id];
        startX = (pPos.x + CARD_W + sPos.x) / 2;
        startY = pPos.y + CARD_H / 2 + 10.5;
      } else {
        startX = pPos.x + CARD_W / 2;
        startY = pPos.y + CARD_H;
      }

      const firstChildPos = positions[unit.children[0].primary.id];
      const midY = firstChildPos.y - 34;
      const parentDeceased = isDeceased(unit.primary) || unit.spouses.some(isDeceased);

      unit.children.forEach((childUnit) => {
        const cPos = positions[childUnit.primary.id];
        const endX = cPos.x + CARD_W / 2;
        const endY = cPos.y;
        const goldLink = parentDeceased || isDeceased(childUnit.primary);

        links.push({
          id: `pc-${unit.primary.id}-${childUnit.primary.id}`,
          kind: 'parent-child',
          ids: [unit.primary.id, ...unit.spouses.map((s) => s.id), childUnit.primary.id],
          d: roundedOrthogonalPath(startX, startY, midY, endX, endY),
          endX,
          endY,
          gold: goldLink,
        });

        walk(childUnit);
      });
    }
  }

  walk(treeRoot);
  return links;
}

export function hasHiddenParents(
  members: readonly FamilyMember[],
  positions: Record<string, NodePosition>,
  member: FamilyMember,
): boolean {
  const hasHiddenFather = Boolean(member.fid && getById(members, member.fid) && !positions[member.fid]);
  const hasHiddenMother = Boolean(member.mid && getById(members, member.mid) && !positions[member.mid]);
  return hasHiddenFather || hasHiddenMother;
}

export function wrapMemberName(name: string, deceased: boolean): { line1: string; line2: string } {
  const displayName = deceased ? `Late ${name}` : name;
  const words = displayName.split(' ');
  let line1 = '';
  let line2 = '';
  for (const w of words) {
    if ((`${line1} ${w}`).trim().length <= 20) line1 = (`${line1} ${w}`).trim();
    else line2 = (`${line2} ${w}`).trim();
  }
  if (line2.length > 21) line2 = `${line2.slice(0, 19)}…`;
  return { line1, line2 };
}
