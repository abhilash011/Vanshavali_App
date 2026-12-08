import { useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MemberDetailSheet } from '../../components/MemberDetailSheet';
import { MemberFormModal, type MemberFormSavePayload } from '../../components/MemberFormModal';
import { TreeCanvas } from '../../components/TreeCanvas';
import { TreeToolsModal } from '../../components/TreeToolsModal';
import { useAuth } from '../../context/AuthContext';
import { findTopAncestor, getById } from '../../engine/treeEngine';
import { useLanguage } from '../../i18n/translations';
import {
  createMember,
  deleteMember,
  getTreeMetadata,
  importMembers,
  listDeletedMembers,
  listTreeMembers,
  listTrees,
  restoreMember,
  saveMemberInvite,
  saveMemberPlaces,
  updateMember,
} from '../../services/apiClient';
import { COLORS } from '../../theme/tokens';
import type {
  DashboardTree,
  DeletedMemberItem,
  FamilyMember,
  MemberApprovalInfo,
  MemberInvitationInfo,
  MemberPlaceInfo,
} from '../../types/models';

export default function FamilyTreeTabScreen() {
  const params = useLocalSearchParams<{ treeId?: string }>();
  const { session } = useAuth();
  const { t } = useLanguage();

  const [trees, setTrees] = useState<DashboardTree[]>([]);
  const [activeTreeId, setActiveTreeId] = useState<number | null>(null);
  const [members, setMembers] = useState<FamilyMember[]>([]);
  const [rootId, setRootId] = useState('');
  const [focalId, setFocalId] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [invitationsByMember, setInvitationsByMember] = useState<Record<string, MemberInvitationInfo>>({});
  const [placesByMember, setPlacesByMember] = useState<Record<string, MemberPlaceInfo[]>>({});
  const [approvalsByMember, setApprovalsByMember] = useState<Record<string, MemberApprovalInfo[]>>({});
  const [deletedMembers, setDeletedMembers] = useState<DeletedMemberItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingDeleted, setLoadingDeleted] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<FamilyMember | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadTrees = useCallback(async () => {
    const loaded = await listTrees();
    setTrees(loaded);
    const requested = typeof params.treeId === 'string' ? Number.parseInt(params.treeId, 10) : NaN;
    const chosen =
      (Number.isSafeInteger(requested) && loaded.find((x) => x.treeId === requested)) ||
      (activeTreeId && loaded.find((x) => x.treeId === activeTreeId)) ||
      loaded[0];
    if (chosen) setActiveTreeId(chosen.treeId);
    else setLoading(false);
  }, [params.treeId, activeTreeId]);

  const loadTreeContents = useCallback(async (treeId: number) => {
    setLoading(true);
    try {
      const [loadedMembers, meta] = await Promise.all([listTreeMembers(treeId), getTreeMetadata(treeId)]);
      setMembers(loadedMembers);

      const invMap: Record<string, MemberInvitationInfo> = {};
      for (const inv of meta.invitations) invMap[String(inv.memberId)] = inv;
      setInvitationsByMember(invMap);

      const pMap: Record<string, MemberPlaceInfo[]> = {};
      for (const p of meta.places) {
        const key = String(p.memberId ?? '');
        if (key) pMap[key] = [...(pMap[key] ?? []), p];
      }
      setPlacesByMember(pMap);

      const aMap: Record<string, MemberApprovalInfo[]> = {};
      for (const ap of meta.approvals) {
        const key = String(ap.memberId);
        aMap[key] = [...(aMap[key] ?? []), ap];
      }
      setApprovalsByMember(aMap);

      const linkedKey = session?.linkedMemberId ? String(session.linkedMemberId) : '';
      const initialFocal = (linkedKey && loadedMembers.some((m) => m.id === linkedKey) ? linkedKey : loadedMembers[0]?.id) ?? '';
      setFocalId((prev) => (prev && loadedMembers.some((m) => m.id === prev) ? prev : initialFocal));

      const firstId = loadedMembers[0]?.id ?? '';
      setRootId(firstId ? findTopAncestor(loadedMembers, firstId) : '');
    } finally {
      setLoading(false);
    }
  }, [session?.linkedMemberId]);

  useEffect(() => {
    void loadTrees();
  }, [loadTrees]);

  useEffect(() => {
    if (activeTreeId) {
      void loadTreeContents(activeTreeId);
    }
  }, [activeTreeId, loadTreeContents]);

  const activeTree = trees.find((x) => x.treeId === activeTreeId) ?? null;
  const canEdit = session?.role === 'Admin' || activeTree?.role === 'Admin' || activeTree?.role === 'Editor';
  const selectedMember = selectedId ? getById(members, selectedId) ?? null : null;

  async function handleSaveMember(payload: MemberFormSavePayload) {
    if (!activeTreeId) return;
    setSaving(true);
    setFormError(null);
    try {
      let savedId = payload.editingId;
      if (savedId) {
        await updateMember(activeTreeId, savedId, payload.member);
      } else {
        const res = await createMember(activeTreeId, payload.member);
        savedId = res.data?.id ?? null;
      }

      if (savedId) {
        if (payload.shouldSaveInvite) {
          await saveMemberInvite(activeTreeId, savedId, {
            profileScope: payload.profileScope,
            email: payload.member.email,
            referNo: payload.referNo || undefined,
          }).catch(() => undefined);
        }
        if (payload.places.length > 0) {
          await saveMemberPlaces(activeTreeId, savedId, payload.places).catch(() => undefined);
        }
      }

      setFormOpen(false);
      setEditingMember(null);
      await loadTreeContents(activeTreeId);
      if (savedId) setSelectedId(savedId);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not save member.');
    } finally {
      setSaving(false);
    }
  }

  function handleSoftDelete(member: FamilyMember) {
    if (!activeTreeId) return;
    Alert.alert(
      'Move to Deleted Members?',
      `Soft-delete ${member.name}? You can restore them anytime from Tree Tools.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void deleteMember(activeTreeId, member.id, false).then(() => {
              setSelectedId(null);
              void loadTreeContents(activeTreeId);
            });
          },
        },
      ],
    );
  }

  function handleLoadDeleted() {
    if (!activeTreeId) return;
    setLoadingDeleted(true);
    void listDeletedMembers(activeTreeId)
      .then(setDeletedMembers)
      .catch(() => setDeletedMembers([]))
      .finally(() => setLoadingDeleted(false));
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.toolbar}>
        <View style={{ flex: 1 }}>
          <Text style={styles.treeTitle} numberOfLines={1}>
            {activeTree?.treeName || t('familyTrees')}
          </Text>
          <Text style={styles.treeSub}>{members.length} members</Text>
        </View>
        {canEdit && activeTreeId && (
          <Pressable
            style={styles.addBtn}
            onPress={() => {
              setEditingMember(null);
              setFormError(null);
              setFormOpen(true);
            }}
          >
            <Text style={styles.addBtnText}>+ Add</Text>
          </Pressable>
        )}
        <Pressable style={styles.toolsBtn} onPress={() => setToolsOpen(true)}>
          <Text style={styles.toolsBtnText}>☰ {t('tools')}</Text>
        </Pressable>
      </View>

      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={COLORS.navy} />
        </View>
      ) : (
        <TreeCanvas
          members={members}
          rootId={rootId}
          focalId={focalId}
          selectedId={selectedId}
          onSelectMember={setSelectedId}
        />
      )}

      <MemberDetailSheet
        visible={Boolean(selectedMember)}
        treeId={activeTreeId ?? 0}
        member={selectedMember}
        members={members}
        focalId={focalId}
        currentUserId={session?.userId ?? 0}
        canEdit={canEdit}
        canDelete={canEdit}
        invitation={selectedMember ? invitationsByMember[selectedMember.id] : null}
        places={selectedMember ? placesByMember[selectedMember.id] ?? [] : []}
        approvals={selectedMember ? approvalsByMember[selectedMember.id] ?? [] : []}
        onClose={() => setSelectedId(null)}
        onSelectMember={(id) => setSelectedId(id)}
        onEdit={(m) => {
          setSelectedId(null);
          setEditingMember(m);
          setFormError(null);
          setFormOpen(true);
        }}
        onDelete={handleSoftDelete}
        onApprovalsChanged={() => {
          if (activeTreeId) void loadTreeContents(activeTreeId);
        }}
      />

      <MemberFormModal
        visible={formOpen}
        editingMember={editingMember}
        editingInvitation={editingMember ? invitationsByMember[editingMember.id] : null}
        editingPlaces={editingMember ? placesByMember[editingMember.id] ?? [] : []}
        members={members}
        saving={saving}
        errorMessage={formError}
        onClose={() => setFormOpen(false)}
        onSave={(p) => void handleSaveMember(p)}
      />

      <TreeToolsModal
        visible={toolsOpen}
        activeTree={activeTree}
        trees={trees}
        members={members}
        focalId={focalId}
        deletedMembers={deletedMembers}
        loadingDeleted={loadingDeleted}
        canEdit={canEdit}
        onClose={() => setToolsOpen(false)}
        onSelectTree={(id) => setActiveTreeId(id)}
        onChangeFocal={(id) => setFocalId(id)}
        onSelectMember={(id) => setSelectedId(id)}
        onOpenAddMember={() => {
          setEditingMember(null);
          setFormError(null);
          setFormOpen(true);
        }}
        onLoadDeleted={handleLoadDeleted}
        onRestoreMember={async (id) => {
          if (!activeTreeId) return;
          await restoreMember(activeTreeId, id);
          handleLoadDeleted();
          await loadTreeContents(activeTreeId);
        }}
        onPermanentDeleteMember={async (id) => {
          if (!activeTreeId) return;
          await deleteMember(activeTreeId, id, true);
          handleLoadDeleted();
        }}
        onImportMembers={async (items) => {
          if (!activeTreeId) return;
          await importMembers(activeTreeId, items);
          await loadTreeContents(activeTreeId);
        }}
        onRefresh={() => {
          if (activeTreeId) void loadTreeContents(activeTreeId);
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: COLORS.bgCream },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: '#fff',
  },
  treeTitle: { color: COLORS.navy, fontFamily: 'serif', fontSize: 18, fontWeight: '700' },
  treeSub: { color: COLORS.textMuted, fontSize: 12 },
  addBtn: { backgroundColor: COLORS.gold, borderRadius: 99, paddingHorizontal: 12, paddingVertical: 8 },
  addBtnText: { color: COLORS.navy, fontSize: 12.5, fontWeight: '800' },
  toolsBtn: { backgroundColor: COLORS.navy, borderRadius: 99, paddingHorizontal: 13, paddingVertical: 8 },
  toolsBtnText: { color: COLORS.gold, fontSize: 12.5, fontWeight: '800' },
  centerBox: { flex: 1, justifyContent: 'center', alignItems: 'center' },
});
