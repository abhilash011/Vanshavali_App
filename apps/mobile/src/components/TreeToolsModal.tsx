import { AppIcon, IconLabel } from './AppIcon';
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { getRelationship, isDeceased } from '../engine/treeEngine';
import { buildGedcomText, parseGedcomToImportMembers } from '../engine/treeExport';
import { useLanguage } from '../i18n/translations';
import { searchTreeMembers } from '../services/apiClient';
import { COLORS } from '../theme/tokens';
import type { DashboardTree, DeletedMemberItem, FamilyMember } from '../types/models';

type TreeToolsModalProps = {
  visible: boolean;
  activeTree: DashboardTree | null;
  trees: readonly DashboardTree[];
  members: readonly FamilyMember[];
  focalId: string;
  memorialCount: number;
  deletedMembers: readonly DeletedMemberItem[];
  loadingDeleted: boolean;
  canContribute: boolean;
  canEditTree: boolean;
  onClose: () => void;
  onSelectTree: (treeId: number) => void;
  onChangeFocal: (memberId: string) => void;
  onSelectMember: (memberId: string) => void;
  onOpenAddMember: () => void;
  onOpenNewTree: () => void;
  onOpenTreeSettings: () => void;
  onOpenMemorials: () => void;
  onOpenMap: () => void;
  onOpenMilestones: () => void;
  onLoadDeleted: () => void;
  onRestoreMember: (memberId: string) => Promise<void>;
  onPermanentDeleteMember: (memberId: string) => Promise<void>;
  onImportMembers: (items: Record<string, unknown>[]) => Promise<void>;
  onRefresh: () => void;
};

type SubPanel = 'menu' | 'relation' | 'trash' | 'import';

export function TreeToolsModal({
  visible,
  activeTree,
  trees,
  members,
  focalId,
  memorialCount,
  deletedMembers,
  loadingDeleted,
  canContribute,
  canEditTree,
  onClose,
  onSelectTree,
  onChangeFocal,
  onSelectMember,
  onOpenAddMember,
  onOpenNewTree,
  onOpenTreeSettings,
  onOpenMemorials,
  onOpenMap,
  onOpenMilestones,
  onLoadDeleted,
  onRestoreMember,
  onPermanentDeleteMember,
  onImportMembers,
  onRefresh,
}: TreeToolsModalProps) {
  const { width } = useWindowDimensions();
  const { t, tRelation } = useLanguage();
  const [panel, setPanel] = useState<SubPanel>('menu');
  const [searchQ, setSearchQ] = useState('');
  const [remoteHits, setRemoteHits] = useState<Array<{ id: string; name: string; status: string }> | null>(null);
  const [relA, setRelA] = useState(focalId);
  const [relB, setRelB] = useState(members[0]?.id ?? '');
  const [importText, setImportText] = useState('');
  const [busy, setBusy] = useState(false);

  const drawerWidth = Math.min(340, Math.round(width * 0.86));

  React.useEffect(() => {
    if (visible) {
      setRelA(focalId || members[0]?.id || '');
      setRelB((prev) => (prev && members.some((m) => m.id === prev) ? prev : members[1]?.id || members[0]?.id || ''));
    }
  }, [visible, focalId, members]);

  const trimmedQuery = searchQ.trim().toLowerCase();
  const localHits = useMemo(() => {
    if (!trimmedQuery) return [];
    return members
      .filter((m) => m.name.toLowerCase().includes(trimmedQuery) || m.city.toLowerCase().includes(trimmedQuery))
      .slice(0, 12);
  }, [members, trimmedQuery]);

  async function handleSearchChange(val: string) {
    setSearchQ(val);
    if (!activeTree || val.trim().length < 2) {
      setRemoteHits(null);
      return;
    }
    try {
      const hits = await searchTreeMembers(activeTree.treeId, val.trim());
      setRemoteHits(hits.map((h) => ({ id: h.memberId, name: h.name, status: h.status })));
    } catch {
      setRemoteHits(null);
    }
  }

  const displayedHits = remoteHits ?? localHits.map((m) => ({ id: m.id, name: m.name, status: m.status }));

  async function handleExport(format: 'gedcom' | 'json') {
    if (!activeTree || members.length === 0) return;
    const text =
      format === 'gedcom'
        ? buildGedcomText(members, activeTree.treeName)
        : JSON.stringify(members, null, 2);
    await Share.share({
      title: `${activeTree.treeName} (${format.toUpperCase()})`,
      message: text,
    });
  }

  async function handleImportSubmit() {
    const raw = importText.trim();
    if (!raw) return;
    setBusy(true);
    try {
      const items = /^0\s+(HEAD|@)/m.test(raw)
        ? parseGedcomToImportMembers(raw)
        : (JSON.parse(raw) as Record<string, unknown>[]);
      if (!Array.isArray(items) || items.length < 1) {
        Alert.alert('Invalid import', 'Provide at least 1 valid JSON object or GEDCOM individual.');
        return;
      }
      await onImportMembers(items);
      setImportText('');
      setPanel('menu');
      onClose();
    } catch (err) {
      Alert.alert('Import error', err instanceof Error ? err.message : 'Invalid JSON or GEDCOM content.');
    } finally {
      setBusy(false);
    }
  }

  const relationResult = relA && relB ? getRelationship(members, relA, relB) : null;
  const panelDetails = {
    menu: { icon: 'menu', title: t('tools') },
    relation: { icon: 'link', title: t('relationFinder') },
    trash: { icon: 'trash', title: t('deletedMembers') },
    import: { icon: 'upload', title: t('importBtn') },
  } as const;

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onClose}>
      <View style={styles.backdropRow}>
        <View style={[styles.drawer, { width: drawerWidth }]}>
          <View style={styles.header}>
            <IconLabel icon={panelDetails[panel].icon} size={18} textStyle={styles.title}>
              {panelDetails[panel].title}
            </IconLabel>
            <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
              {panel !== 'menu' && (
                <Pressable style={styles.hdrPill} onPress={() => setPanel('menu')}>
                  <IconLabel icon="arrowLeft" size={14} textStyle={styles.hdrPillText}>Tools</IconLabel>
                </Pressable>
              )}
              <Pressable style={styles.hdrPill} onPress={onClose}>
                <IconLabel icon="close" size={14} textStyle={styles.hdrPillText}>{t('hideTools')}</IconLabel>
              </Pressable>
            </View>
          </View>

          <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            {panel === 'menu' && (
              <>
                {/* Search Members & Memorials card (matches Web #ft-left-actions-drawer controls) */}
                {activeTree && (
                  <View style={styles.card}>
                    <View style={styles.searchRow}>
                      <AppIcon name="search" size={17} color={COLORS.textMuted} />
                      <TextInput
                        style={styles.searchInput}
                        placeholder={t('searchPlaceholder')}
                        placeholderTextColor="#94A3B8"
                        value={searchQ}
                        onChangeText={(v) => void handleSearchChange(v)}
                      />
                      {searchQ.length > 0 && (
                        <Pressable onPress={() => { setSearchQ(''); setRemoteHits(null); }} accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={8}>
                          <AppIcon name="close" size={16} color={COLORS.textMuted} />
                        </Pressable>
                      )}
                    </View>

                    {trimmedQuery.length > 0 && (
                      <View style={styles.hitsList}>
                        {displayedHits.length === 0 ? (
                          <Text style={styles.noHitsText}>No matches found</Text>
                        ) : (
                          displayedHits.map((hit) => {
                            const full = members.find((m) => m.id === hit.id);
                            const dec = hit.status === 'Deceased' || isDeceased(full);
                            return (
                              <Pressable
                                key={hit.id}
                                style={[styles.hitRow, dec && styles.hitRowMemorial]}
                                onPress={() => {
                                  setSearchQ('');
                                  setRemoteHits(null);
                                  onSelectMember(hit.id);
                                  onClose();
                                }}
                              >
                                <Text style={styles.hitName}>
                                  {dec ? <Text style={{ color: '#B45309' }}>Late </Text> : null}
                                  {hit.name}
                                </Text>
                                <Text style={styles.hitRel}>
                                  {tRelation(getRelationship(members, focalId, hit.id).label)}
                                </Text>
                              </Pressable>
                            );
                          })
                        )}
                      </View>
                    )}

                    <Pressable
                      style={styles.memorialBtn}
                      onPress={() => {
                        onClose();
                        onOpenMemorials();
                      }}
                    >
                      <IconLabel icon="sparkles" textStyle={styles.memorialBtnText}>
                        {t('memorials')} ({memorialCount})
                      </IconLabel>
                    </Pressable>
                  </View>
                )}

                {/* Tree Switcher, Perspective Selector, and All Web Actions */}
                <View style={styles.card}>
                  {trees.length > 0 && (
                    <>
                      <Text style={styles.sectionLabel}>FAMILY TREE</Text>
                      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                        {trees.map((tr) => (
                          <Pressable
                            key={tr.treeId}
                            style={[styles.chip, activeTree?.treeId === tr.treeId && styles.chipActive]}
                            onPress={() => {
                              onSelectTree(tr.treeId);
                              onClose();
                            }}
                          >
                            <Text style={[styles.chipText, activeTree?.treeId === tr.treeId && styles.chipTextActive]}>
                              {tr.treeName}
                            </Text>
                          </Pressable>
                        ))}
                      </ScrollView>
                    </>
                  )}

                  {activeTree && members.length > 0 && (
                    <>
                      <Text style={styles.sectionLabel}>{t('relationsFrom').toUpperCase()}</Text>
                      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                        {members.map((m) => {
                          const dec = isDeceased(m);
                          return (
                            <Pressable
                              key={m.id}
                              style={[styles.chip, focalId === m.id && styles.chipActive]}
                              onPress={() => onChangeFocal(m.id)}
                            >
                              <Text style={[styles.chipText, focalId === m.id && styles.chipTextActive]}>
                                {dec ? `Late ${m.name}` : m.name}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </ScrollView>
                    </>
                  )}

                  {activeTree && canContribute && (
                    <Pressable
                      style={styles.primaryAction}
                      onPress={() => {
                        onClose();
                        onOpenAddMember();
                      }}
                    >
                      <IconLabel icon="plus" size={15} textStyle={styles.primaryActionText}>{t('addMember')}</IconLabel>
                    </Pressable>
                  )}

                  {activeTree && (
                    <Pressable style={styles.menuBtn} onPress={() => setPanel('relation')}>
                      <IconLabel icon="link" size={15} textStyle={styles.menuBtnText}>{t('relationFinder')}</IconLabel>
                    </Pressable>
                  )}

                  <Pressable
                    style={styles.menuBtn}
                    onPress={() => {
                      onClose();
                      onOpenNewTree();
                    }}
                  >
                    <IconLabel icon="plus" size={15} textStyle={styles.menuBtnText}>{t('newTree')}</IconLabel>
                  </Pressable>

                  {activeTree && canEditTree && (
                    <Pressable
                      style={styles.menuBtn}
                      onPress={() => {
                        onClose();
                        onOpenTreeSettings();
                      }}
                    >
                      <IconLabel icon="settings" size={15} textStyle={styles.menuBtnText}>{t('treeSettings')}</IconLabel>
                    </Pressable>
                  )}

                  {activeTree && canEditTree && (
                    <Pressable style={styles.menuBtn} onPress={() => setPanel('import')}>
                      <IconLabel icon="upload" size={15} textStyle={styles.menuBtnText}>{t('importBtn')}</IconLabel>
                    </Pressable>
                  )}

                  {activeTree && canContribute && (
                    <Pressable
                      style={styles.menuBtn}
                      onPress={() => {
                        onClose();
                        onOpenMap();
                      }}
                    >
                      <IconLabel icon="map" size={15} textStyle={styles.menuBtnText}>{t('familyMap')}</IconLabel>
                    </Pressable>
                  )}

                  {activeTree && canContribute && (
                    <Pressable
                      style={styles.menuBtn}
                      onPress={() => {
                        setPanel('trash');
                        onLoadDeleted();
                      }}
                    >
                      <IconLabel icon="trash" size={15} textStyle={styles.menuBtnText}>{t('deletedMembers')}</IconLabel>
                    </Pressable>
                  )}

                  {activeTree && (
                    <Pressable
                      style={styles.menuBtn}
                      onPress={() => {
                        onClose();
                        onOpenMilestones();
                      }}
                    >
                      <IconLabel icon="calendar" size={15} textStyle={styles.menuBtnText}>{t('milestones')}</IconLabel>
                    </Pressable>
                  )}

                  {activeTree && canContribute && (
                    <View style={styles.exportBox}>
                      <Text style={styles.sectionLabel}>{t('exports').toUpperCase()}</Text>
                      <View style={styles.exportRow}>
                        <Pressable
                          style={styles.exportBtn}
                          disabled={members.length === 0}
                          onPress={() => void handleExport('gedcom')}
                        >
                          <IconLabel icon="download" size={15} textStyle={styles.exportBtnText}>GED</IconLabel>
                        </Pressable>
                        <Pressable
                          style={styles.exportBtn}
                          disabled={members.length === 0}
                          onPress={() => void handleExport('json')}
                        >
                          <IconLabel icon="download" size={15} textStyle={styles.exportBtnText}>JSON</IconLabel>
                        </Pressable>
                      </View>
                    </View>
                  )}

                  {activeTree && (
                    <Pressable
                      style={styles.menuBtn}
                      onPress={() => {
                        onRefresh();
                        onClose();
                      }}
                    >
                      <IconLabel icon="refresh" size={15} textStyle={styles.menuBtnText}>{t('refresh')}</IconLabel>
                    </Pressable>
                  )}
                </View>
              </>
            )}

            {panel === 'relation' && (
              <View style={styles.card}>
                <Text style={styles.sectionLabel}>PERSON A</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  {members.map((m) => (
                    <Pressable
                      key={`ra-${m.id}`}
                      style={[styles.chip, relA === m.id && styles.chipActive]}
                      onPress={() => setRelA(m.id)}
                    >
                      <Text style={[styles.chipText, relA === m.id && styles.chipTextActive]}>{m.name}</Text>
                    </Pressable>
                  ))}
                </ScrollView>
                <Text style={styles.sectionLabel}>PERSON B</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  {members.map((m) => (
                    <Pressable
                      key={`rb-${m.id}`}
                      style={[styles.chip, relB === m.id && styles.chipActive]}
                      onPress={() => setRelB(m.id)}
                    >
                      <Text style={[styles.chipText, relB === m.id && styles.chipTextActive]}>{m.name}</Text>
                    </Pressable>
                  ))}
                </ScrollView>

                {relationResult && (
                  <View style={styles.resultCard}>
                    <Text style={styles.resultLabel}>{tRelation(relationResult.label)}</Text>
                    {relationResult.steps.map((s, idx) => (
                      <View key={idx} style={styles.relationshipStep}>
                        <Text style={styles.stepText}>{s.fromName}</Text>
                        <AppIcon name="arrowRight" size={14} color={COLORS.textMuted} />
                        <Text style={styles.stepText}>{s.relation}</Text>
                        <AppIcon name="arrowRight" size={14} color={COLORS.textMuted} />
                        <Text style={styles.stepText}>{s.toName}</Text>
                      </View>
                    ))}
                    {relationResult.unconnectedReason && (
                      <Text style={styles.stepText}>{relationResult.unconnectedReason}</Text>
                    )}
                  </View>
                )}
              </View>
            )}

            {panel === 'trash' && (
              <View style={styles.card}>
                {loadingDeleted ? (
                  <ActivityIndicator color={COLORS.navy} />
                ) : deletedMembers.length === 0 ? (
                  <Text style={styles.noHitsText}>No deleted members available to restore.</Text>
                ) : (
                  deletedMembers.map((dm) => (
                    <View key={dm.id} style={styles.trashRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.hitName}>{dm.name}</Text>
                        <Text style={styles.stepText}>Removed {dm.deletedAtUtc.slice(0, 10)}</Text>
                      </View>
                      <Pressable style={styles.restoreBtn} onPress={() => void onRestoreMember(dm.id)}>
                        <IconLabel icon="undo" size={15} textStyle={styles.restoreText}>Restore</IconLabel>
                      </Pressable>
                      {canEditTree && (
                        <Pressable style={styles.permDelBtn} onPress={() => void onPermanentDeleteMember(dm.id)}>
                          <Text style={styles.permDelText}>Purge</Text>
                        </Pressable>
                      )}
                    </View>
                  ))
                )}
              </View>
            )}

            {panel === 'import' && (
              <View style={styles.card}>
                <Text style={styles.stepText}>Paste a JSON member array or GEDCOM 5.5.1 text:</Text>
                <TextInput
                  style={[styles.textArea]}
                  multiline
                  value={importText}
                  onChangeText={setImportText}
                  placeholder="0 HEAD ..."
                  placeholderTextColor="#94A3B8"
                />
                <Pressable style={styles.primaryAction} onPress={() => void handleImportSubmit()} disabled={busy}>
                  {busy ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.primaryActionText}>Import into Tree</Text>
                  )}
                </Pressable>
              </View>
            )}
          </ScrollView>
        </View>

        <Pressable style={styles.backdropTapArea} onPress={onClose} />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  relationshipStep: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 4 },
  backdropRow: { flex: 1, flexDirection: 'row', backgroundColor: 'rgba(15, 23, 42, 0.42)' },
  backdropTapArea: { flex: 1 },
  drawer: {
    height: '100%',
    backgroundColor: '#F8FAFC',
    borderRightWidth: 1,
    borderColor: '#E2E8F0',
    elevation: 14,
  },
  header: {
    backgroundColor: COLORS.navy,
    paddingTop: 44,
    paddingBottom: 12,
    paddingHorizontal: 14,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  hdrPill: {
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  hdrPillText: { color: '#FFFFFF', fontSize: 11.5, fontWeight: '800' },
  body: { padding: 12, gap: 10 },
  card: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    padding: 10,
    gap: 8,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  searchInput: { flex: 1, color: '#0F172A', fontSize: 13.5, paddingVertical: 2 },
  hitsList: {
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 9,
    overflow: 'hidden',
  },
  hitRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderColor: '#F1F5F9',
    backgroundColor: '#FFFFFF',
  },
  hitRowMemorial: { backgroundColor: '#FFFBEB' },
  hitName: { color: '#1E293B', fontSize: 13, fontWeight: '700', flex: 1 },
  hitRel: { color: '#64748B', fontSize: 11, fontWeight: '700', marginLeft: 8 },
  noHitsText: { color: '#64748B', fontSize: 12.5, padding: 10, textAlign: 'center' },
  memorialBtn: {
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FCD34D',
    borderRadius: 9,
    paddingVertical: 9,
    paddingHorizontal: 12,
  },
  memorialBtnText: { color: '#92400E', fontSize: 13, fontWeight: '800' },
  sectionLabel: { color: '#64748B', fontSize: 11, fontWeight: '800', letterSpacing: 0.5 },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
    marginRight: 7,
  },
  chipActive: { backgroundColor: COLORS.navy, borderColor: COLORS.navy },
  chipText: { fontSize: 12, fontWeight: '700', color: '#1E293B' },
  chipTextActive: { color: COLORS.gold },
  primaryAction: {
    backgroundColor: '#0284C7',
    borderRadius: 9,
    paddingVertical: 10,
    paddingHorizontal: 12,
    alignItems: 'center',
  },
  primaryActionText: { color: '#FFFFFF', fontWeight: '800', fontSize: 13.5 },
  menuBtn: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 9,
    paddingVertical: 9,
    paddingHorizontal: 11,
  },
  menuBtnText: { color: '#1E293B', fontWeight: '700', fontSize: 13 },
  exportBox: {
    borderTopWidth: 1,
    borderColor: '#F1F5F9',
    paddingTop: 8,
    gap: 6,
  },
  exportRow: { flexDirection: 'row', gap: 8 },
  exportBtn: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    paddingVertical: 8,
    alignItems: 'center',
  },
  exportBtnText: { color: '#1E293B', fontSize: 12, fontWeight: '800' },
  resultCard: { backgroundColor: '#EFF6FF', borderRadius: 10, padding: 12, gap: 4, borderWidth: 1, borderColor: '#BFDBFE' },
  resultLabel: { color: COLORS.navy, fontSize: 17, fontWeight: '800' },
  stepText: { color: '#475569', fontSize: 12.5 },
  trashRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F8FAFC',
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  restoreBtn: { backgroundColor: '#E0F2FE', paddingHorizontal: 9, paddingVertical: 6, borderRadius: 8 },
  restoreText: { color: '#0369A1', fontWeight: '800', fontSize: 11.5 },
  permDelBtn: { backgroundColor: COLORS.dangerBg, paddingHorizontal: 9, paddingVertical: 6, borderRadius: 8 },
  permDelText: { color: COLORS.danger, fontWeight: '800', fontSize: 11.5 },
  textArea: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    padding: 10,
    backgroundColor: '#F8FAFC',
    color: '#0F172A',
    height: 150,
    textAlignVertical: 'top',
    fontSize: 13,
  },
});
