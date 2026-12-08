import type { FamilyMember } from '../types/models';

const GEDCOM_MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'] as const;

function formatGedcomDate(iso: string | undefined): string | null {
  if (!iso) return null;
  const match = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?/.exec(iso.trim());
  if (!match) return null;
  const y = match[1];
  const m = match[2] ? Number.parseInt(match[2], 10) - 1 : -1;
  const d = match[3] ? Number.parseInt(match[3], 10) : 0;
  if (m >= 0 && m < 12) return d > 0 ? `${d} ${GEDCOM_MONTHS[m]} ${y}` : `${GEDCOM_MONTHS[m]} ${y}`;
  return y;
}

function formatGedcomName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return parts[0] || 'Unknown';
  const last = parts[parts.length - 1];
  const given = parts.slice(0, -1).join(' ');
  return `${given} /${last}/`;
}

export function buildGedcomText(members: readonly FamilyMember[], treeName: string): string {
  const lines: string[] = [
    '0 HEAD',
    '1 SOUR VANSHAVALI_MOBILE',
    `2 NAME ${treeName}`,
    '1 GEDC',
    '2 VERS 5.5.1',
    '2 FORM LINEAGE-LINKED',
    '1 CHAR UTF-8',
  ];

  const byId = new Map(members.map((m) => [m.id, m]));
  type Fam = { id: string; husb?: string; wife?: string; children: string[] };
  const fams: Fam[] = [];
  const famByKey = new Map<string, Fam>();

  function getFam(a: string | null, b: string | null): Fam {
    const ids = [a, b].filter((x): x is string => Boolean(x && byId.has(x))).sort();
    const key = ids.join('::');
    const existing = famByKey.get(key);
    if (existing) return existing;
    const fam: Fam = { id: `F${fams.length + 1}`, children: [] };
    if (ids.length >= 1) {
      const m1 = byId.get(ids[0])!;
      if (ids.length === 1) {
        if (m1.gender === 'female') fam.wife = m1.id;
        else fam.husb = m1.id;
      } else {
        const m2 = byId.get(ids[1])!;
        if (m1.gender === 'female' && m2.gender !== 'female') {
          fam.wife = m1.id;
          fam.husb = m2.id;
        } else {
          fam.husb = m1.id;
          fam.wife = m2.id;
        }
      }
    }
    fams.push(fam);
    famByKey.set(key, fam);
    return fam;
  }

  for (const m of members) {
    for (const pid of m.pids) {
      if (byId.has(pid)) getFam(m.id, pid);
    }
    if (m.fid || m.mid) {
      const fam = getFam(m.fid, m.mid);
      if (!fam.children.includes(m.id)) fam.children.push(m.id);
    }
  }

  for (const m of members) {
    lines.push(`0 @I${m.id}@ INDI`);
    lines.push(`1 NAME ${formatGedcomName(m.name)}`);
    lines.push(`1 SEX ${m.gender === 'female' ? 'F' : m.gender === 'male' ? 'M' : 'U'}`);
    const bDate = formatGedcomDate(m.dob);
    if (bDate || m.birthplace) {
      lines.push('1 BIRT');
      if (bDate) lines.push(`2 DATE ${bDate}`);
      if (m.birthplace) lines.push(`2 PLAC ${m.birthplace}`);
    }
    if (m.status === 'Deceased' || m.dod) {
      lines.push('1 DEAT');
      const dDate = formatGedcomDate(m.dod);
      if (dDate) lines.push(`2 DATE ${dDate}`);
      if (m.passingPlace) lines.push(`2 PLAC ${m.passingPlace}`);
      if (m.causeOfDeath) lines.push(`2 CAUS ${m.causeOfDeath}`);
    }
    if (m.occupation) lines.push(`1 OCCU ${m.occupation}`);
    if (m.email) lines.push(`1 EMAIL ${m.email}`);
    if (m.phone) lines.push(`1 PHON ${m.phone}`);
    if (m.notes) lines.push(`1 NOTE ${m.notes.replace(/\n+/g, ' ')}`);
  }

  for (const fam of fams) {
    lines.push(`0 @${fam.id}@ FAM`);
    if (fam.husb) lines.push(`1 HUSB @I${fam.husb}@`);
    if (fam.wife) lines.push(`1 WIFE @I${fam.wife}@`);
    for (const cid of fam.children) lines.push(`1 CHIL @I${cid}@`);
  }

  lines.push('0 TRLR');
  return lines.join('\n');
}

export function parseGedcomToImportMembers(gedText: string): Record<string, unknown>[] {
  const lines = gedText.replace(/\r\n/g, '\n').split('\n');
  const indis = new Map<string, Record<string, unknown> & { pids: string[] }>();
  const fams: Array<{ husb: string | null; wife: string | null; children: string[] }> = [];

  let kind: 'INDI' | 'FAM' | null = null;
  let currIndi: (Record<string, unknown> & { pids: string[] }) | null = null;
  let currFam: { husb: string | null; wife: string | null; children: string[] } | null = null;
  let l1Tag = '';

  const stripXref = (v: string) => v.trim().replace(/^@|@$/g, '');

  for (const raw of lines) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const match = /^(\d+)\s+(?:(@[^@]+@)\s+)?([A-Za-z0-9_]+)(?:\s+(.*))?$/.exec(trimmed);
    if (!match) continue;
    const level = Number.parseInt(match[1], 10);
    const xref = match[2] ? stripXref(match[2]) : null;
    const tag = match[3].toUpperCase();
    const rest = (match[4] ?? '').trim();

    if (level === 0) {
      l1Tag = '';
      if (tag === 'INDI' && xref) {
        kind = 'INDI';
        currFam = null;
        currIndi = { id: xref, name: 'Unnamed Member', gender: 'male', status: 'Living', dob: null, dod: null, fid: null, mid: null, pids: [] };
        indis.set(xref, currIndi);
      } else if (tag === 'FAM') {
        kind = 'FAM';
        currIndi = null;
        currFam = { husb: null, wife: null, children: [] };
        fams.push(currFam);
      } else {
        kind = null;
        currIndi = null;
        currFam = null;
      }
      continue;
    }

    if (kind === 'INDI' && currIndi) {
      if (level === 1) {
        l1Tag = tag;
        if (tag === 'NAME') currIndi.name = rest.replace(/\//g, '').replace(/\s+/g, ' ').trim() || 'Unnamed Member';
        else if (tag === 'SEX') currIndi.gender = rest.toUpperCase() === 'F' ? 'female' : rest.toUpperCase() === 'M' ? 'male' : 'other';
        else if (tag === 'DEAT') currIndi.status = 'Deceased';
        else if (tag === 'OCCU') currIndi.occupation = rest;
        else if (tag === 'EMAIL') currIndi.email = rest;
        else if (tag === 'PHON') currIndi.phone = rest;
        else if (tag === 'NOTE') currIndi.notes = rest;
      } else if (level === 2 && l1Tag === 'BIRT' && tag === 'PLAC') {
        currIndi.birthplace = rest;
      }
    } else if (kind === 'FAM' && currFam && level === 1) {
      const refId = stripXref(rest);
      if (tag === 'HUSB') currFam.husb = refId;
      else if (tag === 'WIFE') currFam.wife = refId;
      else if (tag === 'CHIL') currFam.children.push(refId);
    }
  }

  for (const f of fams) {
    const h = f.husb ? indis.get(f.husb) : undefined;
    const w = f.wife ? indis.get(f.wife) : undefined;
    if (h && w && h.id !== w.id) {
      if (!h.pids.includes(w.id as string)) h.pids.push(w.id as string);
      if (!w.pids.includes(h.id as string)) w.pids.push(h.id as string);
    }
    for (const cid of f.children) {
      const child = indis.get(cid);
      if (!child) continue;
      if (h) child.fid = h.id;
      if (w) child.mid = w.id;
    }
  }

  return Array.from(indis.values());
}
