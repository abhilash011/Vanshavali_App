import { IconLabel } from '../../components/AppIcon';
import { router } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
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
import { MobileCornerAccountMenu } from '../../components/MobileCornerAccountMenu';
import { AppMenuButton } from '../../context/AppMenuContext';
import { useAuth } from '../../context/AuthContext';
import { useAppUpdates } from '../../context/UpdateContext';
import { LANGUAGE_OPTIONS, useLanguage } from '../../i18n/translations';
import { createTree, listTrees, updateTreeCommunityLinks } from '../../services/apiClient';
import { COLORS, LAYOUT } from '../../theme/tokens';
import type { DashboardTree } from '../../types/models';

export default function DashboardScreen() {
  const { session } = useAuth();
  const { installedInfo, outcome, checking, checkNow, installNow } = useAppUpdates();
  const { lang, setLang, t } = useLanguage();
  const { width } = useWindowDimensions();
  const isTablet = width >= LAYOUT.tabletBreakpoint;
  const isAdmin = session?.role === 'Admin';

  const [trees, setTrees] = useState<DashboardTree[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [newTreeOpen, setNewTreeOpen] = useState(false);
  const [newTreeName, setNewTreeName] = useState('');
  const [newTreeDesc, setNewTreeDesc] = useState('');
  const [creatingTree, setCreatingTree] = useState(false);

  const [linksModalTree, setLinksModalTree] = useState<DashboardTree | null>(null);
  const [whatsappInput, setWhatsappInput] = useState('');
  const [telegramInput, setTelegramInput] = useState('');
  const [linksError, setLinksError] = useState<string | null>(null);
  const [savingLinks, setSavingLinks] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const loadedTrees = await listTrees();
      setTrees(loadedTrees);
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

  function openGroupLinksEditor(tree: DashboardTree) {
    setLinksModalTree(tree);
    setWhatsappInput(tree.whatsappGroupUrl ?? '');
    setTelegramInput(tree.telegramGroupUrl ?? '');
    setLinksError(null);
  }

  async function handleSaveGroupLinks() {
    if (!linksModalTree) return;
    const wa = whatsappInput.trim() || null;
    const tg = telegramInput.trim() || null;
    if (wa && !/^https:\/\/([a-z0-9-]+\.)?(chat\.whatsapp\.com|wa\.me|whatsapp\.com)\//i.test(wa)) {
      setLinksError('Enter a valid https:// WhatsApp group invite link (e.g. https://chat.whatsapp.com/...).');
      return;
    }
    if (tg && !/^https:\/\/([a-z0-9-]+\.)?(t\.me|telegram\.me|telegram\.dog)\//i.test(tg)) {
      setLinksError('Enter a valid https:// Telegram group invite link (e.g. https://t.me/...).');
      return;
    }

    setSavingLinks(true);
    setLinksError(null);
    try {
      const saved = await updateTreeCommunityLinks(linksModalTree.treeId, {
        whatsappGroupUrl: wa,
        telegramGroupUrl: tg,
      });
      setTrees((prev) =>
        prev.map((item) =>
          item.treeId === linksModalTree.treeId
            ? { ...item, whatsappGroupUrl: saved.whatsappGroupUrl, telegramGroupUrl: saved.telegramGroupUrl }
            : item,
        ),
      );
      setLinksModalTree(null);
    } catch (err) {
      setLinksError(err instanceof Error ? err.message : 'Could not save community group links.');
    } finally {
      setSavingLinks(false);
    }
  }

  function handleOpenGroupUrl(url: string) {
    void Linking.openURL(url).catch(() => {
      Alert.alert('Could not open link', 'Verify that WhatsApp or Telegram is installed on this device.');
    });
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.topbar}>
        <AppMenuButton />
        <View style={{ flex: 1 }}>
          <Text style={styles.eyebrow}>VANSHAVALI WORKSPACE</Text>
          <Text style={styles.greeting} numberOfLines={1}>
            Welcome, {session?.fullName || session?.username}
          </Text>
        </View>
        <MobileCornerAccountMenu
          onSelectTree={(tid, mid) =>
            router.push({
              pathname: '/(tabs)/tree',
              params: { treeId: String(tid), ...(mid ? { memberId: String(mid) } : {}) },
            })
          }
        />
      </View>

      <ScrollView
        contentContainerStyle={[styles.scroll, isTablet && { alignSelf: 'center', width: LAYOUT.maxContentWidth }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void loadData(); }} />}
      >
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
            <IconLabel icon="plus" size={16} textStyle={styles.addBtnText}>{t('newTree')}</IconLabel>
          </Pressable>
        </View>

        {loading ? (
          <ActivityIndicator size="large" color={COLORS.navy} style={{ marginVertical: 30 }} />
        ) : trees.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>No family trees yet</Text>
            <Text style={styles.emptySub}>Tap New Tree above or claim a ReferNo in Profile to start exploring your roots.</Text>
          </View>
        ) : (
          <View style={[styles.grid, isTablet && { flexDirection: 'row', flexWrap: 'wrap' }]}>
            {trees.map((tree) => {
              const roleText = tree.role || (tree.canEdit ? 'Editor' : 'Member');
              const hasLinks = Boolean(tree.whatsappGroupUrl || tree.telegramGroupUrl);
              return (
                <View key={tree.treeId} style={[styles.treeCard, isTablet && { width: '48%' }]}>
                  <Pressable
                    style={{ gap: 6 }}
                    onPress={() => router.push({ pathname: '/(tabs)/tree', params: { treeId: String(tree.treeId) } })}
                  >
                    <View style={styles.treeCardTop}>
                      <Text style={styles.treeName}>{tree.treeName}</Text>
                      <View style={styles.rolePill}>
                        <Text style={styles.roleText}>{roleText}</Text>
                      </View>
                    </View>
                    {tree.description ? <Text style={styles.treeDesc} numberOfLines={2}>{tree.description}</Text> : null}
                    <Text style={styles.treeMeta}>
                      {tree.memberCount} members
                      {typeof tree.memorialCount === 'number' ? ` · ${tree.memorialCount} memorials` : ''} · Open Tree
                    </Text>
                  </Pressable>

                  {(hasLinks || isAdmin) && (
                    <View style={styles.groupBox}>
                      <View style={styles.groupRow}>
                        {tree.whatsappGroupUrl ? (
                          <Pressable
                            style={styles.waJoinBtn}
                            onPress={() => handleOpenGroupUrl(tree.whatsappGroupUrl!)}
                          >
                            <IconLabel icon="message" size={15} textStyle={styles.waJoinText}>Join WhatsApp</IconLabel>
                          </Pressable>
                        ) : null}

                        {tree.telegramGroupUrl ? (
                          <Pressable
                            style={styles.tgJoinBtn}
                            onPress={() => handleOpenGroupUrl(tree.telegramGroupUrl!)}
                          >
                            <IconLabel icon="send" size={15} textStyle={styles.tgJoinText}>Join Telegram</IconLabel>
                          </Pressable>
                        ) : null}

                        {isAdmin && (
                          <Pressable
                            style={styles.editLinksBtn}
                            onPress={() => openGroupLinksEditor(tree)}
                          >
                            <IconLabel icon={hasLinks ? 'edit' : 'plus'} size={15} textStyle={styles.editLinksText}>
                              {hasLinks ? 'Edit Group Links' : 'WhatsApp / Telegram Links'}
                            </IconLabel>
                          </Pressable>
                        )}
                      </View>
                    </View>
                  )}
                </View>
              );
            })}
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

      {/* New Tree Modal */}
      <Modal visible={newTreeOpen} animationType="fade" transparent onRequestClose={() => setNewTreeOpen(false)}>
        <View style={styles.centerBackdrop}>
          <View style={styles.centerModal}>
            <Text style={styles.modalDarkTitle}>Create Family Tree</Text>
            <TextInput
              style={styles.input}
              placeholder="Tree Name (e.g., Kulkarni Lineage)"
              placeholderTextColor="#94A3B8"
              value={newTreeName}
              onChangeText={setNewTreeName}
            />
            <TextInput
              style={styles.input}
              placeholder="Description (optional)"
              placeholderTextColor="#94A3B8"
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

      {/* Admin WhatsApp & Telegram Group Links Modal */}
      <Modal
        visible={Boolean(linksModalTree)}
        animationType="fade"
        transparent
        onRequestClose={() => setLinksModalTree(null)}
      >
        <View style={styles.centerBackdrop}>
          <View style={styles.centerModal}>
            <Text style={styles.modalDarkTitle}>Community Group Links</Text>
            <Text style={styles.modalSub}>{linksModalTree?.treeName}</Text>

            {linksError ? <Text style={styles.linksError}>{linksError}</Text> : null}

            <Text style={styles.fieldLabel}>WHATSAPP GROUP INVITE LINK</Text>
            <TextInput
              style={styles.input}
              placeholder="https://chat.whatsapp.com/..."
              placeholderTextColor="#94A3B8"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              value={whatsappInput}
              onChangeText={setWhatsappInput}
            />

            <Text style={styles.fieldLabel}>TELEGRAM GROUP / CHANNEL LINK</Text>
            <TextInput
              style={styles.input}
              placeholder="https://t.me/..."
              placeholderTextColor="#94A3B8"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              value={telegramInput}
              onChangeText={setTelegramInput}
            />

            <Text style={styles.helperText}>Leave a field empty to remove that group link for members.</Text>

            <View style={{ flexDirection: 'row', gap: 10, justifyContent: 'flex-end', marginTop: 4 }}>
              <Pressable onPress={() => setLinksModalTree(null)} style={styles.cancelBtn}>
                <Text style={{ color: COLORS.navy, fontWeight: '700' }}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={() => void handleSaveGroupLinks()}
                style={styles.saveBtn}
                disabled={savingLinks}
              >
                <Text style={{ color: COLORS.navy, fontWeight: '800' }}>
                  {savingLinks ? 'Saving…' : 'Save Links'}
                </Text>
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
  eyebrow: { color: COLORS.goldDark, fontSize: 10, fontWeight: '800', letterSpacing: 1.1 },
  greeting: { color: COLORS.navy, fontFamily: 'serif', fontSize: 18, fontWeight: '700' },
  scroll: { padding: 18, gap: 14, paddingBottom: 34 },
  langStrip: { flexDirection: 'row', gap: 8 },
  langBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 99, borderWidth: 1, borderColor: COLORS.border, backgroundColor: '#fff' },
  langBtnActive: { backgroundColor: COLORS.navy, borderColor: COLORS.navy },
  langText: { fontSize: 12, fontWeight: '700', color: COLORS.navy },
  langTextActive: { color: COLORS.gold },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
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
    gap: 10,
  },
  treeCardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  treeName: { color: COLORS.navy, fontFamily: 'serif', fontSize: 19, fontWeight: '700', flex: 1 },
  rolePill: { backgroundColor: COLORS.bgGoldPill, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 99 },
  roleText: { color: COLORS.goldDark, fontSize: 11, fontWeight: '800' },
  treeDesc: { color: COLORS.textMuted, fontSize: 13 },
  treeMeta: { color: '#0284C7', fontSize: 12.5, fontWeight: '800', marginTop: 2 },
  groupBox: {
    borderTopWidth: 1,
    borderColor: '#F1F5F9',
    paddingTop: 10,
  },
  groupRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    alignItems: 'center',
  },
  waJoinBtn: {
    backgroundColor: '#DCFCE7',
    borderWidth: 1,
    borderColor: '#86EFAC',
    borderRadius: 99,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  waJoinText: { color: '#15803D', fontSize: 12, fontWeight: '800' },
  tgJoinBtn: {
    backgroundColor: '#E0F2FE',
    borderWidth: 1,
    borderColor: '#7DD3FC',
    borderRadius: 99,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  tgJoinText: { color: '#0369A1', fontSize: 12, fontWeight: '800' },
  editLinksBtn: {
    backgroundColor: COLORS.bgSoft,
    borderWidth: 1,
    borderColor: '#D6CBB8',
    borderRadius: 99,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  editLinksText: { color: COLORS.navy, fontSize: 11.5, fontWeight: '800' },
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
  centerBackdrop: { flex: 1, backgroundColor: 'rgba(20,34,61,0.5)', justifyContent: 'center', padding: 20 },
  centerModal: { backgroundColor: '#fff', borderRadius: 20, padding: 20, gap: 10 },
  modalDarkTitle: { color: COLORS.navy, fontSize: 18, fontWeight: '800' },
  modalSub: { color: COLORS.textMuted, fontSize: 13, fontWeight: '700' },
  fieldLabel: { color: COLORS.goldDark, fontSize: 11, fontWeight: '800', letterSpacing: 0.5, marginTop: 2 },
  helperText: { color: COLORS.textMuted, fontSize: 11.5 },
  linksError: { color: COLORS.danger, fontSize: 12.5, fontWeight: '700' },
  input: { borderWidth: 1, borderColor: '#D6CBB8', borderRadius: 12, padding: 11, fontSize: 14, color: COLORS.navy },
  cancelBtn: { paddingHorizontal: 14, paddingVertical: 10 },
  saveBtn: { backgroundColor: COLORS.gold, paddingHorizontal: 18, paddingVertical: 10, borderRadius: 99 },
});
