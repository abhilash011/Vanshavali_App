import { IconLabel } from '../../components/AppIcon';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MobileCornerAccountMenu } from '../../components/MobileCornerAccountMenu';
import { AppMenuButton } from '../../context/AppMenuContext';
import { formatDate, isDeceased } from '../../engine/treeEngine';
import { useLanguage } from '../../i18n/translations';
import { getTreeMetadata, listTreeMembers, listTrees } from '../../services/apiClient';
import { COLORS } from '../../theme/tokens';
import type { FamilyMember, MemberPlaceInfo } from '../../types/models';

type EventKind = 'birthday' | 'anniversary' | 'memorial';

type MilestoneRow = {
  uid: string;
  kind: EventKind;
  title: string;
  subtitle: string;
  daysUntil: number;
  yearsLabel: string;
};

function daysUntilNext(iso: string): { daysUntil: number; yearsCount: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim());
  if (!m) return null;
  const startYear = Number.parseInt(m[1], 10);
  const month = Number.parseInt(m[2], 10) - 1;
  const day = Number.parseInt(m[3], 10);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let next = new Date(today.getFullYear(), month, day);
  if (next < today) next = new Date(today.getFullYear() + 1, month, day);
  return {
    daysUntil: Math.round((next.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)),
    yearsCount: Math.max(0, next.getFullYear() - startYear),
  };
}

export default function MilestonesAndMapScreen() {
  const { t } = useLanguage();
  const [members, setMembers] = useState<FamilyMember[]>([]);
  const [places, setPlaces] = useState<Array<MemberPlaceInfo & { memberName: string }>>([]);
  const [filter, setFilter] = useState<'all' | EventKind>('all');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const trees = await listTrees();
      if (!trees[0]) {
        setLoading(false);
        setRefreshing(false);
        return;
      }
      const [mList, meta] = await Promise.all([
        listTreeMembers(trees[0].treeId),
        getTreeMetadata(trees[0].treeId),
      ]);
      setMembers(mList);
      const byId = new Map(mList.map((x) => [x.id, x]));
      setPlaces(
        meta.places.map((p) => ({
          ...p,
          memberName: byId.get(String(p.memberId ?? ''))?.name || 'Family Member',
        })),
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const events = useMemo(() => {
    const out: MilestoneRow[] = [];
    const seenPairs = new Set<string>();
    const byId = new Map(members.map((m) => [m.id, m]));

    for (const m of members) {
      const deceased = isDeceased(m);
      if (m.dob && !deceased) {
        const occ = daysUntilNext(m.dob);
        if (occ) {
          out.push({
            uid: `bday-${m.id}`,
            kind: 'birthday',
            title: `${m.name}'s Birthday`,
            subtitle: `Born ${formatDate(m.dob)}`,
            daysUntil: occ.daysUntil,
            yearsLabel: occ.yearsCount > 0 ? `Turns ${occ.yearsCount}` : 'Birthday',
          });
        }
      }
      if (deceased && m.dod) {
        const occ = daysUntilNext(m.dod);
        if (occ) {
          out.push({
            uid: `mem-${m.id}`,
            kind: 'memorial',
            title: `Late ${m.name} Remembrance`,
            subtitle: `Passed ${formatDate(m.dod)}`,
            daysUntil: occ.daysUntil,
            yearsLabel: `${occ.yearsCount} yr memorial`,
          });
        }
      }
      for (const p of m.partnerships ?? []) {
        if (!p.startDate) continue;
        const pairKey = [m.id, p.partnerId].sort().join('::');
        if (seenPairs.has(pairKey)) continue;
        seenPairs.add(pairKey);
        const occ = daysUntilNext(p.startDate);
        const partner = byId.get(p.partnerId);
        if (occ && partner) {
          out.push({
            uid: `ann-${pairKey}`,
            kind: 'anniversary',
            title: `${m.name} & ${partner.name}`,
            subtitle: `${p.relationshipType} anniversary · ${formatDate(p.startDate)}`,
            daysUntil: occ.daysUntil,
            yearsLabel: `${occ.yearsCount} yrs`,
          });
        }
      }
    }

    return out.sort((a, b) => a.daysUntil - b.daysUntil);
  }, [members]);

  const filteredEvents = filter === 'all' ? events : events.filter((e) => e.kind === filter);

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.topbar}>
        <AppMenuButton />
        <Text style={styles.topbarTitle}>{t('milestones')}</Text>
        <MobileCornerAccountMenu />
      </View>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void loadData(); }} />}
      >
        <Text style={styles.eyebrow}>FAMILY TIMELINE &amp; PLACES</Text>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginVertical: 10 }}>
          {(['all', 'birthday', 'anniversary', 'memorial'] as const).map((k) => (
            <Pressable key={k} style={[styles.chip, filter === k && styles.chipActive]} onPress={() => setFilter(k)}>
              <IconLabel
                icon={k === 'anniversary' ? 'heart' : k === 'memorial' ? 'sparkles' : 'calendar'}
                size={14}
                textStyle={[styles.chipText, filter === k && styles.chipTextActive]}
              >
                {k === 'all' ? `All (${events.length})` : k === 'birthday' ? 'Birthdays' : k === 'anniversary' ? 'Anniversaries' : 'Memorials'}
              </IconLabel>
            </Pressable>
          ))}
        </ScrollView>

        {loading ? (
          <ActivityIndicator color={COLORS.navy} />
        ) : filteredEvents.length === 0 ? (
          <Text style={styles.emptyText}>No upcoming milestones recorded yet.</Text>
        ) : (
          filteredEvents.map((ev) => (
            <View key={ev.uid} style={styles.rowCard}>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>{ev.title}</Text>
                <Text style={styles.rowSub}>{ev.subtitle}</Text>
              </View>
              <View style={styles.badge}>
                <Text style={styles.badgeText}>
                  {ev.daysUntil === 0 ? 'Today' : ev.daysUntil === 1 ? 'Tomorrow' : `In ${ev.daysUntil}d`}
                </Text>
                <Text style={styles.badgeSub}>{ev.yearsLabel}</Text>
              </View>
            </View>
          ))
        )}

        <Text style={[styles.heading, { marginTop: 22 }]}>{t('familyMap')} ({places.length})</Text>
        {places.length === 0 ? (
          <Text style={styles.emptyText}>Save GPS coordinates in Member Edit or Profile to view family places here.</Text>
        ) : (
          places.map((p) => (
            <Pressable
              key={p.placeId}
              style={styles.rowCard}
              onPress={() => void Linking.openURL(`https://www.google.com/maps?q=${p.latitude},${p.longitude}`)}
            >
              <View style={{ flex: 1 }}>
                <IconLabel icon="pin" size={16} textStyle={styles.rowTitle}>{p.memberName}</IconLabel>
                <Text style={styles.rowSub}>
                  {p.placeLabel} {p.notes ? `· ${p.notes}` : ''} ({p.latitude.toFixed(3)}, {p.longitude.toFixed(3)})
                </Text>
              </View>
              <IconLabel icon="arrowUpRight" size={14} textStyle={styles.mapLink}>Maps</IconLabel>
            </Pressable>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: COLORS.bgCream },
  topbar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderColor: '#E2E8F0',
  },
  topbarTitle: { flex: 1, color: COLORS.navy, fontFamily: 'serif', fontSize: 19, fontWeight: '700' },
  scroll: { padding: 20, gap: 10, paddingBottom: 34 },
  eyebrow: { color: COLORS.goldDark, fontSize: 11, fontWeight: '800', letterSpacing: 1.2 },
  heading: { color: COLORS.navy, fontFamily: 'serif', fontSize: 22, fontWeight: '700' },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 99, backgroundColor: '#fff', borderWidth: 1, borderColor: COLORS.border, marginRight: 8 },
  chipActive: { backgroundColor: COLORS.navy, borderColor: COLORS.navy },
  chipText: { fontSize: 12.5, fontWeight: '700', color: COLORS.navy },
  chipTextActive: { color: COLORS.gold },
  emptyText: { color: COLORS.textMuted, fontSize: 13.5, marginVertical: 10 },
  rowCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  rowTitle: { color: COLORS.navy, fontSize: 14.5, fontWeight: '800' },
  rowSub: { color: COLORS.textMuted, fontSize: 12.5, marginTop: 2 },
  badge: { alignItems: 'flex-end' },
  badgeText: { color: COLORS.goldDark, fontWeight: '800', fontSize: 12.5 },
  badgeSub: { color: COLORS.textMuted, fontSize: 11 },
  mapLink: { color: COLORS.navy, fontWeight: '800', fontSize: 13 },
});
