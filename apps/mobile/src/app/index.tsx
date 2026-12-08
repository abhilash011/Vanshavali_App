import { router } from 'expo-router';
import React, { useEffect } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../context/AuthContext';
import { useAppUpdates } from '../context/UpdateContext';
import { LANGUAGE_OPTIONS, useLanguage } from '../i18n/translations';
import { COLORS, LAYOUT } from '../theme/tokens';

const logo = require('../../assets/vanshavali-logo.gif');

const FEATURE_CARDS = [
  ['⌘', 'Build your family tree', 'Capture generations, partnerships, memorials, and family stories cleanly.'],
  ['✦', 'Stay connected', 'Receive live notifications, celebrate milestones, and share ancestral locations.'],
  ['✓', 'Trusted & portable', 'Export/import GEDCOM & JSON backups and stay up to date automatically.'],
] as const;

export default function LandingScreen() {
  const { session, initializing } = useAuth();
  const { installedInfo, outcome } = useAppUpdates();
  const { lang, setLang } = useLanguage();
  const { width } = useWindowDimensions();
  const isTablet = width >= LAYOUT.tabletBreakpoint;

  useEffect(() => {
    if (!initializing && session) {
      router.replace('/(tabs)/dashboard');
    }
  }, [initializing, session]);

  if (initializing) {
    return (
      <SafeAreaView style={styles.centerLoading}>
        <Image source={logo} style={{ width: 72, height: 72, marginBottom: 16 }} />
        <ActivityIndicator size="large" color={COLORS.navy} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          isTablet && { alignSelf: 'center', width: LAYOUT.maxContentWidth },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <View style={styles.brand}>
            <Image source={logo} style={styles.logo} accessibilityLabel="Vanshavali logo" />
            <Text style={styles.brandName}>Vanshavali</Text>
          </View>
          <View style={styles.langRow}>
            {LANGUAGE_OPTIONS.map((opt) => (
              <Pressable
                key={opt.code}
                style={[styles.langPill, lang === opt.code && styles.langPillActive]}
                onPress={() => setLang(opt.code)}
              >
                <Text style={[styles.langPillText, lang === opt.code && styles.langPillTextActive]}>
                  {opt.short}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>

        <View style={[styles.hero, isTablet && styles.heroTablet]}>
          <View style={{ flex: 1 }}>
            <Text style={styles.eyebrow}>YOUR HERITAGE, YOUR STORY</Text>
            <Text style={[styles.title, isTablet && { fontSize: 52, lineHeight: 54 }]}>
              Every branch{'\n'}has a story.
            </Text>
            <Text style={styles.description}>
              Preserve your family roots, validate relatives with ReferNo invitations, map ancestral homes, and explore generations together.
            </Text>

            <View style={styles.ctaGroup}>
              <Pressable
                style={styles.primaryButton}
                accessibilityRole="button"
                onPress={() => router.push('/(auth)/login')}
              >
                <Text style={styles.primaryButtonText}>Sign in to your family space</Text>
                <Text style={styles.arrow}>→</Text>
              </Pressable>
              <Pressable
                style={styles.secondaryButton}
                accessibilityRole="button"
                onPress={() => router.push('/(auth)/register')}
              >
                <Text style={styles.secondaryButtonText}>Create account / Redeem ReferNo</Text>
                <Text style={styles.arrow}>→</Text>
              </Pressable>
            </View>
          </View>

          <View style={[styles.treeCard, isTablet && { width: 340, marginTop: 0 }]}>
            <View style={styles.sun} />
            <Image source={logo} style={styles.treeLogo} accessibilityLabel="Family tree emblem" />
            <View style={[styles.profileBubble, { top: 24, left: 26, backgroundColor: COLORS.gold }]}>
              <Text style={styles.bubbleText}>PK</Text>
            </View>
            <View style={[styles.profileBubble, { top: 24, right: 26, backgroundColor: '#F5B2BD' }]}>
              <Text style={styles.bubbleText}>SK</Text>
            </View>
            <View style={[styles.profileBubble, { bottom: 38, left: 48, backgroundColor: '#9CCFC3' }]}>
              <Text style={styles.bubbleText}>AR</Text>
            </View>
            <View style={[styles.profileBubble, { bottom: 38, right: 48, backgroundColor: '#B7C7E4' }]}>
              <Text style={styles.bubbleText}>DK</Text>
            </View>
            <Text style={styles.treeCaption}>Built together, generation by generation</Text>
          </View>
        </View>

        <View style={styles.trustCard}>
          <Text style={styles.trustItem}>▣  Private by default</Text>
          <Text style={styles.trustItem}>♧  Invite &amp; ReferNo verified</Text>
          <Text style={styles.trustItem}>✓  Your family data, your control</Text>
        </View>

        <View style={[styles.features, isTablet && { flexDirection: 'row' }]}>
          {FEATURE_CARDS.map(([icon, title, body]) => (
            <View key={title} style={[styles.feature, isTablet && { flex: 1 }]}>
              <Text style={styles.featureIcon}>{icon}</Text>
              <Text style={styles.featureTitle}>{title}</Text>
              <Text style={styles.featureBody}>{body}</Text>
            </View>
          ))}
        </View>

        <View style={styles.bottomCard}>
          <Text style={styles.bottomEyebrow}>CONNECTED TO {installedInfo.serverUrl.replace(/^https?:\/\//, '').toUpperCase()}</Text>
          <Text style={styles.bottomTitle}>Bring your family together on Android &amp; iOS.</Text>
          <Text style={styles.versionFoot}>
            App v{installedInfo.appVersion} (Build {installedInfo.buildNumber}) ·{' '}
            {outcome?.serverStatus ? `Server v${outcome.serverStatus.latestVersion}` : 'Auto-update active'}
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: COLORS.bgCream },
  centerLoading: { flex: 1, backgroundColor: COLORS.bgCream, justifyContent: 'center', alignItems: 'center' },
  scroll: { paddingBottom: 32 },
  header: {
    height: 68,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderColor: COLORS.border,
  },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  logo: { width: 42, height: 42, resizeMode: 'contain' },
  brandName: { color: COLORS.navy, fontFamily: 'serif', fontSize: 22, fontWeight: '700' },
  langRow: { flexDirection: 'row', gap: 6 },
  langPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: '#fff',
  },
  langPillActive: { backgroundColor: COLORS.navy, borderColor: COLORS.navy },
  langPillText: { fontSize: 12, fontWeight: '700', color: COLORS.navy },
  langPillTextActive: { color: COLORS.gold },
  hero: { padding: 20, paddingTop: 28, gap: 20 },
  heroTablet: { flexDirection: 'row', alignItems: 'center', gap: 28 },
  eyebrow: { color: COLORS.goldDark, fontSize: 11, fontWeight: '800', letterSpacing: 1.5, marginBottom: 10 },
  title: { color: COLORS.navy, fontFamily: 'serif', fontSize: 40, fontWeight: '700', lineHeight: 44 },
  description: { color: COLORS.textMuted, fontSize: 16, lineHeight: 24, marginTop: 14, marginBottom: 20 },
  ctaGroup: { gap: 10 },
  primaryButton: {
    minHeight: 52,
    borderRadius: 28,
    backgroundColor: COLORS.gold,
    paddingHorizontal: 20,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  primaryButtonText: { color: COLORS.navy, fontSize: 15, fontWeight: '800' },
  secondaryButton: {
    minHeight: 50,
    borderRadius: 28,
    borderColor: COLORS.navy,
    borderWidth: 1.3,
    paddingHorizontal: 20,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  secondaryButtonText: { color: COLORS.navy, fontSize: 15, fontWeight: '800' },
  arrow: { color: COLORS.navy, fontSize: 20, fontWeight: '700' },
  treeCard: {
    height: 250,
    borderRadius: 26,
    backgroundColor: COLORS.bgGoldWash,
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
  },
  sun: { position: 'absolute', top: 18, width: 175, height: 175, borderRadius: 90, backgroundColor: '#FFE89B' },
  treeLogo: { width: 180, height: 180, resizeMode: 'contain', zIndex: 1 },
  profileBubble: {
    position: 'absolute',
    zIndex: 2,
    width: 48,
    height: 48,
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2.5,
    borderColor: COLORS.bgCream,
  },
  bubbleText: { color: COLORS.navy, fontWeight: '800', fontSize: 13 },
  treeCaption: { position: 'absolute', bottom: 12, color: '#665720', fontSize: 11, fontWeight: '700' },
  trustCard: { marginHorizontal: 20, padding: 16, gap: 8, borderRadius: 18, backgroundColor: COLORS.bgGoldPill },
  trustItem: { color: COLORS.navy, fontSize: 13, fontWeight: '700' },
  features: { margin: 20, gap: 12 },
  feature: {
    padding: 18,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.cardBg,
  },
  featureIcon: {
    alignSelf: 'flex-start',
    width: 38,
    height: 38,
    lineHeight: 38,
    textAlign: 'center',
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: COLORS.bgGoldPill,
    color: COLORS.goldDark,
    fontSize: 18,
    fontWeight: '800',
  },
  featureTitle: { color: COLORS.navy, fontFamily: 'serif', fontSize: 19, fontWeight: '700', marginTop: 12 },
  featureBody: { color: COLORS.textMuted, fontSize: 14, lineHeight: 20, marginTop: 4 },
  bottomCard: { marginHorizontal: 20, padding: 22, borderRadius: 22, backgroundColor: COLORS.navy },
  bottomEyebrow: { color: COLORS.gold, letterSpacing: 1.2, fontSize: 10, fontWeight: '800' },
  bottomTitle: { color: COLORS.bgCream, fontFamily: 'serif', fontSize: 22, lineHeight: 28, fontWeight: '700', marginTop: 8 },
  versionFoot: { color: '#CBD5E1', fontSize: 12, marginTop: 10 },
});
