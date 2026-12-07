import { avatarDataUri, isDeceased } from './treeEngine';
import { CARD_H, CARD_W } from './types';
import type { FamilyMember, NodePosition } from './types';

function slugifyFileName(name: string): string {
  return (name || 'family-tree')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'family-tree';
}

function triggerDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function computeTreeBounds(positions: Record<string, NodePosition>) {
  const coords = Object.values(positions);
  if (coords.length === 0) {
    return { minX: 0, minY: 0, width: 800, height: 500 };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const pos of coords) {
    if (pos.x < minX) minX = pos.x;
    if (pos.y < minY) minY = pos.y;
    if (pos.x + CARD_W > maxX) maxX = pos.x + CARD_W;
    if (pos.y + CARD_H > maxY) maxY = pos.y + CARD_H;
  }
  const padX = 48;
  const padTop = 76;
  const padBottom = 48;
  return {
    minX: minX - padX,
    minY: minY - padTop,
    width: Math.max(360, maxX - minX + padX * 2),
    height: Math.max(240, maxY - minY + padTop + padBottom),
  };
}

async function fetchImageAsDataUri(url: string): Promise<string | null> {
  try {
    const response = await fetch(url, { credentials: 'same-origin' });
    if (!response.ok) return null;
    const blob = await response.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

async function buildStandaloneSvgString(
  positions: Record<string, NodePosition>,
  members: readonly FamilyMember[],
  treeName: string,
): Promise<{ svgString: string; width: number; height: number } | null> {
  const sourceSvg = document.getElementById('treeSvg');
  if (!(sourceSvg instanceof SVGSVGElement)) return null;

  const clone = sourceSvg.cloneNode(true) as SVGSVGElement;
  const bounds = computeTreeBounds(positions);

  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');
  clone.setAttribute('viewBox', `${bounds.minX} ${bounds.minY} ${bounds.width} ${bounds.height}`);
  clone.setAttribute('width', String(Math.round(bounds.width)));
  clone.setAttribute('height', String(Math.round(bounds.height)));
  clone.removeAttribute('id');
  clone.removeAttribute('class');

  const innerTransform = clone.querySelector(':scope > g');
  if (innerTransform) {
    innerTransform.setAttribute('transform', 'translate(0, 0) scale(1)');
  }

  // Inline external/same-origin avatar URLs so exported SVG/PNG remains self-contained.
  const memberById = new Map(members.map((m) => [m.id, m]));
  const imageEls = Array.from(clone.querySelectorAll('image'));
  await Promise.all(
    imageEls.map(async (imgEl) => {
      const href = imgEl.getAttribute('href') || imgEl.getAttributeNS('http://www.w3.org/1999/xlink', 'href') || '';
      if (!href || href.startsWith('data:')) return;
      const inlined = await fetchImageAsDataUri(href);
      if (inlined) {
        imgEl.setAttribute('href', inlined);
      } else {
        const clipAttr = imgEl.getAttribute('clip-path') || '';
        const match = /ft_clip_([^)]+)/.exec(clipAttr);
        const member = match ? memberById.get(match[1]) : undefined;
        imgEl.setAttribute('href', avatarDataUri(member?.gender ?? 'male', member ? isDeceased(member) : false));
      }
    }),
  );

  const ns = 'http://www.w3.org/2000/svg';
  const styleEl = document.createElementNS(ns, 'style');
  styleEl.textContent = `
    text { font-family: "Segoe UI", system-ui, -apple-system, Roboto, sans-serif; }
    .ft-select-ring { opacity: 0; }
    .ft-link-path { fill: none; stroke: #94a3b8; stroke-width: 2; }
    .ft-link-path.gold-lineage { stroke: #d99b26; }
    .ft-spouse-line { stroke: #e11d48; stroke-width: 2; }
    .ft-spouse-line.gold-spouse { stroke: #d97706; }
  `;
  clone.insertBefore(styleEl, clone.firstChild);

  const bgRect = document.createElementNS(ns, 'rect');
  bgRect.setAttribute('x', String(bounds.minX));
  bgRect.setAttribute('y', String(bounds.minY));
  bgRect.setAttribute('width', String(bounds.width));
  bgRect.setAttribute('height', String(bounds.height));
  bgRect.setAttribute('fill', '#f8fafc');
  clone.insertBefore(bgRect, styleEl.nextSibling);

  const titleEl = document.createElementNS(ns, 'text');
  titleEl.setAttribute('x', String(bounds.minX + 24));
  titleEl.setAttribute('y', String(bounds.minY + 34));
  titleEl.setAttribute('font-size', '20');
  titleEl.setAttribute('font-weight', '700');
  titleEl.setAttribute('fill', '#0f172a');
  titleEl.textContent = treeName || 'Vanshavali Family Tree';
  clone.insertBefore(titleEl, bgRect.nextSibling);

  const serializer = new XMLSerializer();
  const svgString = `<?xml version="1.0" encoding="UTF-8"?>\n${serializer.serializeToString(clone)}`;
  return { svgString, width: bounds.width, height: bounds.height };
}

export async function exportTreeAsSvg(
  positions: Record<string, NodePosition>,
  members: readonly FamilyMember[],
  treeName: string,
): Promise<boolean> {
  const built = await buildStandaloneSvgString(positions, members, treeName);
  if (!built) return false;
  const blob = new Blob([built.svgString], { type: 'image/svg+xml;charset=utf-8' });
  triggerDownload(blob, `${slugifyFileName(treeName)}.svg`);
  return true;
}

export async function exportTreeAsPng(
  positions: Record<string, NodePosition>,
  members: readonly FamilyMember[],
  treeName: string,
): Promise<boolean> {
  const built = await buildStandaloneSvgString(positions, members, treeName);
  if (!built) return false;

  const maxDim = 8192;
  const scale = Math.min(2, maxDim / built.width, maxDim / built.height);
  const pixelWidth = Math.max(1, Math.round(built.width * scale));
  const pixelHeight = Math.max(1, Math.round(built.height * scale));

  const svgBlob = new Blob([built.svgString], { type: 'image/svg+xml;charset=utf-8' });
  const svgUrl = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not rasterize SVG tree.'));
      el.src = svgUrl;
    });

    const canvas = document.createElement('canvas');
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, pixelWidth, pixelHeight);
    ctx.drawImage(img, 0, 0, pixelWidth, pixelHeight);

    const pngBlob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!pngBlob) return false;
    triggerDownload(pngBlob, `${slugifyFileName(treeName)}.png`);
    return true;
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}

const GEDCOM_MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'] as const;

function formatGedcomDate(isoDate: string | undefined): string | null {
  if (!isoDate) return null;
  const match = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?/.exec(isoDate.trim());
  if (!match) return null;
  const year = match[1];
  const monthIdx = match[2] ? Number.parseInt(match[2], 10) - 1 : -1;
  const day = match[3] ? Number.parseInt(match[3], 10) : 0;
  if (monthIdx >= 0 && monthIdx < 12) {
    const mon = GEDCOM_MONTHS[monthIdx];
    return day > 0 ? `${day} ${mon} ${year}` : `${mon} ${year}`;
  }
  return year;
}

function formatGedcomName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return parts[0] || 'Unknown';
  const surname = parts[parts.length - 1];
  const given = parts.slice(0, -1).join(' ');
  return `${given} /${surname}/`;
}

function pushGedcomText(lines: string[], level: number, tag: string, value: string) {
  const cleanLines = value.replace(/\r\n/g, '\n').split('\n');
  lines.push(`${level} ${tag} ${cleanLines[0]}`);
  for (let i = 1; i < cleanLines.length; i += 1) {
    lines.push(`${level + 1} CONT ${cleanLines[i]}`);
  }
}

export function exportTreeAsGedcom(members: readonly FamilyMember[], treeName: string): void {
  type FamBucket = { id: string; husb?: string; wife?: string; children: string[] };
  const families: FamBucket[] = [];
  const famByKey = new Map<string, FamBucket>();
  const famsForIndi = new Map<string, string[]>();
  const famcForIndi = new Map<string, string>();
  const byId = new Map(members.map((m) => [m.id, m]));

  function getOrCreateFamily(aId: string | null, bId: string | null): FamBucket {
    const ids = [aId, bId].filter((x): x is string => Boolean(x && byId.has(x)));
    const sorted = [...new Set(ids)].sort();
    const key = sorted.join('::');
    const existing = famByKey.get(key);
    if (existing) return existing;

    const fam: FamBucket = { id: `F${families.length + 1}`, children: [] };
    if (sorted.length === 1) {
      const m = byId.get(sorted[0])!;
      if (m.gender === 'female') fam.wife = m.id;
      else fam.husb = m.id;
    } else if (sorted.length === 2) {
      const m1 = byId.get(sorted[0])!;
      const m2 = byId.get(sorted[1])!;
      if (m1.gender === 'female' && m2.gender !== 'female') {
        fam.wife = m1.id;
        fam.husb = m2.id;
      } else if (m2.gender === 'female' && m1.gender !== 'female') {
        fam.husb = m1.id;
        fam.wife = m2.id;
      } else {
        fam.husb = m1.id;
        fam.wife = m2.id;
      }
    }

    for (const parentId of [fam.husb, fam.wife]) {
      if (!parentId) continue;
      const list = famsForIndi.get(parentId) ?? [];
      if (!list.includes(fam.id)) list.push(fam.id);
      famsForIndi.set(parentId, list);
    }

    families.push(fam);
    famByKey.set(key, fam);
    return fam;
  }

  for (const m of members) {
    for (const pid of m.pids) {
      if (byId.has(pid)) {
        getOrCreateFamily(m.id, pid);
      }
    }
    if ((m.fid && byId.has(m.fid)) || (m.mid && byId.has(m.mid))) {
      const fam = getOrCreateFamily(m.fid, m.mid);
      fam.children.push(m.id);
      famcForIndi.set(m.id, fam.id);
    }
  }

  const lines: string[] = [
    '0 HEAD',
    '1 SOUR Vanshavali',
    '2 NAME Vanshavali Family Tree Explorer',
    '1 GEDC',
    '2 VERS 5.5.1',
    '2 FORM LINEAGE-LINKED',
    '1 CHAR UTF-8',
    `1 NOTE Exported from ${treeName || 'Vanshavali'}`,
  ];

  for (const m of members) {
    lines.push(`0 @I${m.id}@ INDI`);
    lines.push(`1 NAME ${formatGedcomName(m.name)}`);
    lines.push(`1 SEX ${m.gender === 'male' ? 'M' : m.gender === 'female' ? 'F' : 'U'}`);

    const dobStr = formatGedcomDate(m.dob);
    if (dobStr || m.birthplace) {
      lines.push('1 BIRT');
      if (dobStr) lines.push(`2 DATE ${dobStr}`);
      if (m.birthplace) lines.push(`2 PLAC ${m.birthplace}`);
    }

    if (isDeceased(m) || m.dod || m.passingPlace || m.restingPlace || m.causeOfDeath) {
      const dodStr = formatGedcomDate(m.dod);
      lines.push(dodStr || m.passingPlace || m.causeOfDeath ? '1 DEAT' : '1 DEAT Y');
      if (dodStr) lines.push(`2 DATE ${dodStr}`);
      if (m.passingPlace) lines.push(`2 PLAC ${m.passingPlace}`);
      if (m.causeOfDeath) lines.push(`2 CAUS ${m.causeOfDeath}`);
      if (m.restingPlace) {
        lines.push('1 BURI');
        lines.push(`2 PLAC ${m.restingPlace}`);
      }
    }

    if (m.city) {
      lines.push('1 RESI');
      lines.push(`2 PLAC ${m.city}`);
    }
    if (m.occupation) lines.push(`1 OCCU ${m.occupation}`);
    if (m.phone) lines.push(`1 PHON ${m.phone}`);
    if (m.email) lines.push(`1 EMAIL ${m.email}`);

    const noteParts = [m.notes, m.tribute ? `Memorial Tribute: ${m.tribute}` : '', m.bloodGroup ? `Blood Group: ${m.bloodGroup}` : '']
      .map((s) => s.trim())
      .filter(Boolean);
    if (noteParts.length > 0) {
      pushGedcomText(lines, 1, 'NOTE', noteParts.join('\n'));
    }

    const famc = famcForIndi.get(m.id);
    if (famc) lines.push(`1 FAMC @${famc}@`);
    for (const fams of famsForIndi.get(m.id) ?? []) {
      lines.push(`1 FAMS @${fams}@`);
    }
  }

  for (const fam of families) {
    lines.push(`0 @${fam.id}@ FAM`);
    if (fam.husb) lines.push(`1 HUSB @I${fam.husb}@`);
    if (fam.wife) lines.push(`1 WIFE @I${fam.wife}@`);
    for (const childId of fam.children) {
      lines.push(`1 CHIL @I${childId}@`);
    }
  }

  lines.push('0 TRLR');
  const blob = new Blob([`${lines.join('\r\n')}\r\n`], { type: 'text/plain;charset=utf-8' });
  triggerDownload(blob, `${slugifyFileName(treeName)}.ged`);
}

function parseGedcomDateToIso(raw: string): string {
  const clean = raw.trim().toUpperCase().replace(/^(ABT|EST|CAL|BEF|AFT)\s+/, '');
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) return clean;

  const fullMatch = /^(\d{1,2})\s+([A-Z]{3})\s+(\d{4})$/.exec(clean);
  if (fullMatch) {
    const mon = GEDCOM_MONTHS.indexOf(fullMatch[2] as (typeof GEDCOM_MONTHS)[number]);
    if (mon >= 0) {
      const mm = String(mon + 1).padStart(2, '0');
      const dd = String(Number.parseInt(fullMatch[1], 10)).padStart(2, '0');
      return `${fullMatch[3]}-${mm}-${dd}`;
    }
  }

  const monYearMatch = /^([A-Z]{3})\s+(\d{4})$/.exec(clean);
  if (monYearMatch) {
    const mon = GEDCOM_MONTHS.indexOf(monYearMatch[1] as (typeof GEDCOM_MONTHS)[number]);
    if (mon >= 0) {
      return `${monYearMatch[2]}-${String(mon + 1).padStart(2, '0')}-01`;
    }
  }

  const yearMatch = /^(\d{4})$/.exec(clean);
  if (yearMatch) return `${yearMatch[1]}-01-01`;
  return '';
}

export function parseGedcomToImportMembers(gedText: string): Record<string, unknown>[] {
  type RawIndi = {
    id: string;
    name: string;
    gender: 'male' | 'female' | 'other';
    status: 'Living' | 'Deceased';
    dob: string;
    dod: string;
    birthplace: string;
    passingPlace: string;
    restingPlace: string;
    causeOfDeath: string;
    city: string;
    occupation: string;
    phone: string;
    email: string;
    notes: string;
    fid: string | null;
    mid: string | null;
    pids: string[];
  };
  type RawFam = { husb: string | null; wife: string | null; children: string[] };

  const lines = gedText.replace(/\r\n/g, '\n').split('\n');
  const indis = new Map<string, RawIndi>();
  const fams: RawFam[] = [];

  let recordKind: 'INDI' | 'FAM' | null = null;
  let currentIndi: RawIndi | null = null;
  let currentFam: RawFam | null = null;
  let level1Tag = '';

  const stripXref = (v: string) => v.trim().replace(/^@+|@+$/g, '');

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    const match = /^(\d+)\s+(?:(@[^@]+@)\s+)?([A-Z0-9_]+)(?:\s+(.*))?$/i.exec(trimmed);
    if (!match) continue;

    const level = Number.parseInt(match[1], 10);
    const xref = match[2] ? stripXref(match[2]) : '';
    const tag = match[3].toUpperCase();
    const rest = (match[4] ?? '').trim();

    if (level === 0) {
      level1Tag = '';
      if (tag === 'INDI' && xref) {
        recordKind = 'INDI';
        currentFam = null;
        currentIndi = {
          id: xref.slice(0, 50),
          name: 'Unnamed Member',
          gender: 'male',
          status: 'Living',
          dob: '',
          dod: '',
          birthplace: '',
          passingPlace: '',
          restingPlace: '',
          causeOfDeath: '',
          city: '',
          occupation: '',
          phone: '',
          email: '',
          notes: '',
          fid: null,
          mid: null,
          pids: [],
        };
        indis.set(currentIndi.id, currentIndi);
      } else if (tag === 'FAM') {
        recordKind = 'FAM';
        currentIndi = null;
        currentFam = { husb: null, wife: null, children: [] };
        fams.push(currentFam);
      } else {
        recordKind = null;
        currentIndi = null;
        currentFam = null;
      }
      continue;
    }

    if (recordKind === 'INDI' && currentIndi) {
      if (level === 1) {
        level1Tag = tag;
        if (tag === 'NAME') {
          const cleanName = rest.replace(/\//g, '').replace(/\s+/g, ' ').trim();
          if (cleanName) currentIndi.name = cleanName.slice(0, 150);
        } else if (tag === 'SEX') {
          const s = rest.toUpperCase();
          currentIndi.gender = s === 'F' ? 'female' : s === 'M' ? 'male' : 'other';
        } else if (tag === 'DEAT') {
          currentIndi.status = 'Deceased';
        } else if (tag === 'OCCU') {
          currentIndi.occupation = rest.slice(0, 120);
        } else if (tag === 'PHON') {
          currentIndi.phone = rest.slice(0, 30);
        } else if (tag === 'EMAIL') {
          currentIndi.email = rest.slice(0, 150);
        } else if (tag === 'NOTE') {
          currentIndi.notes = currentIndi.notes ? `${currentIndi.notes}\n${rest}` : rest;
        }
      } else if (level === 2) {
        if (level1Tag === 'BIRT' && tag === 'DATE') currentIndi.dob = parseGedcomDateToIso(rest);
        else if (level1Tag === 'BIRT' && tag === 'PLAC') currentIndi.birthplace = rest.slice(0, 150);
        else if (level1Tag === 'DEAT' && tag === 'DATE') {
          currentIndi.status = 'Deceased';
          currentIndi.dod = parseGedcomDateToIso(rest);
        } else if (level1Tag === 'DEAT' && tag === 'PLAC') currentIndi.passingPlace = rest.slice(0, 150);
        else if (level1Tag === 'DEAT' && tag === 'CAUS') currentIndi.causeOfDeath = rest.slice(0, 200);
        else if (level1Tag === 'BURI' && tag === 'PLAC') currentIndi.restingPlace = rest.slice(0, 150);
        else if (level1Tag === 'RESI' && tag === 'PLAC' && !currentIndi.city) currentIndi.city = rest.slice(0, 150);
        else if (level1Tag === 'NOTE' && tag === 'CONT') currentIndi.notes += `\n${rest}`;
        else if (level1Tag === 'NOTE' && tag === 'CONC') currentIndi.notes += rest;
      }
    } else if (recordKind === 'FAM' && currentFam && level === 1) {
      const refId = stripXref(rest).slice(0, 50);
      if (!refId) continue;
      if (tag === 'HUSB') currentFam.husb = refId;
      else if (tag === 'WIFE') currentFam.wife = refId;
      else if (tag === 'CHIL') currentFam.children.push(refId);
    }
  }

  for (const fam of fams) {
    const husb = fam.husb && indis.has(fam.husb) ? indis.get(fam.husb)! : null;
    const wife = fam.wife && indis.has(fam.wife) ? indis.get(fam.wife)! : null;
    if (husb && wife && husb.id !== wife.id) {
      if (!husb.pids.includes(wife.id)) husb.pids.push(wife.id);
      if (!wife.pids.includes(husb.id)) wife.pids.push(husb.id);
    }
    for (const childId of fam.children) {
      const child = indis.get(childId);
      if (!child) continue;
      if (husb && husb.id !== child.id && !child.fid) child.fid = husb.id;
      if (wife && wife.id !== child.id && !child.mid) child.mid = wife.id;
    }
  }

  return Array.from(indis.values()).map((m) => ({
    id: m.id,
    name: m.name,
    gender: m.gender,
    status: m.status,
    dob: m.dob || null,
    dod: m.dod || null,
    passingPlace: m.passingPlace || null,
    restingPlace: m.restingPlace || null,
    causeOfDeath: m.causeOfDeath || null,
    occupation: m.occupation || null,
    birthplace: m.birthplace || null,
    city: m.city || null,
    phone: m.phone || null,
    email: m.email || null,
    notes: m.notes || null,
    fid: m.fid,
    mid: m.mid,
    pids: m.pids,
  }));
}
