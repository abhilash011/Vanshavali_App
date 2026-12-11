import { AppIcon, IconLabel } from './AppIcon';
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { formatDate, getInitials, isDeceased } from '../engine/treeEngine';
import { useLanguage } from '../i18n/translations';
import { getAuthHeaders } from '../services/apiClient';
import { COLORS } from '../theme/tokens';
import type {
  DashboardTree,
  FamilyMember,
  MemberLocationInfo,
  MemberPlaceInfo,
  TreeMemorialItem,
} from '../types/models';

// ── TreeFormModal (New Tree / Tree Settings) ───────────────────────────────

type TreeFormModalProps = {
  visible: boolean;
  editingTree: DashboardTree | null;
  members: readonly FamilyMember[];
  saving: boolean;
  errorMessage?: string | null;
  onClose: () => void;
  onSave: (payload: { treeName: string; description: string | null; defaultRootMemberId?: number | null }) => Promise<void>;
  onDelete?: (treeId: number, force: boolean) => Promise<void>;
};

export function TreeFormModal({
  visible,
  editingTree,
  members,
  saving,
  errorMessage,
  onClose,
  onSave,
  onDelete,
}: TreeFormModalProps) {
  const { t } = useLanguage();
  const [name, setName] = useState(editingTree?.treeName ?? '');
  const [desc, setDesc] = useState(editingTree?.description ?? '');
  const [rootId, setRootId] = useState<string>(
    editingTree?.defaultRootMemberId ? String(editingTree.defaultRootMemberId) : '',
  );

  React.useEffect(() => {
    if (visible) {
      setName(editingTree?.treeName ?? '');
      setDesc(editingTree?.description ?? '');
      setRootId(editingTree?.defaultRootMemberId ? String(editingTree.defaultRootMemberId) : '');
    }
  }, [visible, editingTree]);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <IconLabel icon={editingTree ? 'settings' : 'plus'} size={18} textStyle={styles.title}>
              {editingTree ? t('treeSettings') : t('newTree')}
            </IconLabel>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close dialog" hitSlop={8}>
              <AppIcon name="close" size={20} color="#FFFFFF" />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.body}>
            {errorMessage ? <Text style={styles.errorText}>{errorMessage}</Text> : null}

            <Text style={styles.label}>FAMILY TREE NAME *</Text>
            <TextInput
              style={styles.input}
              value={name}
              onChangeText={setName}
              placeholder="e.g. Deshpande Ancestral Lineage"
              placeholderTextColor="#94A3B8"
            />

            <Text style={styles.label}>DESCRIPTION</Text>
            <TextInput
              style={[styles.input, { minHeight: 72, textAlignVertical: 'top' }]}
              value={desc}
              onChangeText={setDesc}
              multiline
              placeholder="Origin village, heritage notes..."
              placeholderTextColor="#94A3B8"
            />

            {editingTree && members.length > 0 && (
              <>
                <Text style={styles.label}>DEFAULT ROOT ANCESTOR</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 4 }}>
                  <Pressable
                    style={[styles.chip, !rootId && styles.chipActive]}
                    onPress={() => setRootId('')}
                  >
                    <Text style={[styles.chipText, !rootId && styles.chipTextActive]}>Auto Top Ancestor</Text>
                  </Pressable>
                  {members.map((m) => (
                    <Pressable
                      key={m.id}
                      style={[styles.chip, rootId === m.id && styles.chipActive]}
                      onPress={() => setRootId(m.id)}
                    >
                      <Text style={[styles.chipText, rootId === m.id && styles.chipTextActive]}>
                        {m.name}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
              </>
            )}

            <Pressable
              style={styles.primaryBtn}
              disabled={saving || !name.trim()}
              onPress={() =>
                void onSave({
                  treeName: name.trim(),
                  description: desc.trim() || null,
                  defaultRootMemberId: rootId ? Number.parseInt(rootId, 10) : null,
                })
              }
            >
              {saving ? (
                <ActivityIndicator color={COLORS.navy} />
              ) : (
                <Text style={styles.primaryBtnText}>{editingTree ? 'Save Settings' : 'Create Family Tree'}</Text>
              )}
            </Pressable>

            {editingTree && onDelete && (
              <Pressable
                style={styles.dangerBtn}
                disabled={saving}
                onPress={() => {
                  Alert.alert(
                    'Delete Family Tree?',
                    `Delete "${editingTree.treeName}"? If it has members, you can confirm removing all its members too.`,
                    [
                      { text: 'Cancel', style: 'cancel' },
                      {
                        text: 'Delete Tree',
                        style: 'destructive',
                        onPress: () => void onDelete(editingTree.treeId, editingTree.memberCount > 0),
                      },
                    ],
                  );
                }}
              >
                <IconLabel icon="trash" size={15} textStyle={styles.dangerBtnText}>Delete Tree</IconLabel>
              </Pressable>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

// ── MemorialGalleryModal (Memorials) ───────────────────────────────────────

type MemorialGalleryModalProps = {
  visible: boolean;
  members: readonly FamilyMember[];
  memorials: readonly TreeMemorialItem[] | null;
  loading: boolean;
  onClose: () => void;
  onSelectMemorial: (memberId: string) => void;
};

export function MemorialGalleryModal({
  visible,
  members,
  memorials,
  loading,
  onClose,
  onSelectMemorial,
}: MemorialGalleryModalProps) {
  const { t } = useLanguage();
  const authHeaders = useMemo(() => getAuthHeaders(), []);

  const list = useMemo(() => {
    if (memorials && memorials.length > 0) return memorials;
    return members
      .filter(isDeceased)
      .map((m) => ({
        id: m.id,
        name: m.name,
        gender: m.gender,
        dob: m.dob,
        dod: m.dod,
        passingPlace: m.passingPlace ?? '',
        restingPlace: m.restingPlace ?? '',
        causeOfDeath: m.causeOfDeath ?? '',
        tribute: m.tribute ?? '',
        img: m.img ?? '',
      }));
  }, [memorials, members]);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={[styles.header, { backgroundColor: '#92400E' }]}>
            <IconLabel icon="sparkles" size={18} textStyle={styles.title}>{t('memorials')} ({list.length})</IconLabel>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close dialog" hitSlop={8}>
              <AppIcon name="close" size={20} color="#FFFFFF" />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.body}>
            {loading ? (
              <ActivityIndicator color="#B45309" style={{ marginVertical: 24 }} />
            ) : list.length === 0 ? (
              <Text style={styles.emptyText}>No memorial profiles recorded in this family tree yet.</Text>
            ) : (
              list.map((item) => (
                <Pressable
                  key={item.id}
                  style={styles.memorialCard}
                  onPress={() => {
                    onClose();
                    onSelectMemorial(item.id);
                  }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                    <View style={styles.memAvatar}>
                      {item.img ? (
                        <Image source={{ uri: item.img, headers: authHeaders }} style={styles.fullImg} />
                      ) : (
                        <Text style={styles.memAvatarText}>{getInitials(item.name)}</Text>
                      )}
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.memName}>Late {item.name}</Text>
                      <Text style={styles.memDates}>
                        {item.dob ? formatDate(item.dob) : '?'} — {item.dod ? formatDate(item.dod) : 'Remembered'}
                      </Text>
                      {item.restingPlace || item.passingPlace ? (
                        <Text style={styles.memSub}>
                          {[item.passingPlace, item.restingPlace].filter(Boolean).join(' · ')}
                        </Text>
                      ) : null}
                    </View>
                    <IconLabel icon="arrowRight" size={14} textStyle={styles.jumpLink}>Locate</IconLabel>
                  </View>
                  {item.tribute ? <Text style={styles.tribute}>“{item.tribute}”</Text> : null}
                </Pressable>
              ))
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

// ── FamilyMapModal (Family Locations) ─────────────────────────────────────

type FamilyMapModalProps = {
  visible: boolean;
  members: readonly FamilyMember[];
  placesByMemberId: Record<string, MemberPlaceInfo[]>;
  locationsByMemberId: Record<string, MemberLocationInfo>;
  onClose: () => void;
  onSelectMember: (memberId: string) => void;
};

export function FamilyMapModal({
  visible,
  members,
  placesByMemberId,
  locationsByMemberId,
  onClose,
  onSelectMember,
}: FamilyMapModalProps) {
  const { t } = useLanguage();
  const [query, setQuery] = useState('');

  const pins = useMemo(() => {
    const out: Array<{
      uid: string;
      member: FamilyMember;
      placeLabel: string;
      latitude: number;
      longitude: number;
      notes: string;
    }> = [];
    for (const member of members) {
      const savedPlaces = placesByMemberId[member.id];
      if (savedPlaces?.length) {
        savedPlaces.forEach((p, idx) => {
          out.push({
            uid: `${member.id}-p-${p.placeId ?? idx}`,
            member,
            placeLabel: p.placeLabel || 'Saved Place',
            latitude: Number(p.latitude),
            longitude: Number(p.longitude),
            notes: p.notes ?? '',
          });
        });
      }
      const loc = locationsByMemberId[member.id];
      if (loc?.currentLat != null && loc.currentLng != null) {
        out.push({
          uid: `${member.id}-cur`,
          member,
          placeLabel: loc.currentLabel || 'Current Home',
          latitude: Number(loc.currentLat),
          longitude: Number(loc.currentLng),
          notes: '',
        });
      }
      if (loc?.residenceLat != null && loc.residenceLng != null) {
        out.push({
          uid: `${member.id}-res`,
          member,
          placeLabel: loc.residenceLabel || 'Home Town',
          latitude: Number(loc.residenceLat),
          longitude: Number(loc.residenceLng),
          notes: '',
        });
      }
    }
    const q = query.trim().toLowerCase();
    if (!q) return out;
    return out.filter(
      (p) =>
        p.member.name.toLowerCase().includes(q) ||
        p.placeLabel.toLowerCase().includes(q) ||
        p.notes.toLowerCase().includes(q),
    );
  }, [members, placesByMemberId, locationsByMemberId, query]);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <IconLabel icon="map" size={18} textStyle={styles.title}>{t('familyMap')} ({pins.length})</IconLabel>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close dialog" hitSlop={8}>
              <AppIcon name="close" size={20} color="#FFFFFF" />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.body}>
            <TextInput
              style={styles.input}
              value={query}
              onChangeText={setQuery}
              placeholder="Filter places by member or label..."
              placeholderTextColor="#94A3B8"
            />
            {pins.length === 0 ? (
              <Text style={styles.emptyText}>
                No pinned family coordinates yet. Edit any member profile to add GPS locations or saved places.
              </Text>
            ) : (
              pins.map((pin) => (
                <View key={pin.uid} style={styles.pinCard}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.memName}>{pin.member.name}</Text>
                    <Text style={styles.memSub}>{pin.placeLabel}</Text>
                    <Text style={styles.coordLine}>
                      {pin.latitude.toFixed(4)}, {pin.longitude.toFixed(4)}
                      {pin.notes ? ` · ${pin.notes}` : ''}
                    </Text>
                  </View>
                  <View style={{ gap: 6 }}>
                    <Pressable
                      style={styles.smallNavyBtn}
                      onPress={() =>
                        void Linking.openURL(`https://maps.google.com/?q=${pin.latitude},${pin.longitude}`)
                      }
                    >
                      <IconLabel icon="arrowUpRight" size={14} textStyle={styles.smallNavyText}>Open Maps</IconLabel>
                    </Pressable>
                    <Pressable
                      style={styles.smallGoldBtn}
                      onPress={() => {
                        onClose();
                        onSelectMember(pin.member.id);
                      }}
                    >
                      <Text style={styles.smallGoldText}>Locate in Tree</Text>
                    </Pressable>
                  </View>
                </View>
              ))
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

// ── TreeMilestonesModal (Milestones) ──────────────────────────────────────

type TreeMilestonesModalProps = {
  visible: boolean;
  members: readonly FamilyMember[];
  onClose: () => void;
  onSelectMember: (memberId: string) => void;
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

export function TreeMilestonesModal({
  visible,
  members,
  onClose,
  onSelectMember,
}: TreeMilestonesModalProps) {
  const { t } = useLanguage();
  const [filter, setFilter] = useState<'all' | 'birthday' | 'anniversary' | 'memorial'>('all');

  const events = useMemo(() => {
    const out: Array<{
      uid: string;
      kind: 'birthday' | 'anniversary' | 'memorial';
      title: string;
      subtitle: string;
      daysUntil: number;
      yearsLabel: string;
      memberId: string;
    }> = [];
    const seenPairs = new Set<string>();
    const byId = new Map(members.map((m) => [m.id, m]));

    for (const m of members) {
      const dec = isDeceased(m);
      if (m.dob && !dec) {
        const occ = daysUntilNext(m.dob);
        if (occ) {
          out.push({
            uid: `b-${m.id}`,
            kind: 'birthday',
            title: `${m.name}'s Birthday`,
            subtitle: `Born ${formatDate(m.dob)}`,
            daysUntil: occ.daysUntil,
            yearsLabel: occ.yearsCount > 0 ? `Turns ${occ.yearsCount}` : 'Birthday',
            memberId: m.id,
          });
        }
      }
      if (dec && m.dod) {
        const occ = daysUntilNext(m.dod);
        if (occ) {
          out.push({
            uid: `m-${m.id}`,
            kind: 'memorial',
            title: `Late ${m.name}`,
            subtitle: `Passed ${formatDate(m.dod)}${m.restingPlace ? ` · ${m.restingPlace}` : ''}`,
            daysUntil: occ.daysUntil,
            yearsLabel: `${occ.yearsCount} yr memorial`,
            memberId: m.id,
          });
        }
      }
      for (const p of m.partnerships ?? []) {
        if (p.relationshipType !== 'Married' || !p.startDate) continue;
        const pairKey = [m.id, p.partnerId].sort().join('|');
        if (seenPairs.has(pairKey)) continue;
        seenPairs.add(pairKey);
        const partner = byId.get(p.partnerId);
        if (!partner) continue;
        const occ = daysUntilNext(p.startDate);
        if (occ) {
          out.push({
            uid: `a-${pairKey}`,
            kind: 'anniversary',
            title: `${m.name} & ${partner.name}`,
            subtitle: `Married ${formatDate(p.startDate)}`,
            daysUntil: occ.daysUntil,
            yearsLabel: `${occ.yearsCount} yrs`,
            memberId: m.id,
          });
        }
      }
    }
    return out.sort((a, b) => a.daysUntil - b.daysUntil);
  }, [members]);

  const filtered = filter === 'all' ? events : events.filter((e) => e.kind === filter);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <IconLabel icon="calendar" size={18} textStyle={styles.title}>{t('milestones')}</IconLabel>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close dialog" hitSlop={8}>
              <AppIcon name="close" size={20} color="#FFFFFF" />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.body}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {(['all', 'birthday', 'anniversary', 'memorial'] as const).map((k) => (
                <Pressable
                  key={k}
                  style={[styles.chip, filter === k && styles.chipActive]}
                  onPress={() => setFilter(k)}
                >
                  <IconLabel
                    icon={k === 'anniversary' ? 'heart' : k === 'memorial' ? 'sparkles' : 'calendar'}
                    size={14}
                    textStyle={[styles.chipText, filter === k && styles.chipTextActive]}
                  >
                    {k === 'all' ? 'All' : k === 'birthday' ? 'Birthdays' : k === 'anniversary' ? 'Anniversaries' : 'Memorials'}
                  </IconLabel>
                </Pressable>
              ))}
            </ScrollView>

            {filtered.length === 0 ? (
              <Text style={styles.emptyText}>No upcoming milestones recorded for this filter.</Text>
            ) : (
              filtered.map((ev) => (
                <Pressable
                  key={ev.uid}
                  style={styles.pinCard}
                  onPress={() => {
                    onClose();
                    onSelectMember(ev.memberId);
                  }}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.memName}>{ev.title}</Text>
                    <Text style={styles.memSub}>{ev.subtitle}</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={styles.countdown}>
                      {ev.daysUntil === 0 ? 'Today' : ev.daysUntil === 1 ? 'Tomorrow' : `In ${ev.daysUntil}d`}
                    </Text>
                    <Text style={styles.coordLine}>{ev.yearsLabel}</Text>
                  </View>
                </Pressable>
              ))
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.5)', justifyContent: 'flex-end' },
  sheet: {
    maxHeight: '86%',
    backgroundColor: COLORS.bgCream,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    overflow: 'hidden',
  },
  header: {
    backgroundColor: COLORS.navy,
    padding: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: { color: '#FFFFFF', fontSize: 17, fontWeight: '800' },
  body: { padding: 16, gap: 10 },
  label: { color: COLORS.goldDark, fontSize: 11, fontWeight: '800', letterSpacing: 0.7 },
  input: {
    borderWidth: 1,
    borderColor: '#D6CBB8',
    borderRadius: 12,
    padding: 11,
    backgroundColor: '#FFFFFF',
    color: COLORS.navy,
    fontSize: 14,
  },
  errorText: { color: COLORS.danger, fontSize: 13, fontWeight: '700' },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: '#FFFFFF',
    marginRight: 8,
  },
  chipActive: { backgroundColor: COLORS.navy, borderColor: COLORS.navy },
  chipText: { fontSize: 12.5, fontWeight: '700', color: COLORS.navy },
  chipTextActive: { color: COLORS.gold },
  primaryBtn: { backgroundColor: COLORS.gold, borderRadius: 999, paddingVertical: 13, alignItems: 'center', marginTop: 6 },
  primaryBtnText: { color: COLORS.navy, fontWeight: '800', fontSize: 15 },
  dangerBtn: { backgroundColor: COLORS.dangerBg, borderRadius: 999, paddingVertical: 12, alignItems: 'center' },
  dangerBtnText: { color: COLORS.danger, fontWeight: '800', fontSize: 14 },
  emptyText: { color: COLORS.textMuted, textAlign: 'center', paddingVertical: 24, fontSize: 13.5 },
  memorialCard: {
    backgroundColor: COLORS.deceasedBg,
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 14,
    padding: 12,
    gap: 8,
  },
  memAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 2,
    borderColor: '#D97706',
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  fullImg: { width: '100%', height: '100%' },
  memAvatarText: { color: '#92400E', fontSize: 16, fontWeight: '800' },
  memName: { color: COLORS.navy, fontSize: 14.5, fontWeight: '800' },
  memDates: { color: '#92400E', fontSize: 12, fontWeight: '700', marginTop: 2 },
  memSub: { color: COLORS.textMuted, fontSize: 12, marginTop: 2 },
  tribute: { color: '#92400E', fontStyle: 'italic', fontSize: 13, lineHeight: 18 },
  jumpLink: { color: '#0284C7', fontSize: 12, fontWeight: '800' },
  pinCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    padding: 12,
  },
  coordLine: { color: '#64748B', fontSize: 11.5, marginTop: 2 },
  smallNavyBtn: { backgroundColor: COLORS.navy, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 6, alignItems: 'center' },
  smallNavyText: { color: COLORS.gold, fontSize: 11, fontWeight: '800' },
  smallGoldBtn: { backgroundColor: COLORS.bgGoldPill, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 6, alignItems: 'center' },
  smallGoldText: { color: COLORS.navy, fontSize: 11, fontWeight: '800' },
  countdown: { color: '#0284C7', fontSize: 12.5, fontWeight: '800' },
});
