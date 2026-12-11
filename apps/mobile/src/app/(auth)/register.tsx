import { IconLabel } from '../../components/AppIcon';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { lookupInviteByCode, registerAccount } from '../../services/apiClient';
import { COLORS } from '../../theme/tokens';

export default function RegisterScreen() {
  const params = useLocalSearchParams<{ referno?: string; email?: string }>();
  const { width } = useWindowDimensions();

  const [referNo, setReferNo] = useState(typeof params.referno === 'string' ? params.referno.toUpperCase() : '');
  const [inviteLoaded, setInviteLoaded] = useState<{ memberName: string; treeName: string; status: string } | null>(null);
  const [inviteNote, setInviteNote] = useState<string | null>(null);

  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState(typeof params.email === 'string' ? params.email : '');
  const [mobile, setMobile] = useState('');
  const [gender, setGender] = useState<'male' | 'female' | 'other'>('male');
  const [dob, setDob] = useState('');
  const [city, setCity] = useState('');
  const [occupation, setOccupation] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [loadingRefer, setLoadingRefer] = useState(false);
  const [receipt, setReceipt] = useState<{ username: string; email: string; referNo?: string } | null>(null);

  async function handleLoadRefer(rawCode = referNo) {
    const code = rawCode.trim().toUpperCase();
    if (code.length < 4) return;
    setLoadingRefer(true);
    setInviteNote(null);
    try {
      const inv = await lookupInviteByCode(code);
      setInviteLoaded({ memberName: inv.memberName, treeName: inv.treeName, status: inv.status });
      if (inv.memberName && !fullName.trim()) setFullName(inv.memberName);
      if (inv.email && !email.trim()) setEmail(inv.email);
      if (inv.gender === 'female' || inv.gender === 'male' || inv.gender === 'other') setGender(inv.gender);
      if (inv.dob) setDob(inv.dob);
      if (inv.city) setCity(inv.city);
      if (inv.occupation) setOccupation(inv.occupation);
      setInviteNote(`Invite found for ${inv.memberName} (${inv.treeName}) · ${inv.status}`);
    } catch (err) {
      setInviteLoaded(null);
      setInviteNote(err instanceof Error ? err.message : 'ReferNo could not be verified.');
    } finally {
      setLoadingRefer(false);
    }
  }

  useEffect(() => {
    if (typeof params.referno === 'string' && params.referno.trim().length >= 4) {
      void handleLoadRefer(params.referno);
    }
  }, [params.referno]);

  async function handleSubmit() {
    setErrorMsg(null);
    const resolvedUsername = (username.trim() || email.split('@')[0] || fullName.replace(/[^a-zA-Z0-9]/g, '').toLowerCase()).trim();

    if (fullName.trim().length < 2) {
      setErrorMsg('Enter your full name.');
      return;
    }
    if (resolvedUsername.length < 3 || !/^[a-zA-Z0-9_.-]+$/.test(resolvedUsername)) {
      setErrorMsg('Username must be at least 3 characters (letters, numbers, _, ., -).');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setErrorMsg('Enter a valid email address.');
      return;
    }
    if (password.length < 12) {
      setErrorMsg('Use at least 12 characters for your account password.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Passwords must match.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await registerAccount({
        username: resolvedUsername,
        email: email.trim(),
        fullName: fullName.trim(),
        password,
        phone: mobile.trim() || null,
        referNo: referNo.trim() || null,
        gender: inviteLoaded ? gender : null,
        dob: inviteLoaded && dob.trim() ? dob.trim() : null,
        city: inviteLoaded && city.trim() ? city.trim() : null,
        occupation: inviteLoaded && occupation.trim() ? occupation.trim() : null,
      });
      setReceipt({
        username: res.username || resolvedUsername,
        email: email.trim(),
        referNo: res.invitation?.referNo || referNo.trim() || undefined,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Registration failed. Please check your details.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={[styles.card, width >= 600 && { maxWidth: 520, alignSelf: 'center', width: '100%' }]}>
            <Pressable onPress={() => router.back()} style={{ marginBottom: 10 }}>
              <IconLabel icon="arrowLeft" size={16} textStyle={styles.backText}>Back</IconLabel>
            </Pressable>

            <Text style={styles.title}>Create account</Text>
            <Text style={styles.subtitle}>Join your family lineage with a ReferNo or start your own tree.</Text>

            {receipt ? (
              <View style={styles.receiptBox}>
                <Text style={styles.receiptTitle}>Account Created</Text>
                <Text style={styles.receiptText}>Username: {receipt.username}</Text>
                <Text style={styles.receiptText}>Email: {receipt.email}</Text>
                {receipt.referNo && <Text style={styles.receiptText}>ReferNo: {receipt.referNo}</Text>}
                <View style={styles.receiptActions}>
                  <Pressable
                    style={styles.submitBtn}
                    onPress={() => router.replace('/(auth)/login')}
                  >
                    <Text style={styles.submitBtnText}>Go to Sign In</Text>
                  </Pressable>
                  <Pressable
                    style={styles.shareBtn}
                    onPress={() =>
                      void Share.share({
                        message: `My Vanshavali account is ready!\nUsername: ${receipt.username}${receipt.referNo ? `\nReferNo: ${receipt.referNo}` : ''}`,
                      })
                    }
                  >
                    <Text style={styles.shareBtnText}>Share Details</Text>
                  </Pressable>
                </View>
              </View>
            ) : (
              <>
                {errorMsg && (
                  <View style={styles.errorBox}>
                    <Text style={styles.errorText}>{errorMsg}</Text>
                  </View>
                )}

                <View style={styles.referCard}>
                  <Text style={styles.label}>Have an invitation ReferNo? (optional)</Text>
                  <View style={styles.referRow}>
                    <TextInput
                      style={[styles.input, { flex: 1, marginBottom: 0 }]}
                      autoCapitalize="characters"
                      placeholder="VSH-..."
                      placeholderTextColor="#94A3B8"
                      value={referNo}
                      onChangeText={(t) => setReferNo(t.toUpperCase())}
                    />
                    <Pressable
                      style={styles.referBtn}
                      onPress={() => void handleLoadRefer()}
                      disabled={loadingRefer || referNo.trim().length < 4}
                    >
                      <Text style={styles.referBtnText}>{loadingRefer ? '…' : 'Load'}</Text>
                    </Pressable>
                  </View>
                  {inviteNote && (
                    <Text style={[styles.hint, { color: inviteLoaded ? COLORS.success : COLORS.danger }]}>
                      {inviteNote}
                    </Text>
                  )}
                </View>

                <Text style={styles.label}>Full Name *</Text>
                <TextInput style={styles.input} value={fullName} onChangeText={setFullName} placeholder="Enter your full name" placeholderTextColor="#94A3B8" />

                <Text style={styles.label}>Username *</Text>
                <TextInput style={styles.input} autoCapitalize="none" value={username} onChangeText={setUsername} placeholder="Choose a username" placeholderTextColor="#94A3B8" />

                <Text style={styles.label}>Email Address *</Text>
                <TextInput style={styles.input} autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} placeholder="name@example.com" placeholderTextColor="#94A3B8" />

                <Text style={styles.label}>Mobile Number (optional)</Text>
                <TextInput style={styles.input} keyboardType="phone-pad" value={mobile} onChangeText={setMobile} placeholder="+91…" placeholderTextColor="#94A3B8" />

                {inviteLoaded && inviteLoaded.status === 'Pending' && (
                  <View style={styles.referCard}>
                    <Text style={styles.receiptTitle}>Confirm Invited Family Profile</Text>
                    <View style={styles.genderRow}>
                      {(['male', 'female', 'other'] as const).map((g) => (
                        <Pressable
                          key={g}
                          style={[styles.chip, gender === g && styles.chipActive]}
                          onPress={() => setGender(g)}
                        >
                          <Text style={[styles.chipText, gender === g && styles.chipTextActive]}>{g}</Text>
                        </Pressable>
                      ))}
                    </View>
                    <TextInput style={styles.input} value={dob} onChangeText={setDob} placeholder="DOB (YYYY-MM-DD)" placeholderTextColor="#94A3B8" />
                    <TextInput style={styles.input} value={occupation} onChangeText={setOccupation} placeholder="Occupation" placeholderTextColor="#94A3B8" />
                    <TextInput style={[styles.input, { marginBottom: 0 }]} value={city} onChangeText={setCity} placeholder="City" placeholderTextColor="#94A3B8" />
                  </View>
                )}

                <Text style={styles.label}>Password (12+ characters) *</Text>
                <TextInput style={styles.input} secureTextEntry value={password} onChangeText={setPassword} placeholder="At least 12 characters" placeholderTextColor="#94A3B8" />

                <Text style={styles.label}>Confirm Password *</Text>
                <TextInput style={styles.input} secureTextEntry value={confirmPassword} onChangeText={setConfirmPassword} placeholder="Re-enter password" placeholderTextColor="#94A3B8" />

                <Pressable style={styles.submitBtn} onPress={() => void handleSubmit()} disabled={submitting}>
                  {submitting ? <ActivityIndicator color={COLORS.navy} /> : <Text style={styles.submitBtnText}>Create Account</Text>}
                </Pressable>

                <View style={styles.footerLinks}>
                  <Text style={styles.footerPrompt}>Already registered? </Text>
                  <Pressable onPress={() => router.replace('/(auth)/login')}>
                    <Text style={styles.inlineLink}>Sign in</Text>
                  </Pressable>
                </View>
              </>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: COLORS.bgCream },
  scroll: { padding: 20, paddingBottom: 40 },
  card: { backgroundColor: '#fff', borderRadius: 24, padding: 22, borderWidth: 1, borderColor: COLORS.border },
  backText: { color: COLORS.navy, fontWeight: '700', fontSize: 14 },
  title: { color: COLORS.navy, fontFamily: 'serif', fontSize: 28, fontWeight: '700' },
  subtitle: { color: COLORS.textMuted, fontSize: 14, marginTop: 4, marginBottom: 16 },
  label: { color: COLORS.navy, fontSize: 13, fontWeight: '700', marginBottom: 6 },
  input: {
    borderWidth: 1,
    borderColor: '#D6CBB8',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 15,
    color: COLORS.navy,
    backgroundColor: '#FFFDF8',
    marginBottom: 12,
  },
  referCard: {
    padding: 12,
    borderRadius: 14,
    backgroundColor: COLORS.bgSoft,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 14,
  },
  referRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  referBtn: { backgroundColor: COLORS.navy, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 11 },
  referBtnText: { color: COLORS.gold, fontWeight: '800', fontSize: 13 },
  hint: { marginTop: 6, fontSize: 12, fontWeight: '600' },
  genderRow: { flexDirection: 'row', gap: 8, marginBottom: 10, marginTop: 6 },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: COLORS.border, backgroundColor: '#fff' },
  chipActive: { backgroundColor: COLORS.navy, borderColor: COLORS.navy },
  chipText: { fontSize: 12, fontWeight: '700', color: COLORS.navy, textTransform: 'capitalize' },
  chipTextActive: { color: COLORS.gold },
  errorBox: { backgroundColor: COLORS.dangerBg, borderRadius: 12, padding: 12, marginBottom: 14 },
  errorText: { color: COLORS.danger, fontSize: 13, fontWeight: '600' },
  submitBtn: { backgroundColor: COLORS.gold, borderRadius: 999, minHeight: 50, justifyContent: 'center', alignItems: 'center', marginTop: 4 },
  submitBtnText: { color: COLORS.navy, fontSize: 16, fontWeight: '800' },
  footerLinks: { flexDirection: 'row', justifyContent: 'center', marginTop: 18 },
  footerPrompt: { color: COLORS.textMuted, fontSize: 14 },
  inlineLink: { color: COLORS.goldDark, fontWeight: '700', fontSize: 14 },
  receiptBox: { padding: 18, borderRadius: 18, backgroundColor: COLORS.bgGoldPill, gap: 6 },
  receiptTitle: { color: COLORS.navy, fontSize: 16, fontWeight: '800', marginBottom: 4 },
  receiptText: { color: COLORS.navy, fontSize: 14 },
  receiptActions: { gap: 10, marginTop: 12 },
  shareBtn: { borderRadius: 999, borderWidth: 1.3, borderColor: COLORS.navy, minHeight: 46, justifyContent: 'center', alignItems: 'center' },
  shareBtnText: { color: COLORS.navy, fontWeight: '800', fontSize: 14 },
});
