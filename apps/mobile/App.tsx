import { StatusBar } from 'expo-status-bar';
import { Image, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';

const logo = require('./assets/vanshavali-logo.gif');

const featureCards = [
  ['⌘', 'Build your family tree', 'Capture generations, relationships, and family stories.'],
  ['✦', 'Stay connected', 'Share updates, memories, and milestones privately.'],
  ['∞', 'Connect safely', 'Adults can opt in to a consent-first Match experience.'],
];

export default function App() {
  const showMessage = (action: string) => {
    console.log(`Vanshavali action: ${action}`);
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <View style={styles.brand}>
            <Image source={logo} style={styles.logo} accessibilityLabel="Vanshavali logo" />
            <Text style={styles.brandName}>Vanshavali</Text>
          </View>
          <Pressable style={styles.menu} accessibilityRole="button" accessibilityLabel="Open menu" onPress={() => showMessage('menu')}>
            <View /><View /><View />
          </Pressable>
        </View>

        <View style={styles.hero}>
          <Text style={styles.eyebrow}>YOUR HERITAGE, YOUR STORY</Text>
          <Text style={styles.title}>Every branch{`\n`}has a story.</Text>
          <Text style={styles.description}>Preserve your family roots and create trusted connections with the people who truly belong.</Text>
          <View style={styles.treeCard}>
            <View style={styles.sun} />
            <Image source={logo} style={styles.treeLogo} accessibilityLabel="Family tree illustration" />
            <View style={[styles.profile, styles.profileTop]}><Text>RG</Text></View>
            <View style={[styles.profile, styles.profileLeft]}><Text>AR</Text></View>
            <View style={[styles.profile, styles.profileRight]}><Text>MS</Text></View>
            <View style={[styles.profile, styles.profileBottom]}><Text>DK</Text></View>
            <Text style={styles.treeCaption}>Built together, generation by generation</Text>
          </View>
          <Pressable style={styles.primaryButton} accessibilityRole="button" onPress={() => showMessage('create family space')}>
            <Text style={styles.primaryButtonText}>Create your family space</Text><Text style={styles.arrow}>→</Text>
          </Pressable>
          <Pressable style={styles.secondaryButton} accessibilityRole="button" onPress={() => showMessage('explore safely')}>
            <Text style={styles.secondaryButtonText}>Explore safely</Text><Text style={styles.arrow}>→</Text>
          </Pressable>
        </View>

        <View style={styles.trustCard}>
          <Text style={styles.trustItem}>▣  Private by default</Text>
          <Text style={styles.trustItem}>♧  Invite only</Text>
          <Text style={styles.trustItem}>✓  Your data, your control</Text>
        </View>

        <View style={styles.features}>
          {featureCards.map(([icon, title, body]) => (
            <View key={title} style={styles.feature}>
              <Text style={styles.featureIcon}>{icon}</Text>
              <Text style={styles.featureTitle}>{title}</Text>
              <Text style={styles.featureBody}>{body}</Text>
            </View>
          ))}
        </View>

        <View style={styles.bottomCard}>
          <Text style={styles.bottomEyebrow}>START WITH YOUR ROOTS</Text>
          <Text style={styles.bottomTitle}>Bring your family together in one private space.</Text>
          <Pressable style={styles.bottomButton} onPress={() => showMessage('begin tree')}><Text style={styles.bottomButtonText}>Begin your tree  →</Text></Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#FFF9EF' }, scroll: { paddingBottom: 34 },
  header: { height: 72, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderColor: '#EEE3D0' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 9 }, logo: { width: 46, height: 46, resizeMode: 'contain' }, brandName: { color: '#14223D', fontFamily: 'serif', fontSize: 23, fontWeight: '700' },
  menu: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center', gap: 5 },
  hero: { padding: 24, paddingTop: 39 }, eyebrow: { color: '#9D6800', fontSize: 11, fontWeight: '800', letterSpacing: 1.7, marginBottom: 14 },
  title: { color: '#14223D', fontFamily: 'serif', fontSize: 49, fontWeight: '700', lineHeight: 49, letterSpacing: -2.4 }, description: { color: '#4B5566', fontSize: 17, lineHeight: 26, marginTop: 21, marginBottom: 22 },
  treeCard: { height: 285, borderRadius: 28, backgroundColor: '#FFF2BF', overflow: 'hidden', justifyContent: 'center', alignItems: 'center', marginBottom: 22 }, sun: { position: 'absolute', top: 14, width: 205, height: 205, borderRadius: 110, backgroundColor: '#FFE89B' },
  treeLogo: { width: 220, height: 220, resizeMode: 'contain', zIndex: 1 }, profile: { position: 'absolute', zIndex: 2, width: 54, height: 54, borderRadius: 27, justifyContent: 'center', alignItems: 'center', borderWidth: 3, borderColor: '#FFF9EF', backgroundColor: '#F5C518', shadowColor: '#14223D', shadowOpacity: .18, shadowRadius: 7, elevation: 4 },
  profileTop: { top: 32, left: 122 }, profileLeft: { top: 120, left: 45, backgroundColor: '#9CCFC3' }, profileRight: { top: 120, right: 45, backgroundColor: '#F5B2BD' }, profileBottom: { bottom: 24, left: 115, backgroundColor: '#B7C7E4' }, treeCaption: { position: 'absolute', bottom: 12, color: '#665720', fontSize: 11, fontWeight: '700' },
  primaryButton: { minHeight: 54, borderRadius: 28, backgroundColor: '#F5C518', paddingHorizontal: 22, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }, primaryButtonText: { color: '#14223D', fontSize: 16, fontWeight: '800' }, arrow: { color: '#14223D', fontSize: 21, fontWeight: '700' },
  secondaryButton: { minHeight: 54, borderRadius: 28, borderColor: '#14223D', borderWidth: 1.2, paddingHorizontal: 22, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, secondaryButtonText: { color: '#14223D', fontSize: 16, fontWeight: '800' },
  trustCard: { marginHorizontal: 24, padding: 18, gap: 11, borderRadius: 20, backgroundColor: '#FFF0BE' }, trustItem: { color: '#14223D', fontSize: 14, fontWeight: '700' },
  features: { margin: 24, gap: 13 }, feature: { padding: 22, borderRadius: 21, borderWidth: 1, borderColor: '#EEE3D0', backgroundColor: '#FFFFFF' }, featureIcon: { alignSelf: 'flex-start', width: 42, height: 42, paddingTop: 7, textAlign: 'center', borderRadius: 13, overflow: 'hidden', backgroundColor: '#FFF0BE', color: '#9D6800', fontSize: 22 }, featureTitle: { color: '#14223D', fontFamily: 'serif', fontSize: 22, fontWeight: '700', marginTop: 15 }, featureBody: { color: '#596274', fontSize: 14, lineHeight: 21, marginTop: 6 },
  bottomCard: { margin: 24, marginTop: 6, padding: 27, borderRadius: 26, backgroundColor: '#14223D' }, bottomEyebrow: { color: '#F5C518', letterSpacing: 1.4, fontSize: 10, fontWeight: '800' }, bottomTitle: { color: '#FFF9EF', fontFamily: 'serif', fontSize: 29, lineHeight: 33, fontWeight: '700', marginTop: 12 }, bottomButton: { marginTop: 22, paddingVertical: 14, paddingHorizontal: 17, alignSelf: 'flex-start', borderRadius: 99, backgroundColor: '#F5C518' }, bottomButtonText: { color: '#14223D', fontWeight: '800' },
});
