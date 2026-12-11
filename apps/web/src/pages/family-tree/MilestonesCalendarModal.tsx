import { useMemo, useState } from 'react';
import { Icon } from '../../components/Icons';
import { formatDate, isDeceased } from './treeEngine';
import type { FamilyMember } from './types';

type MilestoneKind = 'birthday' | 'anniversary' | 'memorial';

type MilestoneEvent = {
  uid: string;
  kind: MilestoneKind;
  title: string;
  subtitle: string;
  dateIso: string;
  daysUntil: number;
  yearsLabel: string;
  memberId: string;
};

type MilestonesCalendarModalProps = {
  open: boolean;
  members: readonly FamilyMember[];
  onClose: () => void;
  onSelectMember: (memberId: string) => void;
};

function daysUntilNextOccurrence(iso: string): { daysUntil: number; nextYear: number; yearsCount: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim());
  if (!match) return null;
  const startYear = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10) - 1;
  const day = Number.parseInt(match[3], 10);
  if (month < 0 || month > 11 || day < 1 || day > 31) return null;

  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let next = new Date(today.getFullYear(), month, day);
  if (next < today) {
    next = new Date(today.getFullYear() + 1, month, day);
  }
  const diffDays = Math.round((next.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  return {
    daysUntil: diffDays,
    nextYear: next.getFullYear(),
    yearsCount: Math.max(0, next.getFullYear() - startYear),
  };
}

function formatCountdown(days: number): string {
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  return `In ${days} days`;
}

export function MilestonesCalendarModal({
  open,
  members,
  onClose,
  onSelectMember,
}: MilestonesCalendarModalProps) {
  const [filter, setFilter] = useState<'all' | MilestoneKind>('all');

  const events = useMemo(() => {
    const list: MilestoneEvent[] = [];
    const seenPairs = new Set<string>();
    const byId = new Map(members.map((m) => [m.id, m]));

    for (const m of members) {
      const deceased = isDeceased(m);
      if (m.dob && !deceased) {
        const occ = daysUntilNextOccurrence(m.dob);
        if (occ) {
          list.push({
            uid: `bday-${m.id}`,
            kind: 'birthday',
            title: `${m.name}'s Birthday`,
            subtitle: `Born ${formatDate(m.dob)}`,
            dateIso: m.dob,
            daysUntil: occ.daysUntil,
            yearsLabel: occ.yearsCount > 0 ? `Turns ${occ.yearsCount}` : 'Birthday',
            memberId: m.id,
          });
        }
      }

      if (deceased && m.dod) {
        const occ = daysUntilNextOccurrence(m.dod);
        if (occ) {
          list.push({
            uid: `mem-${m.id}`,
            kind: 'memorial',
            title: `Late ${m.name} Remembrance`,
            subtitle: `Passed ${formatDate(m.dod)}${m.restingPlace ? ` · ${m.restingPlace}` : ''}`,
            dateIso: m.dod,
            daysUntil: occ.daysUntil,
            yearsLabel: occ.yearsCount > 0 ? `${occ.yearsCount} yr memorial` : 'Memorial',
            memberId: m.id,
          });
        }
      }

      for (const p of m.partnerships ?? []) {
        if (!p.startDate || p.relationshipType === 'Divorced') continue;
        const pairKey = [m.id, p.partnerId].sort().join('-');
        if (seenPairs.has(pairKey)) continue;
        seenPairs.add(pairKey);

        const partner = byId.get(p.partnerId);
        if (!partner) continue;
        const occ = daysUntilNextOccurrence(p.startDate);
        if (occ) {
          list.push({
            uid: `anniv-${pairKey}`,
            kind: 'anniversary',
            title: `${m.name} & ${partner.name}`,
            subtitle: `${p.relationshipType} anniversary · ${formatDate(p.startDate)}`,
            dateIso: p.startDate,
            daysUntil: occ.daysUntil,
            yearsLabel: occ.yearsCount > 0 ? `${occ.yearsCount} yrs` : 'Anniversary',
            memberId: m.id,
          });
        }
      }
    }

    list.sort((a, b) => a.daysUntil - b.daysUntil || a.title.localeCompare(b.title));
    return list;
  }, [members]);

  if (!open) return null;

  const visibleEvents = filter === 'all' ? events : events.filter((e) => e.kind === filter);

  return (
    <div className="ft-modal-backdrop open" role="dialog" aria-modal="true" aria-labelledby="ft-milestones-title">
      <div className="ft-modal">
        <div className="ft-modal-header">
          <span id="ft-milestones-title" className="ft-heading-icon"><Icon name="calendar" size={18} /> Birthdays, Anniversaries &amp; Remembrance</span>
          <button className="ft-btn" type="button" onClick={onClose} aria-label="Close modal">
            <Icon name="close" size={16} />
          </button>
        </div>
        <div className="ft-modal-body">
          <div className="ft-milestone-tabs">
            {(
              [
                ['all', `All (${events.length})`, 'calendar'],
                ['birthday', 'Birthdays', 'calendar'],
                ['anniversary', 'Anniversaries', 'heart'],
                ['memorial', 'Memorials', 'sparkles'],
              ] as const
            ).map(([key, label, glyph]) => (
              <button
                key={key}
                type="button"
                className={`ft-btn${filter === key ? ' ft-btn-primary' : ''}`}
                onClick={() => setFilter(key)}
              >
                <Icon name={glyph} size={15} /> {label}
              </button>
            ))}
          </div>

          <div className="ft-trash-list" style={{ marginTop: 12 }}>
            {visibleEvents.length === 0 ? (
              <div style={{ textAlign: 'center', padding: 24, color: '#64748b' }}>
                No dates recorded in this category yet. Add dates of birth, marriage, or passing on member profiles.
              </div>
            ) : (
              visibleEvents.map((ev) => (
                <button
                  key={ev.uid}
                  type="button"
                  className={`ft-milestone-row is-${ev.kind}`}
                  onClick={() => {
                    onClose();
                    onSelectMember(ev.memberId);
                  }}
                >
                  <div style={{ textAlign: 'left' }}>
                    <div className="ft-trash-row-name">
                      <Icon name={ev.kind === 'memorial' ? 'sparkles' : ev.kind === 'anniversary' ? 'heart' : 'calendar'} size={14} /> {ev.title}
                    </div>
                    <div className="ft-trash-row-meta">{ev.subtitle}</div>
                  </div>
                  <div className="ft-milestone-badges">
                    <span className="ft-milestone-when">{formatCountdown(ev.daysUntil)}</span>
                    <small>{ev.yearsLabel}</small>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
        <div className="ft-modal-footer">
          <button className="ft-btn" type="button" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
