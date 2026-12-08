import React, { useState } from 'react';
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
  View,
} from 'react-native';
import { getRelationship } from '../engine/treeEngine';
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
  deletedMembers: readonly DeletedMemberItem[];
  loadingDeleted: boolean;
  canEdit: boolean;
  onClose: () => void;
  onSelectTree: (treeId: number) => void;
  onChangeFocal: (memberId: string) => void;
  onSelectMember: (memberId: string) => void;
  onOpenAddMember: () => void;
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
  deletedMembers,
  loadingDeleted,
  canEdit,
  onClose,
  onSelectTree,
  onChangeFocal,
  onSelectMember,
  onOpenAddMember,
  onLoadDeleted,
  onRestoreMember,
  onPermanentDeleteMember,
  onImportMembers,
  onRefresh,
}: TreeToolsModalProps) {
  const { t, tRelation } = useLanguage();
  const [panel, setPanel] = useState<SubPanel>('menu');
  const [searchQ, setSearchQ] = useState('');
  const [searchHits, setSearchHits] = useState<Array<{ id: string; name: string; city: string }>>([]);
  const [relA, setRelA] = useState(focalId);
  const [relB, setRelB] = useState(members[0]?.id ?? '');
  const [importText, setImportText] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSearchChange(val: string) {
    setSearchQ(val);
    if (!activeTree || val.trim().length < 2) {
      setSearchHits([]);
      return;
    }
    try {
      const hits = await searchTreeMembers(activeTree.treeId, val.trim());
      setSearchHits(hits.map((h) => ({ id: h.memberId, name: h.name, city: h.city })));
    } catch {
      const local = members.filter((m) => m.name.toLowerCase().includes(val.trim().toLowerCase()));
      setSearchHits(local.map((m) => ({ id: m.id, name: m.name, city: m.city })));
    }
  }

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

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>
              {panel === 'menu'
                ? t('tools')
                : panel === 'relation'
                  ? t('relationFinder')
                  : panel === 'trash'
                    ? t('deletedMembers')
                    : t('importBtn')}
            </Text>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              {panel !== 'menu' && (
                <Pressable onPress={() => setPanel('menu')}>
                  <Text style={styles.backBtn}>← Tools</Text>
                </Pressable>
              )}
              <Pressable onPress={onClose}>
                <Text style={styles.closeText}>✕</Text>
              </Pressable>
            </View>
          </View>

          <ScrollView contentContainerStyle={styles.body}>
            {panel === 'menu' && (
              <>
                <TextInput
                  style={styles.searchInput}
                  placeholder={t('searchPlaceholder')}
                  placeholderTextColor="#94A3B8"
                  value={searchQ}
                  onChangeText={(v) => void handleSearchChange(v)}
                />
                {searchHits.map((hit) => (
                  <Pressable
                    key={hit.id}
                    style={styles.hitRow}
                    onPress={() => {
                      onSelectMember(hit.id);
                      onClose();
                    }}
                  >
                    <Text style={styles.hitName}>{hit.name}</Text>
                    <Text style={styles.hitSub}>{hit.city || 'Jump to member →'}</Text>
                  </Pressable>
                ))}

                {trees.length > 0 && (
                  <>
                    <Text style={styles.sectionLabel}>SWITCH FAMILY TREE</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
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

                {members.length > 0 && (
                  <>
                    <Text style={styles.sectionLabel}>{t('relationsFrom').toUpperCase()}</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
                      {members.map((m) => (
                        <Pressable
                          key={m.id}
                          style={[styles.chip, focalId === m.id && styles.chipActive]}
                          onPress={() => onChangeFocal(m.id)}
                        >
                          <Text style={[styles.chipText, focalId === m.id && styles.chipTextActive]}>{m.name}</Text>
                        </Pressable>
                      ))}
                    </ScrollView>
                  </>
                )}

                {canEdit && (
                  <Pressable
                    style={styles.primaryAction}
                    onPress={() => {
                      onClose();
                      onOpenAddMember();
                    }}
                  >
                    <Text style={styles.primaryActionText}>{t('addMember')}</Text>
                  </Pressable>
                )}

                <Pressable style={styles.menuBtn} onPress={() => setPanel('relation')}>
                  <Text style={styles.menuBtnText}>🔗 {t('relationFinder')}</Text>
                </Pressable>

                {canEdit && (
                  <Pressable
                    style={styles.menuBtn}
                    onPress={() => {
                      setPanel('trash');
                      onLoadDeleted();
                    }}
                  >
                    <Text style={styles.menuBtnText}>🗑 {t('deletedMembers')}</Text>
                  </Pressable>
                )}

                <View style={styles.exportRow}>
                  <Pressable style={styles.exportBtn} onPress={() => void handleExport('gedcom')}>
                    <Text style={styles.menuBtnText}>⬇ {t('exportGed')}</Text>
                  </Pressable>
                  <Pressable style={styles.exportBtn} onPress={() => void handleExport('json')}>
                    <Text style={styles.menuBtnText}>⬇ {t('exportJson')}</Text>
                  </Pressable>
                </View>

                {canEdit && (
                  <Pressable style={styles.menuBtn} onPress={() => setPanel('import')}>
                    <Text style={styles.menuBtnText}>⬆ {t('importBtn')}</Text>
                  </Pressable>
                )}

                <Pressable
                  style={styles.menuBtn}
                  onPress={() => {
                    onRefresh();
                    onClose();
                  }}
                >
                  <Text style={styles.menuBtnText}>↻ {t('refresh')}</Text>
                </Pressable>
              </>
            )}

            {panel === 'relation' && (
              <>
                <Text style={styles.sectionLabel}>PERSON A</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
                  {members.map((m) => (
                    <Pressable key={`ra-${m.id}`} style={[styles.chip, relA === m.id && styles.chipActive]} onPress={() => setRelA(m.id)}>
                      <Text style={[styles.chipText, relA === m.id && styles.chipTextActive]}>{m.name}</Text>
                    </Pressable>
                  ))}
                </ScrollView>
                <Text style={styles.sectionLabel}>PERSON B</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 14 }}>
                  {members.map((m) => (
                    <Pressable key={`rb-${m.id}`} style={[styles.chip, relB === m.id && styles.chipActive]} onPress={() => setRelB(m.id)}>
                      <Text style={[styles.chipText, relB === m.id && styles.chipTextActive]}>{m.name}</Text>
                    </Pressable>
                  ))}
                </ScrollView>

                {relationResult && (
                  <View style={styles.resultCard}>
                    <Text style={styles.resultLabel}>{tRelation(relationResult.label)}</Text>
                    {relationResult.steps.map((s, idx) => (
                      <Text key={idx} style={styles.hitSub}>
                        {s.fromName} → ({s.relation}) → {s.toName}
                      </Text>
                    ))}
                    {relationResult.unconnectedReason && (
                      <Text style={styles.hitSub}>{relationResult.unconnectedReason}</Text>
                    )}
                  </View>
                )}
              </>
            )}

            {panel === 'trash' && (
              <>
                {loadingDeleted ? (
                  <ActivityIndicator color={COLORS.navy} />
                ) : deletedMembers.length === 0 ? (
                  <Text style={styles.hitSub}>No deleted members available to restore.</Text>
                ) : (
                  deletedMembers.map((dm) => (
                    <View key={dm.id} style={styles.trashRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.hitName}>{dm.name}</Text>
                        <Text style={styles.hitSub}>Removed {dm.deletedAtUtc.slice(0, 10)}</Text>
                      </View>
                      <Pressable style={styles.restoreBtn} onPress={() => void onRestoreMember(dm.id)}>
                        <Text style={styles.restoreText}>↺ Restore</Text>
                      </Pressable>
                      <Pressable style={styles.permDelBtn} onPress={() => void onPermanentDeleteMember(dm.id)}>
                        <Text style={styles.permDelText}>Purge</Text>
                      </Pressable>
                    </View>
                  ))
                )}
              </>
            )}

            {panel === 'import' && (
              <>
                <Text style={styles.hitSub}>Paste a JSON member array or GEDCOM 5.5.1 text:</Text>
                <TextInput
                  style={[styles.searchInput, { height: 150, textAlignVertical: 'top', marginTop: 8 }]}
                  multiline
                  value={importText}
                  onChangeText={setImportText}
                  placeholder="0 HEAD ..."
                />
                <Pressable style={styles.primaryAction} onPress={() => void handleImportSubmit()} disabled={busy}>
                  {busy ? <ActivityIndicator color={COLORS.navy} /> : <Text style={styles.primaryActionText}>Import into Tree</Text>}
                </Pressable>
              </>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(20,34,61,0.5)', justifyContent: 'flex-end' },
  sheet: { maxHeight: '88%', backgroundColor: COLORS.bgCream, borderTopLeftRadius: 24, borderTopRightRadius: 24, overflow: 'hidden' },
  header: { backgroundColor: COLORS.navy, padding: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { color: '#fff', fontSize: 17, fontWeight: '800' },
  backBtn: { color: COLORS.gold, fontWeight: '800', fontSize: 14 },
  closeText: { color: '#fff', fontSize: 18, fontWeight: '700' },
  body: { padding: 16, gap: 10 },
  sectionLabel: { color: COLORS.goldDark, fontSize: 11, fontWeight: '800', letterSpacing: 0.8 },
  searchInput: { borderWidth: 1, borderColor: '#D6CBB8', borderRadius: 12, padding: 11, backgroundColor: '#fff', color: COLORS.navy, fontSize: 14 },
  hitRow: { backgroundColor: '#fff', padding: 12, borderRadius: 12, borderWidth: 1, borderColor: COLORS.border },
  hitName: { color: COLORS.navy, fontWeight: '800', fontSize: 14 },
  hitSub: { color: COLORS.textMuted, fontSize: 12.5, marginTop: 2 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: COLORS.border, backgroundColor: '#fff', marginRight: 8 },
  chipActive: { backgroundColor: COLORS.navy, borderColor: COLORS.navy },
  chipText: { fontSize: 12.5, fontWeight: '700', color: COLORS.navy },
  chipTextActive: { color: COLORS.gold },
  primaryAction: { backgroundColor: COLORS.gold, borderRadius: 999, paddingVertical: 13, alignItems: 'center' },
  primaryActionText: { color: COLORS.navy, fontWeight: '800', fontSize: 15 },
  menuBtn: { backgroundColor: '#fff', borderWidth: 1, borderColor: COLORS.border, borderRadius: 14, paddingVertical: 13, paddingHorizontal: 16 },
  menuBtnText: { color: COLORS.navy, fontWeight: '700', fontSize: 14 },
  exportRow: { flexDirection: 'row', gap: 10 },
  exportBtn: { flex: 1, backgroundColor: '#fff', borderWidth: 1, borderColor: COLORS.border, borderRadius: 14, paddingVertical: 13, alignItems: 'center' },
  resultCard: { backgroundColor: COLORS.bgGoldPill, borderRadius: 14, padding: 14, gap: 4 },
  resultLabel: { color: COLORS.navy, fontSize: 18, fontWeight: '800' },
  trashRow: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#fff', padding: 12, borderRadius: 12, borderWidth: 1, borderColor: COLORS.border },
  restoreBtn: { backgroundColor: COLORS.bgGoldPill, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 99 },
  restoreText: { color: COLORS.navy, fontWeight: '800', fontSize: 12 },
  permDelBtn: { backgroundColor: COLORS.dangerBg, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 99 },
  permDelText: { color: COLORS.danger, fontWeight: '800', fontSize: 12 },
});
