import { IconLabel } from '../../components/AppIcon';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { router } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MobileCornerAccountMenu } from '../../components/MobileCornerAccountMenu';
import { AppMenuButton } from '../../context/AppMenuContext';
import { useAuth } from '../../context/AuthContext';
import { useAppUpdates } from '../../context/UpdateContext';
import { LANGUAGE_OPTIONS, useLanguage } from '../../i18n/translations';
import {
  changePassword,
  claimProfileInvite,
  deactivateAccount,
  deleteProfilePhoto,
  getProfile,
  updateProfile,
  uploadProfilePhotoFile,
} from '../../services/apiClient';
import { COLORS } from '../../theme/tokens';
import type { UserProfile } from '../../types/models';

export default function ProfileTabScreen() {
  const { signOut } = useAuth();
  const { lang, setLang, t } = useLanguage();
  const {
    autoUpdateEnabled,
    setAutoUpdateEnabled,
    checking,
    applying,
    outcome,
    installedInfo,
    checkNow,
    installNow,
  } = useAppUpdates();

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [city, setCity] = useState('');
  const [occupation, setOccupation] = useState('');
  const [phone, setPhone] = useState('');
  const [bio, setBio] = useState('');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [saving, setSaving] = useState(false);

  const [currPw, setCurrPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [claimCode, setClaimCode] = useState('');
  const [deactivatePw, setDeactivatePw] = useState('');
  const [confirmDeactivate, setConfirmDeactivate] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const p = await getProfile();
      setProfile(p);
      setFullName(p.fullName);
      setEmail(p.email);
      setCity(p.city ?? '');
      setOccupation(p.occupation ?? '');
      setPhone(p.phone ?? '');
      setBio(p.bio ?? '');
      if (p.places[0]) {
        setLat(String(p.places[0].latitude));
        setLng(String(p.places[0].longitude));
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleSaveDetails() {
    if (!profile) return;
    setSaving(true);
    try {
      const places =
        lat.trim() && lng.trim()
          ? [{ placeLabel: 'Current Home', latitude: Number(lat), longitude: Number(lng), notes: null }]
          : profile.places.map((p) => ({
              placeLabel: p.placeLabel,
              latitude: p.latitude,
              longitude: p.longitude,
              notes: p.notes,
            }));

      const updated = await updateProfile({
        fullName: fullName.trim(),
        email: email.trim(),
        nickname: profile.nickname,
        city: city.trim() || null,
        bio: bio.trim() || null,
        gender: profile.gender,
        dob: profile.dob,
        bloodGroup: profile.bloodGroup,
        occupation: occupation.trim() || null,
        birthplace: profile.birthplace,
        phone: phone.trim() || null,
        notes: profile.notes,
        places,
      });
      setProfile(updated);
      Alert.alert('Saved', 'Your profile and linked family details have been updated.');
    } catch (err) {
      Alert.alert('Save failed', err instanceof Error ? err.message : 'Check your input fields.');
    } finally {
      setSaving(false);
    }
  }

  async function handleCaptureGps() {
    const perm = await Location.requestForegroundPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Location permission required', 'Enable location permission to record GPS.');
      return;
    }
    const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    setLat(pos.coords.latitude.toFixed(6));
    setLng(pos.coords.longitude.toFixed(6));
  }

  async function handleChangePhoto() {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission needed', 'Allow photo library access to set your profile photo.');
      return;
    }
    const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
    if (picked.canceled || !picked.assets[0]) return;
    const asset = picked.assets[0];
    try {
      await uploadProfilePhotoFile(asset.uri, asset.fileName || 'avatar.jpg', asset.mimeType || 'image/jpeg');
      Alert.alert('Photo updated', 'Your profile photo was saved.');
      await load();
    } catch (err) {
      Alert.alert('Photo error', err instanceof Error ? err.message : 'Could not upload photo.');
    }
  }

  async function handleChangePassword() {
    if (newPw.length < 12) {
      Alert.alert('Invalid password', 'New password must be at least 12 characters.');
      return;
    }
    if (newPw !== confirmPw) {
      Alert.alert('Mismatch', 'New password and confirmation must match.');
      return;
    }
    try {
      const res = await changePassword(currPw, newPw, confirmPw);
      setCurrPw('');
      setNewPw('');
      setConfirmPw('');
      Alert.alert('Password updated', res.message || 'Your password was updated.');
    } catch (err) {
      Alert.alert('Failed', err instanceof Error ? err.message : 'Could not update password.');
    }
  }

  async function handleClaim() {
    const code = claimCode.trim().toUpperCase();
    if (code.length < 4) {
      Alert.alert('Invalid ReferNo', 'Enter a valid invitation ReferNo.');
      return;
    }
    try {
      const next = await claimProfileInvite(code);
      setProfile(next);
      setClaimCode('');
      Alert.alert('Linked!', `Your account is now linked to ${next.linkedTreeName || 'your family tree'}.`);
    } catch (err) {
      Alert.alert('Claim failed', err instanceof Error ? err.message : 'Could not claim ReferNo.');
    }
  }

  async function handleDeactivate() {
    if (!confirmDeactivate || !deactivatePw) {
      Alert.alert('Confirmation required', 'Enter your current password and check confirmation first.');
      return;
    }
    try {
      await deactivateAccount(deactivatePw);
      await signOut();
      router.replace('/(auth)/login');
    } catch (err) {
      Alert.alert('Failed', err instanceof Error ? err.message : 'Could not deactivate account.');
    }
  }

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator size="large" color={COLORS.navy} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.topbar}>
        <AppMenuButton />
        <Text style={styles.topbarTitle}>{t('profile')}</Text>
        <MobileCornerAccountMenu />
      </View>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">

        {/* Language Picker */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Language / भाषा / भाषा</Text>
          <View style={styles.langRow}>
            {LANGUAGE_OPTIONS.map((opt) => (
              <Pressable
                key={opt.code}
                style={[styles.chip, lang === opt.code && styles.chipActive]}
                onPress={() => setLang(opt.code)}
              >
                <Text style={[styles.chipText, lang === opt.code && styles.chipTextActive]}>{opt.label}</Text>
              </Pressable>
            ))}
          </View>
        </View>

        {/* Personal Details */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Personal &amp; Family Details</Text>
          <View style={{ flexDirection: 'row', gap: 10, marginBottom: 10 }}>
            <Pressable style={styles.darkBtn} onPress={() => void handleChangePhoto()}>
              <IconLabel icon="camera" size={17} textStyle={styles.darkBtnText}>Upload Photo</IconLabel>
            </Pressable>
            {profile?.hasPhoto && (
              <Pressable style={styles.outlineBtn} onPress={() => void deleteProfilePhoto().then(load)}>
                <Text style={styles.outlineText}>Remove Photo</Text>
              </Pressable>
            )}
          </View>
          <TextInput style={styles.input} value={fullName} onChangeText={setFullName} placeholder="Full Name" />
          <TextInput style={styles.input} value={email} onChangeText={setEmail} placeholder="Email" autoCapitalize="none" />
          <TextInput style={styles.input} value={phone} onChangeText={setPhone} placeholder="Phone" keyboardType="phone-pad" />
          <TextInput style={styles.input} value={occupation} onChangeText={setOccupation} placeholder="Occupation" />
          <TextInput style={styles.input} value={city} onChangeText={setCity} placeholder="City" />
          <TextInput style={styles.input} value={bio} onChangeText={setBio} placeholder="About you" multiline />

          {profile?.linkedMemberId && (
            <>
              <View style={styles.rowBetween}>
                <Text style={styles.subLabel}>Saved GPS Location</Text>
                <Pressable onPress={() => void handleCaptureGps()}>
                  <IconLabel icon="pin" size={16} textStyle={styles.linkText}>Use GPS</IconLabel>
                </Pressable>
              </View>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TextInput style={[styles.input, { flex: 1 }]} value={lat} onChangeText={setLat} placeholder="Lat" keyboardType="numeric" />
                <TextInput style={[styles.input, { flex: 1 }]} value={lng} onChangeText={setLng} placeholder="Lng" keyboardType="numeric" />
              </View>
            </>
          )}

          <Pressable style={styles.goldBtn} onPress={() => void handleSaveDetails()} disabled={saving}>
            <Text style={styles.goldBtnText}>{saving ? 'Saving…' : 'Save Details'}</Text>
          </Pressable>
        </View>

        {/* Post-signup Claim Invite */}
        {!profile?.linkedMemberId && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>{t('claimTitle')}</Text>
            <Text style={styles.muted}>{t('claimDesc')}</Text>
            <TextInput
              style={styles.input}
              autoCapitalize="characters"
              placeholder="e.g., VSH-4005-8F2K"
              value={claimCode}
              onChangeText={(v) => setClaimCode(v.toUpperCase())}
            />
            <Pressable style={styles.goldBtn} onPress={() => void handleClaim()}>
              <Text style={styles.goldBtnText}>Link Tree Profile</Text>
            </Pressable>
          </View>
        )}

        {/* Security / Change Password */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Security · Change Password</Text>
          <TextInput style={styles.input} secureTextEntry value={currPw} onChangeText={setCurrPw} placeholder="Current password" />
          <TextInput style={styles.input} secureTextEntry value={newPw} onChangeText={setNewPw} placeholder="New password (12+ chars)" />
          <TextInput style={styles.input} secureTextEntry value={confirmPw} onChangeText={setConfirmPw} placeholder="Confirm new password" />
          <Pressable style={styles.darkBtn} onPress={() => void handleChangePassword()}>
            <Text style={styles.darkBtnText}>Update Password</Text>
          </Pressable>
        </View>

        {/* Versioning & Auto-Update Manager */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>{t('updatesTitle')}</Text>
          <Text style={styles.muted}>Server: {installedInfo.serverUrl}</Text>
          <Text style={styles.muted}>
            Installed: v{installedInfo.appVersion} (Build {installedInfo.buildNumber} · Runtime {installedInfo.runtimeVersion})
          </Text>
          {installedInfo.updateId && <Text style={styles.muted}>Active OTA ID: {installedInfo.updateId.slice(0, 12)}…</Text>}
          {outcome?.serverStatus && (
            <Text style={styles.muted}>
              Server Latest: v{outcome.serverStatus.latestVersion} · {outcome.serverStatus.releaseNotes}
            </Text>
          )}
          <View style={styles.rowBetween}>
            <Text style={styles.subLabel}>Auto-fetch new versions from server</Text>
            <Switch value={autoUpdateEnabled} onValueChange={(v) => void setAutoUpdateEnabled(v)} />
          </View>
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
            <Pressable style={styles.darkBtn} onPress={() => void checkNow()} disabled={checking}>
              <Text style={styles.darkBtnText}>{checking ? 'Checking…' : t('checkUpdates')}</Text>
            </Pressable>
            {(outcome?.otaReadyToReload || outcome?.otaIsAvailable || outcome?.serverStatus?.nativeUpdateAvailable) && (
              <Pressable style={styles.goldBtn} onPress={() => void installNow()} disabled={applying}>
                <Text style={styles.goldBtnText}>{applying ? 'Updating…' : t('installUpdate')}</Text>
              </Pressable>
            )}
          </View>
          {outcome?.statusMessage && <Text style={styles.statusNote}>{outcome.statusMessage}</Text>}
        </View>

        {/* Sign out & Self-Deactivation */}
        <Pressable
          style={styles.signOutBtn}
          onPress={() => void signOut().then(() => router.replace('/(auth)/login'))}
        >
          <Text style={styles.signOutText}>{t('signOut')}</Text>
        </Pressable>

        <View style={[styles.card, { borderColor: '#FECACA' }]}>
          <Text style={[styles.cardTitle, { color: COLORS.danger }]}>{t('deactivateTitle')}</Text>
          <Text style={styles.muted}>{t('deactivateDesc')}</Text>
          <TextInput style={styles.input} secureTextEntry value={deactivatePw} onChangeText={setDeactivatePw} placeholder="Current password" />
          <View style={styles.rowBetween}>
            <Text style={{ fontSize: 12.5, color: COLORS.navy, flex: 1 }}>Confirm permanent sign-out &amp; deactivation</Text>
            <Switch value={confirmDeactivate} onValueChange={setConfirmDeactivate} />
          </View>
          <Pressable style={styles.dangerBtn} onPress={() => void handleDeactivate()}>
            <Text style={styles.dangerBtnText}>Deactivate Account</Text>
          </Pressable>
        </View>
      </ScrollView>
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
  topbarTitle: { flex: 1, color: COLORS.navy, fontFamily: 'serif', fontSize: 19, fontWeight: '700' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: COLORS.bgCream },
  scroll: { padding: 18, gap: 14, paddingBottom: 40 },
  heading: { color: COLORS.navy, fontFamily: 'serif', fontSize: 26, fontWeight: '700' },
  card: { backgroundColor: '#fff', borderRadius: 18, padding: 16, borderWidth: 1, borderColor: COLORS.border, gap: 8 },
  cardTitle: { color: COLORS.navy, fontSize: 16, fontWeight: '800' },
  subLabel: { color: COLORS.navy, fontSize: 13, fontWeight: '700' },
  muted: { color: COLORS.textMuted, fontSize: 12.5 },
  statusNote: { color: COLORS.goldDark, fontSize: 12.5, fontWeight: '700', marginTop: 4 },
  langRow: { flexDirection: 'row', gap: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 99, borderWidth: 1, borderColor: COLORS.border, backgroundColor: '#fff' },
  chipActive: { backgroundColor: COLORS.navy, borderColor: COLORS.navy },
  chipText: { fontSize: 12.5, fontWeight: '700', color: COLORS.navy },
  chipTextActive: { color: COLORS.gold },
  input: { borderWidth: 1, borderColor: '#D6CBB8', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 14, color: COLORS.navy, backgroundColor: '#FFFDF8' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginVertical: 4 },
  linkText: { color: COLORS.goldDark, fontWeight: '800', fontSize: 13 },
  goldBtn: { backgroundColor: COLORS.gold, borderRadius: 999, paddingVertical: 12, paddingHorizontal: 18, alignItems: 'center' },
  goldBtnText: { color: COLORS.navy, fontWeight: '800', fontSize: 14 },
  darkBtn: { backgroundColor: COLORS.navy, borderRadius: 999, paddingVertical: 11, paddingHorizontal: 16, alignItems: 'center' },
  darkBtnText: { color: COLORS.gold, fontWeight: '800', fontSize: 13 },
  outlineBtn: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 999, paddingVertical: 10, paddingHorizontal: 14 },
  outlineText: { color: COLORS.navy, fontWeight: '700', fontSize: 13 },
  signOutBtn: { backgroundColor: COLORS.navy, borderRadius: 999, paddingVertical: 14, alignItems: 'center' },
  signOutText: { color: '#fff', fontWeight: '800', fontSize: 15 },
  dangerBtn: { backgroundColor: COLORS.danger, borderRadius: 999, paddingVertical: 12, alignItems: 'center', marginTop: 4 },
  dangerBtnText: { color: '#fff', fontWeight: '800', fontSize: 14 },
});
