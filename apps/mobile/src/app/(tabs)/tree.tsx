import { AppIcon, IconLabel } from '../../components/AppIcon';
import { useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MemberDetailSheet } from '../../components/MemberDetailSheet';
import { MemberFormModal, type MemberFormSavePayload } from '../../components/MemberFormModal';
import { MobileCornerAccountMenu } from '../../components/MobileCornerAccountMenu';
import { TreeCanvas } from '../../components/TreeCanvas';
import {
  FamilyMapModal,
  MemorialGalleryModal,
  TreeFormModal,
  TreeMilestonesModal,
} from '../../components/TreeExplorerModals';
import { TreeToolsModal } from '../../components/TreeToolsModal';
import { useAuth } from '../../context/AuthContext';
import { AppMenuButton } from '../../context/AppMenuContext';
import { findTopAncestor, getById, isDeceased } from '../../engine/treeEngine';
import { useLanguage } from '../../i18n/translations';
import {
  createMember,
  createTree,
  deleteMember,
  deleteTree,
  getTreeMemorials,
  getTreeMetadata,
  importMembers,
  listDeletedMembers,
  listTreeMembers,
  listTrees,
  restoreMember,
  saveMemberInvite,
  saveMemberPlaces,
  setDefaultTreeRoot,
  updateMember,
  updateTree,
} from '../../services/apiClient';
import { COLORS } from '../../theme/tokens';
import type {
  DashboardTree,
  DeletedMemberItem,
  FamilyMember,
  MemberApprovalInfo,
  MemberInvitationInfo,
  MemberLocationInfo,
  MemberPlaceInfo,
  TreeMemorialItem,
} from '../../types/models';

export default function FamilyTreeTabScreen() {
  const params = useLocalSearchParams<{ treeId?: string; memberId?: string }>();
  const { session } = useAuth();
  const { t } = useLanguage();

  const [trees, setTrees] = useState<DashboardTree[]>([]);
  const [activeTreeId, setActiveTreeId] = useState<number | null>(null);
  const [members, setMembers] = useState<FamilyMember[]>([]);
  const [branchRootId, setBranchRootId] = useState<string | null>(null);
  const [focalId, setFocalId] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [focusMemberId, setFocusMemberId] = useState<string | null>(null);
  const [focusSeq, setFocusSeq] = useState(0);

  const [invitationsByMember, setInvitationsByMember] = useState<Record<string, MemberInvitationInfo>>({});
  const [locationsByMember, setLocationsByMember] = useState<Record<string, MemberLocationInfo>>({});
  const [placesByMember, setPlacesByMember] = useState<Record<string, MemberPlaceInfo[]>>({});
  const [approvalsByMember, setApprovalsByMember] = useState<Record<string, MemberApprovalInfo[]>>({});
  const [createdMemberIds, setCreatedMemberIds] = useState<string[]>([]);
  const [deletedMembers, setDeletedMembers] = useState<DeletedMemberItem[]>([]);
  const [memorials, setMemorials] = useState<TreeMemorialItem[] | null>(null);

  const [loading, setLoading] = useState(true);
  const [loadingDeleted, setLoadingDeleted] = useState(false);
  const [loadingMemorials, setLoadingMemorials] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<FamilyMember | null>(null);
  const [treeFormState, setTreeFormState] = useState<{ open: boolean; tree: DashboardTree | null }>({
    open: false,
    tree: null,
  });
  const [memorialModalOpen, setMemorialModalOpen] = useState(false);
  const [mapModalOpen, setMapModalOpen] = useState(false);
  const [milestonesOpen, setMilestonesOpen] = useState(false);

  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [treeFormError, setTreeFormError] = useState<string | null>(null);
  const [restorePrompt, setRestorePrompt] = useState<{ id: string; name: string } | null>(null);

  const jumpAndSelect = useCallback((id: string) => {
    setSelectedId(id);
    setFocusMemberId(id);
    setFocusSeq((s) => s + 1);
  }, []);

  const loadTrees = useCallback(async (preferredTreeId?: number) => {
    const loaded = await listTrees();
    setTrees(loaded);
    const requested =
      preferredTreeId ?? (typeof params.treeId === 'string' ? Number.parseInt(params.treeId, 10) : NaN);
    const chosen =
      (Number.isSafeInteger(requested) && loaded.find((x) => x.treeId === requested)) ||
      (activeTreeId && loaded.find((x) => x.treeId === activeTreeId)) ||
      loaded[0];
    if (chosen) setActiveTreeId(chosen.treeId);
    else {
      setActiveTreeId(null);
      setLoading(false);
    }
  }, [params.treeId, activeTreeId]);

  const loadTreeContents = useCallback(async (treeId: number) => {
    setLoading(true);
    try {
      const [loadedMembers, meta] = await Promise.all([listTreeMembers(treeId), getTreeMetadata(treeId)]);
      setMembers(loadedMembers);
      setCreatedMemberIds(meta.createdMemberIds.map(String));

      const invMap: Record<string, MemberInvitationInfo> = {};
      for (const inv of meta.invitations) invMap[String(inv.memberId)] = inv;
      setInvitationsByMember(invMap);

      const locMap: Record<string, MemberLocationInfo> = {};
      for (const loc of meta.locations) locMap[String(loc.memberId)] = loc;
      setLocationsByMember(locMap);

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
      const initialFocal =
        (linkedKey && loadedMembers.some((m) => m.id === linkedKey) ? linkedKey : loadedMembers[0]?.id) ?? '';
      setFocalId((prev) => (prev && loadedMembers.some((m) => m.id === prev) ? prev : initialFocal));

      const paramMemberId = typeof params.memberId === 'string' ? params.memberId : '';
      if (paramMemberId && loadedMembers.some((m) => m.id === paramMemberId)) {
        jumpAndSelect(paramMemberId);
      }
    } finally {
      setLoading(false);
    }
  }, [session?.linkedMemberId, params.memberId, jumpAndSelect]);

  useEffect(() => {
    void loadTrees();
  }, [loadTrees]);

  useEffect(() => {
    if (activeTreeId) {
      setBranchRootId(null);
      setRestorePrompt(null);
      void loadTreeContents(activeTreeId);
    }
  }, [activeTreeId, loadTreeContents]);

  const activeTree = trees.find((x) => x.treeId === activeTreeId) ?? null;
  const canEditTree = Boolean(
    session?.role === 'Admin' ||
      activeTree?.canEdit ||
      activeTree?.role === 'Admin' ||
      activeTree?.role === 'Editor',
  );
  const canContribute = Boolean(
    canEditTree || activeTree?.canContribute !== false,
  );
  const myLinkedMemberId = session?.linkedMemberId ? String(session.linkedMemberId) : '';

  const canEditMember = useCallback(
    (memberId: string | null | undefined) => {
      if (!memberId || !canContribute) return false;
      if (canEditTree) return true;
      return memberId === myLinkedMemberId || createdMemberIds.includes(memberId);
    },
    [canContribute, canEditTree, myLinkedMemberId, createdMemberIds],
  );

  const mainRootId = useMemo(() => {
    if (members.length === 0) return '';
    if (activeTree?.defaultRootMemberId) {
      const def = String(activeTree.defaultRootMemberId);
      if (members.some((m) => m.id === def)) return def;
    }
    const anchor = (myLinkedMemberId && members.some((m) => m.id === myLinkedMemberId) ? myLinkedMemberId : members[0].id);
    return findTopAncestor(members, anchor);
  }, [members, activeTree?.defaultRootMemberId, myLinkedMemberId]);

  const effectiveRootId = useMemo(() => {
    if (branchRootId && members.some((m) => m.id === branchRootId)) return branchRootId;
    return mainRootId;
  }, [branchRootId, members, mainRootId]);

  const showReturnMain = Boolean(branchRootId && effectiveRootId !== mainRootId);
  const rootPerson = effectiveRootId ? getById(members, effectiveRootId) ?? null : null;
  const selectedMember = selectedId ? getById(members, selectedId) ?? null : null;
  const memorialCount = useMemo(() => members.filter(isDeceased).length, [members]);

  function handleSwitchTreeBranch(personId: string) {
    const newRoot = findTopAncestor(members, personId);
    setBranchRootId(newRoot);
    setFocusMemberId(personId);
    setFocusSeq((s) => s + 1);
  }

  async function handleOpenMemorials() {
    if (!activeTreeId) return;
    setMemorialModalOpen(true);
    setLoadingMemorials(true);
    try {
      const items = await getTreeMemorials(activeTreeId);
      setMemorials(items);
    } catch {
      setMemorials(null);
    } finally {
      setLoadingMemorials(false);
    }
  }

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
      if (savedId) jumpAndSelect(savedId);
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
              setRestorePrompt({ id: member.id, name: member.name });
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

  async function handleSaveTree(payload: {
    treeName: string;
    description: string | null;
    defaultRootMemberId?: number | null;
  }) {
    setSaving(true);
    setTreeFormError(null);
    try {
      if (treeFormState.tree) {
        await updateTree(
          treeFormState.tree.treeId,
          payload.treeName,
          payload.description,
          payload.defaultRootMemberId,
        );
        setTreeFormState({ open: false, tree: null });
        await loadTrees(treeFormState.tree.treeId);
      } else {
        const res = await createTree(payload.treeName, payload.description);
        setTreeFormState({ open: false, tree: null });
        await loadTrees(res.data?.treeId);
      }
    } catch (err) {
      setTreeFormError(err instanceof Error ? err.message : 'Could not save tree.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteTree(treeId: number, force: boolean) {
    setSaving(true);
    try {
      await deleteTree(treeId, force);
      setTreeFormState({ open: false, tree: null });
      await loadTrees();
    } catch (err) {
      setTreeFormError(err instanceof Error ? err.message : 'Could not delete tree.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      {/* Top Explorer Navigation Bar (Menu Drawer Button + Brand + Avatar DDL Menu) */}
      <View style={styles.topbar}>
        <AppMenuButton />
        <View style={{ flex: 1 }}>
          <View style={styles.treeTitleRow}>
            <AppIcon name="sprout" size={18} color={COLORS.goldDark} />
            <Text style={styles.treeTitle} numberOfLines={1}>
              {activeTree?.treeName || 'Family Tree Explorer'}
            </Text>
          </View>
          <Text style={styles.treeSub} numberOfLines={1}>
            {activeTree ? `${members.length} members · ${memorialCount} memorials` : 'Vanshavali'}
          </Text>
        </View>
        <MobileCornerAccountMenu
          onSelectTree={(tid, mid) => {
            setActiveTreeId(tid);
            if (mid) setTimeout(() => jumpAndSelect(String(mid)), 400);
          }}
        />
      </View>

      <View style={styles.stageWrap}>
        {/* Floating Lineage Pill Bar */}
        {activeTree && (
          <View style={styles.lineageBar}>
            <Text style={styles.lineageText} numberOfLines={1}>
              {t('showingLineage')}{' '}
              <Text style={styles.lineageStrong}>
                {rootPerson ? `${rootPerson.name}'s Tree` : activeTree.treeName}
              </Text>
            </Text>
            {showReturnMain && (
              <Pressable
                style={styles.returnBtn}
                onPress={() => {
                  setBranchRootId(null);
                  if (mainRootId) jumpAndSelect(mainRootId);
                }}
              >
                <Text style={styles.returnBtnText}>{t('returnMainTree')}</Text>
              </Pressable>
            )}
          </View>
        )}

        {/* Quick Restore Undo Toast */}
        {restorePrompt && (
          <View style={styles.undoBanner}>
            <Text style={styles.undoText} numberOfLines={1}>
              Removed <Text style={{ fontWeight: '800' }}>{restorePrompt.name}</Text>
            </Text>
            <Pressable
              style={styles.undoBtn}
              onPress={() => {
                if (!activeTreeId) return;
                void restoreMember(activeTreeId, restorePrompt.id).then(() => {
                  const id = restorePrompt.id;
                  setRestorePrompt(null);
                  void loadTreeContents(activeTreeId).then(() => jumpAndSelect(id));
                });
              }}
            >
              <IconLabel icon="undo" size={14} textStyle={styles.undoBtnText}>Restore</IconLabel>
            </Pressable>
            <Pressable onPress={() => setRestorePrompt(null)} accessibilityRole="button" accessibilityLabel="Dismiss restore prompt" hitSlop={8}>
              <AppIcon name="close" size={17} color="#92400E" />
            </Pressable>
          </View>
        )}

        {loading && members.length === 0 ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color={COLORS.navy} />
            <Text style={styles.loadingText}>Loading family tree…</Text>
          </View>
        ) : !activeTreeId ? (
          <View style={styles.centerBox}>
            <Text style={styles.emptyHeading}>No family trees yet</Text>
            <Text style={styles.loadingText}>
              Create your first family tree to add members, relationships, and golden memorials.
            </Text>
            <Pressable
              style={styles.createTreeBtn}
              onPress={() => {
                setTreeFormError(null);
                setTreeFormState({ open: true, tree: null });
              }}
            >
              <IconLabel icon="plus" size={17} textStyle={styles.createTreeText}>Create Family Tree</IconLabel>
            </Pressable>
          </View>
        ) : (
          <TreeCanvas
            members={members}
            rootId={effectiveRootId}
            focalId={focalId}
            selectedId={selectedId}
            focusMemberId={focusMemberId}
            focusSeq={focusSeq}
            toolsOpen={toolsOpen}
            onToggleTools={() => setToolsOpen((p) => !p)}
            onSelectMember={(id) => setSelectedId(id)}
            onSwitchTree={handleSwitchTreeBranch}
            canContribute={canContribute}
            onOpenAddMember={() => {
              setEditingMember(null);
              setFormError(null);
              setFormOpen(true);
            }}
          />
        )}
      </View>

      <MemberDetailSheet
        visible={Boolean(selectedMember)}
        treeId={activeTreeId ?? 0}
        member={selectedMember}
        members={members}
        focalId={focalId}
        currentUserId={session?.userId ?? 0}
        canEdit={canEditMember(selectedMember?.id)}
        canDelete={canEditMember(selectedMember?.id)}
        canApproveOther={Boolean(canContribute && selectedMember && selectedMember.id !== myLinkedMemberId)}
        canSetDefaultRoot={canEditTree}
        isDefaultRoot={Boolean(
          selectedMember && activeTree?.defaultRootMemberId === Number.parseInt(selectedMember.id, 10),
        )}
        invitation={selectedMember ? invitationsByMember[selectedMember.id] : null}
        places={selectedMember ? placesByMember[selectedMember.id] ?? [] : []}
        approvals={selectedMember ? approvalsByMember[selectedMember.id] ?? [] : []}
        onClose={() => setSelectedId(null)}
        onSelectMember={(id) => jumpAndSelect(id)}
        onSetFocal={(id) => setFocalId(id)}
        onSwitchTree={handleSwitchTreeBranch}
        onSetDefaultRoot={(id) => {
          if (!activeTreeId) return;
          void setDefaultTreeRoot(activeTreeId, id)
            .then(() => loadTrees(activeTreeId))
            .catch(() => undefined);
        }}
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
        memorialCount={memorialCount}
        deletedMembers={deletedMembers}
        loadingDeleted={loadingDeleted}
        canContribute={canContribute}
        canEditTree={canEditTree}
        onClose={() => setToolsOpen(false)}
        onSelectTree={(id) => setActiveTreeId(id)}
        onChangeFocal={(id) => setFocalId(id)}
        onSelectMember={(id) => jumpAndSelect(id)}
        onOpenAddMember={() => {
          setEditingMember(null);
          setFormError(null);
          setFormOpen(true);
        }}
        onOpenNewTree={() => {
          setTreeFormError(null);
          setTreeFormState({ open: true, tree: null });
        }}
        onOpenTreeSettings={() => {
          if (!activeTree) return;
          setTreeFormError(null);
          setTreeFormState({ open: true, tree: activeTree });
        }}
        onOpenMemorials={() => void handleOpenMemorials()}
        onOpenMap={() => setMapModalOpen(true)}
        onOpenMilestones={() => setMilestonesOpen(true)}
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

      <TreeFormModal
        visible={treeFormState.open}
        editingTree={treeFormState.tree}
        members={members}
        saving={saving}
        errorMessage={treeFormError}
        onClose={() => setTreeFormState({ open: false, tree: null })}
        onSave={handleSaveTree}
        onDelete={handleDeleteTree}
      />

      <MemorialGalleryModal
        visible={memorialModalOpen}
        members={members}
        memorials={memorials}
        loading={loadingMemorials}
        onClose={() => setMemorialModalOpen(false)}
        onSelectMemorial={(id) => jumpAndSelect(id)}
      />

      <FamilyMapModal
        visible={mapModalOpen}
        members={members}
        placesByMemberId={placesByMember}
        locationsByMemberId={locationsByMember}
        onClose={() => setMapModalOpen(false)}
        onSelectMember={(id) => jumpAndSelect(id)}
      />

      <TreeMilestonesModal
        visible={milestonesOpen}
        members={members}
        onClose={() => setMilestonesOpen(false)}
        onSelectMember={(id) => jumpAndSelect(id)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#FFFFFF' },
  topbar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  treeTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  treeTitle: { flexShrink: 1, color: '#1E293B', fontSize: 16, fontWeight: '800' },
  treeSub: { color: '#64748B', fontSize: 11.5, fontWeight: '600', marginTop: 1 },
  stageWrap: { flex: 1, position: 'relative', backgroundColor: '#F4F6F9' },
  lineageBar: {
    position: 'absolute',
    top: 8,
    left: 12,
    right: 12,
    zIndex: 13,
    backgroundColor: 'rgba(255, 255, 255, 0.96)',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    elevation: 4,
    shadowColor: '#0F172A',
    shadowOpacity: 0.08,
    shadowRadius: 6,
  },
  lineageText: { color: '#64748B', fontSize: 11.5, flex: 1 },
  lineageStrong: { color: '#1E293B', fontWeight: '800' },
  returnBtn: {
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    borderRadius: 99,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  returnBtnText: { color: '#1D4ED8', fontSize: 11, fontWeight: '800' },
  undoBanner: {
    position: 'absolute',
    bottom: 66,
    left: 14,
    right: 14,
    zIndex: 14,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#F59E0B',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    elevation: 5,
  },
  undoText: { flex: 1, color: '#92400E', fontSize: 12.5 },
  undoBtn: {
    backgroundColor: COLORS.gold,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  undoBtnText: { color: COLORS.navy, fontSize: 11.5, fontWeight: '800' },
  centerBox: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 28, gap: 10 },
  emptyHeading: { color: COLORS.navy, fontSize: 19, fontWeight: '800' },
  loadingText: { color: '#64748B', fontSize: 13.5, textAlign: 'center' },
  createTreeBtn: {
    marginTop: 6,
    backgroundColor: '#0284C7',
    borderRadius: 99,
    paddingHorizontal: 18,
    paddingVertical: 11,
  },
  createTreeText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
});
