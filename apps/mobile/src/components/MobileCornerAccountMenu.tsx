import { AppIcon, IconLabel } from './AppIcon';
import { router } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useAuth } from '../context/AuthContext';
import { LANGUAGE_OPTIONS, useLanguage } from '../i18n/translations';
import {
  getApiBaseUrl,
  getAuthHeaders,
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../services/apiClient';
import { COLORS } from '../theme/tokens';
import type { NotificationItem } from '../types/models';

type MobileCornerAccountMenuProps = {
  onSelectTree?: (treeId: number, memberId?: number | null) => void;
};

export function MobileCornerAccountMenu({ onSelectTree }: MobileCornerAccountMenuProps) {
  const { session, signOut } = useAuth();
  const { lang, setLang, t } = useLanguage();
  const [menuOpen, setMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [photoFailed, setPhotoFailed] = useState(false);

  const loadNotifications = useCallback(async () => {
    if (!session) return;
    try {
      const res = await getNotifications();
      setUnreadCount(res.unreadCount);
      setNotifications(res.items);
    } catch {
      // ignore transient errors
    }
  }, [session]);

  useEffect(() => {
    void loadNotifications();
    setPhotoFailed(false);
  }, [loadNotifications, session?.userId]);

  if (!session) return null;

  const initial = session.username.slice(0, 1).toUpperCase() || 'U';
  const roleLabel = session.role === 'Viewer' ? 'Member' : session.role;
  const photoUri = `${getApiBaseUrl()}/api/v1/profile/photo?u=${session.userId}`;
  const authHeaders = getAuthHeaders();

  async function handleMarkAllRead() {
    await markAllNotificationsRead().catch(() => undefined);
    setUnreadCount(0);
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
  }

  async function handleTapNotification(item: NotificationItem) {
    if (!item.isRead) {
      setUnreadCount((prev) => Math.max(0, prev - 1));
      setNotifications((prev) =>
        prev.map((n) => (n.notificationId === item.notificationId ? { ...n, isRead: true } : n)),
      );
      void markNotificationRead(item.notificationId).catch(() => undefined);
    }
    setNotifOpen(false);
    if (item.relatedTreeId && onSelectTree) {
      onSelectTree(item.relatedTreeId, item.relatedMemberId);
    }
  }

  return (
    <View style={styles.wrap}>
      <Pressable
        style={styles.bellBtn}
        accessibilityLabel={t('notifications')}
        onPress={() => {
          setMenuOpen(false);
          setNotifOpen(true);
          void loadNotifications();
        }}
      >
        <AppIcon name="bell" size={19} />
        {unreadCount > 0 && (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{unreadCount > 9 ? '9+' : unreadCount}</Text>
          </View>
        )}
      </Pressable>

      <Pressable
        style={styles.avatarTrigger}
        accessibilityLabel={`${session.username} account menu`}
        onPress={() => {
          setNotifOpen(false);
          setMenuOpen((prev) => !prev);
        }}
      >
        <View style={styles.avatarCircle}>
          {!photoFailed ? (
            <Image
              source={{ uri: photoUri, headers: authHeaders }}
              style={styles.avatarImg}
              onError={() => setPhotoFailed(true)}
            />
          ) : (
            <Text style={styles.avatarInitial}>{initial}</Text>
          )}
        </View>
        <AppIcon name="chevronDown" size={15} color={COLORS.textMuted} />
      </Pressable>

      <Modal visible={menuOpen} transparent animationType="fade" onRequestClose={() => setMenuOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setMenuOpen(false)}>
          <Pressable style={styles.ddlCard} onPress={(e) => e.stopPropagation()}>
            <View style={styles.ddlHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.ddlName} numberOfLines={1}>
                  {session.fullName || session.username}
                </Text>
                <Text style={styles.ddlUsername} numberOfLines={1}>
                  @{session.username}
                </Text>
              </View>
              <View style={styles.rolePill}>
                <Text style={styles.rolePillText}>{roleLabel}</Text>
              </View>
            </View>

            <Text style={styles.ddlSectionLabel}>LANGUAGE</Text>
            <View style={styles.langRow}>
              {LANGUAGE_OPTIONS.map((opt) => (
                <Pressable
                  key={opt.code}
                  style={[styles.langChip, lang === opt.code && styles.langChipActive]}
                  onPress={() => setLang(opt.code)}
                >
                  <Text style={[styles.langChipText, lang === opt.code && styles.langChipTextActive]}>
                    {opt.short} · {opt.label}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Pressable
              style={styles.ddlItem}
              onPress={() => {
                setMenuOpen(false);
                router.push('/(tabs)/profile');
              }}
            >
              <IconLabel icon="user" size={16} textStyle={styles.ddlItemText}>{t('profile')}</IconLabel>
            </Pressable>

            <Pressable
              style={styles.ddlItem}
              onPress={() => {
                setMenuOpen(false);
                router.push('/(tabs)/dashboard');
              }}
            >
              <IconLabel icon="home" size={16} textStyle={styles.ddlItemText}>{t('overview')}</IconLabel>
            </Pressable>

            <Pressable
              style={[styles.ddlItem, styles.signOutItem]}
              onPress={() => {
                setMenuOpen(false);
                void signOut();
              }}
            >
              <Text style={styles.signOutText}>{t('signOut')}</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={notifOpen} transparent animationType="slide" onRequestClose={() => setNotifOpen(false)}>
        <Pressable style={styles.notifBackdrop} onPress={() => setNotifOpen(false)}>
          <Pressable style={styles.notifSheet} onPress={(e) => e.stopPropagation()}>
            <View style={styles.notifHeader}>
              <Text style={styles.notifTitle}>{t('notifications')}</Text>
              <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
                {unreadCount > 0 && (
                  <Pressable onPress={() => void handleMarkAllRead()}>
                    <Text style={styles.markReadText}>{t('markAllRead')}</Text>
                  </Pressable>
                )}
                <Pressable onPress={() => setNotifOpen(false)}>
                  <AppIcon name="close" size={20} color={COLORS.textMuted} />
                </Pressable>
              </View>
            </View>

            <ScrollView contentContainerStyle={{ padding: 14, gap: 8 }}>
              {notifications.length === 0 ? (
                <Text style={styles.emptyNotif}>{t('noNotifications')}</Text>
              ) : (
                notifications.map((n) => (
                  <Pressable
                    key={n.notificationId}
                    style={[styles.notifCard, !n.isRead && styles.notifUnread]}
                    onPress={() => void handleTapNotification(n)}
                  >
                    <Text style={styles.notifItemTitle}>{n.title}</Text>
                    <Text style={styles.notifItemBody}>{n.body}</Text>
                    <Text style={styles.notifItemTime}>{n.createdAtUtc.slice(0, 10)}</Text>
                  </Pressable>
                ))
              )}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  bellBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    justifyContent: 'center',
    alignItems: 'center',
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: '#DC2626',
    justifyContent: 'center',
    alignItems: 'center',
  },
  badgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '800' },
  avatarTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 2,
    paddingLeft: 2,
    paddingRight: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  avatarCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: '#CCE0CF',
    backgroundColor: '#E7F0E5',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  avatarImg: { width: '100%', height: '100%' },
  avatarInitial: { color: '#365643', fontSize: 13, fontWeight: '800' },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.28)',
    alignItems: 'flex-end',
    paddingTop: 68,
    paddingRight: 14,
  },
  ddlCard: {
    width: 262,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    padding: 12,
    gap: 8,
    elevation: 10,
    shadowColor: '#0F172A',
    shadowOpacity: 0.16,
    shadowRadius: 16,
  },
  ddlHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderColor: '#F1F5F9',
  },
  ddlName: { color: '#0F172A', fontSize: 14, fontWeight: '800' },
  ddlUsername: { color: '#64748B', fontSize: 11.5 },
  rolePill: {
    backgroundColor: '#E7F0E5',
    borderRadius: 99,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  rolePillText: { color: '#365643', fontSize: 11, fontWeight: '800' },
  ddlSectionLabel: { color: '#64748B', fontSize: 10.5, fontWeight: '800', letterSpacing: 0.6 },
  langRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  langChip: {
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  langChipActive: { backgroundColor: COLORS.navy, borderColor: COLORS.navy },
  langChipText: { color: '#1E293B', fontSize: 11.5, fontWeight: '700' },
  langChipTextActive: { color: COLORS.gold },
  ddlItem: {
    borderRadius: 9,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  ddlItemText: { color: '#0F172A', fontSize: 13, fontWeight: '700' },
  signOutItem: { borderColor: '#FECACA', backgroundColor: '#FEF2F2' },
  signOutText: { color: '#B91C1C', fontSize: 13, fontWeight: '800' },
  notifBackdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.45)', justifyContent: 'flex-end' },
  notifSheet: {
    maxHeight: '72%',
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    overflow: 'hidden',
  },
  notifHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderColor: '#E2E8F0',
  },
  notifTitle: { color: COLORS.navy, fontSize: 16, fontWeight: '800' },
  markReadText: { color: '#0284C7', fontSize: 12.5, fontWeight: '800' },
  emptyNotif: { textAlign: 'center', color: '#64748B', paddingVertical: 24, fontSize: 13 },
  notifCard: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
    padding: 12,
    gap: 3,
  },
  notifUnread: { backgroundColor: '#F0F9FF', borderColor: '#BAE6FD' },
  notifItemTitle: { color: '#0F172A', fontSize: 13, fontWeight: '800' },
  notifItemBody: { color: '#475569', fontSize: 12.5 },
  notifItemTime: { color: '#94A3B8', fontSize: 11 },
});
