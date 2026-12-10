import React, { useRef, useState } from 'react';
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { AppMenuButton } from '../../context/AppMenuContext';

const ANANYA_PHOTOS = [
  require('../../../assets/match-maker/ananya-main.jpg'),
  require('../../../assets/match-maker/ananya-thumb-2.jpg'),
  require('../../../assets/match-maker/ananya-thumb-3.jpg'),
] as const;

type MatchProfile = {
  id: string;
  name: string;
  age: number;
  location: string;
  ageVerified: boolean;
  aboutMe: string;
  work: string;
  education: string;
  languages: string;
  lookingFor: string;
  photos: readonly number[];
};

const MATCH_PROFILES: readonly MatchProfile[] = [
  {
    id: 'ananya-joshi',
    name: 'Ananya Joshi',
    age: 28,
    location: 'Pune, Maharashtra',
    ageVerified: true,
    aboutMe: 'I’m a product designer who enjoys weekend hikes, books and cooking for friends.',
    work: 'Product designer',
    education: 'M.Des',
    languages: 'Marathi, English',
    lookingFor: 'A long-term relationship',
    photos: ANANYA_PHOTOS,
  },
];

const MM = {
  bg: '#FCF7ED',
  surface: '#FFFDF8',
  ink: '#111A2A',
  muted: '#586170',
  border: '#E5DCCB',
  divider: '#ECE4D5',
  gold: '#FFCF00',
  sageBg: '#DCEAD7',
  sageBorder: '#C5D9BF',
  sageInk: '#224B2C',
} as const;

export default function MatchMakerScreen() {
  const { width } = useWindowDimensions();
  const [view, setView] = useState<'profile' | 'list'>('profile');
  const [activeProfileId, setActiveProfileId] = useState<string>(MATCH_PROFILES[0].id);
  const [photoIndex, setPhotoIndex] = useState(0);
  const [expressedById, setExpressedById] = useState<Record<string, boolean>>({});
  const [savedById, setSavedById] = useState<Record<string, boolean>>({});
  const [menuOpen, setMenuOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const pagerRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null);

  const profile = MATCH_PROFILES.find((p) => p.id === activeProfileId) ?? MATCH_PROFILES[0];
  const cardWidth = Math.max(260, width - 32);
  const heroHeight = Math.round(cardWidth * 0.96);
  const expressed = Boolean(expressedById[profile.id]);
  const saved = Boolean(savedById[profile.id]);

  function advancePhoto() {
    const next = (photoIndex + 1) % profile.photos.length;
    setPhotoIndex(next);
    pagerRef.current?.scrollTo({ x: next * cardWidth, animated: true });
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      {view === 'list' ? (
        <>
          <View style={styles.appBar}>
            <AppMenuButton />
            <Text style={styles.appBarTitle}>Match Maker</Text>
            <View style={{ width: 38 }} />
          </View>
          <ScrollView contentContainerStyle={styles.listContent}>
            <Text style={styles.sectionSubheading}>Suggested Matrimonial Profiles</Text>
            {MATCH_PROFILES.map((item) => (
              <Pressable
                key={item.id}
                style={styles.listCard}
                onPress={() => {
                  setActiveProfileId(item.id);
                  setPhotoIndex(0);
                  setView('profile');
                }}
              >
                <Image source={item.photos[0]} style={styles.listCardImg} resizeMode="cover" />
                <View style={styles.listCardBody}>
                  <Text style={styles.name}>
                    {item.name}, {item.age}
                  </Text>
                  <Text style={styles.locationText}>{item.location}</Text>
                  <Text style={styles.bioText}>{item.aboutMe}</Text>
                  <View style={styles.viewBtn}>
                    <Text style={styles.viewBtnText}>View profile →</Text>
                  </View>
                </View>
              </Pressable>
            ))}
          </ScrollView>
        </>
      ) : (
        <>
          {/* Compact Top App Bar: Back Arrow, Match Maker Serif Title, Three-Dot Menu */}
          <View style={styles.appBar}>
            <Pressable
              style={styles.iconBtn}
              onPress={() => setView('list')}
              accessibilityLabel="Back to matches"
            >
              <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={MM.ink} strokeWidth={2}>
                <Path d="M19 12H5M11 18l-6-6 6-6" strokeLinecap="round" strokeLinejoin="round" />
              </Svg>
            </Pressable>

            <Text style={styles.appBarTitle}>Match Maker</Text>

            <Pressable
              style={styles.iconBtn}
              onPress={() => setMenuOpen(true)}
              accessibilityLabel="Profile options"
            >
              <Svg width={22} height={22} viewBox="0 0 24 24" fill={MM.ink}>
                <Circle cx={5} cy={12} r={1.8} />
                <Circle cx={12} cy={12} r={1.8} />
                <Circle cx={19} cy={12} r={1.8} />
              </Svg>
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.scrollBody} showsVerticalScrollIndicator={false}>
            {/* Rounded Portrait Photo Gallery Card with 1 / 3 Indicator */}
            <View style={[styles.photoCard, { width: cardWidth, height: heroHeight }]}>
              <ScrollView
                ref={pagerRef}
                horizontal
                pagingEnabled
                showsHorizontalScrollIndicator={false}
                onMomentumScrollEnd={(e) => {
                  const idx = Math.round(e.nativeEvent.contentOffset.x / Math.max(1, cardWidth));
                  setPhotoIndex(Math.max(0, Math.min(profile.photos.length - 1, idx)));
                }}
              >
                {profile.photos.map((src, idx) => (
                  <Pressable key={idx} onPress={advancePhoto} style={{ width: cardWidth, height: heroHeight }}>
                    <Image source={src} style={{ width: cardWidth, height: heroHeight }} resizeMode="cover" />
                  </Pressable>
                ))}
              </ScrollView>
              <View style={styles.counterBadge}>
                <Text style={styles.counterText}>
                  {photoIndex + 1} / {profile.photos.length}
                </Text>
              </View>
            </View>

            {/* Name, Location, and Soft Sage Age Verified Badge */}
            <Text style={styles.name}>
              {profile.name}, {profile.age}
            </Text>

            <View style={styles.metaRow}>
              <View style={styles.locationWrap}>
                <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={MM.muted} strokeWidth={1.8}>
                  <Path d="M12 21s-7-6.2-7-11.5a7 7 0 1114 0C19 14.8 12 21 12 21z" />
                  <Circle cx={12} cy={9.5} r={2.5} />
                </Svg>
                <Text style={styles.locationText}>{profile.location}</Text>
              </View>

              <View style={styles.metaDivider} />

              {profile.ageVerified && (
                <View style={styles.verifiedBadge}>
                  <Svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke={MM.sageInk} strokeWidth={2}>
                    <Circle cx={12} cy={12} r={9.5} />
                    <Path d="M8.5 12.2l2.4 2.4 4.8-5" strokeLinecap="round" strokeLinejoin="round" />
                  </Svg>
                  <Text style={styles.verifiedText}>Age verified</Text>
                </View>
              )}
            </View>

            <View style={styles.divider} />

            {/* About Me */}
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>About me</Text>
              <Text style={styles.bioText}>{profile.aboutMe}</Text>
            </View>

            <View style={styles.divider} />

            {/* At a Glance */}
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>At a glance</Text>
              <View style={styles.glanceGrid}>
                <View style={styles.glanceCol}>
                  <Text style={styles.glanceLabel}>Work</Text>
                  <Text style={styles.glanceValue}>{profile.work}</Text>
                </View>
                <View style={[styles.glanceCol, styles.glanceColBorder]}>
                  <Text style={styles.glanceLabel}>Education</Text>
                  <Text style={styles.glanceValue}>{profile.education}</Text>
                </View>
                <View style={[styles.glanceCol, styles.glanceColBorder]}>
                  <Text style={styles.glanceLabel}>Languages</Text>
                  <Text style={styles.glanceValue}>{profile.languages}</Text>
                </View>
              </View>
            </View>

            <View style={styles.divider} />

            {/* Looking For */}
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Looking for</Text>
              <Text style={styles.bioText}>{profile.lookingFor}</Text>
            </View>

            {notice ? (
              <View style={styles.noticeBox}>
                <Text style={styles.noticeText}>{notice}</Text>
              </View>
            ) : null}
          </ScrollView>

          {/* Sticky Bottom Action Bar matching Mobile Mockup */}
          <View style={styles.bottomDock}>
            <View style={styles.privacyRow}>
              <Svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke={MM.muted} strokeWidth={1.8}>
                <Rect x={4} y={11} width={16} height={10} rx={2} />
                <Path d="M8 11V7a4 4 0 018 0v4" />
              </Svg>
              <Text style={styles.privacyText}>
                Chat opens when interest is mutual. You decide what to share.
              </Text>
            </View>

            <View style={styles.actionRow}>
              <Pressable
                style={[styles.saveBtn, saved && styles.saveBtnActive]}
                onPress={() => {
                  const next = !saved;
                  setSavedById((prev) => ({ ...prev, [profile.id]: next }));
                  setNotice(next ? `${profile.name} saved to your short list.` : null);
                }}
              >
                <Svg
                  width={18}
                  height={18}
                  viewBox="0 0 24 24"
                  fill={saved ? MM.ink : 'none'}
                  stroke={MM.ink}
                  strokeWidth={1.9}
                >
                  <Path d="M6 4.5A1.5 1.5 0 017.5 3h9A1.5 1.5 0 0118 4.5v16.2l-6-4-6 4V4.5z" strokeLinejoin="round" />
                </Svg>
                <Text style={styles.actionText}>{saved ? 'Saved' : 'Save'}</Text>
              </Pressable>

              <Pressable
                style={[styles.interestBtn, expressed && styles.interestBtnActive]}
                onPress={() => {
                  const next = !expressed;
                  setExpressedById((prev) => ({ ...prev, [profile.id]: next }));
                  setNotice(
                    next
                      ? `Interest expressed to ${profile.name}. Chat opens when interest is mutual.`
                      : null,
                  );
                }}
              >
                <Svg
                  width={19}
                  height={19}
                  viewBox="0 0 24 24"
                  fill={expressed ? MM.ink : 'none'}
                  stroke={MM.ink}
                  strokeWidth={1.9}
                >
                  <Path
                    d="M12 20.5s-7.5-4.7-9.4-9.2C1.2 8 3.2 4.5 6.8 4.5c2 0 3.7 1.1 4.7 2.6h1c1-1.5 2.7-2.6 4.7-2.6 3.6 0 5.6 3.5 4.2 6.8-1.9 4.5-9.4 9.2-9.4 9.2z"
                    strokeLinejoin="round"
                  />
                </Svg>
                <Text style={styles.actionText}>
                  {expressed ? 'Interest expressed' : 'Express interest'}
                </Text>
              </Pressable>
            </View>
          </View>
        </>
      )}

      {/* Three-Dot Options Menu */}
      <Modal visible={menuOpen} transparent animationType="fade" onRequestClose={() => setMenuOpen(false)}>
        <Pressable style={styles.menuBackdrop} onPress={() => setMenuOpen(false)}>
          <Pressable style={styles.menuCard} onPress={(e) => e.stopPropagation()}>
            <Pressable
              style={styles.menuItem}
              onPress={() => {
                setMenuOpen(false);
                setView('list');
              }}
            >
              <Text style={styles.menuItemText}>Browse matches &amp; navigation</Text>
            </Pressable>
            <Pressable
              style={styles.menuItem}
              onPress={() => {
                setMenuOpen(false);
                setNotice('Contact details stay hidden until interest is mutual.');
              }}
            >
              <Text style={styles.menuItemText}>Privacy controls</Text>
            </Pressable>
            <Pressable
              style={styles.menuItem}
              onPress={() => {
                setMenuOpen(false);
                setNotice('Profile concern recorded for family review.');
              }}
            >
              <Text style={styles.menuItemText}>Report concern</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: MM.bg,
  },
  appBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: MM.bg,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    justifyContent: 'center',
    alignItems: 'center',
  },
  appBarTitle: {
    fontFamily: 'serif',
    fontSize: 21,
    fontWeight: '700',
    color: MM.ink,
    letterSpacing: -0.3,
  },
  scrollBody: {
    paddingHorizontal: 16,
    paddingBottom: 20,
    gap: 12,
  },
  photoCard: {
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: MM.border,
    backgroundColor: '#EFE7D6',
    position: 'relative',
  },
  counterBadge: {
    position: 'absolute',
    right: 12,
    bottom: 12,
    backgroundColor: 'rgba(17, 26, 42, 0.72)',
    borderRadius: 99,
    paddingHorizontal: 11,
    paddingVertical: 4,
  },
  counterText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '700',
  },
  name: {
    fontFamily: 'serif',
    fontSize: 30,
    fontWeight: '700',
    color: MM.ink,
    letterSpacing: -0.4,
    marginTop: 2,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
  },
  locationWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  locationText: {
    color: MM.muted,
    fontSize: 14.5,
  },
  metaDivider: {
    width: 1,
    height: 16,
    backgroundColor: '#D9D0BF',
  },
  verifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: MM.sageBg,
    borderWidth: 1,
    borderColor: MM.sageBorder,
    borderRadius: 99,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  verifiedText: {
    color: MM.sageInk,
    fontSize: 12.5,
    fontWeight: '700',
  },
  divider: {
    height: 1,
    backgroundColor: MM.divider,
    marginVertical: 2,
  },
  section: {
    gap: 6,
  },
  sectionTitle: {
    fontFamily: 'serif',
    fontSize: 21,
    fontWeight: '700',
    color: MM.ink,
  },
  bioText: {
    fontSize: 15,
    lineHeight: 22,
    color: '#1F2937',
  },
  glanceGrid: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  glanceCol: {
    flex: 1,
    paddingRight: 8,
    gap: 3,
  },
  glanceColBorder: {
    paddingLeft: 10,
    borderLeftWidth: 1,
    borderLeftColor: MM.divider,
  },
  glanceLabel: {
    fontSize: 12.5,
    color: MM.muted,
  },
  glanceValue: {
    fontSize: 14.5,
    fontWeight: '700',
    color: MM.ink,
  },
  noticeBox: {
    backgroundColor: '#FFF5CC',
    borderWidth: 1,
    borderColor: '#F2CD4D',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  noticeText: {
    color: '#4D3500',
    fontSize: 13,
    fontWeight: '600',
  },
  bottomDock: {
    backgroundColor: MM.surface,
    borderTopWidth: 1,
    borderColor: MM.border,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 14,
    gap: 10,
  },
  privacyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  privacyText: {
    flex: 1,
    color: MM.muted,
    fontSize: 12.5,
    lineHeight: 17,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  saveBtn: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#D5CBB8',
    backgroundColor: MM.surface,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  saveBtnActive: {
    backgroundColor: '#F3EBDD',
    borderColor: MM.ink,
  },
  interestBtn: {
    flex: 1.65,
    height: 48,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#EDC000',
    backgroundColor: MM.gold,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  interestBtnActive: {
    backgroundColor: '#FFF1B8',
    borderColor: '#D49A00',
  },
  actionText: {
    color: MM.ink,
    fontSize: 15.5,
    fontWeight: '700',
  },
  listContent: {
    padding: 16,
    gap: 12,
  },
  sectionSubheading: {
    color: MM.muted,
    fontSize: 13,
    fontWeight: '700',
  },
  listCard: {
    backgroundColor: MM.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: MM.border,
    overflow: 'hidden',
  },
  listCardImg: {
    width: '100%',
    height: 240,
  },
  listCardBody: {
    padding: 16,
    gap: 8,
  },
  viewBtn: {
    alignSelf: 'flex-start',
    backgroundColor: MM.gold,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 9,
    marginTop: 4,
  },
  viewBtnText: {
    color: MM.ink,
    fontSize: 14,
    fontWeight: '800',
  },
  menuBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(17, 26, 42, 0.25)',
    alignItems: 'flex-end',
    paddingTop: 58,
    paddingRight: 16,
  },
  menuCard: {
    width: 230,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: MM.border,
    padding: 6,
    elevation: 10,
  },
  menuItem: {
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 9,
  },
  menuItemText: {
    color: MM.ink,
    fontSize: 14,
    fontWeight: '600',
  },
});
