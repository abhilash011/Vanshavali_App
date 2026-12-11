import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AuthRequestError, signOut } from '../auth/webSession';
import type { WebSession } from '../auth/webSession';
import { AppShell } from '../components/AppShell';
import type { AppRoute } from '../components/AuthLayout';
import { Icon } from '../components/Icons';
import { useLanguage } from '../i18n/translations';
import { getCachedDashboardTrees, getDashboardTrees } from './dashboardData';
import type { DashboardTree } from './dashboardData';
import { FamilyTreeCanvas } from './family-tree/FamilyTreeCanvas';
import type { ViewportTransform } from './family-tree/FamilyTreeCanvas';
import { FamilyMapModal } from './family-tree/FamilyMapModal';
import { MilestonesCalendarModal } from './family-tree/MilestonesCalendarModal';
import {
  ImportMembersModal,
  InviteShareActions,
  MemberDetailsDrawer,
  MemberFormModal,
  MemorialGalleryModal,
  RelationFinderModal,
  TrashMembersModal,
  TreeFormModal,
} from './family-tree/FamilyTreeOverlays';
import type { MemberSaveExtras } from './family-tree/FamilyTreeOverlays';
import {
  approveMember,
  createFamilyTree,
  createTreeMember,
  deleteFamilyTree,
  deleteTreeMember,
  fetchDeletedTreeMembers,
  fetchTreeMembers,
  fetchTreeMemorials,
  fetchTreeMetadata,
  getCachedTreeMembers,
  importTreeMembers,
  restoreTreeMember,
  revokeMemberApproval,
  saveMemberInvite,
  saveMemberPlaces,
  searchTreeMembers,
  sendMemberInviteEmail,
  invalidateTreeMembersCache,
  setTreeDefaultRoot,
  updateFamilyTree,
  updateTreeMember,
  uploadMemberPhoto,
} from './family-tree/familyTreeApi';
import type {
  DeletedTreeMember,
  MemberApprovalInfo,
  MemberInvitationInfo,
  MemberLocationInfo,
  MemberPlaceInfo,
  TreeMemorialItem,
  TreeMutationInput,
  TreeSearchHit,
} from './family-tree/familyTreeApi';
import { exportTreeAsGedcom, exportTreeAsPng, exportTreeAsSvg } from './family-tree/treeExport';
import {
  assignCoordinates,
  buildVisualTree,
  collectLinks,
  findTopAncestor,
  getById,
  getRelationship,
  isDeceased,
} from './family-tree/treeEngine';
import { CARD_H, CARD_W } from './family-tree/types';
import type { FamilyMember } from './family-tree/types';
import './family-tree.css';

type FamilyTreePageProps = {
  session: WebSession | null;
  unavailable: boolean;
  onNavigate: (route: AppRoute | string) => void;
  onRetry: () => void;
  onSignedOut: () => void;
};

function readRequestedTreeId(): number | null {
  const raw = new URLSearchParams(window.location.search).get('treeId');
  if (!raw) return null;
  const parsed = Number.parseInt(raw, 10);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

function pickInitialRoot(members: readonly FamilyMember[], defaultRootMemberId: number | null | undefined): string {
  if (defaultRootMemberId) {
    const id = String(defaultRootMemberId);
    if (getById(members, id)) return id;
  }
  return members.length > 0 ? findTopAncestor(members, members[0].id) : '';
}

function pickInitialFocal(members: readonly FamilyMember[], linkedMemberId: number | null | undefined): string {
  if (linkedMemberId) {
    const id = String(linkedMemberId);
    if (getById(members, id)) return id;
  }
  return members[0]?.id ?? '';
}

export default function FamilyTreePage({
  session,
  unavailable,
  onNavigate,
  onRetry,
  onSignedOut,
}: FamilyTreePageProps) {
  const { t, tRelation } = useLanguage();
  const initialRequestedId = readRequestedTreeId();
  const initialCachedTrees = getCachedDashboardTrees() ?? [];
  const initialTreeId =
    initialRequestedId ??
    initialCachedTrees[0]?.treeId ??
    null;
  const initialCachedMembers = initialTreeId ? getCachedTreeMembers(initialTreeId) ?? [] : [];

  const [trees, setTrees] = useState<DashboardTree[]>(initialCachedTrees);
  const [activeTreeId, setActiveTreeId] = useState<number | null>(initialTreeId);
  const [loadingTrees, setLoadingTrees] = useState(Boolean(session) && initialCachedTrees.length === 0);
  const [loadingMembers, setLoadingMembers] = useState(
    Boolean(session && initialTreeId && initialCachedMembers.length === 0),
  );
  const [apiError, setApiError] = useState<string | null>(null);
  const [restorePrompt, setRestorePrompt] = useState<{ treeId: number; memberId: string; name: string } | null>(null);

  const [members, setMembers] = useState<FamilyMember[]>(initialCachedMembers);
  const [invitationsByMemberId, setInvitationsByMemberId] = useState<Record<string, MemberInvitationInfo>>({});
  const [locationsByMemberId, setLocationsByMemberId] = useState<Record<string, MemberLocationInfo>>({});
  const [placesByMemberId, setPlacesByMemberId] = useState<Record<string, MemberPlaceInfo[]>>({});
  const [createdMemberIds, setCreatedMemberIds] = useState<string[]>([]);
  const [approvalsByMemberId, setApprovalsByMemberId] = useState<Record<string, MemberApprovalInfo[]>>({});
  const [inviteNotice, setInviteNotice] = useState<MemberInvitationInfo | null>(null);
  const [focalId, setFocalId] = useState<string>(() =>
    pickInitialFocal(initialCachedMembers, session?.linkedMemberId),
  );
  const [activeRootId, setActiveRootId] = useState<string>(() =>
    pickInitialRoot(
      initialCachedMembers,
      initialCachedTrees.find((t) => t.treeId === initialTreeId)?.defaultRootMemberId,
    ),
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [transform, setTransform] = useState<ViewportTransform>({ x: 80, y: 60, scale: 0.9 });

  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [remoteSearchHits, setRemoteSearchHits] = useState<TreeSearchHit[] | null>(null);

  const [memberModalState, setMemberModalState] = useState<{ open: boolean; member: FamilyMember | null }>({
    open: false,
    member: null,
  });
  const [treeModalState, setTreeModalState] = useState<{ open: boolean; tree: DashboardTree | null }>({
    open: false,
    tree: null,
  });
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [relModalOpen, setRelModalOpen] = useState(false);
  const [memorialModalOpen, setMemorialModalOpen] = useState(false);
  const [memorialItems, setMemorialItems] = useState<TreeMemorialItem[] | null>(null);
  const [loadingMemorials, setLoadingMemorials] = useState(false);
  const [trashModalOpen, setTrashModalOpen] = useState(false);
  const [mapModalOpen, setMapModalOpen] = useState(false);
  const [milestonesOpen, setMilestonesOpen] = useState(false);
  const [actionsDrawerOpen, setActionsDrawerOpen] = useState<boolean>(() =>
    typeof window === 'undefined' ? true : window.innerWidth > 760,
  );
  const closeDrawerOnMobile = useCallback(() => {
    if (typeof window !== 'undefined' && window.innerWidth <= 760) {
      setActionsDrawerOpen(false);
    }
  }, []);
  const [deletedMembers, setDeletedMembers] = useState<DeletedTreeMember[]>([]);
  const [loadingDeleted, setLoadingDeleted] = useState(false);
  const [exportingChart, setExportingChart] = useState(false);

  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const viewportRef = useRef<HTMLElement | null>(null);
  const searchWrapRef = useRef<HTMLDivElement | null>(null);
  const searchResultsRef = useRef<HTMLDivElement | null>(null);

  const activeTree = useMemo(
    () => trees.find((t) => t.treeId === activeTreeId) ?? null,
    [trees, activeTreeId],
  );

  const canEditTree = activeTree?.canEdit === true;
  const canContribute = activeTree !== null && (activeTree.canContribute ?? (canEditTree || session?.role !== 'Admin'));
  const myLinkedMemberId = session?.linkedMemberId ? String(session.linkedMemberId) : null;
  const createdMemberIdSet = useMemo(() => new Set(createdMemberIds), [createdMemberIds]);
  const canEditMember = useCallback(
    (memberId: string | null | undefined) =>
      canEditTree || Boolean(canContribute && memberId && (memberId === myLinkedMemberId || createdMemberIdSet.has(memberId))),
    [canContribute, canEditTree, myLinkedMemberId, createdMemberIdSet],
  );

  const effectiveRootId = useMemo(() => {
    if (getById(members, activeRootId)) return activeRootId;
    return pickInitialRoot(members, activeTree?.defaultRootMemberId);
  }, [members, activeRootId, activeTree?.defaultRootMemberId]);

  const effectiveFocalId = useMemo(() => {
    if (getById(members, focalId)) return focalId;
    return pickInitialFocal(members, session?.linkedMemberId);
  }, [members, focalId, session?.linkedMemberId]);

  const treeData = useMemo(
    () => (effectiveRootId ? buildVisualTree(members, effectiveRootId) : null),
    [members, effectiveRootId],
  );
  const positions = useMemo(() => assignCoordinates(treeData), [treeData]);
  const links = useMemo(() => collectLinks(treeData, positions), [treeData, positions]);

  const fitToScreen = useCallback((targetPositions = positions) => {
    const coords = Object.values(targetPositions);
    const vp = viewportRef.current;
    if (!coords.length || !vp) return;

    const minX = Math.min(...coords.map((p) => p.x));
    const maxX = Math.max(...coords.map((p) => p.x + CARD_W));
    const minY = Math.min(...coords.map((p) => p.y));
    const maxY = Math.max(...coords.map((p) => p.y + CARD_H));

    const vw = vp.clientWidth || window.innerWidth;
    const vh = vp.clientHeight || window.innerHeight - 60;
    const pad = 70;
    const spanX = Math.max(1, maxX - minX);
    const spanY = Math.max(1, maxY - minY);

    const scale = Math.min(1.05, Math.max(0.3, Math.min((vw - pad * 2) / spanX, (vh - pad * 2) / spanY)));
    setTransform({
      scale,
      x: (vw - spanX * scale) / 2 - minX * scale,
      y: (vh - spanY * scale) / 2 - minY * scale,
    });
  }, [positions]);

  const centerOnNode = useCallback((id: string) => {
    const member = getById(members, id);
    if (!member) return;

    let nextRoot = effectiveRootId;
    if (!positions[id]) {
      if (member.fid || member.mid) nextRoot = findTopAncestor(members, member.id);
      else if (member.pids.length > 0) nextRoot = findTopAncestor(members, member.pids[0]);
      else nextRoot = member.id;
      setActiveRootId(nextRoot);
    }

    const nextTree = buildVisualTree(members, nextRoot);
    const nextPositions = assignCoordinates(nextTree);
    const p = nextPositions[id];
    const vp = viewportRef.current;
    if (!p || !vp) return;

    const nextScale = Math.max(transform.scale, 0.92);
    setTransform({
      scale: nextScale,
      x: vp.clientWidth / 2 - (p.x + CARD_W / 2) * nextScale,
      y: vp.clientHeight / 2 - (p.y + CARD_H / 2) * nextScale,
    });
  }, [members, effectiveRootId, positions, transform.scale]);

  // Fast parallel load: fetch trees list AND requested tree members together when ?treeId is known
  useEffect(() => {
    if (!session) return;
    const controller = new AbortController();
    const requestedId = readRequestedTreeId();
    if (!getCachedDashboardTrees()) setLoadingTrees(true);
    setApiError(null);

    const treesPromise = getDashboardTrees(controller.signal);
    const eagerMembersPromise = requestedId
      ? fetchTreeMembers(requestedId, controller.signal).catch((err) => ({ error: err as unknown }))
      : null;

    void treesPromise.then(
      async (loadedTrees) => {
        if (controller.signal.aborted) return;
        setTrees(loadedTrees);
        setLoadingTrees(false);

        if (loadedTrees.length === 0) {
          setActiveTreeId(null);
          setMembers([]);
          setLoadingMembers(false);
          return;
        }

        const targetTree =
          (requestedId && loadedTrees.find((t) => t.treeId === requestedId)) ||
          (activeTreeId && loadedTrees.find((t) => t.treeId === activeTreeId)) ||
          loadedTrees[0];

        if (targetTree.treeId !== activeTreeId) {
          setActiveTreeId(targetTree.treeId);
        }

        if (eagerMembersPromise && requestedId === targetTree.treeId) {
          const res = await eagerMembersPromise;
          if (controller.signal.aborted) return;
          if (Array.isArray(res)) {
            setMembers(res);
            setActiveRootId(pickInitialRoot(res, targetTree.defaultRootMemberId));
            setFocalId(pickInitialFocal(res, session.linkedMemberId));
            setLoadingMembers(false);
          } else if (res.error instanceof AuthRequestError && res.error.status === 401) {
            onSignedOut();
          } else {
            setApiError('Could not load members for this family tree.');
            setLoadingMembers(false);
          }
        }
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof AuthRequestError && error.status === 401) {
          onSignedOut();
          return;
        }
        setApiError('Could not load your family trees from the database.');
        setLoadingTrees(false);
        setLoadingMembers(false);
      },
    );

    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, onSignedOut]);

  // Load members when switching activeTreeId or pressing Refresh
  useEffect(() => {
    if (!session || !activeTreeId) return;
    const cached = reloadTick === 0 ? getCachedTreeMembers(activeTreeId) : null;
    if (cached) {
      setMembers(cached);
      setActiveRootId(pickInitialRoot(cached, activeTree?.defaultRootMemberId));
      setFocalId((prev) => (getById(cached, prev) ? prev : pickInitialFocal(cached, session.linkedMemberId)));
    } else {
      setLoadingMembers(true);
    }

    const controller = new AbortController();
    setApiError(null);

    void Promise.all([
      fetchTreeMembers(activeTreeId, controller.signal),
      fetchTreeMetadata(activeTreeId, controller.signal).catch(() => null),
    ]).then(
      ([loaded, metadata]) => {
        if (controller.signal.aborted) return;
        setMembers(loaded);
        if (metadata) {
          setInvitationsByMemberId(metadata.invitationsByMemberId);
          setLocationsByMemberId(metadata.locationsByMemberId);
          setPlacesByMemberId(metadata.placesByMemberId);
          setCreatedMemberIds(metadata.createdMemberIds);
          setApprovalsByMemberId(metadata.approvalsByMemberId);
        } else {
          setInvitationsByMemberId({});
          setLocationsByMemberId({});
          setPlacesByMemberId({});
          setCreatedMemberIds([]);
          setApprovalsByMemberId({});
        }
        setActiveRootId(pickInitialRoot(loaded, activeTree?.defaultRootMemberId));
        setFocalId((prev) => (getById(loaded, prev) ? prev : pickInitialFocal(loaded, session.linkedMemberId)));
        setSelectedId((prev) => (prev && getById(loaded, prev) ? prev : null));
        setLoadingMembers(false);
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof AuthRequestError && error.status === 401) {
          onSignedOut();
          return;
        }
        setApiError('Could not load family tree members from the database.');
        setLoadingMembers(false);
      },
    );

    return () => controller.abort();
  }, [session, activeTreeId, reloadTick, activeTree?.defaultRootMemberId, onSignedOut]);

  // Fit tree on root/tree changes
  useEffect(() => {
    if (members.length === 0) return;
    const id = window.requestAnimationFrame(() => fitToScreen(positions));
    return () => window.cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveRootId, activeTreeId, members.length]);

  // Debounced server-side SEARCH_JSON sync
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed || !activeTreeId) {
      setRemoteSearchHits(null);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void searchTreeMembers(activeTreeId, trimmed, controller.signal).then(
        (hits) => {
          if (!controller.signal.aborted) setRemoteSearchHits(hits);
        },
        () => {
          if (!controller.signal.aborted) setRemoteSearchHits(null);
        },
      );
    }, 180);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery, activeTreeId]);

  // Live GET_MEMORIALS_JSON when Memorial Gallery opens
  useEffect(() => {
    if (!memorialModalOpen || !activeTreeId) return;
    const controller = new AbortController();
    setLoadingMemorials(true);

    void fetchTreeMemorials(activeTreeId, controller.signal).then(
      (items) => {
        if (!controller.signal.aborted) {
          setMemorialItems(items);
          setLoadingMemorials(false);
        }
      },
      () => {
        if (!controller.signal.aborted) setLoadingMemorials(false);
      },
    );

    return () => controller.abort();
  }, [memorialModalOpen, activeTreeId]);

  // Click-outside & Escape handling
  useEffect(() => {
    function handleDocClick(event: MouseEvent) {
      const target = event.target as Node | null;
      if (
        searchWrapRef.current &&
        !searchWrapRef.current.contains(target) &&
        (!searchResultsRef.current || !searchResultsRef.current.contains(target))
      ) {
        setSearchOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      if (memberModalState.open) setMemberModalState({ open: false, member: null });
      else if (treeModalState.open) setTreeModalState({ open: false, tree: null });
      else if (importModalOpen) setImportModalOpen(false);
      else if (relModalOpen) setRelModalOpen(false);
      else if (memorialModalOpen) setMemorialModalOpen(false);
      else if (trashModalOpen) setTrashModalOpen(false);
      else if (mapModalOpen) setMapModalOpen(false);
      else if (milestonesOpen) setMilestonesOpen(false);
      else if (searchOpen) setSearchOpen(false);
      else if (selectedId) setSelectedId(null);
      else if (actionsDrawerOpen && window.innerWidth <= 760) setActionsDrawerOpen(false);
    }

    document.addEventListener('click', handleDocClick);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('click', handleDocClick);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [
    memberModalState.open,
    treeModalState.open,
    importModalOpen,
    relModalOpen,
    memorialModalOpen,
    trashModalOpen,
    mapModalOpen,
    milestonesOpen,
    actionsDrawerOpen,
    searchOpen,
    selectedId,
  ]);

  function applyLocalMemberSync(treeId: number, saved: FamilyMember, isNew: boolean) {
    if (isNew) {
      setCreatedMemberIds((prev) => (prev.includes(saved.id) ? prev : [...prev, saved.id]));
    }
    setMembers((prev) => {
      const next = prev.map((m) => {
        const shouldLink = saved.pids.includes(m.id);
        const currentlyLinked = m.pids.includes(saved.id);
        if (m.id === saved.id) return saved;
        const savedRel = saved.partnerships?.find((p) => p.partnerId === m.id);
        if (shouldLink) {
          const nextPids = currentlyLinked ? m.pids : [...m.pids, saved.id];
          const filteredRel = (m.partnerships ?? []).filter((p) => p.partnerId !== saved.id);
          const syncedRel = savedRel
            ? [...filteredRel, { ...savedRel, partnerId: saved.id }]
            : filteredRel;
          return { ...m, pids: nextPids, partnerships: syncedRel };
        }
        if (currentlyLinked) {
          return {
            ...m,
            pids: m.pids.filter((p) => p !== saved.id),
            partnerships: (m.partnerships ?? []).filter((p) => p.partnerId !== saved.id),
          };
        }
        return m;
      });
      if (isNew) next.push(saved);
      invalidateTreeMembersCache(treeId);
      return next;
    });
  }

  async function handleSaveMember(
    data: Omit<FamilyMember, 'id'>,
    existingId: string | null,
    extras: MemberSaveExtras,
  ) {
    if (!activeTreeId) return;
    setModalError(null);
    setSaving(true);
    try {
      let saved = existingId
        ? await updateTreeMember(activeTreeId, existingId, data)
        : await createTreeMember(activeTreeId, data);

      if (extras.shouldSaveInvite) {
        const inv = await saveMemberInvite(activeTreeId, saved.id, {
          profileScope: extras.profileScope,
          email: data.email,
          referNo: extras.referNo || null,
        });
        setInvitationsByMemberId((prev) => ({ ...prev, [saved.id]: inv }));
        setInviteNotice(inv.status === 'Pending' ? inv : null);
      }
      if (extras.shouldSavePlaces) {
        const savedPlaces = await saveMemberPlaces(activeTreeId, saved.id, extras.places);
        setPlacesByMemberId((prev) => ({ ...prev, [saved.id]: savedPlaces }));
      }
      if (extras.pendingPhotoDataUrl) {
        const photoUrl = await uploadMemberPhoto(activeTreeId, saved.id, extras.pendingPhotoDataUrl);
        saved = { ...saved, img: photoUrl };
      }

      applyLocalMemberSync(activeTreeId, saved, !existingId);
      setMemberModalState({ open: false, member: null });
      setSelectedId(saved.id);
      if (members.length === 0) setActiveRootId(saved.id);
    } catch (error) {
      if (error instanceof AuthRequestError && error.status === 401) {
        onSignedOut();
        return;
      }
      setModalError(error instanceof Error ? error.message : 'Could not save family member.');
    } finally {
      setSaving(false);
    }
  }

  async function handleApproveMember(memberId: string, validationNote?: string | null) {
    if (!activeTreeId) return;
    try {
      const updated = await approveMember(activeTreeId, memberId, validationNote);
      setApprovalsByMemberId((prev) => ({ ...prev, [memberId]: updated }));
    } catch (error) {
      if (error instanceof AuthRequestError && error.status === 401) {
        onSignedOut();
        return;
      }
      throw error;
    }
  }

  async function handleRevokeApproval(memberId: string) {
    if (!activeTreeId) return;
    try {
      const updated = await revokeMemberApproval(activeTreeId, memberId);
      setApprovalsByMemberId((prev) => ({ ...prev, [memberId]: updated }));
    } catch (error) {
      if (error instanceof AuthRequestError && error.status === 401) {
        onSignedOut();
        return;
      }
      throw error;
    }
  }

  async function handleSendInviteEmail(
    memberId: string,
    email?: string | null,
    referNo?: string | null,
  ): Promise<MemberInvitationInfo | null> {
    if (!activeTreeId) return null;
    try {
      const updated = await sendMemberInviteEmail(activeTreeId, memberId, {
        email: email ?? null,
        referNo: referNo ?? null,
      });
      const idKey = String(updated.memberId || memberId);
      setInvitationsByMemberId((prev) => ({ ...prev, [idKey]: updated }));
      setMembers((prev) =>
        prev.map((m) => (m.id === idKey && updated.email ? { ...m, email: updated.email } : m)),
      );
      if (updated.status === 'Pending') setInviteNotice(updated);
      return updated;
    } catch (error) {
      if (error instanceof AuthRequestError && error.status === 401) {
        onSignedOut();
        return null;
      }
      throw error;
    }
  }

  async function handleDeleteMember(member: FamilyMember, permanent = false) {
    if (!activeTreeId) return;
    const prompt = permanent
      ? `Permanently delete ${member.name} from the database? This cannot be undone.`
      : `Remove ${member.name} from the family tree? (You can restore soft-deleted members immediately after.)`;
    if (!window.confirm(prompt)) return;

    setSaving(true);
    setApiError(null);
    try {
      await deleteTreeMember(activeTreeId, member.id, permanent);
      setMembers((prev) => {
        const next = prev
          .filter((x) => x.id !== member.id)
          .map((x) => ({
            ...x,
            fid: x.fid === member.id ? null : x.fid,
            mid: x.mid === member.id ? null : x.mid,
            pids: x.pids.filter((p) => p !== member.id),
          }));
        invalidateTreeMembersCache(activeTreeId);
        return next;
      });
      setSelectedId(null);
      if (!permanent) {
        setRestorePrompt({ treeId: activeTreeId, memberId: member.id, name: member.name });
      }
    } catch (error) {
      if (error instanceof AuthRequestError && error.status === 401) {
        onSignedOut();
        return;
      }
      setApiError(error instanceof Error ? error.message : 'Could not delete family member.');
    } finally {
      setSaving(false);
    }
  }

  async function handleRestoreLastDeleted() {
    if (!restorePrompt) return;
    setSaving(true);
    setApiError(null);
    try {
      await restoreTreeMember(restorePrompt.treeId, restorePrompt.memberId);
      setRestorePrompt(null);
      setReloadTick((prev) => prev + 1);
    } catch (error) {
      if (error instanceof AuthRequestError && error.status === 401) {
        onSignedOut();
        return;
      }
      setApiError(error instanceof Error ? error.message : 'Could not restore family member.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSetDefaultRoot(memberId: string) {
    if (!activeTreeId) return;
    setSaving(true);
    setApiError(null);
    try {
      const updatedTree = await setTreeDefaultRoot(activeTreeId, memberId);
      setTrees((prev) => prev.map((t) => (t.treeId === updatedTree.treeId ? updatedTree : t)));
      setActiveRootId(memberId);
    } catch (error) {
      if (error instanceof AuthRequestError && error.status === 401) {
        onSignedOut();
        return;
      }
      setApiError(error instanceof Error ? error.message : 'Could not update default root member.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveTree(input: TreeMutationInput, existingTreeId: number | null) {
    setModalError(null);
    setSaving(true);
    try {
      if (existingTreeId) {
        const updated = await updateFamilyTree(existingTreeId, input);
        setTrees((prev) => prev.map((t) => (t.treeId === updated.treeId ? updated : t)));
        if (updated.defaultRootMemberId) setActiveRootId(String(updated.defaultRootMemberId));
      } else {
        const created = await createFamilyTree(input);
        setTrees((prev) => [...prev, created]);
        setActiveTreeId(created.treeId);
        setMembers([]);
        setSelectedId(null);
        window.history.replaceState({}, '', `/family-tree?treeId=${created.treeId}`);
      }
      setTreeModalState({ open: false, tree: null });
    } catch (error) {
      if (error instanceof AuthRequestError && error.status === 401) {
        onSignedOut();
        return;
      }
      setModalError(error instanceof Error ? error.message : 'Could not save family tree.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteTree(treeId: number, force: boolean) {
    const msg = force
      ? 'This tree contains active members. Force delete the entire tree and all its members?'
      : 'Delete this empty family tree?';
    if (!window.confirm(msg)) return;

    setModalError(null);
    setSaving(true);
    try {
      await deleteFamilyTree(treeId, force);
      const remaining = trees.filter((t) => t.treeId !== treeId);
      setTrees(remaining);
      setTreeModalState({ open: false, tree: null });
      const nextId = remaining[0]?.treeId ?? null;
      setActiveTreeId(nextId);
      setSelectedId(null);
      if (nextId) {
        window.history.replaceState({}, '', `/family-tree?treeId=${nextId}`);
      } else {
        setMembers([]);
        window.history.replaceState({}, '', '/family-tree');
      }
    } catch (error) {
      if (error instanceof AuthRequestError && error.status === 401) {
        onSignedOut();
        return;
      }
      setModalError(error instanceof Error ? error.message : 'Could not delete family tree.');
    } finally {
      setSaving(false);
    }
  }

  async function handleImportMembers(payload: unknown[]) {
    if (!activeTreeId) return;
    setModalError(null);
    setSaving(true);
    try {
      await importTreeMembers(activeTreeId, payload);
      setImportModalOpen(false);
      setReloadTick((prev) => prev + 1);
    } catch (error) {
      if (error instanceof AuthRequestError && error.status === 401) {
        onSignedOut();
        return;
      }
      setModalError(error instanceof Error ? error.message : 'Could not import JSON members.');
    } finally {
      setSaving(false);
    }
  }

  function handleExportJson() {
    const blob = new Blob([JSON.stringify(members, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(activeTree?.treeName || 'family-tree').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleExportGedcom() {
    exportTreeAsGedcom(members, activeTree?.treeName || 'family-tree');
  }

  async function handleExportSvg() {
    setExportingChart(true);
    setApiError(null);
    try {
      const ok = await exportTreeAsSvg(positions, members, activeTree?.treeName || 'family-tree');
      if (!ok) setApiError('Could not render SVG export for the current tree view.');
    } catch {
      setApiError('Could not export SVG image.');
    } finally {
      setExportingChart(false);
    }
  }

  async function handleExportPng() {
    setExportingChart(true);
    setApiError(null);
    try {
      const ok = await exportTreeAsPng(positions, members, activeTree?.treeName || 'family-tree');
      if (!ok) setApiError('Could not render PNG export for the current tree view.');
    } catch {
      setApiError('Could not export PNG image.');
    } finally {
      setExportingChart(false);
    }
  }

  function handlePrintTree() {
    fitToScreen(positions);
    requestAnimationFrame(() => {
      setTimeout(() => window.print(), 80);
    });
  }

  async function handleOpenTrashModal() {
    if (!activeTreeId) return;
    setModalError(null);
    setTrashModalOpen(true);
    setLoadingDeleted(true);
    try {
      const items = await fetchDeletedTreeMembers(activeTreeId, new AbortController().signal);
      setDeletedMembers(items);
    } catch (error) {
      if (error instanceof AuthRequestError && error.status === 401) {
        onSignedOut();
        return;
      }
      setModalError(error instanceof Error ? error.message : 'Could not load deleted members.');
    } finally {
      setLoadingDeleted(false);
    }
  }

  async function handleRestoreDeletedMember(memberId: string) {
    if (!activeTreeId) return;
    setModalError(null);
    setSaving(true);
    try {
      await restoreTreeMember(activeTreeId, memberId);
      setDeletedMembers((prev) => prev.filter((item) => item.id !== memberId));
      setRestorePrompt((prev) => (prev && prev.memberId === memberId ? null : prev));
      setReloadTick((prev) => prev + 1);
    } catch (error) {
      if (error instanceof AuthRequestError && error.status === 401) {
        onSignedOut();
        return;
      }
      setModalError(error instanceof Error ? error.message : 'Could not restore family member.');
    } finally {
      setSaving(false);
    }
  }

  async function handlePermanentDeleteDeletedMember(member: DeletedTreeMember) {
    if (!activeTreeId) return;
    if (!window.confirm(`Permanently delete ${member.name} from the database? This cannot be undone.`)) return;
    setModalError(null);
    setSaving(true);
    try {
      await deleteTreeMember(activeTreeId, member.id, true);
      setDeletedMembers((prev) => prev.filter((item) => item.id !== member.id));
    } catch (error) {
      if (error instanceof AuthRequestError && error.status === 401) {
        onSignedOut();
        return;
      }
      setModalError(error instanceof Error ? error.message : 'Could not permanently delete member.');
    } finally {
      setSaving(false);
    }
  }

  function handleSwitchTreeBranch(personId: string) {
    setActiveRootId(findTopAncestor(members, personId));
    setSelectedId(personId);
  }

  function handleReturnMainTree() {
    const mainRoot = pickInitialRoot(members, activeTree?.defaultRootMemberId);
    if (mainRoot) setActiveRootId(mainRoot);
  }

  if (!session && unavailable) {
    return (
      <main className="ft-auth-fallback">
        <div className="ft-fallback-card">
          <h1>Family Tree Explorer</h1>
          <p role="alert">Could not verify your session with the API server.</p>
          <div className="ft-fallback-actions">
            <button className="ft-btn ft-btn-primary" type="button" onClick={onRetry}>
              Retry session check
            </button>
            <button className="ft-btn" type="button" onClick={() => onNavigate('/dashboard')}>
              Back to Dashboard
            </button>
          </div>
        </div>
      </main>
    );
  }

  if (!session) {
    return (
      <main className="ft-auth-fallback">
        <div className="ft-fallback-card">
          <h1>Family Tree Explorer</h1>
          <p role="status">Checking your session…</p>
        </div>
      </main>
    );
  }

  const memorialCount = members.filter(isDeceased).length;
  const rootPerson = getById(members, effectiveRootId);
  const selectedMember = getById(members, selectedId);
  const defaultMainRoot = pickInitialRoot(members, activeTree?.defaultRootMemberId);
  const showReturnMain = Boolean(defaultMainRoot && effectiveRootId !== defaultMainRoot && getById(members, defaultMainRoot));

  const trimmedQuery = searchQuery.trim().toLowerCase();
  const localHits = trimmedQuery
    ? members.filter(
        (m) =>
          m.name.toLowerCase().includes(trimmedQuery) ||
          m.city.toLowerCase().includes(trimmedQuery) ||
          m.status.toLowerCase().includes(trimmedQuery) ||
          m.id.toLowerCase().includes(trimmedQuery),
      )
    : [];
  const searchHits = remoteSearchHits
    ? remoteSearchHits.map((hit) => getById(members, hit.id) ?? ({
        id: hit.id,
        name: hit.name,
        gender: hit.gender,
        status: hit.status,
        dob: '',
        dod: '',
        fid: null,
        mid: null,
        pids: [],
        occupation: hit.occupation,
        bloodGroup: '',
        birthplace: '',
        city: hit.city,
        phone: '',
        email: '',
        img: '',
        notes: '',
      }))
    : localHits;

  const [signingOut, setSigningOut] = useState(false);

  const handleSignOut = useCallback(async () => {
    setSigningOut(true);
    try {
      await signOut();
      onSignedOut();
    } catch {
      setSigningOut(false);
    }
  }, [onSignedOut]);

  return (
    <AppShell
      activeRoute="/family-tree"
      title={<span className="ft-heading-icon"><Icon name="sprout" size={22} /> Family Tree Explorer</span>}
      session={session}
      onNavigate={onNavigate}
      onSignOut={handleSignOut}
      signingOut={signingOut}
      canvasLayout
      renderMainRaw
    >
      <div className="ft-page">

      {actionsDrawerOpen && (
        <div
          className="ft-left-backdrop"
          aria-hidden="true"
          onClick={() => setActionsDrawerOpen(false)}
        />
      )}

      <div className="ft-left-dock" aria-label="Family tree controls">
        <button
          type="button"
          className={`ft-btn ft-tools-toggle${actionsDrawerOpen ? ' is-active' : ''}`}
          aria-expanded={actionsDrawerOpen}
          aria-controls="ft-left-actions-drawer"
          onClick={() => setActionsDrawerOpen((prev) => !prev)}
        >
          <Icon name="menu" size={16} /> {t('tools')}
        </button>

        {activeTreeId && members.length > 0 && (
          <div className="ft-left-card ft-left-zoom-row">
            <button
              className="ft-btn"
              type="button"
              onClick={() => setTransform((prev) => ({ ...prev, scale: Math.min(2.4, prev.scale * 1.15) }))}
              title="Zoom In"
              aria-label="Zoom in"
            >
              <Icon name="plus" size={16} />
            </button>
            <button
              className="ft-btn"
              type="button"
              onClick={() => setTransform((prev) => ({ ...prev, scale: Math.max(0.25, prev.scale / 1.15) }))}
              title="Zoom Out"
              aria-label="Zoom out"
            >
              <Icon name="minus" size={16} />
            </button>
            <button className="ft-btn ft-left-fit-btn" type="button" onClick={() => fitToScreen(positions)} title={t('fitScreen')}>
              <Icon name="fit" size={16} /> {t('fitScreen')}
            </button>
          </div>
        )}

        <aside
          id="ft-left-actions-drawer"
          className={`ft-left-actions-drawer${actionsDrawerOpen ? ' is-open' : ' is-closed'}`}
          aria-label="Family tree tools"
          aria-hidden={!actionsDrawerOpen}
        >
          <div className="ft-left-card ft-left-drawer-header">
            <span>{t('tools')}</span>
            <button
              type="button"
              className="ft-btn ft-left-hide-btn"
              onClick={() => setActionsDrawerOpen(false)}
              aria-label={t('hideTools')}
            >
              <Icon name="close" size={14} /> {t('hideTools')}
            </button>
          </div>

          {activeTreeId && (
            <div className="ft-left-card ft-topbar-controls ft-topbar-controls--minimal">
              <div className="ft-input-group ft-search-wrap" ref={searchWrapRef}>
                <label htmlFor="ft-search-input"><Icon name="search" size={16} /></label>
                <input
                  id="ft-search-input"
                  aria-label={t('searchPlaceholder')}
                  type="text"
                  placeholder={t('searchPlaceholder')}
                  autoComplete="off"
                  value={searchQuery}
                  onFocus={() => {
                    if (searchQuery.trim()) setSearchOpen(true);
                  }}
                  onChange={(event) => {
                    setSearchQuery(event.target.value);
                    setSearchOpen(event.target.value.trim().length > 0);
                  }}
                />
                {searchOpen && trimmedQuery && (
                  <div ref={searchResultsRef} className="ft-search-results open">
                    {searchHits.length > 0 ? (
                      searchHits.map((m) => {
                        const dec = isDeceased(m);
                        return (
                          <button
                            key={m.id}
                            type="button"
                            className={`ft-search-item${dec ? ' is-deceased' : ''}`}
                            onClick={() => {
                              setSearchOpen(false);
                              setSearchQuery('');
                              centerOnNode(m.id);
                              setSelectedId(m.id);
                              closeDrawerOnMobile();
                            }}
                          >
                            <span>
                              {dec ? <strong style={{ color: '#b45309' }}><Icon name="sparkles" size={13} /> Late </strong> : null}
                              {m.name}
                            </span>
                            <small>{tRelation(getRelationship(members, effectiveFocalId, m.id).label)}</small>
                          </button>
                        );
                      })
                    ) : (
                      <div className="ft-search-item" style={{ color: '#64748b' }}>
                        No matches found
                      </div>
                    )}
                  </div>
                )}
              </div>

              <button
                className="ft-btn ft-btn-gold"
                type="button"
                onClick={() => {
                  setMemorialItems(null);
                  setMemorialModalOpen(true);
                  closeDrawerOnMobile();
                }}
              >
                <Icon name="sparkles" size={16} /> {t('memorials')} ({memorialCount})
              </button>
            </div>
          )}

          <div className="ft-left-card ft-left-actions">
          {trees.length > 0 && (
            <div className="ft-left-field">
              <label htmlFor="ft-tree-select">{session.role === 'Admin' ? 'All family trees' : 'Family tree'}</label>
              <select
                id="ft-tree-select"
                value={activeTreeId ? String(activeTreeId) : ''}
                onChange={(event) => {
                  const id = Number.parseInt(event.target.value, 10);
                  if (Number.isSafeInteger(id) && id > 0 && id !== activeTreeId) {
                    setActiveTreeId(id);
                    setLoadingMembers(true);
                    setMembers([]);
                    setSearchQuery('');
                    setRemoteSearchHits(null);
                    setInviteNotice(null);
                    setSelectedId(null);
                    setRestorePrompt(null);
                    window.history.replaceState({}, '', `/family-tree?treeId=${id}`);
                  }
                }}
              >
                {trees.map((t) => (
                  <option key={t.treeId} value={String(t.treeId)}>
                    {t.treeName}
                  </option>
                ))}
              </select>
            </div>
          )}

          {activeTreeId && (
            <div className="ft-left-field">
              <label htmlFor="ft-perspective-select">{t('relationsFrom')}</label>
              <select
                id="ft-perspective-select"
                value={effectiveFocalId}
                onChange={(event) => setFocalId(event.target.value)}
              >
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {`${isDeceased(m) ? 'Late ' : ''}${m.name}`}
                  </option>
                ))}
              </select>
            </div>
          )}

          {activeTreeId && canContribute && (
            <button
              className="ft-btn ft-btn-primary"
              type="button"
              onClick={() => {
                setModalError(null);
                setMemberModalState({ open: true, member: null });
                closeDrawerOnMobile();
              }}
            >
              <Icon name="invite" size={16} /> {t('addMember')}
            </button>
          )}

          {activeTreeId && (
            <button
              className="ft-btn"
              type="button"
              onClick={() => {
                setRelModalOpen(true);
                closeDrawerOnMobile();
              }}
            >
              <Icon name="link" size={16} /> {t('relationFinder')}
            </button>
          )}

          <button
            className="ft-btn"
            type="button"
            onClick={() => {
              setModalError(null);
              setTreeModalState({ open: true, tree: null });
              closeDrawerOnMobile();
            }}
          >
            <Icon name="plus" size={16} /> {t('newTree')}
          </button>

          {activeTree && canEditTree && (
            <button
              className="ft-btn"
              type="button"
              onClick={() => {
                setModalError(null);
                setTreeModalState({ open: true, tree: activeTree });
                closeDrawerOnMobile();
              }}
            >
              <Icon name="settings" size={16} /> {t('treeSettings')}
            </button>
          )}

          {activeTreeId && canEditTree && (
            <button
              className="ft-btn"
              type="button"
              onClick={() => {
                setModalError(null);
                setImportModalOpen(true);
                closeDrawerOnMobile();
              }}
            >
              <Icon name="upload" size={16} /> {t('importBtn')}
            </button>
          )}

          {activeTreeId && canContribute && (
            <button
              className="ft-btn"
              type="button"
              onClick={() => {
                setMapModalOpen(true);
                closeDrawerOnMobile();
              }}
            >
              <Icon name="map" size={16} /> {t('familyMap')}
            </button>
          )}

          {activeTreeId && canContribute && (
            <button
              className="ft-btn"
              type="button"
              onClick={() => {
                void handleOpenTrashModal();
                closeDrawerOnMobile();
              }}
            >
              <Icon name="trash" size={16} /> {t('deletedMembers')}
            </button>
          )}

          {activeTreeId && (
            <button
              className="ft-btn"
              type="button"
              onClick={() => {
                setMilestonesOpen(true);
                closeDrawerOnMobile();
              }}
            >
              <Icon name="calendar" size={16} /> {t('milestones')}
            </button>
          )}

          {activeTreeId && canContribute && (
            <div className="ft-export-box">
              <div className="ft-export-label">{t('exports')}</div>
              <div className="ft-export-grid">
                <button
                  className="ft-btn"
                  type="button"
                  onClick={handleExportPng}
                  disabled={members.length === 0 || exportingChart}
                  title="Download full tree as high-res PNG"
                >
                  <Icon name="download" size={14} /> PNG
                </button>
                <button
                  className="ft-btn"
                  type="button"
                  onClick={handleExportSvg}
                  disabled={members.length === 0 || exportingChart}
                  title="Download full tree as vector SVG"
                >
                  <Icon name="download" size={14} /> SVG
                </button>
                <button
                  className="ft-btn"
                  type="button"
                  onClick={handleExportGedcom}
                  disabled={members.length === 0}
                  title="Download standard GEDCOM (.ged)"
                >
                  <Icon name="download" size={14} /> GED
                </button>
                <button
                  className="ft-btn"
                  type="button"
                  onClick={handleExportJson}
                  disabled={members.length === 0}
                  title="Download backup JSON"
                >
                  <Icon name="download" size={14} /> JSON
                </button>
              </div>
              <button
                className="ft-btn"
                type="button"
                onClick={handlePrintTree}
                disabled={members.length === 0}
                style={{ width: '100%', justifyContent: 'center', marginTop: 6 }}
              >
                <Icon name="printer" size={16} /> {t('printPdf')}
              </button>
            </div>
          )}

          {activeTreeId && (
            <button className="ft-btn" type="button" onClick={() => setReloadTick((prev) => prev + 1)}>
              <Icon name="refresh" size={16} /> {t('refresh')}
            </button>
          )}
        </div>
        </aside>
      </div>

      {activeTree && (
        <div className="ft-lineage-bar">
          <span>
            {t('showingLineage')}{' '}
            <strong>{rootPerson ? `${rootPerson.name}'s Tree` : activeTree.treeName}</strong>
          </span>
          {!canEditTree && (
            <span className="ft-tree-access">{canContribute ? 'Member · Edit own / added · Validate others' : 'Read only'}</span>
          )}
          {showReturnMain && (
            <button type="button" onClick={handleReturnMainTree}>
              <Icon name="arrowLeft" size={14} /> {t('returnMainTree')}
            </button>
          )}
        </div>
      )}

      {(apiError || restorePrompt || inviteNotice) && (
        <div className="ft-banner-notice" role="status">
          {apiError ? (
            <span>{apiError}</span>
          ) : restorePrompt ? (
            <span className="ft-restore-row">
              Removed <strong>{restorePrompt.name}</strong> from the tree.
              <button type="button" className="ft-btn ft-btn-gold" disabled={saving} onClick={handleRestoreLastDeleted}>
                <Icon name="undo" size={16} /> Restore Member
              </button>
              <button type="button" className="ft-btn" onClick={() => setRestorePrompt(null)}>
                <Icon name="close" size={14} /> Dismiss
              </button>
            </span>
          ) : inviteNotice ? (
            <div className="ft-restore-row">
              <span>
                Invite saved{inviteNotice.email ? <> for <strong>{inviteNotice.email}</strong></> : null} · ReferNo:{' '}
                <strong>{inviteNotice.referNo}</strong>
                {inviteNotice.emailStatusMessage ? ` (${inviteNotice.emailStatusMessage})` : ''}
              </span>
              <InviteShareActions
                referNo={inviteNotice.referNo}
                memberName={members.find((m) => m.id === String(inviteNotice.memberId))?.name ?? 'Family Member'}
                email={inviteNotice.email}
                phone={members.find((m) => m.id === String(inviteNotice.memberId))?.phone}
                canSendEmail={canEditMember(String(inviteNotice.memberId))}
                onSendEmail={() =>
                  handleSendInviteEmail(String(inviteNotice.memberId), inviteNotice.email, inviteNotice.referNo)
                }
              />
              <button type="button" className="ft-btn" onClick={() => setInviteNotice(null)}>
                <Icon name="close" size={14} /> Dismiss
              </button>
            </div>
          ) : null}
        </div>
      )}

      {loadingTrees || (loadingMembers && members.length === 0) ? (
        <main className="ft-viewport ft-empty-state">
          <p>Loading family tree from database…</p>
        </main>
      ) : !activeTreeId ? (
        <main className="ft-viewport ft-empty-state">
          <div className="ft-fallback-card">
            <h2>No family trees yet</h2>
            <p>Create your first family tree to start adding members, relationships, and golden memorials.</p>
            <div className="ft-fallback-actions">
              <button
                className="ft-btn ft-btn-primary"
                type="button"
                onClick={() => {
                  setModalError(null);
                  setTreeModalState({ open: true, tree: null });
                }}
              >
                <Icon name="plus" size={16} /> Create Family Tree
              </button>
            </div>
          </div>
        </main>
      ) : members.length === 0 ? (
        <main className="ft-viewport ft-empty-state">
          <div className="ft-fallback-card">
            <h2>{activeTree?.treeName} has no members yet</h2>
            <p>{canEditTree ? 'Add the first family member or import an existing tree from JSON.' : canContribute ? 'Add a new family member to get started.' : 'Members will appear here when a contributor adds them.'}</p>
            {canContribute && <div className="ft-fallback-actions">
              <button
                className="ft-btn ft-btn-primary"
                type="button"
                onClick={() => {
                  setModalError(null);
                  setMemberModalState({ open: true, member: null });
                }}
              >
                <Icon name="invite" size={16} /> Add First Member
              </button>
              {canEditTree && (
                <button
                  className="ft-btn"
                  type="button"
                  onClick={() => {
                    setModalError(null);
                    setImportModalOpen(true);
                  }}
                >
                  <Icon name="upload" size={16} /> Import JSON / GED
                </button>
              )}
            </div>}
          </div>
        </main>
      ) : (
        <FamilyTreeCanvas
          viewportRef={viewportRef}
          members={members}
          positions={positions}
          links={links}
          focalId={effectiveFocalId}
          selectedId={selectedId}
          transform={transform}
          onTransformChange={setTransform}
          onSelectMember={(id) => setSelectedId(id)}
          onSwitchTree={handleSwitchTreeBranch}
        />
      )}

      <MemberDetailsDrawer
        treeId={canContribute ? activeTreeId : null}
        member={selectedMember}
        members={members}
        positions={positions}
        focalId={effectiveFocalId}
        invitation={selectedMember ? (invitationsByMemberId[selectedMember.id] ?? null) : null}
        location={selectedMember ? (locationsByMemberId[selectedMember.id] ?? null) : null}
        places={selectedMember ? (placesByMemberId[selectedMember.id] ?? []) : []}
        approvals={selectedMember ? (approvalsByMemberId[selectedMember.id] ?? []) : []}
        currentUserId={session.userId}
        isDefaultRoot={Boolean(selectedMember && activeTree?.defaultRootMemberId === Number.parseInt(selectedMember.id, 10))}
        canEdit={canEditMember(selectedMember?.id)}
        canApproveOther={Boolean(canContribute && selectedMember && selectedMember.id !== myLinkedMemberId)}
        canSetDefaultRoot={canEditTree}
        isAdmin={session.role === 'Admin'}
        saving={saving}
        onClose={() => setSelectedId(null)}
        onJumpToMember={(id) => {
          centerOnNode(id);
          setSelectedId(id);
        }}
        onSwitchTree={handleSwitchTreeBranch}
        onSetFocal={(id) => setFocalId(id)}
        onSetDefaultRoot={handleSetDefaultRoot}
        onEdit={(m) => {
          setModalError(null);
          setMemberModalState({ open: true, member: m });
        }}
        onDelete={handleDeleteMember}
        onApproveMember={handleApproveMember}
        onRevokeApproval={handleRevokeApproval}
        onSendInviteEmail={handleSendInviteEmail}
      />

      <MemberFormModal
        open={memberModalState.open}
        editingMember={memberModalState.member}
        editingInvitation={
          memberModalState.member ? (invitationsByMemberId[memberModalState.member.id] ?? null) : null
        }
        editingLocation={
          memberModalState.member ? (locationsByMemberId[memberModalState.member.id] ?? null) : null
        }
        editingPlaces={
          memberModalState.member ? (placesByMemberId[memberModalState.member.id] ?? []) : []
        }
        members={members}
        saving={saving}
        errorMessage={modalError}
        onClose={() => setMemberModalState({ open: false, member: null })}
        onSave={handleSaveMember}
        onSendInviteEmail={handleSendInviteEmail}
      />

      <TreeFormModal
        open={treeModalState.open}
        editingTree={treeModalState.tree}
        members={members}
        saving={saving}
        errorMessage={modalError}
        onClose={() => setTreeModalState({ open: false, tree: null })}
        onSave={handleSaveTree}
        onDelete={handleDeleteTree}
      />

      <ImportMembersModal
        open={importModalOpen}
        importing={saving}
        errorMessage={modalError}
        onClose={() => setImportModalOpen(false)}
        onImport={handleImportMembers}
      />

      <RelationFinderModal
        open={relModalOpen}
        members={members}
        initialA={effectiveFocalId}
        initialB={selectedId || effectiveRootId || effectiveFocalId}
        onClose={() => setRelModalOpen(false)}
      />

      <MemorialGalleryModal
        open={memorialModalOpen}
        members={members}
        memorials={memorialItems}
        loading={loadingMemorials}
        focalId={effectiveFocalId}
        onClose={() => setMemorialModalOpen(false)}
        onSelectMemorial={(id) => {
          setMemorialModalOpen(false);
          centerOnNode(id);
          setSelectedId(id);
        }}
      />

      <TrashMembersModal
        open={trashModalOpen}
        deletedMembers={deletedMembers}
        loading={loadingDeleted}
        saving={saving}
        canPermanentDelete={Boolean(activeTree?.canEdit && session.role === 'Admin')}
        errorMessage={modalError}
        onClose={() => setTrashModalOpen(false)}
        onRestore={handleRestoreDeletedMember}
        onPermanentDelete={handlePermanentDeleteDeletedMember}
      />

      <FamilyMapModal
        open={mapModalOpen}
        members={members}
        placesByMemberId={placesByMemberId}
        locationsByMemberId={locationsByMemberId}
        onClose={() => setMapModalOpen(false)}
        onSelectMember={(id) => {
          centerOnNode(id);
          setSelectedId(id);
        }}
      />

      <MilestonesCalendarModal
        open={milestonesOpen}
        members={members}
        onClose={() => setMilestonesOpen(false)}
        onSelectMember={(id) => {
          centerOnNode(id);
          setSelectedId(id);
        }}
      />
      </div>
    </AppShell>
  );
}
