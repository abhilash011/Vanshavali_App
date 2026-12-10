import { router, usePathname } from 'expo-router';
import React, { createContext, useContext, useState } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useAuth } from '../context/AuthContext';
import { useAppUpdates } from '../context/UpdateContext';
import { LANGUAGE_OPTIONS, useLanguage } from '../i18n/translations';
import { COLORS } from '../theme/tokens';

type AppMenuContextValue = {
  drawerOpen: boolean;
  openDrawer: () => void;
  closeDrawer: () => void;
};

const AppMenuContext = createContext<AppMenuContextValue | null>(null);

export function AppMenuProvider({ children }: { children: React.ReactNode }) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const pathname = usePathname();
  const { session, signOut } = useAuth();
  const { installedInfo } = useAppUpdates();
  const { lang, setLang, t } = useLanguage();

  const items: Array<{ key: string; route: '/(tabs)/dashboard' | '/(tabs)/tree' | '/(tabs)/match-maker' | '/(tabs)/milestones' | '/(tabs)/profile'; icon: string; label: string; match: string }> = [
    { key: 'dashboard', route: '/(tabs)/dashboard', icon: '⌂', label: t('overview'), match: 'dashboard' },
    { key: 'tree', route: '/(tabs)/tree', icon: '🌳', label: t('familyTrees'), match: 'tree' },
    { key: 'match-maker', route: '/(tabs)/match-maker', icon: '♡', label: t('matchMaker'), match: 'match-maker' },
    { key: 'milestones', route: '/(tabs)/milestones', icon: '✦', label: t('milestones'), match: 'milestones' },
    { key: 'profile', route: '/(tabs)/profile', icon: '◉', label: t('profile'), match: 'profile' },
  ];

  const roleLabel = session?.role === 'Viewer' ? 'Member' : session?.role || 'Member';

  return (
    <AppMenuContext.Provider
      value={{
        drawerOpen,
        openDrawer: () => setDrawerOpen(true),
        closeDrawer: () => setDrawerOpen(false),
      }}
    >
      {children}

      <Modal visible={drawerOpen} transparent animationType="fade" onRequestClose={() => setDrawerOpen(false)}>
        <View style={styles.backdropRow}>
          <View style={styles.drawer}>
            <View style={styles.drawerHeader}>
              <Image
                source={require('../../assets/vanshavali-logo.gif')}
                style={styles.logo}
                resizeMode="contain"
              />
              <View style={{ flex: 1 }}>
                <Text style={styles.brandTitle}>Vanshavali</Text>
                {session && (
                  <Text style={styles.userLine} numberOfLines={1}>
                    {session.fullName || session.username} · {roleLabel}
                  </Text>
                )}
              </View>
              <Pressable style={styles.closeBtn} onPress={() => setDrawerOpen(false)}>
                <Text style={styles.closeText}>✕</Text>
              </Pressable>
            </View>

            <ScrollView contentContainerStyle={styles.navList}>
              <Text style={styles.sectionLabel}>NAVIGATION</Text>
              {items.map((item) => {
                const active = pathname?.includes(item.match);
                return (
                  <Pressable
                    key={item.key}
                    style={[styles.navItem, active && styles.navItemActive]}
                    onPress={() => {
                      setDrawerOpen(false);
                      router.replace(item.route);
                    }}
                  >
                    <Text style={[styles.navIcon, active && styles.navIconActive]}>{item.icon}</Text>
                    <Text style={[styles.navLabel, active && styles.navLabelActive]}>{item.label}</Text>
                    {active && <Text style={styles.activeDot}>●</Text>}
                  </Pressable>
                );
              })}

              <View style={styles.divider} />
              <Text style={styles.sectionLabel}>LANGUAGE</Text>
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
            </ScrollView>

            <View style={styles.drawerFooter}>
              <Text style={styles.versionText}>Vanshavali Mobile v{installedInfo.appVersion}</Text>
              <Pressable
                style={styles.signOutBtn}
                onPress={() => {
                  setDrawerOpen(false);
                  void signOut();
                }}
              >
                <Text style={styles.signOutText}>{t('signOut')}</Text>
              </Pressable>
            </View>
          </View>

          <Pressable style={styles.backdropTap} onPress={() => setDrawerOpen(false)} />
        </View>
      </Modal>
    </AppMenuContext.Provider>
  );
}

export function useAppMenu(): AppMenuContextValue {
  const ctx = useContext(AppMenuContext);
  if (!ctx) throw new Error('useAppMenu must be used inside AppMenuProvider');
  return ctx;
}

export function AppMenuButton() {
  const { openDrawer } = useAppMenu();
  return (
    <Pressable style={styles.menuBtn} onPress={openDrawer} accessibilityLabel="Open navigation menu">
      <Text style={styles.menuBtnIcon}>☰</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  menuBtn: {
    width: 38,
    height: 38,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  menuBtnIcon: { color: COLORS.navy, fontSize: 18, fontWeight: '800' },
  backdropRow: { flex: 1, flexDirection: 'row', backgroundColor: 'rgba(15, 23, 42, 0.44)' },
  backdropTap: { flex: 1 },
  drawer: {
    width: 288,
    maxWidth: '82%',
    height: '100%',
    backgroundColor: '#FFFFFF',
    borderRightWidth: 1,
    borderColor: '#E2E8F0',
    elevation: 16,
  },
  drawerHeader: {
    backgroundColor: COLORS.navy,
    paddingTop: 48,
    paddingBottom: 16,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  logo: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#FFFFFF',
  },
  brandTitle: { color: '#FFFFFF', fontFamily: 'serif', fontSize: 19, fontWeight: '700' },
  userLine: { color: '#CBD5E1', fontSize: 12, marginTop: 2 },
  closeBtn: { padding: 6 },
  closeText: { color: '#FFFFFF', fontSize: 18, fontWeight: '700' },
  navList: { padding: 14, gap: 6 },
  sectionLabel: { color: '#64748B', fontSize: 11, fontWeight: '800', letterSpacing: 0.7, marginVertical: 4 },
  navItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#F1F5F9',
  },
  navItemActive: {
    backgroundColor: '#EFF6FF',
    borderColor: '#93C5FD',
  },
  navIcon: { fontSize: 18, color: '#475569', width: 24, textAlign: 'center' },
  navIconActive: { color: '#0284C7' },
  navLabel: { flex: 1, color: '#1E293B', fontSize: 15, fontWeight: '700' },
  navLabelActive: { color: '#0369A1', fontWeight: '800' },
  activeDot: { color: '#0284C7', fontSize: 10 },
  divider: { height: 1, backgroundColor: '#E2E8F0', marginVertical: 10 },
  langRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  langChip: {
    borderRadius: 9,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  langChipActive: { backgroundColor: COLORS.navy, borderColor: COLORS.navy },
  langChipText: { color: '#1E293B', fontSize: 11.5, fontWeight: '700' },
  langChipTextActive: { color: COLORS.gold },
  drawerFooter: {
    padding: 14,
    borderTopWidth: 1,
    borderColor: '#E2E8F0',
    gap: 10,
    backgroundColor: '#F8FAFC',
  },
  versionText: { color: '#64748B', fontSize: 11.5, fontWeight: '600', textAlign: 'center' },
  signOutBtn: {
    backgroundColor: COLORS.dangerBg,
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
  },
  signOutText: { color: COLORS.danger, fontSize: 13.5, fontWeight: '800' },
});
