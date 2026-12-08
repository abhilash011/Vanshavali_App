import { router } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../../context/AuthContext';
import { useAppUpdates } from '../../context/UpdateContext';
import { LANGUAGE_OPTIONS, useLanguage } from '../../i18n/translations';
import {
  createTree,
  getNotifications,
  listTrees,
  markAllNotificationsRead,
} from '../../services/apiClient';
import { COLORS, LAYOUT } from '../../theme/tokens';
import type { DashboardTree, NotificationItem } from '../../types/models';

export default function DashboardScreen() {
  const { session } = useAuth();
  const { installedInfo, outcome, checking, checkNow, installNow } = useAppUpdates();
  const { lang, setLang, t } = useLanguage();
  const { width } = useWindowDimensions();
  const isTablet = width >= LAYOUT.tabletBreakpoint;

  const [trees, setTrees] = useState<DashboardTree[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [newTreeOpen, setNewTreeOpen] = useState(false);
  const [newTreeName, setNewTreeName] = useState('');
  const [newTreeDesc, setNewTreeDesc] = useState('');
  const [creatingTree, setCreatingTree] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [loadedTrees, notifRes] = await Promise.all([listTrees(), getNotifications()]);
      setTrees(loadedTrees);
      setUnreadCount(notifRes.unreadCount);
      setNotifications(notifRes.items);
    } catch {
      // handled silently or by auth unauthorized callback
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleCreateTree() {
    if (!newTreeName.trim()) {
      Alert.alert('Tree name required', 'Enter a family tree name.');
      return;
    }
    setCreatingTree(true);
    try {
      await createTree(newTreeName.trim(), newTreeDesc.trim() || null);
      setNewTreeName('');
      setNewTreeDesc('');
      setNewTreeOpen(false);
      await loadData();
    } catch (err) {
      Alert.alert('Could not create tree', err instanceof Error ? err.message : 'Try again.');
    } finally {
      setCreatingTree(false);
    }
  }

  async function handleMarkAllRead() {
    await markAllNotificationsRead().catch(() => undefined);
    setUnreadCount(0);
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={[styles.scroll, isTablet && { alignSelf: 'center', width: LAYOUT.maxContentWidth }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void loadData(); }} />}
      >
        <View style={styles.topRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.eyebrow}>VANSHAVALI WORKSPACE</Text>
            <Text style={styles.greeting}>Welcome, {session?.fullName || session?.username}</Text>
          </View>
          <View style={styles.headerActions}>
            <Pressable style={styles.bellBtn} onPress={() => setNotifOpen(true)}>
              <Text style={styles.bellIcon}>🔔</Text>
              {unreadCount > 0 && (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{unreadCount > 9 ? '9+' : unreadCount}</Text>
                </View>
              )}
            </Pressable>
          </View>
        </View>

        <View style={styles.langStrip}>
          {LANGUAGE_OPTIONS.map((opt) => (
            <Pressable
              key={opt.code}
              style={[styles.langBtn, lang === opt.code && styles.langBtnActive]}
              onPress={() => setLang(opt.code)}
            >
              <Text style={[styles.langText, lang === opt.code && styles.langTextActive]}>
                {opt.label}
              </Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>{t('familyTrees')} ({trees.length})</Text>
          <Pressable style={styles.addBtn} onPress={() => setNewTreeOpen(true)}>
            <Text style={styles.addBtnText}>{t('newTree')}</Text>
          </Pressable>
        </View>

        {loading ? (
          <ActivityIndicator size="large" color={COLORS.navy} style={{ marginVertical: 30 }} />
        ) : trees.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>No family trees yet</Text>
            <Text style={styles.emptySub}>Tap + New Tree above or claim a ReferNo in Profile to start exploring your roots.</Text>
          </View>
        ) : (
          <View style={[styles.grid, isTablet && { flexDirection: 'row', flexWrap: 'wrap' }]}>
            {trees.map((tree) => (
              <Pressable
                key={tree.treeId}
                style={[styles.treeCard, isTablet && { width: '48%' }]}
                onPress={() => router.push({ pathname: '/(tabs)/tree', params: { treeId: String(tree.treeId) } })}
              >
                <View style={styles.treeCardTop}>
                  <Text style={styles.treeName}>{tree.treeName}</Text>
                  <View style={styles.rolePill}>
                    <Text style={styles.roleText}>{tree.role}</Text>
                  </View>
                </View>
                {tree.description ? <Text style={styles.treeDesc} numberOfLines={2}>{tree.description}</Text> : null}
                <Text style={styles.treeMeta}>{tree.memberCount} members · Tap to open →</Text>
              </Pressable>
            ))}
          </View>
        )}

        <View style={styles.updateCard}>
          <View style={styles.treeCardTop}>
            <Text style={styles.updateTitle}>{t('updatesTitle')}</Text>
            <Text style={styles.versionBadge}>v{installedInfo.appVersion}</Text>
          </View>
          <Text style={styles.updateSub}>
            {outcome?.statusMessage || `Connected to ${installedInfo.serverUrl}`}
          </Text>
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
            <Pressable style={styles.checkBtn} onPress={() => void checkNow()} disabled={checking}>
              <Text style={styles.checkBtnText}>{checking ? 'Checking…' : t('checkUpdates')}</Text>
            </Pressable>
            {(outcome?.otaReadyToReload || outcome?.otaIsAvailable || outcome?.serverStatus?.nativeUpdateAvailable) && (
              <Pressable style={styles.installBtn} onPress={() => void installNow()}>
                <Text style={styles.installBtnText}>{t('installUpdate')}</Text>
              </Pressable>
            )}
          </View>
        </View>
      </ScrollView>

      <Modal visible={notifOpen} animationType="slide" transparent onRequestClose={() => setNotifOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{t('notifications')}</Text>
              <View style={{ flexDirection: 'row', gap: 12 }}>
                {unreadCount > 0 && (
                  <Pressable onPress={() => void handleMarkAllRead()}>
                    <Text style={styles.markReadText}>{t('markAllRead')}</Text>
                  </Pressable>
                )}
                <Pressable onPress={() => setNotifOpen(false)}>
                  <Text style={{ color: '#fff', fontSize: 18 }}>✕</Text>
                </Pressable>
              </View>
            </View>
            <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }}>
              {notifications.length === 0 ? (
                <Text style={styles.emptySub}>{t('noNotifications')}</Text>
              ) : (
                notifications.map((n) => (
                  <View key={n.notificationId} style={[styles.notifCard, !n.isRead && styles.notifUnread]}>
                    <Text style={styles.notifTitle}>{n.title}</Text>
                    <Text style={styles.notifBody}>{n.body}</Text>
                  </View>
                ))
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      <Modal visible={newTreeOpen} animationType="fade" transparent onRequestClose={() => setNewTreeOpen(false)}>
        <View style={styles.centerBackdrop}>
          <View style={styles.centerModal}>
            <Text style={styles.modalDarkTitle}>Create Family Tree</Text>
            <TextInput
              style={styles.input}
              placeholder="Tree Name (e.g., Kulkarni Lineage)"
              value={newTreeName}
              onChangeText={setNewTreeName}
            />
            <TextInput
              style={styles.input}
              placeholder="Description (optional)"
              value={newTreeDesc}
              onChangeText={setNewTreeDesc}
            />
            <View style={{ flexDirection: 'row', gap: 10, justifyContent: 'flex-end' }}>
              <Pressable onPress={() => setNewTreeOpen(false)} style={styles.cancelBtn}>
                <Text style={{ color: COLORS.navy, fontWeight: '700' }}>Cancel</Text>
              </Pressable>
              <Pressable onPress={() => void handleCreateTree()} style={styles.saveBtn} disabled={creatingTree}>
                <Text style={{ color: COLORS.navy, fontWeight: '800' }}>{creatingTree ? 'Saving…' : 'Create'}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: COLORS.bgCream },
  scroll: { padding: 20, gap: 14, paddingBottom: 34 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  eyebrow: { color: COLORS.goldDark, fontSize: 11, fontWeight: '800', letterSpacing: 1.3 },
  greeting: { color: COLORS.navy, fontFamily: 'serif', fontSize: 24, fontWeight: '700', marginTop: 2 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  bellBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: COLORS.border,
    justifyContent: 'center',
    alignItems: 'center',
  },
  bellIcon: { fontSize: 18 },
  badge: {
    position: 'absolute',
    top: 4,
    right: 4,
    backgroundColor: COLORS.danger,
    borderRadius: 99,
    minWidth: 18,
    height: 18,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  badgeText: { color: '#fff', fontSize: 10, fontWeight: '800' },
  langStrip: { flexDirection: 'row', gap: 8 },
  langBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 99, borderWidth: 1, borderColor: COLORS.border, backgroundColor: '#fff' },
  langBtnActive: { backgroundColor: COLORS.navy, borderColor: COLORS.navy },
  langText: { fontSize: 12, fontWeight: '700', color: COLORS.navy },
  langTextActive: { color: COLORS.gold },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 },
  sectionTitle: { color: COLORS.navy, fontSize: 17, fontWeight: '800' },
  addBtn: { backgroundColor: COLORS.gold, borderRadius: 99, paddingHorizontal: 14, paddingVertical: 8 },
  addBtnText: { color: COLORS.navy, fontSize: 13, fontWeight: '800' },
  grid: { gap: 12 },
  treeCard: {
    backgroundColor: '#fff',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 6,
  },
  treeCardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  treeName: { color: COLORS.navy, fontFamily: 'serif', fontSize: 19, fontWeight: '700', flex: 1 },
  rolePill: { backgroundColor: COLORS.bgGoldPill, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 99 },
  roleText: { color: COLORS.goldDark, fontSize: 11, fontWeight: '800' },
  treeDesc: { color: COLORS.textMuted, fontSize: 13 },
  treeMeta: { color: COLORS.navy, fontSize: 12.5, fontWeight: '700', marginTop: 4 },
  emptyCard: { backgroundColor: '#fff', borderRadius: 18, padding: 20, borderWidth: 1, borderColor: COLORS.border },
  emptyTitle: { color: COLORS.navy, fontSize: 16, fontWeight: '800' },
  emptySub: { color: COLORS.textMuted, fontSize: 13, marginTop: 4 },
  updateCard: { backgroundColor: COLORS.navy, borderRadius: 20, padding: 18, marginTop: 6 },
  updateTitle: { color: COLORS.bgCream, fontSize: 16, fontWeight: '800' },
  versionBadge: { backgroundColor: COLORS.gold, color: COLORS.navy, fontSize: 11, fontWeight: '800', paddingHorizontal: 9, paddingVertical: 3, borderRadius: 99 },
  updateSub: { color: '#CBD5E1', fontSize: 12.5, marginTop: 6 },
  checkBtn: { backgroundColor: 'rgba(255,255,255,0.14)', paddingHorizontal: 14, paddingVertical: 9, borderRadius: 99 },
  checkBtnText: { color: '#fff', fontSize: 12.5, fontWeight: '700' },
  installBtn: { backgroundColor: COLORS.gold, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 99 },
  installBtnText: { color: COLORS.navy, fontSize: 12.5, fontWeight: '800' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(20,34,61,0.5)', justifyContent: 'flex-end' },
  modalSheet: { maxHeight: '80%', backgroundColor: COLORS.bgCream, borderTopLeftRadius: 24, borderTopRightRadius: 24, overflow: 'hidden' },
  modalHeader: { backgroundColor: COLORS.navy, padding: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  modalTitle: { color: '#fff', fontSize: 17, fontWeight: '800' },
  markReadText: { color: COLORS.gold, fontSize: 13, fontWeight: '700' },
  notifCard: { backgroundColor: '#fff', padding: 12, borderRadius: 12, borderWidth: 1, borderColor: COLORS.border },
  notifUnread: { borderColor: COLORS.gold, backgroundColor: COLORS.bgGoldPill },
  notifTitle: { color: COLORS.navy, fontWeight: '800', fontSize: 14 },
  notifBody: { color: COLORS.textMuted, fontSize: 13, marginTop: 2 },
  centerBackdrop: { flex: 1, backgroundColor: 'rgba(20,34,61,0.5)', justifyContent: 'center', padding: 20 },
  centerModal: { backgroundColor: '#fff', borderRadius: 20, padding: 20, gap: 10 },
  modalDarkTitle: { color: COLORS.navy, fontSize: 18, fontWeight: '800' },
  input: { borderWidth: 1, borderColor: '#D6CBB8', borderRadius: 12, padding: 11, fontSize: 14, color: COLORS.navy },
  cancelBtn: { paddingHorizontal: 14, paddingVertical: 10 },
  saveBtn: { backgroundColor: COLORS.gold, paddingHorizontal: 18, paddingVertical: 10, borderRadius: 99 },
});
